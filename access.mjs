import {drain} from './batch.mjs'
import {publicationSources} from './studio-service.mjs'
import {schema,assignedHandles,assignedSql,lookup,saveCatalog,changeGroup,shareOptions,grantStudio,expand,assign,unpack} from './groups.mjs'
import {symphony} from './symphony.mjs'
import {protect,unprotect} from './vault.mjs'
import {allowed,permit,handle,phone} from './permissions.mjs'
import {DatabaseSync} from 'node:sqlite'
import {randomBytes,randomUUID,scryptSync,timingSafeEqual} from 'node:crypto'
import {mkdirSync,writeFileSync,rmSync} from 'node:fs'
import {fileURLToPath} from 'node:url'

function ensure(ok,msg,status=400){
 if(!ok)throw Object.assign(Error(msg),{status})
}
function hash(password,salt=randomBytes(16).toString('hex')){
 const key=scryptSync(password,salt,32,{N:65536,r:8,p:2,maxmem:96*1024*1024})
 return salt+':'+key.toString('hex')
}
function matches(password,digest){
 ensure(typeof password==='string'&&password.length<=128,'请检查密码')
 return timingSafeEqual(Buffer.from(hash(password,digest.split(':')[0])),Buffer.from(digest))
}
function passwordHash(p){
 ensure(typeof p==='string'&&p.trim().length>=10&&p.length<=128,'密码长度须为 10 至 128 字符')
 return hash(p)
}
export function access(initial,config={},request=fetch){
 const folder=config.folder??new URL('./private/',import.meta.url)
 const note=new URL('first-login.txt',folder)
 const memory=config.memory===true
 if(!memory)mkdirSync(folder,{recursive:true,mode:0o700})
 const db=new DatabaseSync(memory?':memory:':fileURLToPath(new URL('studio.sqlite',folder)))
 db.exec(`CREATE TABLE IF NOT EXISTS users(
 id TEXT PRIMARY KEY,name TEXT UNIQUE COLLATE NOCASE,role TEXT,digest TEXT,enabled INTEGER DEFAULT 1,
 reset INTEGER DEFAULT 1,works TEXT DEFAULT '[]');
 CREATE TABLE IF NOT EXISTS jobs(owner TEXT,account TEXT,id TEXT,entry TEXT,PRIMARY KEY(owner,account,id));`)
 db.exec('CREATE TABLE IF NOT EXISTS permissions(owner TEXT PRIMARY KEY, settings TEXT NOT NULL)')
 db.exec('CREATE TABLE IF NOT EXISTS geelark(owner TEXT PRIMARY KEY, secret BLOB NOT NULL)')
 const saved=new Map(),restoreErrors=new Set()
 for(const row of db.prepare("SELECT owner,secret FROM geelark JOIN users ON users.id=owner WHERE role='admin' AND enabled=1").all()){
   try{saved.set(row.owner,unprotect(row.secret))}
   catch{restoreErrors.add(row.owner)}
 }
 const active=new Map(saved)
 const rootId=()=>byName('admin').id
 function tokenFor(s){
   return active.get(s.id) || (s.name==='admin'?initial:undefined)
 }
 function remember(id,token,persist){
   if(persist)db.prepare('INSERT OR REPLACE INTO geelark VALUES(?,?)').run(id,protect(token))
   else db.prepare('DELETE FROM geelark WHERE owner=?').run(id)
   restoreErrors.delete(id)
   if(persist)saved.set(id,token)
   else saved.delete(id)
   if(token)active.set(id,token)
   else active.delete(id)
 }
 function connectionInfo(s){
   return {remembered:saved.has(s.id),restoreError:restoreErrors.has(s.id),managed:s.id===rootId()&&!!initial&&!active.has(s.id)}
 }
 function delegated(scope,fingerprint){
   if(!scope)return
   for(const value of active.values())if(fingerprint(value)===scope)return value
   if(initial&&fingerprint(initial)===scope)return initial
 }
 db.exec(schema)
 const catalog=scope=>scope?db.prepare(lookup).get(scope):null
 const resolved=id=>{const base=grants(id);return expand(base,unpack(catalog(base.scope)).groups)}
 const grants=id=>JSON.parse(db.prepare('SELECT settings FROM permissions WHERE owner=?').get(id)?.settings||'null')||{features:[],phones:[],handles:[],scope:null}
 const find=id=>db.prepare('SELECT * FROM users WHERE id=?').get(id)
 const byName=name=>db.prepare('SELECT * FROM users WHERE name=?').get(name)
 const insert=db.prepare('INSERT INTO users(id,name,role,digest,reset) VALUES(?,?,?,?,?)')
 if(!byName('admin')){
   const password=memory?config.password:randomBytes(18).toString('base64url')
   if(!memory)writeFileSync(note,'VideoGrow TK自动化运营\nhttp://127.0.0.1:3180\n账号 admin\n首次登录密码 '+password+'\n修改密码后此文件自动删除。',{mode:0o600,flag:'wx'})
   insert.run(randomUUID(),'admin','admin',passwordHash(password),1)
 }
 const sessions=new Map(),failures=new Map()
 function revoke(id){
   for(const [key,value] of sessions)if(value.id===id)sessions.delete(key)
 }
 function session(req){
   const key=req.headers.cookie?.match(/(?:^|; *)tk_session=([a-f0-9]{64})(?:;|$)/)?.[1]
   const s=sessions.get(key)
   if(!s||s.expires<=Date.now()){sessions.delete(key);return}
   return s
 }
 function login(d,res){
   const name=String(d.name||'').trim().toLowerCase()
   ensure(name.length<=32,'账号或密码错误')
   const now=Date.now()
   for(const [k,v] of failures)if(v.until<=now)failures.delete(k)
   for(const [k,v] of sessions)if(v.expires<=now)sessions.delete(k)
   const attempts=failures.get(name)||{count:0,until:now+300000}
   ensure(attempts.count<6,'尝试次数过多，请稍后再试',429)
   const u=byName(name)
   if(!matches(d.password,(u||byName('admin')).digest)||!u?.enabled){
     attempts.count++;failures.set(name,attempts)
     ensure(false,'账号或密码错误，或账号已停用',401)
   }
   failures.delete(name)
   const key=randomBytes(32).toString('hex')
   sessions.set(key,{policy:resolved(u.id),id:u.id,name:u.name,role:u.role,reset:u.reset,nonce:randomUUID(),expires:now+43200000})
   res.setHeader('Set-Cookie','tk_session='+key+'; HttpOnly; SameSite=Strict; Path=/; Max-Age=43200')
   return {reset:u.reset}
 }
 function verify(req,s){
   ensure(s&&session(req)===s,'请重新登录',401)
   ensure(req.headers['x-session']===s.nonce,'登录已变更，请刷新',401)
 }
 function action(path,d,s,res,account){
   if(path==='/logout'){
     for(const [k,v] of sessions)if(v===s)sessions.delete(k)
     res.setHeader('Set-Cookie','tk_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0')
     return {}
   }
   if(path==='/password'){
     ensure(matches(d.old,find(s.id).digest),'当前密码错误')
     ensure(d.old!==d.password,'请设置不同的新密码')
     db.prepare('UPDATE users SET digest=?,reset=0 WHERE id=?').run(passwordHash(d.password),s.id)
     revoke(s.id)
     if(!memory&&s.name==='admin')rmSync(note,{force:true})
     return {}
   }
   ensure(!s.reset,'请先修改初始密码',403)
   if(path==='/works'){
     permit(allowed(s,'videos'))
     const saved=JSON.parse(find(s.id).works)
     const visible=w=>handle(s,w.author)
     if(d.works!==undefined){
       ensure(Array.isArray(d.works)&&d.works.every(w=>typeof w.link==='string'&&/^https:\/\//i.test(w.link)&&typeof w.author==='string'&&['views','likes','comments','shares'].every(k=>Number.isSafeInteger(+w[k])&&+w[k]>=0)),'作品数据无效')
       permit(d.works.every(visible))
       db.prepare('UPDATE users SET works=? WHERE id=?').run(JSON.stringify([...saved.filter(w=>!visible(w)),...d.works]),s.id)
     }
     return {works:JSON.parse(find(s.id).works).filter(visible)}
   }
   if(!path.startsWith('/admin/'))return
   ensure(s.role==='admin','仅管理员可操作',403)
   if(path==='/admin/studio-options')return {options:db.prepare(shareOptions).all()}
   if(path==='/admin/groups'){
     const result=changeGroup(catalog(account),d,account)
     if(d.op){
       ensure(db.prepare(saveCatalog).run(account,result.revision,JSON.stringify(result.groups)).changes,'请重新加载分组')
       for(const [k,sess] of sessions)if(sess.role==='user'&&sess.policy.scope===account&&sess.policy.groupIds.length)sessions.delete(k)
     }
     return result
   }
   if(path==='/admin/permissions'){
     const target=find(d.id)
     permit(target?.role==='user')
     const prev=grants(d.id)
     if(d.scope!==prev.scope)throw Error('权限配置已更新，请重新打开')
     const scope=d.bind?account:prev.scope
     if(d.bind&&(!account||d.connection!==account))throw Error('连接已变更，请重新打开')
     const settings=assign(d,scope,prev,catalog(scope))
     grantStudio(settings,d,prev,db.prepare(shareOptions).all())
     db.prepare('INSERT OR REPLACE INTO permissions VALUES(?,?)').run(d.id,JSON.stringify(settings))
     revoke(d.id)
   }else if(path==='/admin/create'){
     const name=String(d.name||'').trim().toLowerCase()
     ensure(/^[a-z0-9_\u4e00-\u9fa5.-]{2,32}$/.test(name),'账号需为 2 至 32 位中文、字母、数字或 _ . -')
     ensure(!byName(name),'账号已存在')
     ensure(['admin','user'].includes(d.role),'角色无效')
     insert.run(randomUUID(),name,d.role,passwordHash(d.password),0)
   }else if(path==='/admin/change'){
     const target=find(d.id)
     ensure(target&&target.id!==s.id&&target.name!=='admin','不能修改自己的权限或状态')
     if(d.password!==undefined){
       db.prepare('UPDATE users SET digest=?,reset=1 WHERE id=?').run(passwordHash(d.password),d.id)
       failures.delete(target.name)
     }else{
       ensure(['user','admin'].includes(d.role)&&typeof d.enabled==='boolean','参数错误')
       ensure(target.name!=='admin'||(d.role==='admin'&&d.enabled),'保留初始管理员权限')
       if(target.role==='admin'&&(target.role!==d.role||!d.enabled))remember(d.id,null,false)
       if(target.role!==d.role)db.prepare('DELETE FROM permissions WHERE owner=?').run(d.id)
       db.prepare('UPDATE users SET role=?,enabled=? WHERE id=?').run(d.role,+d.enabled,d.id)
     }
     revoke(d.id)
   }else ensure(path==='/admin/list','未知操作')
   return {users:db.prepare('SELECT name,id,role,enabled,reset FROM users ORDER BY rowid').all().map(u=>({...u,policy:resolved(u.id)}))}
 }
 function jobs(s,account,entries=[]){
   const put=db.prepare('INSERT INTO jobs VALUES(?,?,?,?) ON CONFLICT(owner,account,id) DO UPDATE SET entry=excluded.entry')
   for(const entry of entries)put.run(s.id,account,entry.id,JSON.stringify(entry))
   return db.prepare('SELECT entry FROM jobs WHERE owner=? AND account=? ORDER BY rowid DESC LIMIT 100').all(s.id,account).map(r=>JSON.parse(r.entry)).filter(t=>s.role==='admin'||(t.handle&&handle(s,t.handle)&&phone(s,t.envId)))
 }
 const assigned=scope=>assignedHandles(db.prepare(assignedSql).all(scope),catalog(scope))
 const studio=symphony(db,request)
 return {tick:()=>drain(db,studio),assigned,publicationSources:(s,d)=>publicationSources(db,s,d),studio,session,login,verify,action,jobs,tokenFor,remember,connectionInfo,delegated,close:()=>db.close()}
}

