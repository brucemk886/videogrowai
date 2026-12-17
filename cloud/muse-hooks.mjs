import {randomUUID,randomBytes} from 'node:crypto'
import {Buffer} from 'node:buffer'
import {sha} from './crypto.mjs'
import {museInput} from '../muse.mjs'
import {check} from './auth.mjs'

const origin='https://videogrowai.com'
const pending="version='muse-hook' AND status='processing'"
const idle="NOT EXISTS(SELECT 1 FROM studio_jobs WHERE owner=? AND "+pending+" AND json_extract(remote,'$.device') IS NOT NULL)"
const next="SELECT id FROM studio_jobs WHERE owner=? AND "+pending+" AND json_extract(remote,'$.device') IS NULL ORDER BY created,rowid LIMIT 1"
const token=()=>randomBytes(32).toString('hex')
const deviceInfo="SELECT device,seen FROM muse_devices WHERE owner=?"
export async function manageMuse(db,bucket,d,s,verify){
 check(s.role==='admin'&&!s.reset&&bucket,'仅管理员可使用 Muse 设备',403)
 const owner=s.id
 await verify()
 if(d.action==='bind'){
   const key=token(),device=randomUUID()
   await db.run('INSERT OR REPLACE INTO muse_devices(owner,device,digest) VALUES(?,?,?)',owner,device,sha(key))
   return {device,key}
 }
 if(d.action==='revoke'){
   await db.run('DELETE FROM muse_devices WHERE owner=? AND device=?',owner,d.device)
   return {ok:true}
 }
 if(d.action==='stop'){
   const job=await db.first("UPDATE studio_jobs SET status='failed' WHERE owner=? AND id=? AND "+pending+" RETURNING remote",owner,d.id)
   check(job,'任务状态已变化')
   await clearRefs(bucket,JSON.parse(job.remote))
   return {ok:true}
 }
 const device=await db.first(deviceInfo,owner)
 if(d.action==='info')return {device}
 check(d.action==='create'&&device?.seen,'请先完成 Muse 设备验证')
 const {size,duration,prompt,images}=museInput(d)
 const id=randomUUID(),meta={size,duration,ref:token(),media:token(),count:images.length}
 for(const [i,v] of images.entries()){
   const [prefix,data]=v.split(',')
   await bucket.put('refs/'+meta.ref+'/'+i,Buffer.from(data,'base64'),{httpMetadata:{contentType:prefix.slice(5,-7)}})
 }
 await db.run("INSERT INTO studio_jobs VALUES(?,?,'movie','muse-hook',?,?,?,'processing','[]','[]')",id,owner,JSON.stringify(meta),prompt,Date.now())
 return {id}
}
async function clearRefs(bucket,meta){
 if(meta.count)await bucket.delete(Array.from({length:meta.count},(_,i)=>'refs/'+meta.ref+'/'+i)).catch(()=>{})
}
async function playback(req,bucket,key){
 const object=await bucket.get('videos/'+key,{range:req.headers})
 check(object,'文件不存在',404)
 const headers=new Headers({'Content-Type':'video/mp4','Accept-Ranges':'bytes','Cache-Control':'private, max-age=300','X-Content-Type-Options':'nosniff'})
 const {offset,length}=object.range||{}
 if(length)headers.set('Content-Range','bytes '+offset+'-'+(offset+length-1)+'/'+object.size)
 headers.set('Content-Length',String(length||object.size))
 return new Response(req.method==='HEAD'?null:object.body,{status:length?206:200,headers})
}
export async function museRoute(req,db,bucket,send){
 const url=new URL(req.url),path=url.pathname.slice(6),method=req.method
 check(bucket,'未开启',404)
 if(['HEAD','GET'].includes(method)&&/^media\/[a-f0-9]{64}\.mp4$/.test(path))return playback(req,bucket,path.slice(6))
 if(path==='status'&&method==='GET'){
   const device=url.searchParams.get('device')
   if(!/^[0-9a-f-]{36}$/.test(device))return send({has_task:false})
   const row=await db.first("SELECT d.owner FROM muse_devices d JOIN users u ON u.id=d.owner WHERE d.device=? AND d.seen>0 AND u.enabled=1 AND u.reset=0 AND u.role='admin'",device)
   return send({has_task:!!row&&!!await db.first("SELECT 1 WHERE "+idle+" AND EXISTS("+next+")",row.owner,row.owner)})
 }
 const key=req.headers.get('authorization')?.match(/^Bearer ([a-f0-9]{64})$/)?.[1]
 const dev=key&&await db.first("SELECT d.* FROM muse_devices d JOIN users u ON u.id=d.owner WHERE d.digest=? AND u.enabled=1 AND u.reset=0 AND u.role='admin'",sha(key))
 check(dev,'设备认证失败',401)
 const {owner,device}=dev
 await db.run('UPDATE muse_devices SET seen=? WHERE device=?',Date.now(),device)
 if(method==='GET'&&path==='verify')return send({device})
 if(method==='POST'&&path==='claim'){
   const job=await db.first("UPDATE studio_jobs SET remote=json_set(remote,'$.device',?,'$.started',?) WHERE id=("+next+") AND "+idle+" AND EXISTS(SELECT 1 FROM muse_devices WHERE device=?) RETURNING id,prompt,remote",device,Date.now(),owner,owner,device)
   if(!job)return send({task:null})
   const {duration,size,count}=JSON.parse(job.remote)
   return send({task:{task_id:job.id,prompt:job.prompt,duration,aspect_ratio:size,count}})
 }
 const id=url.searchParams.get('id')
 check(id&&/^[0-9a-f-]{36}$/.test(id),'无效任务')
 const job=await db.first("SELECT status,remote FROM studio_jobs WHERE owner=? AND id=? AND version='muse-hook' AND json_extract(remote,'$.device')=?",owner,id,device)
 check(job,'任务不存在',404)
 const meta=JSON.parse(job.remote),file=meta.media+'.mp4',object='videos/'+file
 if(method==='GET'&&path==='task')return send({status:job.status,uploaded:!!await bucket.head(object)})
 if(method==='POST'&&path==='complete'&&job.status==='completed')return send({ok:true})
 check(job.status==='processing','任务已关闭',409)
 if(method==='GET'&&path==='reference'){
   const i=url.searchParams.get('index')
   check(/^[0-3]$/.test(i)&&Number(i)<meta.count,'图片编号无效')
   const ref=await bucket.get('refs/'+meta.ref+'/'+i)
   check(ref,'图片已失效',404)
   return new Response(ref.body,{headers:{'Content-Type':ref.httpMetadata.contentType,'Cache-Control':'no-store'}})
 }
 if(method==='PUT'&&path==='upload'){
   const n=Number(req.headers.get('content-length'))
   check(req.body&&n>=32&&n<=95000000&&req.headers.get('content-type')==='video/mp4','请上传不超过 95 MB 的 MP4')
   if(!await bucket.head(object))await bucket.put(object,req.body,{onlyIf:{etagDoesNotMatch:'*'},httpMetadata:{contentType:'video/mp4'}})
   return send({ok:true})
 }
 check(method==='POST'&&['complete','fail'].includes(path),'未知操作',404)
 const done=path==='complete'
 if(done){
   const head=await bucket.get(object,{range:{offset:0,length:16}})
   if(!head||Buffer.from(await head.arrayBuffer()).toString('ascii',4,8)!=='ftyp'){
     if(head)await bucket.delete(object)
     throw Error('请重新上传有效 MP4')
   }
 }
 const urls=done?[origin+'/muse/media/'+file]:[]
 const result=await db.first("UPDATE studio_jobs SET status=?,urls=? WHERE id=? AND "+pending+" AND EXISTS(SELECT 1 FROM muse_devices WHERE device=?) RETURNING id",done?'completed':'failed',JSON.stringify(urls),id,device)
 check(result,'任务已变化',409)
 await clearRefs(bucket,meta)
 return send({ok:true})
}
