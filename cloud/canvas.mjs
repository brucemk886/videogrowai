import {randomUUID} from 'node:crypto'
import {Buffer} from 'node:buffer'
import {client,readBalance,productImages} from '../studio-service.mjs'
import {uploadImageToCreativeStudio,libraryLookup} from '../studio-upload.mjs'
import {prepareSingle,singleOutput} from '../canvas-direct.mjs'
import {submitCanvasImage} from '../canvas.mjs'
import {products} from '../products.mjs'
import {trusted} from '../canvas-queue.mjs'
import {cloudRequest} from './request.mjs'

const accountsFor=owner=>`SELECT p.* FROM studio_profiles p JOIN users a ON a.id=p.owner
 JOIN users u ON u.id=${owner} LEFT JOIN permissions r ON r.owner=u.id
 WHERE a.enabled=1 AND a.reset=0 AND a.role='admin' AND p.web=1 AND u.enabled=1 AND u.reset=0
 AND ((u.role='admin' AND p.owner=u.id) OR (u.role!='admin'
 AND EXISTS(SELECT 1 FROM json_each(r.settings,'$.features') WHERE value='image')
 AND EXISTS(SELECT 1 FROM json_each(r.settings,'$.studioIds') WHERE value=p.version)))`
function connect(row,vault){
 const data=JSON.parse(vault.unprotect(row.profile))
 const api=client(data,cloudRequest)
 return {api,credits:()=>readBalance(data,false,api,cloudRequest)}
}
export async function material(db,job,plan,row,api,vault){
 const files=[],user={id:job.owner,role:'user',policy:{features:['image']}}
 if(plan.single){
   for(const ref of plan.productRefs)files.push((await products(db,'/studio/product-photo',ref,user)).photo)
 }else if(plan.refs.length){
   const {photos}=await products(db,'/studio/product-photo',{id:job.product,edited:plan.edited,all:true},user)
   for(const index of plan.refs){
     if(!photos[index]?.photo)throw Error('产品参考图已变化')
     files.push(photos[index].photo)
   }
 }
 const images=[...(plan.images??[])]
 if(files.length){
   const upload=async file=>{
     const filename=randomUUID()+'.jpg'
     const r=await uploadImageToCreativeStudio(api,{buffer:Buffer.from(file.split(',')[1],'base64'),filename,contentType:'image/jpeg'})
     return {url:r.imageUrl,assetId:r.assetId,filename}
   }
   const result=await productImages(db,JSON.stringify([row.version,row.profile]),files,upload,vault,cloudRequest,Date.now(),libraryLookup(api))
   images.unshift(...result.urls)
 }
 if(images.length>4||!images.every(trusted))throw Error('参考图不可用')
 return images
}
import {PER_ACCOUNT} from './image-capacity.mjs'
export {PER_ACCOUNT}
const pool=accountsFor('?')
const eligible=accountsFor('q.owner')
const queued="q.kind='image' AND q.state='queued'"
// Both the selection and the capacity check run in the same SQLite write.
// Include tasks started by the previous release (only canvas_runs has their version).
const reserve=`UPDATE creative_queue SET state='preparing',touched=?,error='',
 plan=json_set(plan,'$.station',?,'$.claim',?)
 WHERE state='queued' AND id IN (
   SELECT q.id FROM creative_queue q WHERE ${queued} AND EXISTS(${eligible} AND p.version=?)
   ORDER BY q.created,q.rowid
   LIMIT (SELECT max(0,min(?-count(*),?-coalesce(sum(q.state='preparing'),0)))
     FROM creative_queue q LEFT JOIN canvas_runs r ON r.id=q.id
     JOIN studio_profiles p ON p.version=coalesce(r.version,json_extract(q.plan,'$.station'))
     WHERE p.accountId=? AND q.kind='image' AND (q.state IN ('preparing','sending')
       OR (q.state='uncertain' AND r.created>?)))
 ) RETURNING id`

export async function dispatchImages(db,vault,options={}){
 const sql=q=>db.prepare(q)
 const rows=await sql(`SELECT candidate.* FROM studio_profiles candidate WHERE EXISTS(
   SELECT 1 FROM creative_queue q WHERE ${queued} AND EXISTS(${eligible} AND p.version=candidate.version))
   ORDER BY CASE WHEN trim(candidate.name)='1' OR trim(candidate.name) GLOB '1[-_ ]*' THEN 0 ELSE 1 END,(candidate.mode='seedance' AND candidate.enabled=1),candidate.rowid`).all()
 if(!rows.length)return []
 const balances=await Promise.all(rows.map(async row=>{
   try{return await (options.connect??connect)(row,vault).credits()}catch{return 0}
 }))
 const work=[]
 for(const [i,row] of rows.entries()){
   const balance=Math.floor(balances[i])
   if(!Number.isSafeInteger(balance)||balance<1)continue
   const now=Date.now(),claim=randomUUID()
   const jobs=await sql(reserve).all(now,row.version,claim,row.version,PER_ACCOUNT,balance,row.accountId,now-600000)
   for(const {id} of jobs)work.push({id,claim,version:row.version})
 }
 return Promise.all(work.map(ref=>options.launch?options.launch(ref):executeImage(db,vault,ref,options)))
}

export async function executeImage(db,vault,ref,options={}){
 const sql=q=>db.prepare(q)
 const job=await sql(`SELECT * FROM creative_queue WHERE id=? AND state='preparing' AND kind='image'
   AND json_extract(plan,'$.claim')=? AND json_extract(plan,'$.station')=?`).get(ref.id,ref.claim,ref.version)
 if(!job)return
 const now=job.touched
 let sent=false,reason='无法读取可用积分，请检查账号授权'
 try{
   // A previous worker may have stopped after recording a new project but
   // before claiming the billable step. Never auto-submit an ambiguous run.
   reason='上次画布准备中断，请核对后重试'
   if(await sql('SELECT 1 FROM canvas_runs WHERE id=?').get(job.id))throw Error()
   reason='没有可用的授权账号，请核对积分或登录状态'
   const plan=JSON.parse(job.plan)
   const row=await sql(pool+' AND p.version=?').get(job.owner,ref.version)
   if(!row)throw Error()
   const {api,credits}=(options.connect??connect)(row,vault)
   reason='产品或参考图读取失败，请核对素材'
   const images=await (options.material??material)(db,job,plan,row,api,vault)
   const task={id:job.id,prompt:plan.prompt,images,imageCount:1}
   reason='独立画布准备失败，未提交生成'
   const node=await (options.prepare??prepareSingle)(api,task,async({projectID,nodeID})=>{
     await sql('INSERT INTO canvas_runs(id,version,project,node,created) VALUES(?,?,?,?,?)').run(job.id,row.version,projectID,nodeID,Date.now())
   })
   // Fixed tariff measured for the exact Nano Banana configuration. No fallback.
   const result=await submitCanvasImage(api,task,{
     readSavedNode:async()=>({...node,saved:true,credits:node.model==='gemini'&&node.count===1&&node.ratio==='9:16'?1:null}),
     claim:async(id,project,nodeID)=>{
       const balance=await credits()
       if(!Number.isFinite(balance)||balance<1){
         await sql('DELETE FROM canvas_runs WHERE id=? AND execution IS NULL').run(id)
         await sql("UPDATE creative_queue SET state='queued' WHERE id=? AND state='preparing' AND touched=?").run(id,now)
         return false
       }
       // Start the retry clock at the billable submission, after preparation.
       await sql('UPDATE canvas_runs SET balance=?,created=? WHERE id=?').run(balance,Date.now(),id)
       const ok=await sql(`UPDATE creative_queue SET state='sending',touched=? WHERE id=? AND state='preparing' AND touched=? AND json_extract(plan,'$.claim')=?
         AND EXISTS(SELECT 1 FROM canvas_runs WHERE id=? AND project=? AND node=? AND execution IS NULL)
         AND EXISTS(${pool} AND p.version=?) RETURNING id`).get(Date.now(),id,now,ref.claim,id,project,nodeID,job.owner,row.version)
       return sent=!!ok
     }
   })
   await sql('UPDATE canvas_runs SET execution=? WHERE id=?').run(result.executionRunID,job.id)
   return job.id
 }catch{
   if(sent)await sql("UPDATE creative_queue SET state='uncertain',error='提交状态待核对，系统会继续查图，请勿重复提交' WHERE id=? AND state='sending'").run(job.id)
   else await sql("UPDATE creative_queue SET state='failed',error=? WHERE id=? AND state='preparing' AND touched=?").run(reason,job.id,now)
 }
}
async function readImage(db,vault,job,options){
 const {api}=(options.connect??connect)(job,vault)
 const result=await (options.output??singleOutput)(api,{projectID:job.project,nodeID:job.node})
 if(result.urls.length===0&&result.status==='processing')return false
 if(result.urls.length!==1||!trusted(result.urls[0]))throw Error('图片结果异常')
 const sql=q=>db.prepare(q)
 await sql(`INSERT OR IGNORE INTO studio_jobs SELECT id,owner,'image',?,'',json_extract(plan,'$.prompt'),created,'completed',?,'[]'
   FROM creative_queue WHERE id=? AND state IN ('sending','uncertain')`).run(job.version,JSON.stringify(result.urls),job.id)
 await sql("UPDATE creative_queue SET state='completed',error='',touched=? WHERE id=? AND state IN ('sending','uncertain')").run(Date.now(),job.id)
 return true
}
export async function recheckImage(db,vault,id,owner,options={}){
 const job=await db.prepare(`SELECT q.id,r.project,r.node,r.version,p.profile FROM creative_queue q
   JOIN canvas_runs r ON r.id=q.id JOIN studio_profiles p ON p.version=r.version
   WHERE q.id=? AND q.owner=? AND q.kind='image' AND q.state='uncertain'
   AND EXISTS(${eligible} AND p.version=r.version)`).get(id,owner)
 if(!job)throw Error('无法核对原画布，请刷新任务并检查账号授权')
 try{return await readImage(db,vault,job,options)}
 catch{throw Error('暂时无法核对 TikTok 结果，未重新提交，请稍后再试')}
}
export async function collectImages(db,vault,options={}){
 const sql=q=>db.prepare(q)
 // Result-page checks only poll visible runs. Claim before network I/O so
 // concurrent tabs cannot repeatedly request the same project.
 const visible=options.visible
 if(visible&&!visible.length)return
 const cutoff=Date.now()-12000
 const args=[Date.now()-86400000]
 if(visible)args.push(JSON.stringify(visible),cutoff)
 const jobs=await sql(`SELECT q.id,r.created AS started,r.project,r.node,r.version,p.profile FROM canvas_runs r
 JOIN creative_queue q ON q.id=r.id JOIN studio_profiles p ON p.version=r.version
 WHERE q.kind='image' AND q.state IN ('sending','uncertain') AND r.created>?
 ${visible?'AND q.id IN (SELECT value FROM json_each(?)) AND q.touched<?':''}
 ORDER BY q.touched LIMIT 12`).all(...args)
 await Promise.all(jobs.map(async job=>{
   if(visible&&!await sql("UPDATE creative_queue SET touched=? WHERE id=? AND state IN ('sending','uncertain') AND touched<? RETURNING id").get(Date.now(),job.id,cutoff))return
   try{
     await readImage(db,vault,job,options)
   }catch{}finally{
     await sql("UPDATE creative_queue SET touched=?,state=CASE WHEN ? THEN 'uncertain' ELSE state END WHERE id=? AND state IN ('sending','uncertain')").run(Date.now(),Number(job.started<=Date.now()-300000),job.id)
   }
 }))
}
