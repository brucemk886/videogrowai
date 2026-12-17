import test from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {stationSchema,station,enqueueImage} from './canvas-queue.mjs'
import {batchSchema,drain,batches} from './batch.mjs'
import {productSchema} from './products.mjs'
function fixture(t){
 const db=new DatabaseSync(':memory:')
 t.after(()=>db.close())
 for(const sql of [stationSchema,productSchema,...batchSchema])db.exec(sql)
 db.exec(`CREATE TABLE users(id TEXT,role TEXT,enabled INT,reset INT);
 CREATE TABLE permissions(owner TEXT,settings TEXT);
 CREATE TABLE studio_profiles(owner TEXT,accountId TEXT,version TEXT,web INT,mode TEXT,enabled INT,name TEXT);
 CREATE TABLE studio_jobs(id TEXT PRIMARY KEY,owner TEXT,kind TEXT,version TEXT,remote TEXT,prompt TEXT,created INT,status TEXT,urls TEXT,vids TEXT);
 INSERT INTO users VALUES('admin','admin',1,0),('u','user',1,0),('v','user',1,0);
 INSERT INTO studio_profiles VALUES('admin','a','first',1,'agent',0,'A'),('admin','b','second',1,'seedance',1,'B');`)
 const user={id:'u',role:'user',policy:{features:['image'],studioIds:['first','second']}}
 db.prepare('INSERT INTO permissions VALUES(?,?)').run('u',JSON.stringify(user.policy))
 const admin={id:'admin',role:'admin'}
 const balances={a:2,b:9}
 const call=(accountId,op,d={},s=admin)=>station(db,'/studio/canvas-'+op,{...d,accountId},s,async()=>{},async()=>balances[accountId])
 return {db,user,balances,call}
}
test('shared queue prefers primary, switches at zero, preserves ownership and never uses regular image API',async t=>{
 const {db,user,balances,call}=fixture(t)
 const item=await enqueueImage(db,{prompt:'photo'},user)
 let charged=0
 await drain(db,()=>charged++)
 assert.equal(charged,0)
 await assert.rejects(call('a','poll',{},user))
 const a=await call('a','poll')
 assert.equal(a.id,item.id)
 assert.ok((await call('b','poll')).waiting)
 balances.a=0
 assert.equal((await call('a','start',a)).started,false)
 const b=await call('b','poll')
 assert.equal(b.id,item.id)
 assert.ok((await call('b','start',b)).started)
 await assert.rejects(call('b','start',b))
 await assert.rejects(call('a','finish',a))
 const url='https://image.tiktokcdn.com/test.jpeg'
 await call('b','finish',{...b,url})
 await call('b','finish',{...b,url})
 const results=db.prepare('SELECT * FROM studio_jobs').all()
 assert.equal(results.length,1)
 assert.equal(results[0].owner,'u')
 assert.equal(results[0].version,'second')
 assert.deepEqual(JSON.parse(results[0].urls),[url])
 const data=await batches(db,'/studio/batch-list',{},user)
 assert.equal(data.rows[0].state,'completed')
 assert.equal(data.rows[0].plan.claim,undefined)
})
test('product references survive handoff, revoked permissions block dispatch',async t=>{
 const {db,user,call}=fixture(t)
 const photo='data:image/jpeg;base64,/9j/AA=='
 db.prepare("INSERT INTO products(id,edited,name,photo) VALUES('p',1,'test',?)").run(JSON.stringify([{photo},{photo:'other'}]))
 await enqueueImage(db,{prompt:'photo',productRefs:[{id:'p',edited:1}]},user)
 const a=await call('a','poll')
 assert.deepEqual(a.files,[photo])
 db.exec("DELETE FROM permissions")
 assert.equal((await call('a','start',a)).started,false)
 assert.ok((await call('b','poll')).waiting)
})
test('multiple tabs claim once and unknown submissions stay blocked',async t=>{
 const {db,user,call}=fixture(t)
 await enqueueImage(db,{prompt:'photo'},user)
 const claims=await Promise.all([call('a','poll'),call('a','poll')])
 assert.equal(claims.filter(c=>c.id).length,1)
 const job=claims.find(c=>c.id)
 await call('a','start',job)
 await call('a','abort',job)
 assert.ok((await call('b','poll')).waiting)
 assert.equal(db.prepare('SELECT state FROM creative_queue').get().state,'uncertain')
})

import {studioService} from './studio-service.mjs'
test('production create and batch use the product main image, then appear in separate scoped results',async t=>{
 const {db,user,call}=fixture(t)
 db.exec("ALTER TABLE users ADD COLUMN name TEXT; ALTER TABLE studio_profiles ADD COLUMN ttoId TEXT; CREATE TABLE jobs(entry TEXT)")
 const photo='data:image/jpeg;base64,/9j/AA=='
 db.prepare("INSERT INTO products(id,edited,name,photo,thumb) VALUES('p',1,'test',?,'thumb')").run(JSON.stringify([{photo},{photo:'other'}]))
 const handle=studioService(db,()=>assert.fail('unexpected external request'),{})
 const run=(path,data={},s=user)=>handle('/studio/'+path,{kind:'image',...data},s,async()=>{})
 const one=await run('create',{prompt:'test',productRefs:[{id:'p',edited:1}]})
 assert.ok(one.queued)
 const batch=crypto.randomUUID()
 await run('batch-add',{product:'p',edited:1,batch,refs:[0],rows:[{topic:'a',format:'b',style:'c',people:'d',scene:'e',key:'k',prompt:'batch'}]})
 const waiting=await run('results')
 assert.ok(waiting.canvasPending)
 assert.equal(waiting.total,2)
 const queued=await run('results',{source:'single'})
 assert.equal(queued.total,1)
 assert.equal(queued.jobs[0].id,one.id)
 assert.equal(queued.jobs[0].prompt,'test')
 assert.equal(queued.jobs[0].status,'canvas:queued')
 assert.equal((await run('results',{batch})).total,1)
 assert.equal((await run('results',{publication:'published'})).total,0)
 assert.equal((await run('results',{}, {...user,id:'v'})).total,0)
 for(let i=0;i<2;i++){
   const job=await call('a','poll')
   assert.deepEqual(job.files,[photo])
   assert.ok((await call('a','start',job)).started)
   await call('a','finish',{...job,url:'https://image.tiktokcdn.com/'+i+'.jpg'})
 }
 const single=await run('results',{source:'single'})
 assert.equal(single.canvasPending,false)
 assert.equal(single.total,1)
 assert.equal(single.jobs[0].status,'completed')
 assert.equal(single.jobs[0].id,one.id)
 assert.equal(single.jobs[0].batch,undefined)
 assert.equal((await run('results',{source:'queue'})).jobs[0].batch,batch)
 assert.equal((await run('results',{}, {...user,id:'v'})).total,0)
})
import {runSchema} from './canvas-direct.mjs'
import {dispatchImages,collectImages,recheckImage} from './cloud/canvas.mjs'
test('uncertain image retry uses submission time, checks original result and requeues only once',async t=>{
 const {db,user}=fixture(t)
 db.exec(runSchema+';ALTER TABLE studio_profiles ADD COLUMN profile TEXT')
 const {id}=await enqueueImage(db,{prompt:'cup'},user)
 db.prepare("UPDATE creative_queue SET state='uncertain',created=0,touched=0 WHERE id=?").run(id)
 db.prepare("INSERT INTO canvas_runs(id,version,project,node,created) VALUES(?,'first','project','node',?)").run(id,Date.now())
 let calls=0
 const check=(key,owner)=>recheckImage(db,{},key,owner,{connect:()=>({api:{}}),output:async()=>{
   calls++
   if(calls===1)throw Error('timeout')
   return {status:'processing',urls:[]}
 }})
 const retry=(s=user)=>batches(db,'/studio/batch-action',{action:'retry',id},s,check)
 const list=async()=> (await batches(db,'/studio/batch-list',{},user,check)).rows[0]
 assert.ok((await list()).retryIn>290000)
 await assert.rejects(retry(),/5 分钟/)
 db.prepare('UPDATE canvas_runs SET created=?').run(Date.now()-300000)
 db.prepare('UPDATE creative_queue SET touched=?').run(Date.now())
 assert.equal((await list()).retryIn,0)
 await assert.rejects(retry({...user,id:'v'}),/任务已变化/)
 assert.equal(calls,0)
 await assert.rejects(retry(),/未重新提交/)
 assert.equal((await list()).state,'uncertain')
 const attempts=await Promise.allSettled([retry(),retry()])
 assert.equal(attempts.filter(r=>r.status==='fulfilled').length,1)
 const row=await list()
 assert.notEqual(row.id,id)
 assert.equal(row.state,'queued')
 assert.equal(row.plan.prompt,'cup')
})
test('late TikTok image is restored instead of resubmitting',async t=>{
 const {db,user}=fixture(t)
 db.exec(runSchema+';ALTER TABLE studio_profiles ADD COLUMN profile TEXT')
 const {id}=await enqueueImage(db,{prompt:'cup'},user)
 db.prepare("UPDATE creative_queue SET state='uncertain' WHERE id=?").run(id)
 db.prepare("INSERT INTO canvas_runs(id,version,project,node,created) VALUES(?,'first','project','node',0)").run(id)
 const check=(key,owner)=>recheckImage(db,{},key,owner,{connect:()=>({api:{}}),output:async()=>({urls:['https://image.tiktokcdn.com/cup.jpg']})})
 const result=await batches(db,'/studio/batch-action',{action:'retry',id},user,check)
 assert.equal(result.recovered,true)
 assert.equal(db.prepare('SELECT state FROM creative_queue WHERE id=?').get(id).state,'completed')
 assert.equal(db.prepare('SELECT count(*) n FROM studio_jobs WHERE id=?').get(id).n,1)
})
test('cloud queue only submits once, switches at zero and stores result for submitter',async t=>{
 const {db,user}=fixture(t)
 db.exec(runSchema+';ALTER TABLE studio_profiles ADD COLUMN profile TEXT')
 const single=await enqueueImage(db,{prompt:'cup'},user)
 let submitted=0
 const options={
   connect:row=>({credits:async()=>row.version==='first'?0:1,api:{post:async(path,data)=>{
     assert.match(path,/SubmitExecution$/)
     assert.equal(data.clientRequestID,single.id)
     submitted++
     return {accepted:true,executionRunID:'run'}
   }}}),
   prepare:async(api,task,record)=>{
     const node={...task,projectID:'project',nodeID:'node',model:'gemini',count:1,ratio:'9:16'}
     await record(node)
     return node
   },
   output:async()=>({urls:['https://image.tiktokcdn.com/output.jpg']})
 }
 await Promise.all([dispatchImages(db,{},options),dispatchImages(db,{},options)])
 assert.equal(submitted,1)
 assert.equal(db.prepare('SELECT version FROM canvas_runs').get().version,'second')
 db.prepare('UPDATE creative_queue SET touched=0 WHERE id=?').run(single.id)
 let polls=0
 const poll=visible=>collectImages(db,{},{...options,visible,output:async()=>{polls++;return options.output()}})
 await poll(['unrelated'])
 assert.equal(polls,0)
 await Promise.all([poll([single.id]),poll([single.id])])
 assert.equal(polls,1)
 assert.equal(submitted,1)
 assert.equal(db.prepare('SELECT state FROM creative_queue WHERE id=?').get(single.id).state,'completed')
 await collectImages(db,{},options)
 const results=db.prepare('SELECT * FROM studio_jobs').all()
 assert.equal(results.length,1)
 assert.equal(results[0].owner,'u')
 assert.equal(results[0].id,single.id)
})


function concurrentQueue(t){
 const f=fixture(t),{db,user}=f
 db.exec(runSchema+";ALTER TABLE studio_profiles ADD COLUMN profile TEXT;INSERT INTO studio_profiles VALUES('admin','c','third',1,'seedance',1,'C',NULL)")
 user.policy.studioIds.push('third')
 db.prepare('UPDATE permissions SET settings=?').run(JSON.stringify(user.policy))
 const sent=new Set(),ready=new Set(),credits={first:50,second:50,third:50}
 const opts={
   connect:row=>({credits:async()=>credits[row.version],api:{post:async(path,{clientRequestID:id})=>{
     if(sent.has(id))throw Error('duplicate')
     sent.add(id)
     return {accepted:true,executionRunID:'run-'+id}
   }}}),
   prepare:async(api,task,record)=>{
     const node={...task,projectID:'p-'+task.id,nodeID:'n-'+task.id,model:'gemini',count:1,ratio:'9:16'}
     await record(node)
     return node
   },
   output:async(api,{nodeID})=>({urls:ready.has(nodeID)?['https://image.tiktokcdn.com/'+nodeID]:[]})
 }
 const fill=()=>dispatchImages(db,{},opts)
 const counts=()=>db.prepare("SELECT r.version,count(*) n FROM creative_queue q JOIN canvas_runs r ON q.id=r.id WHERE q.state='sending' GROUP BY r.version ORDER BY r.version").all().map(r=>r.n)
 return {...f,opts,credits,sent,ready,counts,fill}
}
test('20 tasks across 3 accounts reserve 12 in parallel and refill only completed slots',async t=>{
 const {db,user,opts,ready,counts,fill,sent}=concurrentQueue(t)
 for(let i=0;i<20;i++)await enqueueImage(db,{prompt:'example '+i},user)
 let active=0,peak=0
 const prepare=opts.prepare
 opts.prepare=async(...args)=>{
   peak=Math.max(peak,++active)
   await new Promise(r=>setImmediate(r))
   active--
   return prepare(...args)
 }
 await Promise.all([fill(),fill(),fill()])
 assert.equal(peak,12)
 assert.equal(sent.size,12)
 assert.deepEqual(counts(),[4,4,4])
 ready.add(db.prepare("SELECT node FROM canvas_runs WHERE version='first' LIMIT 1").get().node)
 await collectImages(db,{},opts)
 assert.deepEqual(counts(),[3,4,4])
 await fill()
 assert.equal(sent.size,13)
 assert.deepEqual(counts(),[4,4,4])
 assert.equal(db.prepare("SELECT count(*) n FROM creative_queue WHERE state='queued'").get().n,7)
})
test('shared account capacity includes other users and respects remaining balance',async t=>{
 const {db,user,credits,counts,fill,sent}=concurrentQueue(t)
 const one={features:['image'],studioIds:['first']}
 db.prepare('UPDATE permissions SET settings=?').run(JSON.stringify(one))
 db.prepare("INSERT INTO permissions VALUES('v',?)").run(JSON.stringify(one))
 for(const id of ['v','u','v','u','v','u'])await enqueueImage(db,{prompt:id},{...user,id,policy:one})
 credits.first=2
 await Promise.all([fill(),fill()])
 assert.equal(sent.size,2)
 assert.deepEqual(counts(),[2])
 credits.first=5
 await fill()
 assert.deepEqual(counts(),[4])
 assert.equal(db.prepare("SELECT count(*) n FROM creative_queue WHERE state='queued'").get().n,2)
})

test('one planning call creates four ordered image jobs only after confirmation, paginated as one album',async t=>{
 const {db,user}=fixture(t)
 db.exec("ALTER TABLE users ADD COLUMN name TEXT; ALTER TABLE studio_profiles ADD COLUMN ttoId TEXT; CREATE TABLE jobs(entry TEXT)")
 db.prepare("INSERT INTO products(id,edited,name,photo,thumb) VALUES('p',1,'test',?,'thumb')").run(JSON.stringify([{photo:'data:image/jpeg;base64,/9j/AA=='}]))
 const roles=['封面','反转','验证','收尾']
 const album={englishPrompts:['One','Two','Three','Four'],theme:'早餐',visual:'白色厨房',title:'Breakfast',caption:'Morning',tags:'#home',prompts:['one','two','three','four']}
 let calls=0
 const handle=studioService(db,async(url,options)=>{
   calls++
   const content=JSON.parse(options.body).contents[0].parts
   assert.deepEqual(JSON.parse(content[1].text).roles,roles)
   const chunk={candidates:[{content:{parts:[{text:JSON.stringify(album)}]},finishReason:'STOP'}]}
   return new Response('data: '+JSON.stringify(chunk)+'\n\ndata: [DONE]\n\n')
 },{},'mock')
 const run=(path,data={},s=user)=>handle('/studio/'+path,{kind:'image',...data},s,async()=>{})
 const input={product:'p',edited:1,refs:[0]}
 const out=await run('batch-prompts',{...input,album:{structure:'反常识型',roles},prompts:['test'],briefs:['test']})
 assert.equal(calls,1)
 assert.equal(out.prompts.length,4)
 assert.deepEqual(out.englishPrompts,album.englishPrompts)
 assert.equal((await run('results')).total,0)
 const batch=crypto.randomUUID()
 const row={topic:'a',format:'b',style:'c',people:'d',scene:'e',key:'k',album:{...out,roles,useRefs:[false,true,true,false],promo:'USD 80',until:'2032-12-31'}}
 const payload={...input,batch,rows:[row]}
 await assert.rejects(run('batch-add',{...payload,rows:[{...row,album:{...row.album,useRefs:[false]}}]}))
 await run('batch-add',payload)
 assert.deepEqual(db.prepare("SELECT plan FROM creative_queue WHERE batch=? ORDER BY rowid").all(batch).map(x=>JSON.parse(x.plan).refs),[[],[0],[0],[]])
 await run('batch-add',payload)
 assert.equal(calls,1)
 db.prepare('UPDATE products SET sku=?,marketing=? WHERE id=?').run('123',JSON.stringify({titles:['A','B']}),'p')
 const first=await run('results',{layout:'album'})
 assert.deepEqual(first.jobs[0].binding,{id:'p',sku:'123',name:'test',titles:['A','B']})
 assert.equal(first.total,1)
 assert.equal(first.jobs.length,4)
 for(const {album:a} of first.jobs)assert.deepEqual([a.title,a.caption,a.tags,a.promo,a.until],['Breakfast','Morning','#home','USD 80','2032-12-31'])
 assert.deepEqual(first.jobs.map(j=>j.prompt),out.prompts)
 assert.equal((await run('results',{layout:'single'})).total,0)
 assert.equal((await run('results',{}, {...user,id:'v'})).total,0)
 for(const j of first.jobs.slice().reverse()){
   db.prepare("INSERT INTO studio_jobs VALUES(?,'u','image','first','',?,?,'completed','[\"https://example.test/1\"]','[]')").run(j.id,j.prompt,j.created)
 }
 await run('batch-add',{...payload,batch:crypto.randomUUID(),rows:Array(12).fill(row)})
 const pages=await Promise.all([1,2].map(page=>run('results',{page})))
 assert.deepEqual(pages.map(p=>p.jobs.length),[48,4])
 const results=await run('results',{batch})
 assert.deepEqual(results.jobs.map(j=>j.album.role),roles)
 assert.ok(results.jobs.every(j=>j.album.title===album.title&&j.status==='completed'))
 assert.equal(new Set(results.jobs.map(j=>j.album.id)).size,1)
 album.prompts.pop()
 await assert.rejects(run('batch-prompts',{...input,album:{structure:'反常识型',roles},prompts:['test']}),/图集返回/)
 assert.equal(calls,2)
})

test('single album rewrite requests one frame and rejects invalid or incomplete responses',async t=>{
 const {db,user}=fixture(t)
 db.prepare("INSERT INTO products(id,edited,name,photo,thumb) VALUES('p',1,'test',?,'thumb')").run('data:image/jpeg;base64,/9j/AA==')
 const data={kind:'image',product:'p',edited:1,refs:[0],prompts:['商品信息'],briefs:['第二张原稿'],album:{structure:'原生场景展示',roles:['结果吸引','痛点共鸣','操作证明','价值促单'],rewriteIndex:1}}
 const result={headline:'Empty again?',prompt:'俯拍空纸盒',englishPrompt:'Overhead view of an empty carton'}
 let calls=0
 const handle=studioService(db,async(url,options)=>{
   calls++
   const body=JSON.parse(options.body)
   assert.match(body.systemInstruction.parts[0].text,/仅改写第 2 张/)
   return Response.json({candidates:[{content:{parts:[{text:JSON.stringify(result)}]},finishReason:'STOP'}]})
 },{},'mock')
 const run=()=>handle('/studio/batch-prompts',data,user,async()=>{})
 assert.deepEqual(await run(),result)
 result.headline=''
 await assert.rejects(run(),/单张返回不完整/)
 data.album.rewriteIndex=4
 await assert.rejects(run(),/单张/)
 assert.equal(calls,2)
})

test('album material keeps the main image first, includes details, and fails on missing references',async t=>{
 const {db}=fixture(t)
 const {material}=await import('./cloud/canvas.mjs')
 const {createHash}=await import('node:crypto')
 const hash=value=>createHash('sha256').update(value).digest('hex')
 const photos=[0,1,2,3].map(i=>({photo:'photo'+i}))
 db.prepare("INSERT INTO products(id,edited,name,photo) VALUES('p',1,'test',?)").run(JSON.stringify(photos))
 db.exec('CREATE TABLE IF NOT EXISTS studio_upload_cache(cacheKey TEXT PRIMARY KEY,payload TEXT,expires INTEGER)')
 const urls=photos.map((p,i)=>{
   const url='https://image.tiktokcdn.com/view'+i
   db.prepare('INSERT INTO studio_upload_cache(cacheKey,payload,expires) VALUES(?,?,?)').run('img2:'+hash(JSON.stringify(['v','profile']))+':'+hash(p.photo),JSON.stringify({url}),Date.now()+60000)
   return url
 })
 const read=refs=>material(db,{owner:'u',product:'p'},{refs,edited:1},{version:'v',profile:'profile'},{},{unprotect:v=>v})
 assert.deepEqual(await read([0,1,2,3]),urls)
 assert.deepEqual(await read([]),[])
 await assert.rejects(read([0,4]),/参考图/)
})
test('sync translates only changed scenes and refuses untranslated text',async t=>{
 const {db,user}=fixture(t)
 db.prepare("INSERT INTO products(id,edited,name,photo) VALUES('p',1,'test',?)").run('data:image/jpeg;base64,/9j/AA==')
 const translate=['厨房里的早餐']
 const data={kind:'image',product:'p',edited:1,refs:[0],prompts:['Translate scenes'],album:{structure:'日常',roles:['开场','结尾'],translate}}
 const result={englishPrompts:['Breakfast in a home kitchen']}
 const handle=studioService(db,async(url,options)=>{
   assert.deepEqual(JSON.parse(JSON.parse(options.body).contents[0].parts[1].text),{scenes:translate})
   return Response.json({candidates:[{content:{parts:[{text:JSON.stringify(result)}]},finishReason:'STOP'}]})
 },{},'mock')
 const run=()=>handle('/studio/batch-prompts',data,user,async()=>{})
 assert.deepEqual(await run(),result)
 result.englishPrompts=['Breakfast 早餐']
 await assert.rejects(run(),/英文画面/)
})
test('one image form submission queues the selected number of independent images atomically',async t=>{
 const {db,user}=fixture(t)
 const data={prompt:'same prompt',images:['https://cdn.tiktokcdn.com/reference.jpg']}
 for(const imageCount of [0,-1,1.5,5,'2',null])await assert.rejects(enqueueImage(db,{...data,imageCount},user),/生成数量/)
 assert.equal(db.prepare('SELECT count(*) n FROM creative_queue').get().n,0)
 for(const imageCount of [undefined,1,2,3,4]){
   const {id}=await enqueueImage(db,{...data,imageCount},user)
   const tasks=db.prepare('SELECT * FROM creative_queue WHERE batch=?').all(id)
   assert.equal(tasks.length,imageCount??1)
   assert.equal(new Set(tasks.map(t=>t.id)).size,tasks.length)
   assert.ok(tasks.some(row=>row.id===id))
   for(const row of tasks){
     const plan=JSON.parse(row.plan)
     assert.equal(row.owner,user.id)
     assert.equal(row.state,'queued')
     assert.equal(plan.prompt,data.prompt)
     assert.deepEqual(plan.images,data.images)
     assert.equal(plan.single,true)
   }
 }
})

test('cloud images prefer account 1 before account 2 regardless of insertion order',async t=>{
 const {db,user,opts}=concurrentQueue(t)
 db.exec("UPDATE studio_profiles SET mode='seedance',enabled=1,name=CASE version WHEN 'first' THEN '2-8000' WHEN 'second' THEN '1' ELSE '3' END")
 await enqueueImage(db,{prompt:'test'},user)
 const work=await dispatchImages(db,{},{...opts,launch:r=>r.version})
 assert.deepEqual(work,['second'])
})
