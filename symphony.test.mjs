import test from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {symphony as service} from './symphony.mjs'
// Isolated coverage of the legacy upstream adapter, disabled in production.
const symphony=(db,request)=>service(db,request,false)

test('network errors and anonymous HTTP 200 do not save a profile',async t=>{
 const db=new DatabaseSync(':memory:')
 t.after(()=>db.close())
 let offline=true
 const run=symphony(db,async()=>{
   if(offline)throw new TypeError('fetch failed',{cause:{code:'ECONNRESET'}})
   return Response.json({BaseResp:{StatusCode:38002001},userInfo:{tt4bUID:'0'}})
 })
 const call=p=>run('/studio/'+p,{kind:'image',profile:{cookieString:'mock=test'}},{id:'test',role:'admin'},()=>{})
 await assert.rejects(call('connect'),/ECONNRESET/)
 offline=false
 await assert.rejects(call('connect'),/38002001/)
 assert.equal((await call('list')).accounts.length,0)
})

test('Symphony scoped image and video jobs',{skip:process.platform!=='win32'},async t=>{
 const db=new DatabaseSync(':memory:')
 t.after(()=>db.close())
 const calls=[]
 const run=symphony(db,async(url,options)=>{
   assert.equal(url.origin,'https://ads.tiktok.com')
   assert.equal(options.redirect,'error')
   if(url.pathname.endsWith('gen_i2i_image')){
     const body=JSON.parse(options.body)
     assert.equal(body.model,'gemini')
     assert.equal(body.img_num,1)
     assert.equal(JSON.parse(body.settings).img_num,1)
     assert.equal(JSON.parse(body.settings).aiModel,'gemini')
   }
   calls.push(url.pathname)
   if(url.pathname.endsWith('ClientGetUserInfo'))return Response.json({code:0,data:{userId:'test'}})
   if(url.pathname.endsWith('/check'))return Response.json({code:0,data:{status:2,draft_infos:[{vid:'testVid',videoUrl:'https://example.org/result.mp4'}]}})
   if(url.pathname.endsWith('gen_i2i_image'))return Response.json({code:0,data:{images:['https://example.org/image.png']}})
   return Response.json({code:0,data:{taskId:'video123'}})
 })
 const admin={id:'1',role:'admin'}
 const user={id:'2',role:'user',policy:{features:['image']}}
 const invoke=(p,d={},s=admin)=>run('/studio/'+p,{kind:'image',...d},s,()=>{})
 await assert.rejects(invoke('list',{kind:'movie'},user))
 await invoke('connect',{profile:{deviceId:'123456',cookieString:'mock=fake-test-only'}})
 assert.equal((await invoke('list',{},user)).connected,false)
 await invoke('create',{prompt:'test'})
 const images=await invoke('list')
 assert.deepEqual(images.jobs[0].urls,['https://example.org/image.png'])
 assert.ok(!JSON.stringify(images).includes('fake-test-only'))
 const pilot={prompt:'product',images:images.jobs[0].urls}
 const before=calls.length
 await assert.rejects(invoke('create',pilot,user))
 assert.equal(calls.length,before)
 await invoke('create',pilot)
 assert.equal(calls.length,before+1)
 const movie={kind:'movie',prompt:'test',duration:5}
 const {id}=await invoke('create',movie)
 assert.match(calls.at(-1),/t2v/)
 await invoke('create',{...movie,images:images.jobs[0].urls})
 assert.match(calls.at(-1),/i2v/)
 await assert.rejects(invoke('query',{id,kind:'movie'},user))
 const result=await invoke('query',{id,kind:'movie'})
 assert.equal(result.status,'completed')
 assert.deepEqual(result.vids,['testVid'])
 assert.deepEqual(result.urls,['https://example.org/result.mp4'])
 await invoke('remove')
 assert.equal((await invoke('list')).connected,false)
})

test('multiple profiles, legacy upload, library, R2V and task ownership',{skip:process.platform!=='win32'},async t=>{
 const db=new DatabaseSync(':memory:')
 t.after(()=>db.close())
 const read=[]
 const run=symphony(db,async(url,options)=>{
   if(url.hostname==='storage.example.org'){
     assert.equal(options.headers.Cookie,undefined)
     assert.ok(Buffer.isBuffer(options.body))
     return new Response('')
   }
   assert.equal(url.origin,'https://ads.tiktok.com')
   read.push({path:url.pathname,account:options.headers.Cookie})
   if(url.pathname.endsWith('ClientGetUserInfo'))return Response.json({data:{userId:'test'},code:0})
   if(url.pathname.endsWith('upload/token'))return Response.json({data:{AccessKeyId:'mock',SecretAccessKey:'mock',SessionToken:'mock'}})
   if(url.searchParams.get('Action')==='ApplyImageUpload')return Response.json({Result:{UploadAddress:{StoreInfos:[{Auth:'mock',StoreUri:'sample/img'}],SessionKey:'session',UploadHosts:['storage.example.org']}}})
   if(url.searchParams.get('Action')==='CommitImageUpload')return Response.json({Result:{Results:[{Uri:'sample/img',UriStatus:2000}]}})
   if(url.pathname.endsWith('library')||url.pathname.endsWith('populated'))return Response.json({data:{assets:[...(options.body?[{previewUrl:'https://example.org/old.png'}]:[]),{fileName:options.body?JSON.parse(options.body).assets[0].fileName:undefined,assetId:'asset',assetType:'image',previewUrl:'https://example.org/input.png'}]}})
   if(url.pathname.endsWith('history/tasks'))return Response.json({data:{draft_infos:[{id:'1',draftType:2,previewLink:'https://example.org/output.png'}]}})
   if(url.pathname.endsWith('gen_r2v_video')){
     assert.equal(JSON.parse(options.body).mentions.length,2)
     return Response.json({data:{task_id:'example'}})
   }
   if(url.pathname.endsWith('/check'))return Response.json({code:0,data:{status:2,videoUrl:'https://example.org/result.mp4'}})
   throw Error('unexpected endpoint')
 })
 const user={id:'staff',role:'admin'}
 const invoke=(p,d={})=>run('/studio/'+p,{kind:'movie',...d},user,()=>{})
 await invoke('connect',{profile:{id:'one',name:'A',cookie:'mock=one'}})
 await invoke('connect',{profile:{id:'two',cookies:{mock:'two'},generationMode:'agent'}})
 await assert.rejects(invoke('connect',{profile:{id:'one',cookie:'mock=other'}}))
 const state=await invoke('list')
 assert.equal(state.accounts.length,2)
 assert.ok(!JSON.stringify(state).includes('mock='))
 const file='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII='
 const pic=await invoke('upload',{accountId:'one',file})
 assert.equal(pic.url,'https://example.org/input.png')
 const bytes=new Uint8Array(Buffer.from(file.split(',')[1],'base64'))
 const binary=await invoke('upload',{accountId:'one',bytes,mime:'image/png'})
 assert.equal(binary.url,pic.url)
 await assert.rejects(invoke('upload',{accountId:'one',bytes,mime:'image/jpeg'}),/格式/)
 assert.equal((await invoke('library',{accountId:'one',source:'uploads'})).items.length,1)
 assert.equal((await invoke('library',{accountId:'one',source:'generations'})).items.length,1)
 const data={prompt:'test',type:'R2V',duration:4,videos:['vid1'],images:[pic.url]}
 await assert.rejects(invoke('create',{...data,accountId:'two'}))
 const {id}=await invoke('create',{...data,accountId:'one'})
 await invoke('query',{id,accountId:'two'})
 assert.equal(read.at(-1).account,'mock=one')
 await invoke('configure',{accountId:'one',name:'renamed',mode:'seedance',enabled:false})
 await assert.rejects(invoke('create',{...data,accountId:'one'}))
 await invoke('remove',{accountId:'two'})
 assert.equal((await invoke('list')).accounts[0].name,'renamed')
})
test('legacy profile migration preserves task and owner',t=>{
 const db=new DatabaseSync(':memory:')
 t.after(()=>db.close())
 db.exec("CREATE TABLE studio_accounts(owner TEXT PRIMARY KEY,profile BLOB,version TEXT);INSERT INTO studio_accounts VALUES('user',X'01','original')")
 db.exec('CREATE TABLE studio_jobs(id TEXT PRIMARY KEY,owner TEXT,kind TEXT,version TEXT,remote TEXT,prompt TEXT,created INTEGER,status TEXT,urls TEXT)')
 db.prepare('INSERT INTO studio_jobs VALUES(?,?,?,?,?,?,?,?,?)').run('job','user','image','original','remote','test',1,'processing','[]')
 const run=symphony(db,fetch)
 const state=run('/studio/list',{kind:'image'},{id:'user',role:'admin'},()=>{})
 return state.then(r=>{
   assert.equal(r.accounts[0].accountId,'default')
   assert.equal(r.jobs[0].active,true)
   assert.deepEqual(r.jobs[0].vids,[])
   assert.equal(db.prepare('SELECT COUNT(*) AS n FROM studio_accounts').get().n,0)
 })
})

test('official API uses TTO credentials, bonus credits and exact task filter', {skip:process.platform!=='win32'},async t=>{
 const db=new DatabaseSync(':memory:')
 t.after(()=>db.close())
 const posts=[]
 const run=symphony(db,async(url,opts)=>{
   assert.equal(url.origin,'https://business-api.tiktok.com')
   assert.equal(opts.headers.Cookie,undefined)
   assert.equal(opts.headers['Access-Token'],'test-only')
   if(url.pathname.endsWith('/credit/get/'))return Response.json({code:0,data:{bonus_credits:120}})
   if(opts.method==='POST'){
     const body=JSON.parse(opts.body)
     posts.push(body)
     assert.equal(body.payment_method,'BONUS_CREDITS')
     assert.equal(body.tto_id,'123')
     return Response.json({code:0,data:{tasks:[{task_id:'job1',task_status:'QUEUED',task_type:'VIDEO_GENERATION'}]}})
   }
   assert.equal(url.searchParams.get('tto_id'),'123')
   const filter=url.searchParams.get('filtering')
   if(filter)assert.deepEqual(JSON.parse(filter),{task_ids:['job1']})
   return Response.json({code:0,data:{list:[{task_id:'job1',task_status:'SUCCEEDED',video:{video:'https://example.org/out.mp4'}}]}})
 })
 const invoke=(p,d={})=>run('/studio/'+p,{kind:'movie',...d},{id:'u',role:'admin'},()=>{})
 await invoke('connect',{profile:{id:'a',ttoId:'123',accessToken:'test-only'}})
 const state=await invoke('list')
 assert.equal(state.accounts[0].web,0)
 assert.ok(!JSON.stringify(state).includes('test-only'))
 assert.equal((await invoke('credits')).balance,120)
 const task={prompt:'test',duration:5}
 const {id}=await invoke('create',task)
 assert.deepEqual((await invoke('query',{id})).urls,['https://example.org/out.mp4'])
 await invoke('create',{...task,type:'I2V',images:['https://example.org/a','https://example.org/b']})
 assert.equal(posts[1].content[2].role,'LAST_FRAME')
 await invoke('create',{...task,type:'R2V',videos:['https://example.org/clip']})
 assert.equal(posts[2].content[1].role,'REFERENCE_VIDEO')
 await assert.rejects(invoke('create',{...task,type:'R2V',videos:['vid123']}))
 assert.equal(posts.length,3)
 await assert.rejects(invoke('create',{...task,variant:'fast'}))
 await invoke('create',{...task,type:'R2V',variant:'mini',images:['https://example.org/x']})
 assert.equal(posts[3].model,'SEEDANCE_2_0_MINI')
})

test('results scoped by owner, feature, channel and exact history task', {skip:process.platform!=='win32'},async t=>{
 const db=new DatabaseSync(':memory:')
 t.after(()=>db.close())
 db.exec("CREATE TABLE users(id TEXT PRIMARY KEY,name TEXT); INSERT INTO users VALUES ('a','Alice'),('b','Bob')")
 const run=symphony(db,async url=>{
   if(url.pathname.endsWith('QueryUserCreditAccount'))return Response.json({credits:100})
   if(url.pathname.endsWith('ClientGetUserInfo'))return Response.json({userId:'demo'})
   if(url.pathname.endsWith('/check'))return Response.json({code:0})
   if(url.pathname.endsWith('history/tasks'))return Response.json({draft_infos:['foreign','mine','mine'].map((taskId,i)=>({id:String(i),draftType:2,taskId,draftTaskStatus:0,imageSrcSet:{webp:'https://example.org/'+i}}))})
   return Response.json({task_id:'mine'})
 })
 const call=(id,path,data={})=>run('/studio/'+path,data,{id,role:id==='root'?'admin':'user',policy:{features:['image']}},()=>{})
 for(const id of ['a','b']){
   await run('/studio/connect',{kind:'image',profile:{id:'same',cookieString:'test=fake'}},{id,role:'admin'},()=>{})
   await call(id,'create',{kind:'image',prompt:id})
 }
 const a=await call('a','results')
 assert.equal(a.total,1)
 assert.equal(a.channels.length,0)
 assert.equal(a.jobs[0].accountId,undefined)
 const channel=(await call('root','results')).channels.find(c=>c.submitter==='Alice').channel
 const query={kind:'image',id:a.jobs[0].id}
 await assert.rejects(call('b','query',query))
 await assert.rejects(call('a','result-image',{id:query.id,index:0}),{status:403})
 await assert.rejects(run('/studio/result-image',{id:query.id,index:0},{id:'b',role:'user',policy:{features:['image','publish']}},()=>{}),{status:403})
 await assert.rejects(call('b','results',{kind:'movie'}))
 assert.equal((await call('b','results',{owner:'a',channel})).jobs.some(j=>j.id===a.jobs[0].id),false)
 assert.deepEqual((await call('root','query',query)).urls,['https://example.org/1','https://example.org/2'])
 assert.equal((await call('a','results')).jobs[0].status,'completed')
 assert.equal((await call('root','results')).total,2)
 assert.equal((await call('root','results',{channel})).total,1)
})

test('web wallet exposes only credits and selected models reach the generator',{skip:process.platform!=='win32'},async t=>{
 const db=new DatabaseSync(':memory:')
 t.after(()=>db.close())
 const models=[]
 const run=symphony(db,async (url,opts)=>{
   if(url.pathname.endsWith('ClientGetUserInfo'))return Response.json({userId:'u'})
   if(url.pathname.endsWith('QueryUserCreditAccount'))return Response.json({user_credit_account:{credits:0,private:'hidden'}})
   const body=JSON.parse(opts.body)
   assert.equal(body.model,JSON.parse(body.settings).aiModel)
   models.push(body.model)
   return Response.json({data:{task_id:'123'}})
 })
 const invoke=(p,d={})=>run('/studio/'+p,{kind:'movie',...d},{id:'u',role:'admin'},()=>{})
 await invoke('connect',{profile:{id:'test',cookieString:'mock=only'}})
 assert.deepEqual(await invoke('credits'),{balance:0})
 for(const variant of ['standard','fast','mini'])await invoke('create',{variant,prompt:'test',duration:5,type:'T2V'})
 assert.deepEqual(models,['5000005','5000006','2000009'])
 await assert.rejects(invoke('create',{variant:'other',prompt:'test',duration:5}))
})

test('video download checks owner, permission and stored CDN URL',async t=>{
 const db=new DatabaseSync(':memory:')
 t.after(()=>db.close())
 let reads=0
 const run=symphony(db,async(url,options)=>{
   reads++
   assert.equal(url.href,'https://v16.tiktokcdn.com/out.mp4')
   assert.equal(options.headers,undefined)
   assert.equal(options.redirect,'error')
   return new Response('mock-video',{headers:{'Content-Type':'video/mp4'}})
 })
 db.prepare('INSERT INTO studio_jobs(id,owner,kind,status,urls) VALUES(?,?,?,?,?)').run('test','alice','movie','completed',JSON.stringify(['https://v16.tiktokcdn.com/out.mp4','https://example.org/blocked']))
 const get=(id,index=0,features=['movie'])=>run('/studio/download',{id:'test',index,url:'https://example.org/ignored'},{role:id==='root'?'admin':'user',id,policy:{features}},()=>{})
 await assert.rejects(get('bob'),{status:403})
 await assert.rejects(get('alice',0,[]),{status:403})
 await assert.rejects(get('alice',1))
 await assert.rejects(get('alice',9))
 for(const id of ['alice','root'])assert.equal(await new Response((await get(id)).stream).text(),'mock-video')
 assert.equal(reads,2)
})

test('R2V sync resolves the exact nested async ID without mixing drafts',{skip:process.platform!=='win32'},async t=>{
 const db=new DatabaseSync(':memory:')
 t.after(()=>db.close())
 const run=symphony(db,async url=>{
   if(url.pathname.endsWith('ClientGetUserInfo'))return Response.json({code:0,data:{userId:'test'}})
   if(url.pathname.endsWith('/check'))return Response.json({code:0})
   if(url.pathname.endsWith('/history/tasks'))return Response.json({data:{draft_infos:['other','mine'].map(id=>({
     draftType:1,draftTaskStatus:0,taskId:'different',vid:id,extra:JSON.stringify({vg_async_task:{async_task_id:id}}),videoInfo:{playUrl:'https://example.org/'+id+'.mp4'}
   }))}})
   return Response.json({code:0,data:{taskId:'mine'}})
 })
 const call=(path,data)=>run('/studio/'+path,{kind:'movie',...data},{id:'1',role:'admin'},()=>{})
 await call('connect',{profile:{cookieString:'mock=example'}})
 const {id}=await call('create',{prompt:'test',duration:5})
 const result=await call('query',{id})
 assert.deepEqual(result.urls,['https://example.org/mine.mp4'])
 db.exec('CREATE TABLE users(id TEXT,name TEXT)')
 assert.deepEqual(result.vids,['mine'])
 assert.equal((await call('results')).jobs[0].status,'completed')
})

test('shared Symphony access is scoped, read-only and keeps job ownership',{skip:process.platform!=='win32'},async t=>{
 const db=new DatabaseSync(':memory:')
 t.after(()=>db.close())
 db.exec("CREATE TABLE users(id TEXT,name TEXT,role TEXT,enabled INTEGER);INSERT INTO users VALUES ('a','Alice','admin',1),('b','Bob','user',1),('c','Chris','user',1)")
 const run=symphony(db,async url=>{
   if(url.pathname.endsWith('ClientGetUserInfo'))return Response.json({code:0,data:{userId:'test'}})
   if(url.pathname.endsWith('/check'))return Response.json({code:0,data:{status:2,draft_infos:[{videoUrl:'https://example.org/result.mp4'}]}})
   if(url.pathname.endsWith('QueryUserCreditAccount'))return Response.json({credits:100})
   if(url.pathname.endsWith('ClientGetAdvertiserList'))return Response.json({advertiserList:[{id:'1'},{id:'2'}]})
   if(url.pathname.endsWith('ttam_material_list'))return Response.json({data:{images:[{image_urls:['https://example.org/img']}],videos:[{vid:'clip'}],total:101}})
   if(url.pathname.endsWith('history/tasks'))return Response.json({draft_infos:[{draftType:2,taskId:'different',previewLink:'https://example.org/other.png'}]})
   if(url.pathname.endsWith('populated'))return Response.json({assets:[{assetType:'image',previewUrl:'https://example.org/upload.png'}]})
   return Response.json({code:0,data:{taskId:'video123'}})
 })
 const admin={id:'a',role:'admin'}
 const staff={id:'b',role:'user',policy:{features:['movie']}}
 const call=(s,path,d={})=>run('/studio/'+path,{kind:'movie',...d},s,()=>{})
 await call(admin,'connect',{accountId:'one',profile:{cookieString:'mock=testing'}})
 const {version}=db.prepare('SELECT version FROM studio_profiles').get()
 for(const op of ['connect','configure','remove'])await assert.rejects(call(staff,op,{accountId:'one',profile:{cookieString:'mock=test'}}),{status:403})
 const accountId='shared:'+version
 const job={accountId,prompt:'demo',duration:5}
 await assert.rejects(call(staff,'create',job))
 staff.policy.studioIds=[version]
 const state=await call(staff,'list')
 assert.equal(state.accounts.length,0)
 assert(state.automatic)
 await assert.rejects(call(staff,'credits'),{status:403})
 assert.doesNotMatch(JSON.stringify(state),/mock=testing/)
 for(const source of ['generations','uploads','ads_manager'])assert.equal((await call(staff,'library',{source,accountId})).items.length,1)
 const ads=await call(staff,'library',{source:'ads_manager',video:true,accountId})
 assert.equal(ads.items[0].vid,'clip')
 assert.deepEqual(ads.next,{page:2,advertiserIndex:0})
 assert.deepEqual((await call(staff,'library',{source:'ads_manager',accountId,...ads.next})).next,{page:1,advertiserIndex:1})
 await assert.rejects(call(staff,'remove',{accountId}))
 await assert.rejects(call(staff,'configure',{accountId,name:'overwrite',enabled:true,mode:'agent'}))
 const {id}=await call(staff,'create',job)
 const other={...staff,id:'c'}
 assert.equal((await call(other,'results')).total,0)
 await assert.rejects(call(other,'query',{id}))
 assert.equal((await call(staff,'query',{id})).status,'completed')
 assert.equal((await call(staff,'results')).jobs[0].accountId,undefined)
 assert.equal((await call(admin,'results')).jobs[0].submitter,'Bob')
 staff.policy.studioIds=[]
 assert.equal((await call(staff,'list')).accounts.length,0)
 await assert.rejects(call(staff,'create',job))
 await assert.rejects(call(staff,'query',{id,refresh:true}))
})

test('automatic routing prioritizes image-only accounts, checks cost and submits once',{skip:process.platform!=='win32'},async t=>{
 const db=new DatabaseSync(':memory:')
 t.after(()=>db.close())
 db.exec("CREATE TABLE users(id TEXT,name TEXT,role TEXT,enabled INTEGER);INSERT INTO users VALUES('a','root','admin',1),('b','staff','user',1)")
 const credits={video:9,image:4,backup:100},sent=[]
 const run=symphony(db,async(url,opts)=>{
   const key=opts.headers.Cookie.split('=')[1]
   if(url.pathname.endsWith('ClientGetUserInfo'))return Response.json({userId:'demo'})
   if(url.pathname.endsWith('QueryUserCreditAccount'))return Response.json({credits:credits[key]})
   sent.push(key)
   return Response.json({task_id:'demo'})
 })
 for(const key of Object.keys(credits))await run('/studio/connect',{kind:'image',profile:{id:key,cookie:'mock='+key,generationMode:key==='image'?'agent':'seedance'}},{id:'a',role:'admin'},()=>{})
 const user={id:'b',role:'user',policy:{features:['image','movie'],studioIds:db.prepare('SELECT version FROM studio_profiles').all().map(r=>r.version)}}
 const create=kind=>run('/studio/create',{kind,prompt:'demo',accountId:'backup',duration:5,variant:'standard'},user,()=>{})
 await create('image')
 credits.image=0
 await create('image')
 await create('movie')
 credits.backup=0
 await assert.rejects(create('movie'),/额度不足/)
 assert.deepEqual(sent,['image','video','backup'])
 db.exec("UPDATE studio_profiles SET name=CASE accountId WHEN 'video' THEN '1' WHEN 'backup' THEN '2-8000' ELSE 'other' END")
 credits.video=credits.backup=100
 await create('movie')
 credits.backup=0
 await create('movie')
 assert.deepEqual(sent.slice(-2),['backup','video'])
 const results=await run('/studio/results',{kind:'movie'},user,()=>{})
 assert.deepEqual([...new Set(results.jobs.map(j=>j.seedanceNumber))].sort(),['1','2'])
})

test('upload ignores unrelated library entries and prefers exact content',async()=>{
 const {matchUploadedAsset}=await import('./studio-upload.mjs')
 const old={fileName:'old.png',previewUrl:'https://example.org/old.png'}
 const url='https://cdn.example.org/new.png'
 const fresh={fileName:'new.png'},exact={content:url}
 assert.equal(matchUploadedAsset([old],url,'new.png'),null)
 assert.equal(matchUploadedAsset([old,fresh],url,'new.png'),fresh)
 assert.equal(matchUploadedAsset([old,fresh,exact],url,'new.png'),exact)
})

test('result publication filters individual outputs before pagination, only on success',async t=>{
 const {publicationSources}=await import('./studio-service.mjs')
 const db=new DatabaseSync(':memory:')
 t.after(()=>db.close())
 const run=service(db,()=>{throw Error('unexpected network')})
 db.exec('CREATE TABLE users(id TEXT PRIMARY KEY,name TEXT)')
 const user={id:'alice',role:'user',policy:{features:['image','movie','publish']}}
 const load=(data={})=>run('/studio/results',data,user,()=>{})
 const insert=db.prepare("INSERT INTO studio_jobs(id,owner,kind,status,urls,created) VALUES(?,'alice',?,'completed',?,?)")
 insert.run('pics','image',JSON.stringify(['https://cdn/a','https://cdn/b','https://cdn/c']),20)
 for(let i=0;i<12;i++)insert.run('v'+i,'movie',JSON.stringify(['https://cdn/'+i]),i)
 db.prepare("INSERT INTO creative_queue(id,owner,batch,kind,product,plan,state,created,touched) VALUES('pics','alice','sample','image','p',?,'completed',20,20)").run(JSON.stringify({name:'豆浆机'}))
 const queued=await load({source:'queue'})
 assert.equal(queued.total,1)
 assert.equal(queued.jobs[0].productName,'豆浆机')
 assert.equal((await load({source:'single'})).total,12)
 assert.equal((await load({batch:'sample'})).jobs[0].urls.length,3)
 assert.equal((await run('/studio/results',{batch:'sample'},{...user,id:'bob'},()=>{})).total,0)
 const sources=[{id:'pics',index:2},{id:'pics',index:0}]
 assert.deepEqual(await publicationSources(db,user,{sources,kind:'image'}),sources)
 await assert.rejects(publicationSources(db,{...user,id:'bob'},{sources}),{status:403})
 const clip=[{id:'v1',index:0}]
 await assert.rejects(publicationSources(db,user,{sources:clip,video:'https://cdn/other'}))
 assert.deepEqual(await publicationSources(db,user,{sources:clip,video:'https://cdn/1'}),clip)
 const record=(id,status,sources)=>db.prepare("INSERT OR REPLACE INTO jobs VALUES('alice','scope',?,?)").run(id,JSON.stringify({status,sources}))
 for(const status of [1,2,4,7])record(String(status),status,sources)
 record('legacy',3)
 assert.equal((await load()).pages,2)
 assert.equal((await load({publication:'published'})).total,0)
 record('ok',3,sources)
 record('repeat',3,sources)
 record('clip',3,clip)
 const page=await load({page:2})
 assert.equal(page.page,1)
 assert.equal(page.total,12)
 assert.deepEqual(page.jobs[0].published.sort(),[0,2])
 assert.equal(page.jobs[0].urls[1],'https://cdn/b')
 assert.equal((await load({publication:'published'})).total,2)
 assert.equal((await load({publication:'all'})).total,13)
 record('last',3,[{id:'pics',index:1}])
 assert.equal((await load({kind:'image'})).total,0)
 assert.equal((await load({kind:'movie'})).total,11)
 const dismiss=(items,actor=user)=>run('/studio/results-delete',{items},actor,()=>{})
 const pic={id:'pics',index:1}
 await assert.rejects(dismiss([pic],{...user,id:'bob'}))
 await assert.rejects(dismiss([pic,{id:'pics',index:8}]))
 assert.equal((await load({publication:'all'})).total,13)
 assert.deepEqual(await dismiss([pic,...clip]),{count:2})
 const visible=await load({publication:'published'})
 assert.equal(visible.total,1)
 assert.deepEqual(visible.jobs[0].replaced,[1])
 assert.deepEqual(await publicationSources(db,user,{sources,kind:'image'}),sources)
 assert.deepEqual(await dismiss(sources),{count:2})
 assert.equal((await load({publication:'all'})).total,11)
 assert.equal((await run('/studio/results',{publication:'all'},{role:'admin',id:'root'},()=>{})).total,13)
 db.exec("INSERT INTO studio_jobs(id,owner,kind,status,urls,created) VALUES('bad','alice','movie','failed','[]',40),('running','alice','movie','processing','[]',41)")
 db.exec("INSERT INTO creative_queue(id,owner,kind,state,plan,created) VALUES('badPhoto','alice','image','failed','{}',42)")
 const failures=[{id:'bad',index:-1},{id:'badPhoto',index:-1}]
 await assert.rejects(dismiss(failures,{...user,id:'bob'}))
 await assert.rejects(dismiss([...failures,{id:'running',index:-1}]))
 assert.equal((await load()).total,14)
 assert.deepEqual(await dismiss(failures),{count:2})
 assert.equal((await load()).total,12)
 assert.equal((await load({publication:'all'})).total,12)
 assert.equal(db.prepare("SELECT state FROM creative_queue WHERE id='badPhoto'").get().state,'failed')
})

test('single image requests preserve references and full response without fallback',async()=>{
 const {generateI2IImage}=await import('./symphony-core.mjs')
 const images=[1,2,3,4].map(i=>'https://example.org/'+i+'.png')
 const requests=[]
 const client={post:async(_,body)=>{requests.push(body);return {images}}}
 const result=await generateI2IImage(client,{images,prompt:'product'})
 assert.deepEqual(result.images,images)
 assert.equal(requests.length,1)
 const body=requests[0],settings=JSON.parse(body.settings)
 assert.deepEqual(body.images,images)
 assert.equal(body.img_num,1)
 assert.equal(settings.img_num,1)
 assert.equal(settings.mode,'I2I')
 assert.equal(settings.ratio,'9:16')
 assert.equal(settings.target_ratio,'9:16')
 assert.equal(settings.return_type,1)
 await generateI2IImage(client,{prompt:'product'})
 assert.equal(requests[1].img_num,1)
 assert.equal(JSON.parse(requests[1].settings).img_num,1)
 assert.equal(JSON.parse(requests[1].settings).mode,'T2I')
})

test('product image cache revalidates per file and per Symphony profile without expiry eviction',async t=>{
 const {uploadSchema,productImages}=await import('./studio-service.mjs')
 const db=new DatabaseSync(':memory:')
 t.after(()=>db.close())
 db.exec(uploadSchema)
 const uploads=[],probes=[]
 const upload=async file=>{uploads.push(file);return {url:'https://test.ibyteimg.com/'+file,assetId:file}}
 let invalid=''
 const probe=async(url,options)=>{
   assert.equal(options.redirect,'error')
   assert.equal(options.headers.Range,'bytes=0-31')
   probes.push(url.pathname)
   return new Response(null,{status:url.pathname===invalid?403:206,headers:{'content-type':'image/jpeg'}})
 }
 const run=(scope,files,now=0)=>productImages(db,scope,files,upload,{protect:JSON.stringify,unprotect:JSON.parse},probe,now)
 const files=['a','b','c','d']
 assert.equal((await run('one',files)).reused,false)
 const reversed=[...files].reverse()
 assert.deepEqual((await run('one',reversed,1000)).urls,reversed.map(f=>'https://test.ibyteimg.com/'+f))
 assert.equal(probes.length,0)
 assert.equal((await run('one',files,86400000)).reused,true)
 assert.equal(probes.length,4)
 assert.equal(uploads.length,4)
 invalid='/b'
 assert.equal((await run('one',files,172800000)).reused,false)
 assert.deepEqual(uploads.slice(4),['b'])
 await run('one',['a','a','e','d'],172800001)
 assert.deepEqual(uploads.slice(5),['e'])
 assert.equal((await run('two',files)).reused,false)
 assert.equal(uploads.length,10)
 const {libraryLookup}=await import('./studio-upload.mjs')
 let reads=0
 const lookup=libraryLookup({get:async()=>{reads++;return {data:{assets:[{assetId:'other',previewUrl:'https://test.ibyteimg.com/wrong'},{assetId:'b',previewUrl:'https://test.ibyteimg.com/new'}]}}}})
 const restored=await productImages(db,'two',files,upload,{protect:JSON.stringify,unprotect:JSON.parse},probe,86400000,lookup)
 assert.equal(restored.urls[1],'https://test.ibyteimg.com/new')
 assert.equal(restored.reused,true)
 assert.equal(uploads.length,10)
 assert.equal(await lookup({assetId:'absent'}),undefined)
 assert.equal(reads,1)
})

test('image count defaults to one and sends one request per selection',async()=>{
 const {generateI2IImage}=await import('./symphony-core.mjs')
 const bodies=[]
 const api={post:async(_,body)=>bodies.push(body)}
 for(const imageCount of [undefined,1,2,3,4]){
   await generateI2IImage(api,{prompt:'test',imageCount})
   const body=bodies.at(-1)
   assert.equal(body.requested_count,imageCount??1)
   assert.equal(body.img_num,imageCount??1)
   assert.equal(JSON.parse(body.settings).img_num,imageCount??1)
 }
 for(const imageCount of [0,5,1.5,'2'])await assert.rejects(generateI2IImage(api,{imageCount}))
 assert.equal(bodies.length,5)
})

test('regeneration only accepts finished owned images, replacing one slot after success',async t=>{
 const db=new DatabaseSync(':memory:')
 t.after(()=>db.close())
 const run=service(db,()=>{throw Error('unexpected network')})
 db.exec(`CREATE TABLE users(id TEXT,name TEXT,role TEXT,enabled INT);
 INSERT INTO products(id,name,edited,photo) VALUES('p','cup',3,'[{"photo":"a"},{"photo":"b"}]');
 INSERT INTO studio_profiles(owner,accountId,version,web) VALUES('a','canvas','v',1)`)
 const admin={id:'a',role:'admin'}
 const call=(path,d)=>run('/studio/'+path,d,admin,async()=>{})
 const load=()=>call('results',{publication:'all'})
 const redo=(id,extra={})=>call('regenerate',{kind:'image',id,index:0,...extra})
 const finish=id=>{
   db.prepare("UPDATE creative_queue SET state='completed' WHERE id=?").run(id)
   db.prepare(`INSERT INTO studio_jobs SELECT id,owner,kind,'v','',json_extract(plan,'$.prompt'),created,'completed','["https://cdn/new"]','[]' FROM creative_queue WHERE id=?`).run(id)
 }
 const plan=id=>JSON.parse(db.prepare('SELECT plan FROM creative_queue WHERE id=?').get(id).plan)
 for(let index=0;index<4;index++){
   const p={name:'cup',refs:[1],edited:3,prompt:'photo '+index,album:{id:'set',index,size:4,title:'Title'},claim:'old',station:'v'}
   db.prepare("INSERT INTO creative_queue VALUES(?,'a','batch','image','p',?,'completed',10,10,'')").run('i'+index,JSON.stringify(p))
   finish('i'+index)
 }
 const edit={albumId:'set',prompt:'new prompt'}
 const first=await redo('i1',edit)
 await assert.rejects(redo('i1',edit))
 await assert.rejects(redo(first.id))
 assert.equal((await load()).canvasPending,true)
 db.prepare("UPDATE creative_queue SET state='failed' WHERE id=?").run(first.id)
 assert.equal((await load()).jobs[1].id,'i1')
 const next=await redo('i1',edit)
 await assert.rejects(call('batch-action',{action:'retry',id:first.id}))
 assert.deepEqual(plan(next.id),{name:'cup',refs:[1],edited:3,prompt:'new prompt',album:plan('i1').album,origin:'i1',originIndex:0,resultRoot:'i1',resultCreated:10})
 finish(next.id)
 const result=await load()
 assert.deepEqual(result.jobs.map(j=>j.id),['i0',next.id,'i2','i3'])
 assert.equal(result.total,1)
 assert.equal(plan('i1').prompt,'photo 1')
 db.exec(`INSERT INTO studio_jobs VALUES('old','a','image','v','','unchanged',20,'completed','["a","b"]','[]');
 INSERT INTO studio_jobs VALUES('busy','a','image','v','','busy',21,'processing','["x"]','[]');
 INSERT INTO studio_jobs VALUES('other','b','image','v','','other',22,'completed','["x"]','[]')`)
 await assert.rejects(redo('busy'))
 await assert.rejects(redo('other'))
 await assert.rejects(redo('old',{prompt:'  '}))
 const single=await redo('old',{index:1})
 assert.equal(plan(single.id).prompt,'unchanged')
 finish(single.id)
 const jobs=(await load()).jobs
 assert.deepEqual(jobs.find(j=>j.id==='old').replaced,[1])
 assert.ok(jobs.find(j=>j.id===single.id))
 const newer=await redo(single.id,{prompt:'revision'})
 finish(newer.id)
 const last=(await load()).jobs
 assert.ok(!last.some(j=>j.id===single.id))
 assert.equal(last.find(j=>j.id===newer.id).prompt,'revision')
 db.exec("UPDATE products SET edited=4 WHERE id='p'")
 const request={...edit,checkRefs:true}
 const preview=await redo('i2',request)
 assert.deepEqual(preview,{queued:false,changed:{versions:[4],count:1}})
 assert.equal((await load()).canvasPending,false)
 db.exec("UPDATE products SET edited=5 WHERE id='p'")
 assert.equal((await redo('i2',{...request,versions:[4]})).queued,false)
 const updated=await redo('i2',{...request,versions:[5]})
 assert.equal(plan(updated.id).edited,5)
 assert.equal(plan('i2').edited,3)
 assert.deepEqual(plan(updated.id).refs,[1])
 db.exec("UPDATE products SET photo='one',edited=6 WHERE id='p'")
 await assert.rejects(redo('i3',request),/不完整/)
})

test('video references resolve only the requested generated image for an authorized owner',async t=>{
 const db=new DatabaseSync(':memory:')
 t.after(()=>db.close())
 let reads=0
 const run=symphony(db,async(url,options)=>{
   reads++
   assert.equal(url.href,'https://p.tiktokcdn.com/second')
   assert.equal(options.redirect,'error')
   return new Response(reads===1?Buffer.from('ffd8ff00','hex'):'not an image')
 })
 db.prepare('INSERT INTO studio_jobs(id,owner,kind,status,urls) VALUES(?,?,?,?,?)').run('img','alice','image','completed',JSON.stringify(['https://example.org/blocked','https://p.tiktokcdn.com/second']))
 const get=(id,index,features=['image','movie'])=>run('/studio/result-reference',{id:'img',index,url:'https://example.org/ignored'},{role:'user',id,policy:{features}},()=>{})
 await assert.rejects(get('bob',1),{status:403})
 await assert.rejects(get('alice',1,['movie']),{status:403})
 await assert.rejects(get('alice',1,['image']),{status:403})
 await assert.rejects(get('alice',0))
 await assert.rejects(get('alice',2))
 assert.equal((await get('alice',1)).image,'data:image/jpeg;base64,/9j/AA==')
 await assert.rejects(get('alice',1),/JPG/)
 assert.equal(reads,2)
})
