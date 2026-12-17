import {randomUUID} from 'node:crypto'
import {Buffer} from 'node:buffer'
import {permit,allowed} from './permissions.mjs'
import {productFiles,products} from './products.mjs'
export const stationSchema="CREATE TABLE IF NOT EXISTS canvas_stations(version TEXT PRIMARY KEY,seen INTEGER NOT NULL,balance INTEGER NOT NULL,checked INTEGER NOT NULL)"
function check(value,message){if(!value)throw Error(message)}
export function trusted(href){
 if(typeof href!=='string'||!URL.canParse(href))return false
 const u=new URL(href)
 return u.protocol==='https:'&&!u.port&&!u.username&&!u.password&&/[.](tiktokcdn(-us|-eu)?|byteimg|ibyteimg|byteoversea|tiktok|ibytedtos|ttwstatic)[.]com$/.test(u.hostname)
}
async function reference(request,href){
 check(trusted(href),'请重新上传参考图')
 const r=await request(new URL(href),{redirect:'error',signal:AbortSignal.timeout(20000)})
 const type=r.headers.get('content-type')?.split(';')[0]
 check(r.ok&&['image/png','image/jpeg','image/webp','image/avif'].includes(type),'无法读取参考图')
 const blocks=[]
 let size=0
 for await(const block of r.body){
   size+=block.length
   check(size<=10485760,'参考图超过 10 MB')
   blocks.push(block)
 }
 check(size,'参考图为空')
 return 'data:'+type+';base64,'+Buffer.concat(blocks).toString('base64')
}
// A product save advances edited even when only the title changed.
// Resolve the same photo positions, and pin the confirmed version for dispatch.
export async function refreshReferences(db,plan,product){
 const sources=plan.single?(plan.productRefs??[]).map(ref=>({ref,id:ref.id,indices:[0]})):
   plan.refs?.length?[{ref:plan,id:product,indices:plan.refs}]:[]
 const versions=[]
 let changed=false,count=0
 for(const {ref,id,indices} of sources){
   const row=await db.prepare(`SELECT edited,CASE WHEN substr(photo,1,1)='[' THEN json_array_length(photo)
     WHEN length(photo)>0 THEN 1 ELSE 0 END AS n FROM products WHERE id=?`).get(id)
   check(row,'原产品已删除，无法使用原参考图')
   check(indices.every(i=>Number.isInteger(i)&&i>=0&&i<row.n),'产品参考图不完整，请先在产品库补齐原位置的图片')
   if(row.edited!==ref.edited)changed=true
   ref.edited=row.edited
   versions.push(row.edited)
   count+=indices.length
 }
 return changed?{versions,count}:null
}
export async function regenerateImage(db,d,user){
 permit(allowed(user,'image'))
 const row=await db.prepare(`SELECT j.prompt,j.urls,j.created,q.plan,q.product,q.batch FROM studio_jobs j
 LEFT JOIN creative_queue q ON q.id=j.id AND q.owner=j.owner
 WHERE j.id=? AND j.owner=? AND j.kind='image' AND j.status='completed'`).get(d.id,user.id)
 permit(row)
 check(Number.isInteger(d.index)&&d.index>=0&&JSON.parse(row.urls)[d.index],'请重新选择图片')
 const plan=row.plan?JSON.parse(row.plan):{name:'图片生成',single:true,images:[],productRefs:[],refs:[]}
 const prompt=d.prompt===undefined?row.prompt:d.prompt
 check(typeof prompt==='string'&&prompt.trim()&&prompt.length<=3000,'提示词需为 1–3000 个字符')
 delete plan.claim
 delete plan.station
 plan.prompt=prompt
 plan.origin=d.id
 plan.originIndex=d.index
 plan.resultCreated??=row.created
 plan.resultRoot??=d.id
 plan.refs??=[]
 if(plan.album)check(plan.album.id===d.albumId&&d.index===0,'图集已变化，请刷新')
 const changed=await refreshReferences(db,plan,row.product)
 if(changed&&JSON.stringify(changed.versions)!==JSON.stringify(d.versions)){
   check(d.checkRefs===true,'产品资料已更新，请刷新页面后重新生成')
   return {queued:false,changed}
 }
 const id=randomUUID(),now=Date.now()
 const inserted=await db.prepare(`INSERT INTO creative_queue(id,owner,batch,kind,product,plan,state,created,touched)
 SELECT ?,?,?,'image',?,?,'queued',?,? WHERE NOT EXISTS(
   SELECT 1 FROM creative_queue WHERE owner=? AND json_extract(plan,'$.origin')=? AND json_extract(plan,'$.originIndex')=?
   AND state NOT IN ('failed','cancelled')
 ) RETURNING id`).get(id,user.id,row.batch||id,row.product||'',JSON.stringify(plan),now,now,user.id,d.id,d.index)
 check(inserted,'图片正在生成或已更新，请刷新结果')
 return {queued:true,id}
}
export async function enqueueImage(db,d,user){
 permit(allowed(user,'image'))
 const refs=d.productRefs??[],images=d.images??[],prompt=String(d.prompt||'').trim()
 check(prompt&&prompt.length<=3000,'请填写图片提示词')
 check(Array.isArray(images)&&Array.isArray(refs)&&images.length+refs.length<=4&&images.every(trusted),'最多 4 张参考图，外部图片请先上传')
 const count=d.imageCount===undefined?1:d.imageCount
 check(Number.isInteger(count)&&count>=1&&count<=4,'生成数量须为 1–4 张')
 if(refs.length)await productFiles(db,refs,'image',user)
 const ids=Array.from({length:count},()=>randomUUID()),now=Date.now()
 const plan={name:'图片生成',single:true,productRefs:refs.map(({id,edited})=>({id,edited})),images,refs:[],prompt}
 // One atomic insert per click. Each canvas job still requests exactly one image.
 await db.prepare(`INSERT INTO creative_queue(id,owner,batch,kind,product,plan,state,created,touched)
   SELECT value,?,?,'image',?,?,'queued',?,? FROM json_each(?)`)
   .run(user.id,ids[0],refs[0]?.id||'',JSON.stringify(plan),now,now,JSON.stringify(ids))
 return {queued:true,id:ids[0]}
}
// Rank only stations authorized for this owner. An offline or empty account cannot block a backup.
const eligible=`SELECT p.version FROM canvas_stations h JOIN studio_profiles p ON p.version=h.version
 JOIN users a ON a.id=p.owner JOIN users u ON u.id=q.owner LEFT JOIN permissions r ON r.owner=u.id
 WHERE h.seen>? AND h.balance>0 AND p.web=1 AND a.role='admin' AND a.enabled=1 AND a.reset=0 AND u.enabled=1 AND u.reset=0
 AND ((u.role='admin' AND p.owner=u.id) OR (u.role!='admin' AND EXISTS(SELECT 1 FROM json_each(r.settings,'$.features') WHERE value='image')
 AND EXISTS(SELECT 1 FROM json_each(r.settings,'$.studioIds') WHERE value=p.version)))
 ORDER BY CASE WHEN trim(p.name)='1' OR trim(p.name) GLOB '1[-_ ]*' THEN 0 ELSE 1 END,(p.mode='seedance' AND p.enabled=1),p.rowid LIMIT 1`
const owns="id=? AND kind='image' AND json_extract(plan,'$.station')=? AND json_extract(plan,'$.claim')=?"
export async function station(db,path,d,user,verify,balance,request){
 permit(user.role==='admin'&&!user.reset)
 const sql=q=>db.prepare(q),now=Date.now()
 const profile=await sql('SELECT version FROM studio_profiles WHERE owner=? AND accountId=? AND web=1').get(user.id,d.accountId)
 permit(profile)
 const v=profile.version
 const args=[d.id,v,d.claim]
 if(path==='/studio/canvas-stop'){
   await sql('DELETE FROM canvas_stations WHERE version=?').run(v)
   return {}
 }
 if(path==='/studio/canvas-poll'){
   const old=await sql('SELECT * FROM canvas_stations WHERE version=?').get(v)
   const fresh=old&&now-old.checked<45000
   const credits=fresh?old.balance:await balance()
   check(Number.isFinite(credits),'无法确认账号积分')
   await verify()
   await sql('INSERT OR REPLACE INTO canvas_stations VALUES(?,?,?,?)').run(v,now,credits,fresh?old.checked:now)
   if(credits<1)return {empty:true}
   const claim=randomUUID()
   const job=await sql(`UPDATE creative_queue SET state='preparing',touched=?,error='',plan=json_set(plan,'$.station',?,'$.claim',?)
     WHERE id=(SELECT q.id FROM creative_queue q WHERE q.kind='image' AND q.state='queued' AND (?)=(${eligible}) ORDER BY q.created,q.rowid LIMIT 1)
     AND state='queued' AND NOT EXISTS(SELECT 1 FROM creative_queue WHERE kind='image' AND state IN ('preparing','sending') AND json_extract(plan,'$.station')=?)
     RETURNING id,owner,product,plan`).get(now,v,claim,v,now-90000,v)
   if(!job)return {waiting:true}
   const plan=JSON.parse(job.plan)
   try{
     const files=[]
     if(plan.single){
       for(const ref of plan.productRefs)files.push((await products(db,'/studio/product-photo',ref,user)).photo)
       for(const href of plan.images)files.push(await reference(request,href))
     }else if(plan.refs.length){
       const {photos}=await products(db,'/studio/product-photo',{id:job.product,edited:plan.edited,all:true},user)
       for(const i of plan.refs)files.push(photos[i].photo)
     }
     check(files.length<=4&&files.every(f=>f?.startsWith('data:image/')),'参考图不可用')
     await verify()
     return {id:job.id,claim,prompt:plan.prompt,files}
   }catch{
     await sql("UPDATE creative_queue SET state='failed',error='参考图读取失败，请核对产品或重新上传' WHERE "+owns+" AND state='preparing'").run(job.id,v,claim)
     return {waiting:true}
   }
 }
 check(typeof d.claim==='string'&&typeof d.id==='string','无效任务')
 const job=await sql('SELECT owner,plan,state FROM creative_queue WHERE '+owns).get(...args)
 permit(job)
 if(path==='/studio/canvas-start'){
   permit(job.state==='preparing')
   const credits=await balance()
   await verify()
   await sql('UPDATE canvas_stations SET balance=?,checked=?,seen=? WHERE version=?').run(credits,now,now,v)
   const started=credits>=1&&await sql(`UPDATE creative_queue AS q SET state='sending',touched=? WHERE ${owns} AND state='preparing' AND touched>? AND ?=(${eligible}) RETURNING id`).get(now,...args,now-180000,v,now-90000)
   if(!started)await sql("UPDATE creative_queue SET state='queued' WHERE "+owns+" AND state='preparing'").run(...args)
   return {started:!!started}
 }
 if(path==='/studio/canvas-abort'){
   if(job.state==='preparing'||(job.state==='sending'&&d.beforeClick===true)){
     await sql("UPDATE creative_queue SET state='paused',error='画布准备失败，尚未点击生成，检查画布后继续' WHERE "+owns+" AND state=?").run(...args,job.state)
   }else await sql("UPDATE creative_queue SET state='uncertain',error='请核对画布，勿重复扣费' WHERE "+owns+" AND state='sending'").run(...args)
   return {}
 }
 permit(path==='/studio/canvas-finish'&&['sending','uncertain','completed'].includes(job.state))
 check(trusted(d.url),'结果地址无效')
 await verify()
 await sql(`INSERT OR IGNORE INTO studio_jobs SELECT id,owner,'image',?,'',json_extract(plan,'$.prompt'),created,'completed',?,'[]' FROM creative_queue WHERE ${owns} AND state IN ('sending','uncertain')`).run(v,JSON.stringify([d.url]),...args)
 await sql("UPDATE creative_queue SET state='completed',error='',touched=? WHERE "+owns+" AND EXISTS(SELECT 1 FROM studio_jobs WHERE id=creative_queue.id)").run(now,...args)
 await sql("UPDATE canvas_stations SET checked=0 WHERE version=?").run(v)
 return {ok:true}
}
