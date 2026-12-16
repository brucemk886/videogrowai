import test from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {batchSchema,batches,drain as runQueue} from './batch.mjs'
const drain=(db,studio,limit)=>runQueue(db,studio,limit,false)
import {products,productSchema} from './products.mjs'
import {randomUUID} from 'node:crypto'
import {studioService} from './studio-service.mjs'
test('creator brief accepts 400 characters and product saves never call AI',async t=>{
 const db=new DatabaseSync(':memory:')
 t.after(()=>db.close())
 db.exec(productSchema)
 let calls=0
 const handle=studioService(db,async()=>{calls++;throw Error('unexpected request')},{},'mock')
 const call=(op,d={})=>handle('/studio/product'+op,d,{role:'admin'},async()=>{})
 const photo='data:image/jpeg;base64,/9j/AA=='
 const data={name:'Cup',sku:'000123',benefit:'杯'.repeat(399)+'☕',offer:{discount:'20'},photo,thumb:photo}
 for(const key of ['name','sku','benefit'])await assert.rejects(call('-save',{...data,[key]:' '}))
 await assert.rejects(call('-save',{...data,offer:{discount:'100'}}),/减价/)
 await assert.rejects(call('-save',{...data,benefit:data.benefit+'a'}),/400/)
 await call('-save',data)
 const read=async()=>(await call('s')).items[0]
 const p=await read()
 assert.equal(p.benefit,data.benefit)
 assert.equal(p.offer.discount,'20')
 db.prepare('UPDATE products SET marketing=?').run(JSON.stringify({profile:'old brief',description:'x'.repeat(900)}))
 const old=await read()
 assert.equal(old.profile,'old brief')
 await call('-save',{...old,benefit:'updated',offer:{}})
 await assert.rejects(call('-save',{...old,benefit:'stale'}))
 const updated=await read()
 assert.equal(updated.benefit,'updated')
 assert.equal(updated.profile,undefined)
 assert.equal(updated.offer,undefined)
 assert.equal(calls,0)
})
test('batch ownership, idempotency, controls, concurrency, reconciliation and revoked permissions',async t=>{
 const db=new DatabaseSync(':memory:')
 t.after(()=>db.close())
 for(const sql of [...batchSchema,productSchema])db.exec(sql)
 db.exec("CREATE TABLE users(id TEXT,role TEXT,enabled INT,reset INT);CREATE TABLE permissions(owner TEXT,settings TEXT);CREATE TABLE studio_jobs(id TEXT PRIMARY KEY,status TEXT);INSERT INTO users VALUES('u','user',1,0)")
 const user={id:'u',role:'user',policy:{features:['image']}}
 db.prepare("INSERT INTO permissions VALUES('u',?)").run(JSON.stringify(user.policy))
 const call=(op,d={},s=user)=>batches(db,'/studio/batch-'+op,d,s)
 const photo='data:image/jpeg;base64,/9j/AA=='
 const photos=['AA','BA','CA','DA'].map(code=>({photo:photo.replace('AA',code),thumb:photo}))
 await products(db,'/studio/product-save',{name:'cup',sku:'1',description:'steel',benefit:'portable',photos},user)
 const p=db.prepare('SELECT * FROM products').get()
 const config=[{custom:['新手爸妈'],picked:['新手爸妈','上班族']},{custom:[],picked:['办公室','厨房']}]
 await call('tags',{product:p.id,config})
 assert.deepEqual((await call('tags',{product:p.id})).config,config)
 assert.equal((await call('tags',{product:p.id},{...user,id:'other'})).config,null)
 await assert.rejects(call('tags',{product:p.id,config:[]}))
 const row={people:'上班族',scene:'办公室',topic:'a',format:'b',style:'c',prompt:'hello',key:'k'}
 const data={batch:randomUUID(),kind:'image',product:p.id,edited:p.edited,refs:[0,1,2,3],rows:Array(5).fill(row)}
 await assert.rejects(call('add',{...data,kind:'movie'}))
 for(const key of ['people','scene','topic'])await assert.rejects(call('add',{...data,rows:[{...row,[key]:' '}]}))
 await call('add',data);await call('add',data)
 const {rows}=await call('list')
 assert.equal(rows.length,5)
 assert.equal(rows[0].plan.people,'上班族')
 assert.equal(rows[0].plan.scene,'办公室')
 assert.equal((await call('list',{},{...user,id:'x'})).rows.length,0)
 await call('action',{action:'pause',batch:data.batch})
 assert.ok((await call('list')).rows.every(x=>x.state==='paused'))
 await call('action',{action:'resume',batch:data.batch})
 await call('action',{action:'cancel',id:rows[0].id})
 const sent=[]
 const run=async(path,d,s,verify,b)=>{
   if(path==='/studio/product-photo')return products(db,path,d,s)
   if(path==='/studio/query'){
     db.prepare("UPDATE studio_jobs SET status='completed' WHERE id=?").run(d.id)
     return {status:'completed'}
   }
   assert.deepEqual(b.files,photos.map(p=>p.photo))
   await b.before()
   sent.push(b.id)
   db.prepare("INSERT INTO studio_jobs VALUES(?,'processing')").run(b.id)
 }
 await Promise.all([drain(db,run),drain(db,run)])
 assert.equal(sent.length,3)
 assert.equal(new Set(sent).size,3)
 db.exec("UPDATE creative_queue SET touched=0 WHERE state='processing'; UPDATE studio_jobs SET status='completed';UPDATE users SET enabled=0")
 await drain(db,run)
 assert.equal(sent.length,3)
 const failed=(await call('list')).rows.find(x=>x.state==='failed')
 assert.ok(failed)
 db.exec("UPDATE users SET enabled=1;UPDATE creative_queue SET touched=0 WHERE state='processing'")
 await call('action',{id:failed.id,action:'retry'})
 await drain(db,run)
 assert.equal(sent.length,4)
 assert.equal((await call('list')).rows.filter(x=>x.state==='completed').length,3)
})

test('scheduled queue limits new submissions and reconciles late jobs without resending',async t=>{
 const db=new DatabaseSync(':memory:')
 t.after(()=>db.close())
 for(const sql of batchSchema)db.exec(sql)
 db.exec("CREATE TABLE users(id TEXT,role TEXT,enabled INT,reset INT);CREATE TABLE permissions(owner TEXT,settings TEXT);CREATE TABLE studio_jobs(id TEXT PRIMARY KEY,status TEXT);INSERT INTO users VALUES('u','admin',1,0)")
 const insert=db.prepare("INSERT INTO creative_queue(id,owner,batch,kind,product,plan,state,created,touched) VALUES(?,'u','b','image','p',?,?,?,0)")
 for(const [id,state] of [['lost','sending'],['one','queued'],['two','queued']])insert.run(id,JSON.stringify({refs:[],prompt:'test'}),state,Date.now())
 const sent=[]
 const studio=async(path,d,u,verify,b)=>{
   assert.equal(path,'/studio/create')
   await b.before()
   sent.push(b.id)
   db.prepare("INSERT INTO studio_jobs VALUES(?,'completed')").run(b.id)
 }
 const state=id=>db.prepare('SELECT state FROM creative_queue WHERE id=?').get(id).state
 await drain(db,studio,1)
 assert.equal(state('lost'),'uncertain')
 assert.equal(state('two'),'queued')
 assert.deepEqual(sent,['one'])
 db.exec("INSERT INTO studio_jobs VALUES('lost','completed')")
 await drain(db,studio,1)
 assert.equal(state('lost'),'completed')
 assert.deepEqual(sent,['one','two'])
})

test('queue pages keep whole batches, filter issues and protect other owners',async t=>{
 const db=new DatabaseSync(':memory:')
 t.after(()=>db.close())
 for(const sql of [...batchSchema,productSchema])db.exec(sql)
 db.exec('CREATE TABLE studio_jobs(id TEXT PRIMARY KEY)')
 const add=db.prepare("INSERT INTO creative_queue(id,owner,batch,kind,product,plan,state,created,touched) VALUES(?,?,?,'image','p','{}',?,?,0)")
 for(let i=0;i<6;i++)add.run('task'+i,'alice','batch'+i,i?'completed':'failed',i)
 add.run('lost','alice','batch0','uncertain',0)
 add.run('foreign','bob','batch0','queued',0)
 const list=d=>batches(db,'/studio/batch-list',d,{id:'alice',role:'admin'})
 const first=await list({})
 assert.equal(first.rows.length,5)
 assert.equal(first.counts.total,6)
 assert.equal(first.counts.attention,1)
 assert.equal(first.counts.active,0)
 assert.equal(first.more,true)
 const second=await list({page:2})
 assert.deepEqual(second.rows.map(t=>t.id),['task0','lost'])
 assert.deepEqual((await list({filter:'attention'})).rows,second.rows)
})
