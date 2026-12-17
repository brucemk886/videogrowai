import test from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {readFileSync} from 'node:fs'
import {batchSchema,batches,drain} from './batch.mjs'
import {productSchema} from './products.mjs'
import {dispatchMuse,manageMuse,museRoute} from './cloud/muse-hooks.mjs'

function fixture(t){
 const sql=new DatabaseSync(':memory:')
 t.after(()=>sql.close())
 sql.exec("CREATE TABLE permissions(owner TEXT PRIMARY KEY,settings TEXT); CREATE TABLE users(id TEXT,role TEXT,enabled INT,reset INT); INSERT INTO users VALUES('u','admin',1,0); CREATE TABLE studio_jobs(id TEXT PRIMARY KEY,owner TEXT,kind TEXT,version TEXT,remote TEXT,prompt TEXT,created INT,status TEXT,urls TEXT,vids TEXT)")
 sql.exec(readFileSync('cloud/muse.sql','utf8'))
 sql.exec(readFileSync('cloud/muse-pool.sql','utf8'))
 for(const schema of [...batchSchema,productSchema])sql.exec(schema)
 const db={prepare:q=>sql.prepare(q),all:(q,...p)=>sql.prepare(q).all(...p),first:(q,...p)=>sql.prepare(q).get(...p),run:(q,...p)=>sql.prepare(q).run(...p)}
 const files=new Map()
 const bucket={
   put:async(k,v,o)=>files.set(k,{body:Buffer.from(await new Response(v).arrayBuffer()),httpMetadata:o.httpMetadata}),
   get:k=>{const f=files.get(k);if(f)return {...f,size:f.body.length,arrayBuffer:()=>f.body}},
   head:k=>files.get(k),delete:async keys=>[keys].flat().forEach(k=>files.delete(k))
 }
 const manage=(action,d={},role='admin')=>manageMuse(db,bucket,{action,...d},{id:'u',role},async()=>{})
 const api=(path,method='GET',body,auth)=>museRoute(new Request('https://videogrowai.com/muse/'+path,{method,body,headers:{authorization:'Bearer '+auth,...body?{'content-length':String(body.length),'content-type':'video/mp4'}:{}}}),db,bucket,o=>o)
 return {api,manage,sql,db,bucket}
}
test('native Muse private claim, serial queue, reference, idempotent MP4 return and revocation',async t=>{
 const {api:request,manage,sql}=fixture(t)
 await assert.rejects(manage('bind',{},'user'),/管理员/)
 const {device,key}=await manage('bind')
 const api=(path,method,body,auth=key)=>request(path,method,body,auth)
 const status=()=>api('status?device='+device,'GET',null,'')
 assert.deepEqual(await status(),{has_task:false})
 await assert.rejects(api('verify','GET',null,'bad'),/认证/)
 assert.deepEqual(await api('verify'),{device})
 const data={prompt:'cup',duration:4,size:'9:16',images:['data:image/png;base64,YQ==']}
 const {id}=await manage('create',data)
 await manage('create',data)
 assert.deepEqual(await status(),{has_task:true})
 const claim=()=>api('claim','POST')
 const pair=await Promise.all([claim(),claim()])
 assert.equal(pair.filter(r=>r.task).length,1)
 assert.equal(pair.find(r=>r.task).task.task_id,id)
 assert.equal(pair.find(r=>r.task).task.duration,4)
 assert.deepEqual(await status(),{has_task:false})
 assert.equal(await (await api('reference?id='+id+'&index=0')).text(),'a')
 const complete=()=>api('complete?id='+id,'POST')
 await assert.rejects(complete(),/MP4/)
 const file=Buffer.alloc(64)
 file.write('ftyp',4)
 await api('upload?id='+id,'PUT',file)
 await complete()
 await complete()
 const url=JSON.parse(sql.prepare('SELECT urls FROM studio_jobs WHERE id=?').get(id).urls)[0]
 assert.equal((await api(url.split('/muse/')[1],'GET',null,'')).status,200)
 assert.deepEqual(await status(),{has_task:true})
 const second=(await claim()).task.task_id
 await api('fail?id='+second,'POST')
 assert.deepEqual(await status(),{has_task:false})
 await manage('revoke',{device})
 await assert.rejects(claim(),/认证/)
})

test('Muse pool migrates existing device, rotates, skips offline or busy and keeps tasks isolated',async t=>{
 const {sql,api,manage}=fixture(t)
 const {sha}=await import('./cloud/crypto.mjs')
 const a={key:'a'.repeat(64),device:crypto.randomUUID()}
 sql.prepare("INSERT INTO muse_devices VALUES('u',?,?,1)").run(a.device,sha(a.key))
 sql.exec(readFileSync('cloud/muse-pool.sql','utf8'))
 const b=await manage('bind',{name:'B'})
 const request=(d,path,method='POST')=>api(path,method,null,d.key)
 const poll=async d=>(await api('status?device='+d.device)).has_task
 const claim=async d=>(await request(d,'claim')).task?.task_id
 const create=async()=>(await manage('create',{prompt:'tea',duration:5,size:'9:16'})).id
 const fail=(d,id)=>request(d,'fail?id='+id)
 for(const d of [a,b]){
   assert.equal((await request(d,'verify','GET')).device,d.device)
   assert.equal(await poll(d),false)
 }
 await manage('rename',{device:a.device,name:'A'})
 assert.deepEqual((await manage('info')).devices.map(d=>d.name),['A','B'])
 for(const [d,other] of [[a,b],[b,a],[a,b]]){
   const id=await create()
   assert.equal(await poll(other),false)
   assert.equal(await poll(d),true)
   assert.equal(await claim(other),undefined)
   assert.equal(await claim(d),id)
   await assert.rejects(fail(other,id),/不存在/)
   await fail(d,id)
 }
 const first=await create(),second=await create()
 assert.deepEqual(await Promise.all([claim(a),claim(b)]),[second,first])
 await assert.rejects(manage('revoke',b),/任务/)
 await manage('pause',b)
 await fail(b,first)
 const third=await create()
 assert.equal(await claim(b),undefined)
 assert.equal(await claim(a),undefined)
 await fail(a,second)
 assert.equal(await claim(a),third)
 await fail(a,third)
 await manage('resume',b)
 sql.prepare("UPDATE muse_pool SET poll=1 WHERE device=?").run(b.device)
 assert.equal(await create(),await claim(a))
 const rotated=await manage('rotate',b)
 await assert.rejects(request(b,'verify','GET'),/认证/)
 assert.equal((await request(rotated,'verify','GET')).device,b.device)
})
test('creative center Muse variants stay out of Symphony and track native callbacks',async t=>{
 const {db,sql,manage,api,bucket}=fixture(t)
 const {device,key}=await manage('bind')
 await api('verify','GET',null,key)
 sql.exec("INSERT INTO products(id,name,edited,thumb,photo) VALUES('p','Cup',1,'thumb','data:image/jpeg;base64,YQ==')")
 const data={kind:'movie',variant:'muse',duration:30,size:'9:16',product:'p',edited:1,batch:crypto.randomUUID(),refs:[0],rows:[1,2].map(index=>({prompt:'Cup '+index,topic:'demo',people:'family',scene:'home',format:'review',style:'simple',key:'demo',video:{group:1,index,caption:'Test'}}))}
 const add=()=>batches(db,'/studio/batch-add',data,{role:'admin',id:'u'},null,true)
 await add();await add()
 await drain(db,()=>assert.fail())
 await Promise.all([dispatchMuse(db,bucket),dispatchMuse(db,bucket)])
 assert.equal(db.all("SELECT id FROM studio_jobs WHERE version='muse-hook'").length,2)
 assert.equal((await api('status?device='+device)).has_task,true)
 const {task}=await api('claim','POST',null,key)
 assert.equal(task.duration,30)
 await api('fail?id='+task.task_id,'POST',null,key)
 const row=db.first('SELECT * FROM creative_queue WHERE id=?',task.task_id)
 assert.equal(row.state,'failed')
 assert.equal(JSON.parse(row.plan).video.caption,'Test')
})
test('shared Muse devices generate for movie users without granting device access',async t=>{
 const {db,sql,manage,api,bucket}=fixture(t)
 const {device,key}=await manage('bind')
 await api('verify','GET',null,key)
 await api('status?device='+device)
 const user={id:'staff',role:'user',policy:{features:['movie']}}
 const send=(action,s=user)=>manageMuse(db,bucket,{action,prompt:'cup',duration:5,size:'9:16'},s,async()=>{})
 for(const a of ['bind','stop','rotate','pause','revoke','rename','resume'])await assert.rejects(send(a),/管理员/)
 await assert.rejects(send('create',{...user,policy:{features:['image']}}),/视频权限/)
 assert.deepEqual(await send('info'),{ready:true})
 const {id}=await send('create')
 assert.deepEqual(await send('info'),{ready:true})
 assert.equal((await manage('info')).queued,1)
 assert.equal((await api('claim','POST',null,key)).task.task_id,id)
 assert.equal((await manage('info')).devices[0].currentJob,id)
 assert.deepEqual(await send('info'),{ready:true})
 const mp4=Buffer.alloc(64)
 mp4.write('ftyp',4)
 await api('upload?id='+id,'PUT',mp4,key)
 await api('complete?id='+id,'POST',null,key)
 assert.equal(db.first("SELECT owner FROM studio_jobs WHERE status='completed'").owner,user.id)
 sql.exec("INSERT INTO users VALUES('staff','user',1,0); INSERT INTO products(id,name,edited,thumb,photo) VALUES('p','Cup',1,'thumb','data:image/jpeg;base64,YQ==')")
 db.run('INSERT INTO permissions VALUES(?,?)',user.id,JSON.stringify(user.policy))
 const add=()=>batches(db,'/studio/batch-add',{kind:'movie',variant:'muse',duration:5,size:'9:16',product:'p',edited:1,batch:crypto.randomUUID(),refs:[0],rows:[{prompt:'test',topic:'demo',people:'family',scene:'home',format:'review',style:'simple',key:'demo'}]},user,null,true)
 await add()
 await dispatchMuse(db,bucket)
 const task=(await api('claim','POST',null,key)).task
 assert.equal(db.first('SELECT owner FROM studio_jobs WHERE id=?',task.task_id).owner,user.id)
 await add()
 sql.exec('DELETE FROM permissions')
 await dispatchMuse(db,bucket)
 assert.equal(db.first("SELECT count(*) n FROM creative_queue WHERE state='failed'").n,1)
})

test('Muse hands an ungenerated task to each device at most once and preserves references',async t=>{
 const {api,manage,sql}=fixture(t)
 const devices=[]
 const post=(d,path)=>api(path,'POST',null,d.key)
 const claim=async d=>(await post(d,'claim')).task?.task_id
 for(const name of ['A','B','C']){
   const d=await manage('bind',{name})
   await api('verify','GET',null,d.key)
   await api('status?device='+d.device)
   devices.push(d)
 }
 const [a,b,c]=devices
 const create=async()=>(await manage('create',{prompt:'cup',duration:30,size:'9:16',images:['data:image/png;base64,YQ==']})).id
 const id=await create()
 assert.equal(await claim(a),id)
 const fail='fail?id='+id
 const until=Math.floor(Date.now()/1000)+3600
 assert.equal((await post(a,fail+'&reason=quota&reset='+until)).requeued,true)
 assert.equal((await manage('info')).devices[0].quotaUntil,until)
 await assert.rejects(post(a,fail+'&reason=quota'),/不存在/)
 assert.equal(await claim(a),undefined)
 assert.equal(await claim(b),id)
 assert.equal((await post(b,fail+'&reason=not_generated')).requeued,true)
 sql.exec('UPDATE muse_quota SET reset_at=1')
 assert.equal((await manage('info')).devices[0].quotaUntil,null)
 assert.equal(await claim(a),undefined)
 assert.equal(await claim(b),undefined)
 assert.equal(await claim(c),id)
 assert.equal((await api('reference?id='+id+'&index=0','GET',null,c.key)).status,200)
 await post(c,fail+'&reason=quota')
 assert.equal(sql.prepare('SELECT status FROM studio_jobs WHERE id=?').get(id).status,'failed')
 assert.equal((await manage('info')).devices[2].quotaUntil,0)
 await manage('resume',c)
 assert.equal((await manage('info')).devices[2].quotaUntil,null)
 const next=await create()
 assert.equal(await claim(a),next)
 const mp4=Buffer.alloc(64)
 mp4.write('ftyp',4)
 await api('upload?id='+next,'PUT',mp4,a.key)
 await assert.rejects(post(a,'fail?id='+next+'&reason=quota'),/核对上传/)
 await post(a,'complete?id='+next)
 assert.equal((await manage('info')).queued,0)
})
