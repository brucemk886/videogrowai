import {randomUUID,randomBytes} from 'node:crypto'
import {Buffer} from 'node:buffer'
import {sha} from './crypto.mjs'
import {products} from '../products.mjs'
import {allowed} from '../permissions.mjs'
import {museInput,musePoolOwner} from '../muse.mjs'
import {check} from './auth.mjs'

const origin='https://videogrowai.com'
const pending="version='muse-hook' AND status='processing'"
const token=()=>randomBytes(32).toString('hex')
const available="NOT EXISTS(SELECT 1 FROM muse_quota m WHERE m.device=d.device AND (m.reset_at=0 OR m.reset_at>unixepoch()))"
const pool="coalesce(json_extract(remote,'$.pool'),owner)"
const busy=`SELECT id FROM studio_jobs WHERE ${pending} AND ${pool}=d.owner AND json_extract(remote,'$.device')=d.device`
// Match queue position to idle device position. Re-evaluate inside the atomic claim.
const assigned=`WITH waiting AS (
 SELECT id,created,json_extract(remote,'$.attempted') AS tried,
 row_number() OVER(PARTITION BY json_extract(remote,'$.attempted') IS NULL ORDER BY created,rowid) AS n FROM studio_jobs
 WHERE ${pending} AND ${pool}=? AND json_extract(remote,'$.device') IS NULL
), free AS (
 SELECT device,row_number() OVER(ORDER BY turn,rowid) AS n FROM muse_pool d
 WHERE d.owner=? AND enabled=1 AND digest IS NOT NULL AND seen>0 AND poll>=?
 AND ${available} AND NOT EXISTS(${busy})
)
SELECT waiting.id FROM free JOIN waiting ON
 (waiting.tried IS NOT NULL AND free.device NOT IN (SELECT value FROM json_each(waiting.tried)))
 OR (waiting.tried IS NULL AND (waiting.n=free.n OR (waiting.n=1 AND waiting.created<? AND NOT EXISTS(SELECT 1 FROM studio_jobs WHERE version='muse-hook' AND ${pool}=? AND json_extract(remote,'$.started')>=?))))
WHERE free.device=? ORDER BY waiting.created,waiting.n LIMIT 1`
function position(owner,device){
 const now=Date.now()
 return [owner,owner,now-60000,now-120000,owner,now-120000,device]
}
export async function manageMuse(db,bucket,d,s,verify,batch){
 const admin=s.role==='admin'
 check(bucket&&!s.reset&&(admin||(['info','create'].includes(d.action)&&allowed(s,'movie'))),'仅管理员可管理 Muse 设备，生成需视频权限',403)
 const owner=s.id
 await verify()
 if(d.action==='bind'){
   const key=token(),device=randomUUID()
   const name=String(d.name||'Muse '+device.slice(0,6)).trim()
   check(name&&name.length<=40,'账号名称请填写 1–40 个字')
   const added=await db.first('INSERT INTO muse_pool(owner,device,digest,name) SELECT ?,?,?,? WHERE NOT EXISTS(SELECT 1 FROM muse_pool WHERE owner=? AND name=? AND digest IS NOT NULL) RETURNING device',owner,device,sha(key),name,owner,name)
   check(added,'已有同名 Muse 账号')
   return {device,key,name}
 }
 if(['pause','resume','revoke','rotate','rename'].includes(d.action)){
   const key=d.action==='rotate'?token():null
   const name=String(d.name||'').trim()
   if(d.action==='rename')check(name&&name.length<=40,'账号名称请填写 1–40 个字')
   const change={pause:'enabled=0',resume:'enabled=1',revoke:'digest=NULL,enabled=0',rotate:'digest=?,seen=0,poll=0',rename:'name=?'}[d.action]
   const args=key?[sha(key)]:d.action==='rename'?[name]:[]
   const guard=['rotate','revoke'].includes(d.action)?' AND NOT EXISTS('+busy+')':''
   const unique=d.action==='rename'?' AND NOT EXISTS(SELECT 1 FROM muse_pool x WHERE x.owner=d.owner AND x.name=? AND x.device!=d.device AND x.digest IS NOT NULL)':''
   const changed=await db.first('UPDATE muse_pool AS d SET '+change+' WHERE owner=? AND device=? AND digest IS NOT NULL'+guard+unique+' RETURNING device',...args,owner,d.device,...(unique?[name]:[]))
   check(changed,'账号已变化、同名或仍有任务未完成，请刷新后核对')
   if(d.action==='resume')await db.run('DELETE FROM muse_quota WHERE device=?',d.device)
   return {ok:true,key}
 }
 if(d.action==='stop'){
   const job=await db.first("UPDATE studio_jobs SET status='failed' WHERE owner=? AND id=? AND "+pending+" RETURNING remote",owner,d.id)
   check(job,'任务状态已变化')
   await db.run("UPDATE creative_queue SET state='failed' WHERE id=?",d.id)
   await clearRefs(bucket,JSON.parse(job.remote))
   return {ok:true}
 }
 const poolOwner=await musePoolOwner(db,s)
 if(d.action==='info'){
   if(!admin)return {ready:!!poolOwner}
   const devices=await db.all(`SELECT device,name,seen,poll,enabled,
     (SELECT reset_at FROM muse_quota m WHERE m.device=d.device AND (reset_at=0 OR reset_at>unixepoch())) AS quotaUntil,
     (${busy}) AS currentJob FROM muse_pool d WHERE owner=? AND digest IS NOT NULL ORDER BY rowid`,owner)
   const {queued}=await db.first(`SELECT count(*) queued FROM studio_jobs WHERE ${pending} AND ${pool}=? AND json_extract(remote,'$.device') IS NULL`,owner)
   return {devices,queued,now:Date.now()}
 }
 check(d.action==='create'&&poolOwner,'请先验证并启用 Muse 账号')
 const {size,duration,prompt,images}=museInput(d)
 const id=batch?.id||randomUUID(),meta={pool:poolOwner,size,duration,ref:token(),media:token(),count:images.length}
 for(const [i,v] of images.entries()){
   const [prefix,data]=v.split(',')
   await bucket.put('refs/'+meta.ref+'/'+i,Buffer.from(data,'base64'),{httpMetadata:{contentType:prefix.slice(5,-7)}})
 }
 if(!admin)await verify()
 if(batch){
   const added=await db.first("INSERT INTO studio_jobs SELECT id,owner,'movie','muse-hook',?,?,created,'processing','[]','[]' FROM creative_queue WHERE id=? AND owner=? AND state='preparing' AND touched=? RETURNING id",JSON.stringify(meta),prompt,id,owner,batch.touched)
   if(!added){await clearRefs(bucket,meta);throw Error('队列已更新')}
 }else await db.run("INSERT INTO studio_jobs VALUES(?,?,'movie','muse-hook',?,?,?,'processing','[]','[]')",id,owner,JSON.stringify(meta),prompt,Date.now())
 return {id}
}
export async function dispatchMuse(db,bucket){
 if(!bucket)return
 const rows=await db.all(`UPDATE creative_queue SET state='preparing',touched=? WHERE id IN (
   SELECT id FROM creative_queue WHERE kind='movie' AND state='queued' AND json_extract(plan,'$.variant')='muse'
   ORDER BY created,rowid LIMIT 6) RETURNING *`,Date.now())
 for(const row of rows){
   const plan=JSON.parse(row.plan)
   try{
     const lookup="SELECT u.id,u.role,p.settings FROM users u LEFT JOIN permissions p ON u.id=p.owner WHERE u.id=? AND u.enabled=1 AND u.reset=0"
     const user=await db.first(lookup,row.owner)
     check(user,'账号不可用')
     user.policy=JSON.parse(user.settings||'{"features":[]}')
     const verify=async()=>check(allowed(user,'movie')&&await db.first(lookup+' AND u.role=? AND p.settings IS ?',user.id,user.role,user.settings??null),'账号不可用或视频权限已变化')
     await verify()
     const {photos}=await products(db,'/studio/product-photo',{id:row.product,edited:plan.edited,all:true},user)
     const images=plan.refs.map(i=>photos[i]?.photo)
     await manageMuse(db,bucket,{action:'create',images,prompt:plan.prompt,size:plan.size,duration:plan.duration},user,verify,row)
     await db.run("UPDATE creative_queue SET state='processing',error='' WHERE id=? AND state='preparing'",row.id)
   }catch(e){
     const msg=/^[\u4e00-\u9fff]/.test(e.message)?e.message.slice(0,120):'Muse 准备素材失败'
     await db.run("UPDATE creative_queue SET state=coalesce((SELECT status FROM studio_jobs WHERE id=?),'failed'),error=? WHERE id=? AND state='preparing' AND touched=?",row.id,msg,row.id,row.touched)
   }
 }
}
async function clearRefs(bucket,meta){
 if(meta.count)await bucket.delete(Array.from({length:meta.count},(_,i)=>'refs/'+meta.ref+'/'+i)).catch(()=>{})
}
async function playback(req,bucket,key){
 const object=await bucket.get('videos/'+key,{range:req.headers})
 check(object,'文件不存在',404)
 const headers=new Headers({'Content-Type':'video/mp4','Accept-Ranges':'bytes','Cache-Control':'private, max-age=300','X-Content-Type-Options':'nosniff'})
 const {offset,length}=object.range||{}
 if(length)headers.set('Content-Range','bytes '+offset+'-'+(offset+length-1)+'/'+object.size)
 headers.set('Content-Length',String(length||object.size))
 return new Response(req.method==='HEAD'?null:object.body,{status:length?206:200,headers})
}
export async function museRoute(req,db,bucket,send){
 const url=new URL(req.url),path=url.pathname.slice(6),method=req.method
 check(bucket,'未开启',404)
 if(['HEAD','GET'].includes(method)&&/^media\/[a-f0-9]{64}\.mp4$/.test(path))return playback(req,bucket,path.slice(6))
 if(path==='status'&&method==='GET'){
   const device=url.searchParams.get('device')
   if(!/^[0-9a-f-]{36}$/.test(device))return send({has_task:false})
   const row=await db.first("SELECT d.owner,d.poll FROM muse_pool d JOIN users u ON u.id=d.owner WHERE d.device=? AND d.digest IS NOT NULL AND d.seen>0 AND d.enabled=1 AND u.enabled=1 AND u.reset=0 AND u.role='admin'",device)
   if(!row)return send({has_task:false})
   const now=Date.now()
   if(row.poll<now-24000)await db.run('UPDATE muse_pool SET poll=? WHERE device=? AND poll<?',now,device,now-24000)
   return send({has_task:!!await db.first(assigned,...position(row.owner,device))})
 }
 const key=req.headers.get('authorization')?.match(/^Bearer ([a-f0-9]{64})$/)?.[1]
 const dev=key&&await db.first("SELECT d.* FROM muse_pool d JOIN users u ON u.id=d.owner WHERE d.digest=? AND u.enabled=1 AND u.reset=0 AND u.role='admin'",sha(key))
 check(dev,'设备认证失败',401)
 const {owner,device}=dev
 await db.run('UPDATE muse_pool SET seen=? WHERE device=? AND digest=?',Date.now(),device,dev.digest)
 if(method==='GET'&&path==='verify')return send({device})
 if(method==='POST'&&path==='claim'){
   const job=await db.first(`UPDATE studio_jobs SET remote=json_set(remote,'$.device',?,'$.started',?,'$.account',?)
     WHERE id=(${assigned}) AND EXISTS(SELECT 1 FROM muse_pool WHERE device=? AND digest=? AND enabled=1)
     RETURNING id,prompt,remote`,device,Date.now(),dev.name,...position(owner,device),device,dev.digest)
   if(!job)return send({task:null})
   const {duration,size,count}=JSON.parse(job.remote)
   return send({task:{task_id:job.id,prompt:job.prompt,duration,aspect_ratio:size,count}})
 }
 const id=url.searchParams.get('id')
 check(id&&/^[0-9a-f-]{36}$/.test(id),'无效任务')
 const job=await db.first(`SELECT status,remote FROM studio_jobs WHERE version='muse-hook' AND ${pool}=? AND id=? AND json_extract(remote,'$.device')=?`,owner,id,device)
 check(job,'任务不存在',404)
 const meta=JSON.parse(job.remote),file=meta.media+'.mp4',object='videos/'+file
 if(method==='GET'&&path==='task')return send({status:job.status,uploaded:!!await bucket.head(object)})
 if(method==='POST'&&path==='complete'&&job.status==='completed')return send({ok:true})
 check(job.status==='processing','任务已关闭',409)
 if(method==='GET'&&path==='reference'){
   const i=url.searchParams.get('index')
   check(/^[0-3]$/.test(i)&&Number(i)<meta.count,'图片编号无效')
   const ref=await bucket.get('refs/'+meta.ref+'/'+i)
   check(ref,'图片已失效',404)
   return new Response(ref.body,{headers:{'Content-Type':ref.httpMetadata.contentType,'Cache-Control':'no-store'}})
 }
 if(method==='PUT'&&path==='upload'){
   const n=Number(req.headers.get('content-length'))
   check(req.body&&n>=32&&n<=95000000&&req.headers.get('content-type')==='video/mp4','请上传不超过 95 MB 的 MP4')
   if(!meta.uploading){
     const locked=await db.first(`UPDATE studio_jobs SET remote=json_set(remote,'$.uploading',1)
       WHERE id=? AND status='processing' AND remote=? RETURNING id`,id,job.remote)
     check(locked,'任务已变化',409)
   }
   if(!await bucket.head(object))await bucket.put(object,req.body,{onlyIf:{etagDoesNotMatch:'*'},httpMetadata:{contentType:'video/mp4'}})
   return send({ok:true})
 }
 check(method==='POST'&&['complete','fail'].includes(path),'未知操作',404)
 const done=path==='complete'
 if(!done){
   check(!meta.uploading&&!await bucket.head(object),'已有视频文件，请核对上传结果',409)
   const reason=url.searchParams.get('reason')
   if(reason==='quota'||reason==='not_generated'){
     if(reason==='quota'){
       const reset=Number(url.searchParams.get('reset'))
       const until=Number.isSafeInteger(reset)&&reset>Date.now()/1000&&reset<10000000000?reset:0
       await db.run(`INSERT OR REPLACE INTO muse_quota(device,reset_at)
         SELECT ?,? WHERE EXISTS(SELECT 1 FROM studio_jobs WHERE id=? AND ${pending} AND remote=?)`,device,until,id,job.remote)
     }
     const attempted=[...(meta.attempted||[]),device]
     const next=await db.first(`SELECT 1 FROM muse_pool d WHERE d.owner=? AND d.enabled=1 AND d.digest IS NOT NULL
       AND d.seen>0 AND ${available} AND d.device NOT IN (SELECT value FROM json_each(?)) LIMIT 1`,owner,JSON.stringify(attempted))
     if(next){
       const retry={...meta,attempted,media:token()}
       delete retry.device
       delete retry.account
       delete retry.started
       const moved=await db.first(`UPDATE studio_jobs SET remote=? WHERE id=? AND ${pending} AND remote=? RETURNING id`,JSON.stringify(retry),id,job.remote)
       check(moved,'任务已变化',409)
       return send({ok:true,requeued:true})
     }
   }
 }
 if(done){
   const head=await bucket.get(object,{range:{offset:0,length:16}})
   if(!head||Buffer.from(await head.arrayBuffer()).toString('ascii',4,8)!=='ftyp'){
     if(head)await bucket.delete(object)
     throw Error('请重新上传有效 MP4')
   }
 }
 const urls=done?[origin+'/muse/media/'+file]:[]
 const result=await db.first("UPDATE studio_jobs SET status=?,urls=? WHERE id=? AND "+pending+" AND remote=? AND EXISTS(SELECT 1 FROM muse_pool WHERE device=? AND digest=?) RETURNING id",done?'completed':'failed',JSON.stringify(urls),id,job.remote,device,dev.digest)
 check(result,'任务已变化',409)
 await db.run("UPDATE creative_queue SET state=?,touched=? WHERE id=?",done?'completed':'failed',Date.now(),id)
 await clearRefs(bucket,meta)
 return send({ok:true})
}
