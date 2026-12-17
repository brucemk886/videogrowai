import test from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {studioService,publicationSources} from './studio-service.mjs'
import {batchSchema} from './batch.mjs'
import {productSchema} from './products.mjs'
import {museClient,museInput} from './muse.mjs'

const admin={id:'a',role:'admin'}
const env={MUSE_BASE_URL:'https://video.example',MUSE_API_KEY:'private-key'}
const input={prompt:'cup',duration:5,size:'9:16'}
test('Muse accepts only whole seconds from 4 through 30',()=>{
 for(let duration=4;duration<=30;duration++)assert.equal(museInput({...input,duration}).duration,duration)
 for(const duration of [3,5.5,30.5,31])assert.throws(()=>museInput({...input,duration}))
})
test('text-only Muse failure is terminal and does not resubmit',async t=>{
 const db=new DatabaseSync(':memory:')
 t.after(()=>db.close())
 db.exec('CREATE TABLE studio_jobs(id TEXT PRIMARY KEY,owner TEXT,kind TEXT,version TEXT,remote TEXT,prompt TEXT,created INT,status TEXT,urls TEXT,vids TEXT)')
 let calls=0
 const api=museClient(env,async(u,opts)=>{
   calls++
   if(opts.body)assert.deepEqual(JSON.parse(opts.body).images,[])
   return Response.json({id:'job',status:opts.body?'queued':'failed'})
 })
 const {id}=await api.create(db,input,admin,async()=>{})
 const failed=await api.query(db,db.prepare('SELECT * FROM studio_jobs WHERE id=?').get(id),admin)
 assert.equal((await api.query(db,failed,admin)).status,'failed')
 assert.equal(calls,2)
})
test('Muse isolated submission, query, results, download and publishing source',async t=>{
 const db=new DatabaseSync(':memory:')
 t.after(()=>db.close())
 for(const sql of [...batchSchema,productSchema])db.exec(sql)
 db.exec(`CREATE TABLE users(id TEXT,name TEXT);
 CREATE TABLE studio_profiles(owner TEXT,accountId TEXT,name TEXT,mode TEXT,enabled INT,version TEXT,ttoId TEXT,web INT);
 CREATE TABLE jobs(entry TEXT);
 CREATE TABLE studio_jobs(id TEXT PRIMARY KEY,owner TEXT,kind TEXT,version TEXT,remote TEXT,prompt TEXT,created INT,status TEXT,urls TEXT,vids TEXT)`)
 const url='https://video.example/v1/media/out.mp4'
 const images=['data:image/png;base64,YQ==','data:image/jpeg;base64,Yg==']
 let calls=0
 const request=async(u,opts)=>{
   calls++
   if(u.href===url){
     assert.equal(opts.headers,undefined)
     return new Response('mp4',{headers:{'Content-Type':'video/mp4'}})
   }
   assert.equal(opts.headers.Authorization,'Bearer private-key')
   assert.equal(opts.redirect,'error')
   if(opts.method==='POST'){
     assert.equal(u.href,env.MUSE_BASE_URL+'/v1/videos')
     assert.deepEqual(JSON.parse(opts.body),{...input,model:'muse-video',images:images.map(url=>({url}))})
     return Response.json({id:'task_1',status:'queued'})
   }
   assert.equal(u.href,env.MUSE_BASE_URL+'/v1/videos/task_1')
   return Response.json({id:'task_1',status:'completed',result:{url}})
 }
 const service=studioService(db,request,{},null,true,env)
 const run=(path,d={},s=admin)=>service('/studio/'+path,{kind:'movie',...d},s,async()=>{})
 const {id}=await run('muse-create',{...input,images})
 assert.equal((await run('list')).jobs[0].active,true)
 assert.equal((await run('results')).jobs[0].active,true)
 await assert.rejects(run('query',{id},{id:'b',role:'user',policy:{features:['movie']}}),/未授权/)
 assert.deepEqual((await run('query',{id})).urls,[url])
 assert.equal((await run('results')).jobs[0].name,'Muse')
 assert.equal((await run('results')).jobs[0].videoSource,'Muse')
 assert.equal((await run('muse-draft',{id})).prompt,input.prompt)
 await assert.rejects(run('muse-draft',{id},{id:'b',role:'user',policy:{features:['movie']}}),/未授权/)
 const meta={count:2,duration:30,size:'16:9',ref:'private',media:'private'}
 db.prepare("INSERT INTO studio_jobs VALUES('draft','a','movie','muse-hook',?,'demo',1,'failed','[]','[]')").run(JSON.stringify(meta))
 db.prepare("INSERT INTO products(id,name,edited,photo) VALUES('p','cup',1,?)").run(JSON.stringify(images.map(photo=>({photo}))))
 db.prepare("INSERT INTO creative_queue(id,owner,plan,product) VALUES('draft','a',?,'p')").run(JSON.stringify({refs:[1,0],edited:1}))
 const draft=()=>run('muse-draft',{id:'draft'})
 assert.deepEqual(await draft(),{prompt:'demo',status:'failed',native:true,size:'16:9',duration:30,count:2,images:[images[1],images[0]]})
 db.exec('UPDATE products SET edited=2')
 assert.deepEqual((await draft()).images,[])
 assert.ok((await run('download',{id,index:0})).stream)
 assert.ok(await publicationSources(db,admin,{sources:[{id,index:0}],video:url}))
 assert.equal(calls,3)
})
test('Muse rejects missing configuration, unsolicited URLs and unsafe media',async()=>{
 const api=museClient(env,()=>assert.fail('unexpected fetch'))
 assert.equal(museClient().available(admin),false)
 assert.equal(api.available({role:'user',policy:{features:['movie']}}),false)
 await assert.rejects(api.create(null,{...input,images:['https://example.com/a.jpg']},admin),/上传/)
 assert.throws(()=>api.media('https://other.example/v1/media/out.mp4'))
 assert.throws(()=>api.media('/admin'))
 assert.equal(api.media('/v1/media/out.mp4'),env.MUSE_BASE_URL+'/v1/media/out.mp4')
})
