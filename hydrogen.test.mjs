import {test} from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {productSchema} from './products.mjs'
import {studioService} from './studio-service.mjs'
test('Hydrogen uses authorized product photos and returns only complete batches',async t=>{
 const db=new DatabaseSync(':memory:')
 t.after(()=>db.close())
 db.exec(productSchema)
 const photo='data:image/jpeg;base64,/9j/AA=='
 db.prepare("INSERT INTO products(id,name,photo,edited) VALUES('p','杯',?,1)").run(JSON.stringify([{photo},{photo:'second'},{photo:'third'},{photo:'fourth'}]))
 const payload={product:'p',edited:1,kind:'image',refs:[0,1,2,3],prompts:['甲','乙']}
 const user={role:'user',policy:{features:['image']}}
 let calls=0
 const run=studioService(db,async(url,opts)=>{
   calls++
   assert.equal(url,'https://api.kie.ai/gemini-4-hydrogen-openai/v1/chat/completions')
   assert.equal(opts.headers.Authorization,'Bearer mock')
   const body=JSON.parse(opts.body)
   assert.equal(body.messages[1].content.filter(v=>v.type==='image_url').length,1)
   assert.equal(body.stream,false)
   assert.equal(body.reasoning_effort,'low')
   assert.equal(body.messages[1].content[0].image_url.url,photo)
   const prompts=calls===3?['A']:['A','B']
   return Response.json({choices:[{message:{content:JSON.stringify({prompts})}}],credits_consumed:2})
 },{},'mock')
 const call=(d={},s=user)=>run('/studio/batch-prompts',{...payload,...d},s,async()=>{})
 await assert.rejects(call({kind:'movie'}),{status:403})
 await assert.rejects(call({edited:0}))
 await assert.rejects(call({refs:[1]}))
 await assert.rejects(call({prompts:Array(4).fill('test')}))
 assert.equal(calls,0)
 assert.deepEqual(await call(),{prompts:['A','B']})
 assert.equal((await call({kind:'movie'},{role:'admin'})).credits,2)
 await assert.rejects(call(),/格式异常/)
 assert.equal(calls,3)
 const creative={...payload,briefs:['习惯','消费'],avoid:['旧观点']}
 const item={point:'观点一',trigger:'好奇',story:'早晨',hook:'水杯',prompt:'倒水'}
 const second={...item,point:'观点二',story:'深夜',prompt:'洗杯子'}
 let attempts=0
 async function generate(items,input=creative){
   const service=studioService(db,async(url,options)=>{
     attempts++
     const body=JSON.parse(options.body)
     assert.match(body.messages[0].content,/反常识/)
     assert.deepEqual(JSON.parse(body.messages[1].content.at(-1).text).avoid,['旧观点'])
     return Response.json({choices:[{message:{content:JSON.stringify({items})}}]})
   },{},'mock')
   return service('/studio/batch-prompts',input,user,async()=>{})
 }
 const output=await generate([item,second])
 assert.deepEqual(output.prompts.map(v=>v.split('\n').at(-1)),['倒水','洗杯子'])
 assert(output.prompts.every(v=>v.startsWith('只展示同一件产品')&&v.includes('50%–70%')))
 assert.equal(output.ideas[1].story,'深夜')
 await assert.rejects(generate([item,{...second,point:'观点一！'}]),/重复观点/)
 await assert.rejects(generate([item,{...second,point:'旧观点'}]),/重复观点/)
 await assert.rejects(generate([item]),/不完整/)
 await assert.rejects(generate([],{...creative,avoid:[{}]}),/资料有误/)
 assert.equal(attempts,4)
 for(const [response,pattern] of [
   [Response.json({error:'hidden upstream details'},{status:429}),/^Error: 描述词生成失败（429）/],
   [Response.json({code:401}),/密钥验证失败/],
   [Response.json({choices:[{finish_reason:'length'}]}),/输出长度/],
   [new Response('bad gateway',{status:502}),/网关异常/]
 ]){
   const fail=studioService(db,async()=>response,{},'mock')
   await assert.rejects(fail('/studio/batch-prompts',payload,user,async()=>{}),pattern)
 }
})
test('only retry failed Kie network responses once, preserve the original request and never retry ambiguous charges',async t=>{
 const db=new DatabaseSync(':memory:')
 t.after(()=>db.close())
 db.exec(productSchema)
 db.prepare("INSERT INTO products(id,name,photo,edited) VALUES('p','杯',?,1)").run(JSON.stringify([{photo:'data:image/jpeg;base64,/9j/AA=='}]))
 const run=async (response,options={})=>{
   const bodies=[]
   const service=studioService(db,async(url,req)=>{
     bodies.push(req.body)
     if(bodies.length>2)throw Error('extra request')
     return response(bodies.length)
   },{},'mock')
   const result=service('/studio/batch-prompts',{product:'p',edited:1,kind:'image',refs:[0],prompts:['test'],...options},{role:'admin'},async()=>{})
   return {bodies,result}
 }
 const failure=()=>Response.json({code:500,msg:'Network error, please try again later.'})
 const cases=await Promise.all([
   run(i=>i===1?failure():Response.json({choices:[{message:{content:'{"prompts":["ok"]}'}}]})),
   run(()=>Response.json({error:{message:'Network error'}},{status:500}))
 ])
 const [ok,err]=await Promise.allSettled(cases.map(v=>v.result))
 assert.deepEqual(ok.value.prompts,['ok'])
 assert.match(err.reason.message,/已自动重试一次/)
 for(const {bodies} of cases){
   assert.equal(bodies.length,2)
   assert.equal(bodies[0],bodies[1])
 }
 for(const [response,options] of [
   [failure,{retry:false}],
   [()=>Response.json({code:500,msg:'Network error',credits_consumed:1})],
   [()=>Response.json({code:500,msg:'Unknown error'})],
   [()=>Response.json({code:401,msg:'Network error'})],
   [()=>{throw Error('timeout')}]
 ]){
   const {bodies,result}=await run(response,options)
   await assert.rejects(result)
   assert.equal(bodies.length,1)
 }
})
