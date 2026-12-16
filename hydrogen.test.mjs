import {test} from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {productSchema} from './products.mjs'
import {studioService} from './studio-service.mjs'
const nativeUrl='https://api.kie.ai/gemini/v1/models/gemini-4-neon:streamGenerateContent'
const claudeUrl='https://api.kie.ai/claude/v1/messages'
const stream=(...events)=>new Response(events.map(v=>'data: '+JSON.stringify(v)+'\r\n\r\n').join('')+'data: [DONE]\n\n',{headers:{'Content-Type':'text/event-stream'}})
const fragment=(text,thought=false)=>({candidates:[{content:{parts:[{text,thought}]}}]})
test('Neon uses authorized product photos and returns only complete batches',async t=>{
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
   assert.equal(url,nativeUrl)
   assert.equal(opts.headers.Authorization,'Bearer mock')
   const body=JSON.parse(opts.body)
   assert.equal(body.contents[0].parts.length,2)
   assert.equal(body.stream,true)
   assert.equal(body.generationConfig.thinkingConfig.thinkingLevel,'low')
   assert.deepEqual(body.contents[0].parts[0].inlineData,{mimeType:'image/jpeg',data:'/9j/AA=='})
   const prompts=calls===3?['A']:['A','B']
   return stream(fragment('ignore',true),fragment('{"prompts":'),fragment(JSON.stringify(prompts)+'}'),{credits_consumed:2})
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
     assert.match(body.systemInstruction.parts[0].text,/反常识/)
     assert.deepEqual(JSON.parse(body.contents[0].parts.at(-1).text).avoid,['旧观点'])
     return stream(fragment(JSON.stringify({items})))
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
   [Response.json({error:'hidden upstream details'},{status:429}),/^Error: 描述词生成失败，请求过于频繁/],
   [Response.json({code:401}),/服务暂不可用/],
   [Response.json({choices:[{finish_reason:'length'}]}),/输出长度/],
   [new Response('bad gateway',{status:502}),/网络异常/]
 ]){
   const fail=studioService(db,async()=>response,{},'mock')
   await assert.rejects(fail('/studio/batch-prompts',{...payload,retry:false},user,async()=>{}),pattern)
 }
})
test('switch directly from native Neon to Claude on failure, stop on partial or billed responses',async t=>{
 const db=new DatabaseSync(':memory:')
 t.after(()=>db.close())
 db.exec(productSchema)
 db.prepare("INSERT INTO products(id,name,photo,edited) VALUES('p','杯',?,1)").run(JSON.stringify([{photo:'data:image/jpeg;base64,/9j/AA=='}]))
 const run=async (response,options={})=>{
   const bodies=[],urls=[]
   const service=studioService(db,async(url,req)=>{
     urls.push(url);bodies.push(req.body)
     if(bodies.length>3)throw Error('extra request')
     return response(bodies.length)
   },{},'mock')
   const result=service('/studio/batch-prompts',{product:'p',edited:1,kind:'image',refs:[0],prompts:['test'],...options},{role:'admin'},async()=>{})
   return {bodies,urls,result}
 }
 const failure=()=>Response.json({code:500,msg:'Network error, please try again later.'})
 const album={theme:'早餐',visual:'厨房',title:'Breakfast',caption:'Morning',tags:'#home',prompts:['a','b','c','d']}
 const opts={album:{structure:'反常识',roles:['封面','反转','验证','收尾']},briefs:['test']}
 for(const first of [
   failure,()=>stream({error:{code:500,message:'Internal error'}}),
   ()=>Response.json({code:500,msg:'Unknown error'}),
   ()=>Response.json({error:{message:'quota'}},{status:429}),
   ()=>Response.json({state:'failed',credits_consumed:'0.00'}),
   ()=>Response.json({error:{code:504},credits_consumed:0}),
   ()=>{throw Error('connection refused',{cause:{code:'ECONNREFUSED'}})},
   ()=>new Response('bad gateway',{status:502}),
   ()=>new Response('data: [DONE]\n\n')
 ]){
   const {urls,bodies,result}=await run(i=>i===1?first():Response.json({content:[
     {type:'thinking',thinking:'ignore'},{type:'text',text:JSON.stringify(album)}
   ],stop_reason:'end_turn'}),opts)
   assert.equal((await result).title,'Breakfast')
   assert.deepEqual(urls,[nativeUrl,claudeUrl])
   const [primary,payload]=bodies.map(b=>JSON.parse(b))
   assert.equal(payload.model,'claude-sonnet-5-5')
   assert.equal(payload.system,primary.systemInstruction.parts[0].text)
   assert.deepEqual(payload.messages[0].content[0].source,{type:'base64',media_type:'image/jpeg',data:'/9j/AA=='})
   assert.equal(payload.messages[0].content[1].text,primary.contents[0].parts[1].text)
   assert.equal(payload.max_tokens,primary.generationConfig.maxOutputTokens)
 }
 const both=await run(failure,opts)
 await assert.rejects(both.result,/已切换 Claude/)
 assert.deepEqual(both.urls,[nativeUrl,claudeUrl])
 for(const [response,options] of [
   [failure,{retry:false}],
   [()=>Response.json({status:'processing'})],
   [()=>new Response('data: '+JSON.stringify(fragment('partial'))+'\ndata: broken')],
   [()=>stream(fragment('partial'),{code:500,msg:'Internal error'})],
   [()=>Response.json({code:500,msg:'Internal error',credits_consumed:1})],
   [()=>Response.json({code:500,msg:'Internal error',usageMetadata:{candidatesTokenCount:5}})],
   [()=>Response.json({code:500,msg:'Network error',credits_consumed:1})],
   [()=>Response.json({code:500,usageMetadata:{credits_consumed:2}})],
   [()=>Response.json({code:504})],
   [()=>{throw Error('timeout')}]
 ]){
   const {bodies,result}=await run(response,options)
   await assert.rejects(result)
   assert.equal(bodies.length,1)
 }
})

test('180/90s budgets: no second charge after a connection or body timeout on any route',async t=>{
 const db=new DatabaseSync(':memory:')
 t.after(()=>db.close())
 db.exec(productSchema)
 db.prepare("INSERT INTO products(id,name,photo,edited) VALUES('p','杯',?,1)").run(JSON.stringify([{photo:'data:image/jpeg;base64,/9j/AA=='}]))
 const times=[],urls=[]
 const controllers=[]
 t.mock.method(AbortSignal,'timeout',ms=>{
   times.push(ms)
   const c=new AbortController()
   controllers.push(c)
   return c.signal
 })
 let target
 const service=studioService(db,async (url,{signal})=>{
   urls.push(url)
   const expire=()=>{
     controllers.at(-1).abort()
     signal.throwIfAborted()
   }
   if(target==='connection')expire()
   if(url===target)return {ok:true,json:expire,text:expire}
   return Response.json({code:500,msg:'Internal error'})
 },{},'mock')
 const routes=[nativeUrl,claudeUrl]
 for(target of ['connection',...routes]){
   times.length=urls.length=0
   const count=Math.max(1,routes.indexOf(target)+1)
   await assert.rejects(service('/studio/batch-prompts',{product:'p',edited:1,kind:'image',refs:[0],prompts:['test']},{role:'admin'},async()=>{}),/超时，未自动补发/)
   assert.deepEqual(urls,routes.slice(0,count))
   assert.deepEqual(times,[180000,90000].slice(0,count))
 }
})

test('import a fenced album without calling Kie, keeping quoted copy and removing duplicated tags',async()=>{
 const service=studioService({},()=>assert.fail('no upstream calls'),{})
 const raw={theme:'早餐',visual:'同一厨房',title:'Breakfast',caption:'Morning #home',tags:'#home',
   prompts:['第一行"If you are 50+"，第二行"Hello"。','显示"Juice"和"Milk"。','按钮"Juice""Milk"。','字幕"Enjoy." / "Hello."。']}
 const importText='```json\n'+JSON.stringify(raw).replaceAll('\\"','"')+'\n```'
 const run=(n,role='admin')=>service('/studio/batch-prompts',{importText,kind:'image',album:{roles:Array(n).fill('role')}},{role,policy:{features:[]}},async()=>{})
 const out=await run(4)
 assert.equal(out.caption,'Morning')
 const partial={...raw,title:'',caption:'',tags:['#home'],headlines:['A gift','Simple','Daily','Save it']}
 const recovered=await service('/studio/batch-prompts',{importText:JSON.stringify(partial),kind:'image',album:{roles:Array(4).fill('role')}},{role:'admin'},async()=>{})
 assert.deepEqual([recovered.title,recovered.caption,recovered.tags],['A gift','Simple Daily Save it','#home'])
 assert.deepEqual(out.prompts.map(v=>v.split('\n').at(-1)),raw.prompts)
 await assert.rejects(run(3),/不完整/)
 await assert.rejects(run(4,'user'),{status:403})
})

test('saved topics are scoped, validated and counted only after successful full album planning',async t=>{
 const {topicSchema}=await import('./album-topics.mjs')
 const db=new DatabaseSync(':memory:')
 t.after(()=>db.close())
 db.exec(productSchema)
 db.exec(topicSchema)
 db.exec("INSERT INTO products(id,name,photo,edited) VALUES('p','cup','data:image/jpeg;base64,/9j/AA==',1),('other','other','data:image/jpeg;base64,/9j/AA==',1)")
 const user={id:'me',role:'user',policy:{features:['image']}}
 const topic={name:'Horchata',body:'米'.repeat(1500)}
 const requests=[]
 const shots=[false,true].map(useRef=>({role:useRef?'展示成品':'传统步骤',subject:'米',shot:'俯拍',action:'倒入',scale:useRef?'自然入镜':'不出镜',useRef}))
 let bad=false
 const run=studioService(db,async(url,opts)=>{
   const body=JSON.parse(opts.body)
   requests.push(JSON.parse(body.contents[0].parts[1].text))
   return stream(fragment(JSON.stringify(bad?{}:{shots,theme:'theme',visual:'scene',prompts:['one','two'],headline:'caption',prompt:'scene',englishPrompt:'scene'})))
 },{},'mock')
 const library=(options={},s=user)=>run('/studio/batch-topics',{product:'p',action:'list',...options},s,()=>{})
 const list=async()=> (await library()).items
 const other={...user,id:'other'}
 const album={roles:['first','last'],structure:'story',topic}
 const generate=extra=>run('/studio/batch-prompts',{kind:'image',product:'p',refs:[0],edited:1,album:{...album,...extra},prompts:['draft'],briefs:['brief']},user,async()=>{})
 await library({action:'save',items:[topic,topic,{name:'Atole',body:'unrelated'}]})
 assert.equal((await list()).length,2)
 assert.equal((await library({},other)).items.length,0)
 assert.equal((await library({product:'other'})).items.length,0)
 await assert.rejects(library({}, {...user,policy:{features:['movie']}}),{status:403})
 await assert.rejects(generate({topic:{...topic,body:topic.body+'x'}}))
 assert.equal(requests.length,0)
 bad=true
 await assert.rejects(generate())
 bad=false
 await generate({rewriteIndex:0})
 assert.ok((await list()).every(x=>x.uses===0))
 const dynamic={structure:'遵循原选题'}
 const frames=['原料 · 俯拍 · 不出镜','试饮 · 中景 · 商品出镜']
 await assert.rejects(generate({...dynamic,frames:frames.slice(1)}),/逐图分镜/)
 await generate({...dynamic,frames})
 assert.deepEqual(requests.at(-1).frames,frames)
 assert.ok((await list()).every(x=>x.uses===0))
 await assert.rejects(generate({...dynamic,topic:undefined}))
 shots[0].useRef=true
 await assert.rejects(generate(dynamic),/出镜设置/)
 shots[0].useRef=false
 const plan=await generate(dynamic)
 assert.deepEqual(plan.roles,['传统步骤','展示成品'])
 assert.deepEqual(plan.shots,shots)
 await generate()
 assert.deepEqual(requests.at(-1).topic,topic)
 assert.ok(!JSON.stringify(requests).includes('unrelated'))
 const item=(await list()).find(x=>x.name===topic.name)
 assert.equal(item.uses,2)
 await assert.rejects(library({action:'delete',id:item.id},other))
 await library({action:'delete',id:item.id})
 assert.equal((await list()).length,1)
 await generate()
 assert.equal((await list()).find(x=>x.name===topic.name).uses,1)
})
