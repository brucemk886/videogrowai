import test from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {readFileSync} from 'node:fs'
import {manageMuse,museRoute} from './cloud/muse-hooks.mjs'

test('native Muse private claim, serial queue, reference, idempotent MP4 return and revocation',async t=>{
 const sql=new DatabaseSync(':memory:')
 t.after(()=>sql.close())
 sql.exec("CREATE TABLE users(id TEXT,role TEXT,enabled INT,reset INT); INSERT INTO users VALUES('u','admin',1,0); CREATE TABLE studio_jobs(id TEXT PRIMARY KEY,owner TEXT,kind TEXT,version TEXT,remote TEXT,prompt TEXT,created INT,status TEXT,urls TEXT,vids TEXT)")
 sql.exec(readFileSync('cloud/muse.sql','utf8'))
 const db={first:(q,...p)=>sql.prepare(q).get(...p),run:(q,...p)=>sql.prepare(q).run(...p)}
 const files=new Map()
 const bucket={
   put:async(k,v,o)=>files.set(k,{body:Buffer.from(await new Response(v).arrayBuffer()),httpMetadata:o.httpMetadata}),
   get:k=>{const f=files.get(k);if(f)return {...f,size:f.body.length,arrayBuffer:()=>f.body}},
   head:k=>files.get(k),delete:async keys=>[keys].flat().forEach(k=>files.delete(k))
 }
 const manage=(action,d={},role='admin')=>manageMuse(db,bucket,{action,...d},{id:'u',role},async()=>{})
 await assert.rejects(manage('bind',{},'user'),/管理员/)
 const {device,key}=await manage('bind')
 const api=(path,method='GET',body,auth=key)=>museRoute(new Request('https://videogrowai.com/muse/'+path,{method,body,headers:{authorization:'Bearer '+auth,...body?{'content-length':String(body.length),'content-type':'video/mp4'}:{}}}),db,bucket,o=>o)
 const status=()=>api('status?device='+device,'GET',null,'')
 assert.deepEqual(await status(),{has_task:false})
 await assert.rejects(api('verify','GET',null,'bad'),/认证/)
 assert.deepEqual(await api('verify'),{device})
 const data={prompt:'cup',duration:5,size:'9:16',images:['data:image/png;base64,YQ==']}
 const {id}=await manage('create',data)
 await manage('create',data)
 assert.deepEqual(await status(),{has_task:true})
 const claim=()=>api('claim','POST')
 const pair=await Promise.all([claim(),claim()])
 assert.equal(pair.filter(r=>r.task).length,1)
 assert.equal(pair.find(r=>r.task).task.task_id,id)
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
