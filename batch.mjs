import {musePoolOwner} from './muse.mjs'
import {topicLibrary,topicSchema} from './album-topics.mjs'
import {randomUUID} from 'node:crypto'
import {refreshReferences} from './canvas-queue.mjs'
import {allowed,permit} from './permissions.mjs'
export const batchSchema=[topicSchema,
 'CREATE TABLE IF NOT EXISTS result_dismissals(viewer TEXT NOT NULL,job TEXT NOT NULL,slot INTEGER NOT NULL,PRIMARY KEY(viewer,job,slot));',
 "CREATE TABLE IF NOT EXISTS creative_tags(owner TEXT,product TEXT,config TEXT NOT NULL,PRIMARY KEY(owner,product))",
 "CREATE TABLE IF NOT EXISTS creative_queue(id TEXT PRIMARY KEY,owner TEXT,batch TEXT,kind TEXT,product TEXT,plan TEXT,state TEXT,created INTEGER,touched INTEGER,error TEXT DEFAULT '')",
 "CREATE INDEX IF NOT EXISTS creative_state ON creative_queue(state,touched)",
 "CREATE INDEX IF NOT EXISTS creative_owner ON creative_queue(owner,created DESC)",
 "CREATE TABLE IF NOT EXISTS creative_templates(owner TEXT PRIMARY KEY,config TEXT)"
]
function check(ok,msg){if(!ok)throw Error(msg)}
const changes=r=>r.meta?.changes??r.changes
function publicPlan(raw){
 const p=JSON.parse(raw)
 delete p.claim
 delete p.station
 delete p.images
 return p
}
const retryDelay=5*60*1000
export async function batches(db,path,d,s,recheckImage,allowMuse=false){
 const kinds=['image','movie'].filter(k=>allowed(s,k))
 permit(kinds.length)
 const stmt=q=>db.prepare(q)
 const scope="owner=? AND kind IN ("+kinds.map(()=>'?').join(',')+")"
 const params=[s.id,...kinds]
 if(path==='/studio/batch-topics')return topicLibrary(db,d,s)
 if(path==='/studio/batch-tags'){
   check(typeof d.product==='string'&&await stmt('SELECT 1 FROM products WHERE id=?').get(d.product),'产品已删除，请重新选择')
   if(d.config!==undefined){
     const valid=a=>Array.isArray(a)&&a.length<=40&&a.every(v=>typeof v==='string'&&v.trim()&&v.length<=180)
     check(Array.isArray(d.config)&&d.config.length===2&&d.config.every(g=>valid(g?.custom)&&valid(g?.picked)),'每组最多 40 个标签，每项最多 180 字')
     const data=JSON.stringify(d.config.map(({custom,picked})=>({custom,picked})))
     await stmt('INSERT OR REPLACE INTO creative_tags(owner,product,config) VALUES(?,?,?)').run(s.id,d.product,data)
     return {ok:true}
   }
   const row=await stmt('SELECT config FROM creative_tags WHERE owner=? AND product=?').get(s.id,d.product)
   return {config:row?JSON.parse(row.config):null}
 }
 if(path==='/studio/batch-templates'){
   if(d.config!==undefined){
     check(Array.isArray(d.config)&&d.config.length===3&&d.config.every(group=>Array.isArray(group)&&group.length<=40&&group.every(x=>typeof x?.name==='string'&&x.name.length<=60&&typeof x.desc==='string'&&x.desc.length<=300&&['both','movie','image'].includes(x.kind))),'模板无效，每类最多 40 项')
     const config=JSON.stringify(d.config)
     check(config.length<=30000,'模板内容过长')
     await stmt('INSERT OR REPLACE INTO creative_templates VALUES(?,?)').run(s.id,config)
   }
   return {config:JSON.parse((await stmt('SELECT config FROM creative_templates WHERE owner=?').get(s.id))?.config||'null')}
 }
 if(path==='/studio/batch-list'){
   const page=Math.max(1,Math.min(10000,parseInt(d.page)||1))
   const grouped="SELECT batch,max(created) created,max(state IN ('queued','preparing','sending','processing','checking','paused')) active,max(state IN ('failed','uncertain')) attention FROM creative_queue WHERE "+scope+" GROUP BY batch"
   const counts=await stmt('SELECT count(*) AS total,count(*) FILTER(WHERE active) AS active,count(*) FILTER(WHERE attention) AS attention,count(*) FILTER(WHERE NOT active AND NOT attention) AS finished FROM ('+grouped+')').get(...params)
   const conditions={active:'active',attention:'attention',finished:'NOT active AND NOT attention'}
   const mode=Object.hasOwn(conditions,d.filter)?d.filter:'total'
   const pages=Math.max(1,Math.ceil(counts[mode]/5)),current=Math.min(page,pages)
   const selected=await stmt('SELECT batch FROM ('+grouped+') WHERE '+(conditions[mode]||'1')+' ORDER BY created DESC,batch LIMIT 5 OFFSET ?').all(...params,(current-1)*5)
   const batches=JSON.stringify(selected.map(r=>r.batch))
   const started=recheckImage?"CASE WHEN kind='image' AND state='uncertain' THEN (SELECT created FROM canvas_runs WHERE id=creative_queue.id) END":"NULL"
   const rows=await stmt('SELECT id,batch,kind,product,plan,state,created,error,'+started+' AS submitted,EXISTS(SELECT 1 FROM studio_jobs WHERE id=creative_queue.id) AS hasJob FROM creative_queue WHERE '+scope+' AND batch IN (SELECT value FROM json_each(?)) ORDER BY created DESC,batch,rowid').all(...params,batches)
   for(const row of rows)if(row.submitted!=null&&!row.hasJob)row.retryIn=Math.max(0,row.submitted+retryDelay-Date.now())
   const covers=rows.length?await stmt('SELECT id,thumb FROM products WHERE id IN (SELECT value FROM json_each(?))').all(JSON.stringify([...new Set(rows.map(r=>r.product))])):[]
   return {page:current,pages,counts,covers,more:current<pages,rows:rows.map(r=>({...r,plan:publicPlan(r.plan)}))}
 }
 if(path==='/studio/batch-action'){
   const options={pause:['queued','paused'],resume:['paused','queued'],cancel:['queued,paused','cancelled'],retry:['failed','queued']}
   check(Object.hasOwn(options,d.action),'操作无效')
   const [from,to]=options[d.action]
   if(d.action==='retry'){
     const failed=await stmt("SELECT plan,product FROM creative_queue WHERE "+scope+" AND id=? AND state='failed'").get(...params,d.id)
     if(failed){
       const plan=JSON.parse(failed.plan)
       if(plan.origin)check(!await refreshReferences(db,plan,failed.product),'产品资料已更新，请到生成结果中重新生成并确认当前参考图')
     }
     if(!failed){
       check(recheckImage&&kinds.includes('image'),'任务已变化，请刷新队列')
       const job=await stmt(`SELECT r.created FROM creative_queue q JOIN canvas_runs r ON q.id=r.id
         WHERE q.owner=? AND q.id=? AND q.kind='image' AND q.state='uncertain'
         AND NOT EXISTS(SELECT 1 FROM studio_jobs WHERE id=q.id)`).get(s.id,d.id)
       check(job,'任务已变化，请刷新队列')
       check(Date.now()>=job.created+retryDelay,'提交 TikTok 满 5 分钟后可重新生成')
       if(await recheckImage(d.id,s.id))return {ok:true,recovered:true}
     }
     const condition=failed?"state='failed'":"state='uncertain' AND kind='image' AND NOT EXISTS(SELECT 1 FROM studio_jobs WHERE id=creative_queue.id)"
     const updated=await stmt("UPDATE creative_queue SET id=?,state='queued',plan=json_remove(plan,'$.claim','$.station'),error='',touched=? WHERE "+scope+" AND id=? AND "+condition+" AND "+`(
       json_extract(plan,'$.origin') IS NULL OR NOT EXISTS(
         SELECT 1 FROM creative_queue newer WHERE newer.owner=creative_queue.owner
         AND json_extract(newer.plan,'$.origin')=json_extract(creative_queue.plan,'$.origin')
         AND json_extract(newer.plan,'$.originIndex')=json_extract(creative_queue.plan,'$.originIndex')
         AND newer.rowid>creative_queue.rowid
       ))`).run(randomUUID(),Date.now(),...params,d.id)
     check(changes(updated),'任务已变化')
     return {ok:true,queued:true}
   }
   const result=await stmt("UPDATE creative_queue SET state=?,touched=?,error='' WHERE "+scope+" AND "+(d.batch?'batch':'id')+"=? AND state IN (SELECT value FROM json_each(?)) AND NOT EXISTS (SELECT 1 FROM studio_jobs WHERE id=creative_queue.id)").run(to,Date.now(),...params,d.batch||d.id,JSON.stringify(from.split(',')))
   check(changes(result),'任务已变化，请刷新队列')
   return {ok:true}
 }
 permit(kinds.includes(d.kind))
 if(path==='/studio/batch-history'){
   const rows=await stmt("SELECT json_extract(plan,'$.key') AS k FROM creative_queue WHERE owner=? AND kind=? AND product=? AND state NOT IN ('cancelled','failed') ORDER BY created DESC LIMIT 1000").all(s.id,d.kind,d.product)
   const {count}=await stmt("SELECT count(*) AS count FROM creative_queue WHERE owner=? AND kind=? AND product=? AND state!='cancelled'").get(s.id,d.kind,d.product)
   return {keys:rows.map(r=>r.k),count}
 }
 check(path==='/studio/batch-add','操作无效')
 check(typeof d.batch==='string'&&/^[a-f0-9-]{36}$/.test(d.batch)&&Array.isArray(d.rows)&&d.rows.length>=1&&d.rows.length<=30,'每批支持 1–30 个任务')
 const p=await stmt('SELECT name,edited,thumb FROM products WHERE id=? AND edited=?').get(d.product,d.edited)
 check(p,'产品已变化，请重新选择')
 const {kind,variant,duration,refs}=d
 check(Array.isArray(refs)&&refs.length<=4&&refs.every(i=>Number.isInteger(i)&&i>=0&&i<4)&&(!refs.length||p.thumb),'参考图无效')
 check(kind==='movie'||variant!=='muse','模型无效')
 const native=kind==='movie'&&variant==='muse'
 if(native){
   permit(allowMuse)
   check(Number.isInteger(duration)&&duration>=4&&duration<=30&&['9:16','16:9','1:1'].includes(d.size),'请选择 Muse 时长和比例')
   check(await musePoolOwner(db,s),'请先在视频生成页绑定并验证 Muse 账号')
 }else if(kind==='movie')check(['mini','fast','standard'].includes(variant)&&Number.isInteger(duration)&&duration>=4&&duration<=15,'模型或时长无效')
 const expanded=d.rows.flatMap((row,group)=>{
   if(!row.album)return [row]
   const {theme,title,caption,tags,roles,prompts,useRefs,promo='',until=''}=row.album
   check(typeof promo==='string'&&promo.length<=160&&typeof until==='string'&&(!until||/^\d{4}-\d{2}-\d{2}$/.test(until)),'请检查图集优惠和截止日期')
   check(kind==='image'&&[theme,title,caption,tags].every((v,i)=>typeof v==='string'&&v.length<=[120,90,3000,500][i])&&Array.isArray(prompts)&&prompts.length>=2&&prompts.length<=5&&Array.isArray(roles)&&roles.length===prompts.length&&roles.every(v=>typeof v==='string'&&v.length<=40),'请检查图集和发布文案')
   if(useRefs!==undefined)check(Array.isArray(useRefs)&&useRefs.length===prompts.length&&useRefs.every(v=>typeof v==='boolean')&&(!useRefs.includes(true)||refs.length),'请检查逐张参考图设置')
   const id=randomUUID()
   return prompts.map((prompt,index)=>({...row,prompt,album:{id,group:group+1,index,size:prompts.length,role:roles[index],theme,title,caption,tags,promo,until,useRef:useRefs?.[index]}}))
 })
 const rows=expanded.map(({album,prompt,topic,format,style,key,idea='',people='',scene='',video})=>{
   let clip
   if(kind==='movie'&&video){
     check(!album&&Number.isInteger(video.group)&&video.group>=1&&video.group<=30&&Number.isInteger(video.index)&&video.index>=1&&video.index<=4&&typeof video.caption==='string'&&video.caption.length<=1000,'请检查视频版本与发布文案')
     clip={id:d.batch+'-'+video.group,group:video.group,index:video.index,caption:video.caption,topic}
   }
   check([people,scene].every(x=>typeof x==='string'&&x.trim()&&x.length<=180),'请选择目标人群和使用场景')
   check([topic,format,style,key,prompt].every((v,j)=>typeof v==='string'&&v.trim()&&v.length<=[60,60,60,3500,3000][j]),'请检查选题和提示词长度')
   return {id:randomUUID(),plan:{video:clip,size:native?d.size:undefined,album:album||undefined,name:p.name,idea:typeof idea==='string'?idea.slice(0,120):'',edited:p.edited,refs:album?.useRef===false?[]:refs.slice(0,kind==='movie'&&!native?3:4),topic,format,style,people,scene,key,prompt,variant,duration}}
 })
 const now=Date.now()
 await stmt("INSERT INTO creative_queue(id,owner,batch,kind,product,plan,state,created,touched) SELECT json_extract(value,'$.id'),?,?,?,?,json_extract(value,'$.plan'),'queued',?,? FROM json_each(?) WHERE NOT EXISTS(SELECT 1 FROM creative_queue WHERE owner=? AND batch=?)").run(s.id,d.batch,kind,d.product,now,now,JSON.stringify(rows),s.id,d.batch)
 return {count:rows.length}
}
export async function drain(db,studio,claimLimit=3,canvasOnly=true){
 const stmt=q=>db.prepare(q),now=Date.now()
 if(!await stmt("SELECT 1 FROM creative_queue WHERE state IN ('queued','processing','checking','sending','preparing','uncertain') LIMIT 1").get())return
 // A persisted job id reconciles a completion even if the worker stopped after submitting.
 await stmt("UPDATE creative_queue SET state=coalesce((SELECT status FROM studio_jobs WHERE id=creative_queue.id),'uncertain') WHERE state IN ('sending','processing','checking','uncertain') AND (EXISTS(SELECT 1 FROM studio_jobs WHERE id=creative_queue.id AND status!='processing') OR touched<(? - CASE WHEN kind='image' AND state='sending' AND json_extract(plan,'$.claim') IS NOT NULL THEN 300000 ELSE 0 END) AND state IN ('checking','sending','processing') OR state='uncertain' AND EXISTS(SELECT 1 FROM studio_jobs WHERE id=creative_queue.id))").run(now-120000)
 await stmt("UPDATE creative_queue SET state=coalesce((SELECT status FROM studio_jobs WHERE id=creative_queue.id),'queued') WHERE state='preparing' AND touched<?").run(now-600000)
 async function execute(row){
   if(!row)return
   const {id,owner,kind}=row
   const query=row.state==='checking'
   const set=(state,error='')=>stmt('UPDATE creative_queue SET state=?,error=?,touched=? WHERE id=?').run(state,error,Date.now(),id)
   let sending=false
   try{
     const user=await stmt('SELECT u.id,u.enabled,u.role,u.reset,p.settings FROM users u LEFT JOIN permissions p ON p.owner=u.id WHERE u.id=?').get(owner)
     permit(user?.enabled)
     user.policy=JSON.parse(user.settings||'{"features":[]}')
     permit(allowed(user,kind))
     const verify=async()=>permit(await stmt('SELECT u.id FROM users u LEFT JOIN permissions p ON p.owner=u.id WHERE u.id=? AND u.role=? AND u.enabled=1 AND u.reset=0 AND p.settings IS ?').get(owner,user.role,user.settings??null))
     if(query){
       const job=await studio('/studio/query',{kind,id},user,verify)
       if(job.status==='processing'&&Date.now()-row.created>86400000)await set('uncertain','生成超过一天，请核对平台记录')
       else await set(job.status)
       return
     }
     const plan=JSON.parse(row.plan)
     let files=[]
     if(plan.refs.length){
       const {photos}=await studio('/studio/product-photo',{id:row.product,edited:plan.edited,all:true},user,verify)
       files=plan.refs.map(i=>{check(photos[i],'产品参考图已变化');return photos[i].photo})
     }
     const before=async()=>{
       await verify()
       const claimed=await stmt("UPDATE creative_queue SET state='sending',touched=? WHERE id=? AND state='preparing' AND touched=?").run(Date.now(),id,row.touched)
       check(changes(claimed),'任务已变化')
       sending=true
     }
     await studio('/studio/create',{kind,prompt:plan.prompt,variant:plan.variant,duration:plan.duration,type:files.length?'R2V':'T2V'},user,verify,{files,before,id})
     const job=await stmt('SELECT status FROM studio_jobs WHERE id=?').get(id)
     await set(job?.status||'uncertain')
   }catch(e){
     const stage=query?'同步进度':sending?'提交结果待核对':'准备素材'
     const msg=/^[\u4e00-\u9fff]|^(Symphony|TikTok)/.test(e.message)?e.message.slice(0,120):stage+(/too many subrequests/i.test(e.message)?'时请求次数达到上限':e.name==='TimeoutError'?'超时':'时出现异常，请刷新队列核对状态')
     if(!sending&&!query)await stmt("UPDATE creative_queue SET state='failed',error=?,touched=? WHERE id=? AND state='preparing' AND touched=?").run(msg,Date.now(),id,row.touched)
     else await set(query&&e.status!==403&&Date.now()-row.created<86400000?'processing':'uncertain',msg)
   }
 }
 const ordinary="coalesce(json_extract(plan,'$.variant'),'')!='muse'"
 const claim=async()=>execute(await stmt("UPDATE creative_queue SET state='preparing',touched=? WHERE id=(SELECT id FROM creative_queue WHERE state='queued' AND "+ordinary+" AND (?=0 OR kind='movie') ORDER BY created,rowid LIMIT 1) AND (SELECT count(*) FROM creative_queue WHERE "+ordinary+" AND (?=0 OR kind='movie') AND state IN ('preparing','sending','checking','processing'))<3 RETURNING *").get(Date.now(),Number(canvasOnly),Number(canvasOnly)))
 const poll=await stmt("UPDATE creative_queue SET state='checking',touched=? WHERE id IN (SELECT id FROM creative_queue WHERE state='processing' AND "+ordinary+" AND touched<? ORDER BY touched LIMIT 3) RETURNING *").all(now,now-45000)
 await Promise.all(poll.map(execute))
 for(let i=0;i<claimLimit;i++)await claim()
}
