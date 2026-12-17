import test from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {readFileSync} from 'node:fs'
import {anchorAdmin,anchorPage,onePublish} from './cloud/one-publish.mjs'
import {vault} from './cloud/crypto.mjs'
test('anchor publishing uses stored movie, scoped identity and millisecond times, then syncs successful tasks',async()=>{
 const sql=new DatabaseSync(':memory:')
 sql.exec("CREATE TABLE jobs(owner,account,id,entry,PRIMARY KEY(owner,account,id));CREATE TABLE studio_jobs(id,owner,kind,urls,status)")
 const video='https://example.org/a.mp4',requestId=crypto.randomUUID()
 sql.prepare("INSERT INTO studio_jobs VALUES('j','u','movie',?,'completed')").run(JSON.stringify([video]))
 const db={prepare:q=>sql.prepare(q),run:(q,...a)=>sql.prepare(q).run(...a),first:(q,...a)=>sql.prepare(q).get(...a),sql:(q,...a)=>()=>({meta:sql.prepare(q).run(...a)}),batch:arr=>arr.map(f=>f())}
 const d={action:'submit',requestId,sources:[{id:'j',index:0}],video,caption:'copy',duration:12,scheduleAt:Date.now()+600000}
 let sent=0
 const args={s:{id:'u',role:'admin',policy:{features:['publish','history','movie']}},db,v:vault('00'.repeat(32)),verify:async()=>{},download:async()=>({size:4,stream:'file'}),bridge:{execute(subject,payload,stream){
   assert.match(subject,/^[a-f0-9]{64}$/)
   if(payload.action==='history')return {tasks:[{requestId,status:'published'}]}
   assert.equal(payload.scheduleAt,d.scheduleAt);assert.equal(payload.size,4);assert.equal(stream,'file')
   assert.equal(payload.video,undefined);sent++;return {id:'ok'}
 }}}
 const send=(extra={},s=args.s)=>onePublish({...args,s,d:{...d,...extra}})
 await assert.rejects(send({}, {...args.s,id:'other',role:'user'}))
 await assert.rejects(send({video:'https://other.com'}))
 await assert.rejects(send({sources:undefined}))
 await assert.rejects(send({}, {id:'u',policy:{features:['movie']}}))
 await assert.rejects(send({action:'unlisted'}))
 assert.equal(sent,0)
 assert.equal((await send()).id,'ok')
 assert.deepEqual(await send({action:'sync'}),{changed:true})
 assert.deepEqual(await send({action:'sync'}),{changed:false})
 await send({action:'history'})
 assert.equal(JSON.parse(sql.prepare('SELECT entry FROM jobs').get().entry).status,3)
 sql.close()
})

test('only active admins see or invoke TKAI, even with full staff publishing rights',async()=>{
 const html=readFileSync('index.html','utf8')
 const staff={role:'user',policy:{features:['publish','history','movie']}}
 const admin={role:'admin'}
 assert.match(anchorPage(html,anchorAdmin(admin)),/anchorSelected/)
 for(const s of [staff,{...admin,reset:1},null]){
   const page=anchorPage(html,anchorAdmin(s))
   assert.doesNotMatch(page,/挂锚点|TKAI Tool|anchorSelected|anchor.js|oneHistory|one-publish/)
   for(const id of ['publishSelected','editor','historyList'])assert.ok(page.includes('id="'+id+'"'))
   for(const action of ['bind','unbind','status','projects','accounts','prepare','join','submit','history','cancel','sync']){
     await assert.rejects(onePublish({s,d:{action}}),{status:403})
   }
 }
})
