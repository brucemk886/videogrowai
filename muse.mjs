import {randomUUID} from 'node:crypto'
import {permit,allowed} from './permissions.mjs'

function check(ok,msg){if(!ok)throw Error(msg)}
const validId=id=>typeof id==='string'&&/^[\w-]{1,160}$/.test(id)
// Keep the submitter as job owner. Only the dispatch pool belongs to an administrator.
export async function musePoolOwner(db,user){
 const row=await db.prepare(`SELECT d.owner FROM muse_pool d JOIN users u ON u.id=d.owner
   WHERE u.role='admin' AND u.enabled=1 AND u.reset=0 AND d.enabled=1 AND d.seen>0 AND d.digest IS NOT NULL
   AND NOT EXISTS(SELECT 1 FROM muse_quota m WHERE m.device=d.device AND (m.reset_at=0 OR m.reset_at>unixepoch()))
   AND (?=0 OR d.owner=?) ORDER BY d.poll DESC,d.rowid LIMIT 1`).get(Number(user.role==='admin'),user.id)
 return row?.owner
}
export function museInput(d){
 const {size,duration,images=[]}=d,prompt=typeof d.prompt==='string'?d.prompt.trim():''
 check(prompt&&prompt.length<=3000,'请填写 1–3000 字提示词')
 check(['9:16','16:9','1:1'].includes(size)&&Number.isInteger(duration)&&duration>=4&&duration<=30,'请核对 Muse 时长和比例')
 check(Array.isArray(images)&&images.length<=4&&images.every(v=>typeof v==='string'&&v.length<=13981050&&/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(v)),'请上传最多 4 张 JPG、PNG 或 WebP 图片，每张最多 10 MB')
 check(images.reduce((n,v)=>n+v.length,0)<=13981200,'参考图合计最多 10 MB')
 return {size,duration,images,prompt}
}
export function museClient(env={},request){
 const key=env.MUSE_API_KEY?.trim()
 let origin
 try{
   const u=new URL(env.MUSE_BASE_URL)
   if(u.protocol==='https:'&&u.pathname==='/'&&!u.search&&!u.hash&&!u.username&&!u.password&&!u.port)origin=u.origin
 }catch{}
 const enabled=!!(origin&&key)
 const available=s=>enabled&&allowed(s,'movie')&&(s.role==='admin'||env.MUSE_SHARE_MOVIE==='1')
 async function call(path,data){
   check(enabled,'Muse 尚未配置')
   let res
   try{
     res=await request(new URL('/v1/videos'+path,origin),{
       method:data?'POST':'GET',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},
       body:data?JSON.stringify(data):undefined,redirect:'error',signal:AbortSignal.timeout(90000)
     })
   }catch{throw Error(data?'Muse 提交结果未知，请核对代理任务，避免重复提交':'Muse 暂时无法连接')}
   check(res.ok,'Muse 请求失败 HTTP '+res.status)
   try{return await res.json()}catch{throw Error('Muse 响应异常，请核对代理任务')}
 }
 function media(href){
   const u=new URL(href,origin)
   check(enabled&&u.origin===origin&&!u.username&&!u.password&&!u.search&&!u.hash&&/^\/v1\/media\/[\w.-]+\.mp4$/i.test(u.pathname),'Muse 成片地址无效，请核对代理公开域名')
   return u.href
 }
 async function create(db,d,s,verify){
   permit(available(s))
   const {size,duration,images,prompt}=museInput(d)
   await verify()
   const task=await call('',{model:'muse-video',prompt,size,duration,images:images.map(url=>({url}))})
   const remote=task.id??task.task_id
   check(validId(remote),'未收到 Muse 任务编号，请先核对代理记录')
   const id=randomUUID()
   await db.prepare("INSERT INTO studio_jobs VALUES(?,?,'movie','muse',?,?,?,'processing','[]','[]')").run(id,s.id,'muse:'+remote,prompt,Date.now())
   return {id,status:'processing'}
 }
 async function query(db,job,s){
   permit(available(s))
   if(job.status!=='processing')return job
   const id=job.remote.slice(5)
   check(validId(id),'Muse 任务编号无效')
   const task=await call('/'+id)
   check((task.id??task.task_id)===id,'Muse 任务编号不匹配')
   const complete=['completed','succeeded','done','success'].includes(task.status)
   if(!complete&&!['failed','error','cancelled','canceled'].includes(task.status)){
     check(['queued','pending','processing','running','in_progress'].includes(task.status),'Muse 任务状态未知')
     return job
   }
   const urls=complete?[media(task.url||task.result?.url||task.video?.url)]:[]
   await db.prepare("UPDATE studio_jobs SET status=?,urls=? WHERE id=? AND owner=? AND status='processing'").run(complete?'completed':'failed',JSON.stringify(urls),job.id,job.owner)
   return db.prepare('SELECT * FROM studio_jobs WHERE id=?').get(job.id)
 }
 return {available,create,query,media}
}
