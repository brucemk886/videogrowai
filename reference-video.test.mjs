import test from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {studioService} from './studio-service.mjs'

test('reference video validates, deduplicates and isolates billed analysis',async t=>{
 const db=new DatabaseSync(':memory:')
 t.after(()=>db.close())
 const user={role:'admin',id:'a'}
 const b=Buffer.alloc(56)
 b.writeUInt32BE(16);b.write('ftyp',4);b.writeUInt32BE(40,16);b.write('moov',20);b.writeUInt32BE(32,24);b.write('mvhd',28)
 b.writeUInt32BE(1000,44);b.writeUInt32BE(40867,48)
 let calls=0
 const run=studioService(db,async(url,opt)=>{
   calls++
   assert.equal(JSON.parse(opt.body).contents[0].parts[0].inlineData.data,b.toString('base64'))
   if(calls===2)throw Error('timeout')
   const event={credits_consumed:5.71,candidates:[{finishReason:'STOP',content:{parts:[{text:'米饮\n开场倒米'}]}}]}
   return new Response('data: '+JSON.stringify(event)+'\n\ndata: [DONE]\n')
 },{},'mock')
 const send=(bytes=b,s=user)=>run('/studio/reference-video',{bytes},s,async()=>{})
 const list=(s=user,d={})=>run('/studio/reference-library',d,s)
 await assert.rejects(send(b,{role:'user',policy:{features:[]}}),{status:403})
 await assert.rejects(send(Buffer.alloc(36)))
 const long=Buffer.from(b);long.writeUInt32BE(121000,48)
 await assert.rejects(send(long))
 assert.equal(calls,0)
 const both=await Promise.allSettled([send(),send()])
 assert.equal(both.filter(v=>v.status==='fulfilled').length,1)
 const cached=await send()
 assert.equal(cached.cached,true)
 assert.equal(cached.body,'开场倒米')
 assert.equal(cached.credits,5.71)
 assert.equal(calls,1)
 const other={...user,id:'b'}
 assert.equal((await list(other)).items.length,0)
 await assert.rejects(list(other,{remove:cached.id}))
 assert.equal((await list()).items.length,1)
 await assert.rejects(send(b,other),/未自动重试/)
 await assert.rejects(send(b,other),/已有解析记录/)
 assert.equal(calls,2)
 assert.equal((await list(user,{remove:cached.id})).items.length,0)
})

