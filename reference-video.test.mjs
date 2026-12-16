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


test('new video yields reusable variants with transcript, and legacy expansion is text-only and isolated',async t=>{
 const db=new DatabaseSync(':memory:')
 t.after(()=>db.close())
 const user={role:'user',id:'user',policy:{features:['image']}}
 const b=Buffer.alloc(56)
 b.writeUInt32BE(16);b.write('ftyp',4);b.writeUInt32BE(40,16);b.write('moov',20);b.writeUInt32BE(32,24);b.write('mvhd',28)
 b.writeUInt32BE(1000,44);b.writeUInt32BE(40867,48)
 const variants=['冰饮|热吗|清凉|倒冰|高温|展示|试喝','清洁|好洗吗|清理|水槽|冲水|按键|成品'].join('\n')
 let calls=0
 const run=studioService(db,async(url,opt)=>{
   calls++
   const parts=JSON.parse(opt.body).contents[0].parts
   if(calls===2){assert.equal(parts.length,1);assert.match(parts[0].text,/旧资料/)}
   const text=calls===1?'米饮\n时间轴\n[VOICE]\nhello\n[CAPTIONS]\ncool\n[IDEAS]\n'+variants:variants
   return Response.json({candidates:[{finishReason:'STOP',content:{parts:[{text}]}}]})
 },{},'mock')
 const analyze=()=>run('/studio/reference-video',{bytes:b},user,async()=>{})
 const result=await analyze()
 assert.equal(result.voice,'hello')
 assert.equal(result.captions,'cool')
 assert.equal(result.body,'时间轴')
 assert.equal(result.variants.length,2)
 assert.deepEqual((await analyze()).variants,result.variants)
 const expand=(id,s=user)=>run('/studio/reference-ideas',{id},s,async()=>{})
 assert.equal((await expand(result.id)).cached,true)
 db.exec("INSERT INTO video_references(owner,id,name,body,created) VALUES ('user','old','Old','旧资料',1)")
 await assert.rejects(expand('old',{...user,id:'other'}))
 const two=await Promise.allSettled([expand('old'),expand('old')])
 assert.equal(two.filter(x=>x.status==='fulfilled').length,1)
 assert.equal((await expand('old')).cached,true)
 const items=(await run('/studio/reference-library',{},user)).items
 assert.equal(items[1].body,'旧资料')
 assert.equal(items[1].voice,'')
 assert.deepEqual(items[1].variants[1].shots,['水槽','冲水','按键','成品'])
 assert.equal(calls,2)
})
