import {museClient} from './muse.mjs'
import {analyzeVideo,videoLibrary,expandReference} from './reference-video.mjs'
import {parseCanvas} from './canvas.mjs'
import {enqueueImage,regenerateImage,station} from './canvas-queue.mjs'
import {optimize} from './hydrogen.mjs'
import {batches} from './batch.mjs'
import {products,productFiles} from './products.mjs'
import {Buffer} from 'node:buffer'
import {official} from './symphony-api.mjs'
import {ENDPOINTS,libraryPage,getGenerationImageAssets} from './studio-library.mjs'
import {uploadImageToCreativeStudio,transport,libraryLookup} from './studio-upload.mjs'
import {createHash,randomUUID} from 'node:crypto'


import {allowed,permit} from './permissions.mjs'
import {extractVideoAssets,extractImageAssets,generateR2V,generateI2IImage,generateT2V,generateI2V,extractTaskId,parseTaskStatus} from './symphony-core.mjs'

export const uploadSchema='CREATE TABLE IF NOT EXISTS studio_upload_cache (cacheKey TEXT PRIMARY KEY, payload TEXT NOT NULL, expires INTEGER NOT NULL)'
// The expires column now marks the next link check, not eviction.
async function usableImage(request,value){
 const url=new URL(value)
 if(url.port||!/[.](tiktokcdn(-us|-eu)?|tiktok|tiktokv|byteoversea|byteimg|ibyteimg|ibytedtos|bytepluscdn|bytedance|ttwstatic)[.]com$/.test(url.hostname))return false
 const response=await request(url,{method:'GET',headers:{Range:'bytes=0-31'},redirect:'error',signal:AbortSignal.timeout(4000)})
 const valid=response.ok&&response.headers.get('content-type')?.startsWith('image/')
 await response.body?.cancel()
 return valid
}
export async function productImages(db,scope,files,upload,{protect,unprotect},request,now=Date.now(),lookup){
 const prefix='img2:'+createHash('sha256').update(scope).digest('hex')+':'
 const keys=files.map(file=>prefix+createHash('sha256').update(file).digest('hex'))
 const tasks=new Map()
 async function resolve(key,index){
   let record,reused=false
   try{
     const row=await db.prepare('SELECT payload,expires FROM studio_upload_cache WHERE cacheKey=?').get(key)
     if(row){
       const cached=JSON.parse(unprotect(row.payload))
       if(https(cached.url)){
         if(row.expires>now)return {url:cached.url,reused:true}
         if(await usableImage(request,cached.url).catch(()=>false))record=cached
         else if(lookup){
           const fresh=await lookup(cached)
           if(https(fresh?.url)&&await usableImage(request,fresh.url))record=fresh
         }
         reused=!!record
       }
     }
   }catch{} // A failed probe can only trigger a material upload, never a generation retry.
   if(!record)record=await upload(files[index],index)
   try{
     await db.prepare('INSERT OR REPLACE INTO studio_upload_cache VALUES(?,?,?)').run(key,protect(JSON.stringify(record)),now+900000)
   }catch{} // Cache writes are optional.
   return {url:record.url,reused}
 }
 const entries=await Promise.all(keys.map((key,i)=>{
   if(!tasks.has(key))tasks.set(key,resolve(key,i))
   return tasks.get(key)
 }))
 return {urls:entries.map(e=>e.url),reused:entries.every(e=>e.reused)}
}
const base='https://ads.tiktok.com'
function check(ok,message){if(!ok)throw Error(message)}
function https(value){
 try{const u=new URL(value);return u.protocol==='https:'&&!u.username&&!u.password}catch{return false}
}
function profile(raw,previous){
 const value=String(raw?.cookieString||raw?.cookie||'').trim().replace(/^Cookie:\s*/i,'')||Object.entries(raw?.cookies||{}).map(([k,v])=>k+'='+v).join('; ')
 const deviceId=String(raw.deviceId||previous?.deviceId||('7'+Array.from({length:18},()=>Math.floor(Math.random()*10)).join('')))
 check(value.includes('=')&&value.length<=24000&&!/[\r\n]/.test(value)&&/^(?:\d{5,30})$/.test(deviceId),'请检查登录配置和设备编号')
 return {deviceId,cookieString:value}
}
export function client(config,request){

 const cookies=Object.fromEntries(config.cookieString.split(';').map(v=>v.trim().split(/=(.*)/s)))
 async function call(path,body,params={},extra={}){
   const url=new URL(path,base)
   check(url.origin===base,'无效的服务地址')
   url.search=new URLSearchParams({aid:'585599',app_name:'creative_aio_client',device_platform:'web',
     device_id:config.deviceId,did:config.deviceId,...params,_t:Date.now()})
   const r=await request(url,{method:body?'POST':'GET',redirect:'error',signal:AbortSignal.timeout(30000),
     headers:{'Content-Type':'application/json',Origin:base,Referer:base+'/creative/creativestudio/create',
       Cookie:config.cookieString,'X-CSRFToken':cookies.csrftoken||'','X-TT-Token':cookies.msToken||'',...(path.startsWith('/CreativeOne/SymphonyCanvas/')?{'Agw-Js-Conv':'str'}:{}),...extra},
     body:body?JSON.stringify(body):undefined}).catch(e=>{
       const code=e.name==='TimeoutError'?'TIMEOUT':String(e.cause?.code||'')
       const detail=/^[A-Z_0-9]{1,48}$/.test(code)?' ('+code+')':''
       throw Error('连接 Symphony 失败'+detail+'，请检查网络及 Windows 系统代理')
     })
   check(r.ok,(path.startsWith('/CreativeOne/SymphonyCanvas/')?'画布 '+path.split('/').pop()+' ':'')+'Symphony 返回 HTTP '+r.status+([401,403].includes(r.status)?'，请检查登录状态或访问权限':''))
   const data=await (path.startsWith('/CreativeOne/SymphonyCanvas/')?r.text().then(parseCanvas):r.json()).catch(()=>null)
   const code=data?.code??data?.status_code??data?.BaseResp?.StatusCode??data?.data?.BaseResp?.StatusCode
   check(data&&typeof data==='object','Symphony 未返回有效数据')
   if(Number(code)===38002001)throw Error('Symphony 未确认登录（38002001），请重新登录并更新账号配置')
   check(code==null||[0,200].includes(Number(code)),Number(code)===10001114?'今日生成额度已用完':'Symphony 拒绝请求，错误码 '+Number(code))
   return data
 }
 return {
   verify:async()=>{
     const r=await call('/CreativeOne/Client/ClientGetUserInfo')
     check(r.userInfo||r.UserInfo||r.data?.userInfo||r.data?.user_info||r.data?.userId||r.data?.user_id||r.user_id||r.userId||r.data?.UserInfo,'未能确认 Symphony 登录身份，请检查账号配置')
   },
   transport:transport(request),
   uploadHeaders:{Cookie:config.cookieString,'X-CSRFToken':cookies.csrftoken||'','X-TT-Token':cookies.msToken||'',Origin:base,Referer:base+'/creative/creativestudio/create'},
   get:(path,opts)=>call(path,null,opts?.params,opts?.headers),
   markUsed(){},
   post:(path,body,opts)=>call(path,body,{},opts?.headers),
   query:id=>call('/creative_bff_i18n/api/cue/generate-task/check',null,{task_id:id})
 }
}
function media(r,kind){
 const data=r.data||r
 if(kind==='image'){
   const rows=data.draft_infos||data.draftInfos||data.assets||data.images
   const urls=Array.isArray(rows)?rows.flatMap(row=>typeof row==='string'?[row]:extractImageAssets(row).map(a=>a.imageUrl)):[]
   return [...new Set((urls.length?urls:extractImageAssets(data).map(a=>a.imageUrl)).filter(https))].slice(0,8)
 }
 const extracted=extractVideoAssets(data).map(a=>a.videoUrl)
 const rows=data.draft_infos||data.draftInfos||data.assets||data.videos||data.images||[]
 return [...new Set([...extracted,data,...(Array.isArray(rows)?rows:[])].map(a=>typeof a==='string'?a:kind==='image'?
   a?.imageUrl||a?.image_url||a?.imageSrcSet?.origin||a?.image_src_set?.origin||a?.imageSrcSet?.webp||a?.image_src_set?.webp||a?.previewLink:
   a?.videoUrl||a?.video_url||a?.playUrl||a?.play_url||a?.previewLink||a?.preview_link).filter(https))].slice(0,8)
}
export async function readBalance(config,useOfficial,api,request){
     const result=useOfficial?await official(config,request).credits():await api.get('/CreativeOne/SymphonyPlatform/QueryUserCreditAccount')
     const data=result.data||result
     const wallet=data.user_credit_account||data
     const raw=useOfficial?(wallet.bonus_credits_balance??wallet.bonus_credit_balance??wallet.bonus_credits?.balance??wallet.bonus_credits??wallet.credit_balance??wallet.balance??wallet.credits):wallet.credits
     check(['number','string'].includes(typeof raw)&&String(raw).trim()&&Number.isFinite(Number(raw)),'平台未返回可用积分')
     return Number(raw)
   }

// Keep the original output index even when only part of a generation was published.
export async function publicationSources(db,s,d){
 if(d.sources===undefined)return undefined
 const refs=d.sources
 check(Array.isArray(refs)&&refs.length&&refs.every(r=>typeof r?.id==='string'&&Number.isInteger(r.index)&&r.index>=0),'素材编号无效')
 const rows=await db.prepare(`SELECT j.owner,j.kind,j.urls,r.value AS ref FROM json_each(?) r
   JOIN studio_jobs j ON j.id=json_extract(r.value,'$.id') WHERE j.status='completed'`).all(JSON.stringify(refs))
 permit(rows.length===refs.length)
 for(const row of rows){
   permit((s.role==='admin'||row.owner===s.id)&&allowed(s,row.kind))
   check(row.kind===(d.kind==='image'?'image':'movie'),'所选素材与发布类型不一致')
   const url=JSON.parse(row.urls)[JSON.parse(row.ref).index]
   check(https(url)&&(row.kind==='image'||(refs.length===1&&url===d.video)),'请重新选择生成素材')
 }
 return refs.map(({id,index})=>({id,index}))
}

// Numeric account aliases may carry a private suffix such as "2-8000".
const accountNumber=name=>/^(?:seedance|账号)?\s*([1-9]\d?)(?:[-_ ].*)?$/i.exec(name?.trim())?.[1]
function priority(a,kind){
 const number=accountNumber(a.name)
 if(kind==='movie')return number==='2'?0:1
 return number==='1'?0:a.enabled&&a.mode==='seedance'?2:1
}
const publishedOutputs=`WITH excluded AS (
 SELECT job AS id,slot FROM result_dismissals WHERE viewer=?
 UNION ALL
 SELECT json_extract(q.plan,'$.origin') AS id,json_extract(q.plan,'$.originIndex') AS slot FROM creative_queue q
 JOIN studio_jobs j ON j.id=q.id AND j.status='completed' AND json_array_length(j.urls)>0
 WHERE json_extract(q.plan,'$.origin') IS NOT NULL
), replaced AS (
 SELECT id,json_group_array(DISTINCT slot) AS slots FROM excluded GROUP BY id
), published AS (
 SELECT json_extract(r.value,'$.id') AS jobId,
        json_group_array(DISTINCT json_extract(r.value,'$.index')) AS indices
 FROM jobs t, json_each(t.entry,'$.sources') r
 WHERE CAST(json_extract(t.entry,'$.status') AS INTEGER)=3
 GROUP BY jobId
) `

export function studioService(db,request,{protect,unprotect},kieKey,canvasOnly=true,env={}){
 const muse=museClient(env,request)
 const profiles=owner=>db.prepare('SELECT accountId,name,mode,enabled,version,ttoId,web FROM studio_profiles WHERE owner=? ORDER BY rowid').all(owner)
 const byId=(owner,id)=>db.prepare('SELECT * FROM studio_profiles WHERE owner=? AND accountId=?').get(owner,id)
 function videoIds(result){
   const data=result.data||result
   const rows=data.draft_infos||data.draftInfos||data.assets||data.videos||[]
   return JSON.stringify([...new Set([data,...(Array.isArray(rows)?rows:[]),...extractVideoAssets(data)]
     .map(v=>v?.vid||v?.videoId||v?.video_id||v?.Vid).filter(v=>typeof v==='string'&&/^[a-zA-Z0-9_-]{1,160}$/.test(v)))].slice(0,8))
 }
 const publicJob=job=>({...(job.seedanceNumber?{seedanceNumber:job.seedanceNumber}:{}),...(job.kind==='movie'?{videoSource:['muse','muse-hook'].includes(job.version)?'Muse':'Seedance'}:{}),...(job.videoGroup?{videoGroup:job.videoGroup}:{}),...(job.version==='muse-hook'?{nativeMuse:true,claimed:!!JSON.parse(job.remote).device}: {}),official:job.remote?.startsWith("api2:"),id:job.id,prompt:job.prompt,created:job.created,status:job.status,urls:JSON.parse(job.urls),vids:JSON.parse(job.vids)})
 const pending=new Set()
 return async function handle(path,d,s,verify,batch){
   if(path==='/studio/reference-ideas')return expandReference(db,d,s,verify,request,kieKey)
   if(path==='/studio/reference-video')return analyzeVideo(db,d.bytes,s,verify,request,kieKey)
   if(path==='/studio/reference-library')return videoLibrary(db,d,s)
   if(path==='/studio/batch-prompts'||path==='/studio/batch-hydrogen')return optimize(db,d,s,verify,request,kieKey)
   if(path.startsWith('/studio/batch-')&&!(canvasOnly&&path==='/studio/batch-add'&&d.kind==='image'))return batches(db,path,d,s)
   if(path.startsWith('/studio/product'))return products(db,path,d,s)
   if(['/studio/credits','/studio/connect','/studio/configure','/studio/remove'].includes(path))permit(s.role==='admin')
   if(path==='/studio/muse-draft'){
     permit(allowed(s,'movie'))
     const job=await db.prepare("SELECT j.owner,j.prompt,j.version,j.status,j.remote,q.product,q.plan FROM studio_jobs j LEFT JOIN creative_queue q ON q.id=j.id AND q.owner=j.owner WHERE j.id=? AND j.kind='movie' AND j.version IN ('muse','muse-hook')").get(d.id)
     permit(job&&(job.owner===s.id||s.role==='admin'))
     const native=job.version==='muse-hook',meta=native?JSON.parse(job.remote):{}
     const draft={prompt:job.prompt,status:job.status,native,size:meta.size,duration:meta.duration,count:meta.count,images:[]}
     if(meta.count){
       const plan=JSON.parse(job.plan||'{}')
       if(job.product&&plan.refs?.length===meta.count){
         const row=await db.prepare('SELECT photo FROM products WHERE id=? AND edited=?').get(job.product,plan.edited)
         if(row?.photo){
           const photos=row.photo.startsWith('[')?JSON.parse(row.photo):[row]
           const images=plan.refs.map(i=>photos[i]?.photo)
           if(images.every(Boolean))draft.images=images
         }
       }
       if(!draft.images.length&&job.status==='processing'&&env.MUSE_MEDIA){
         const images=await Promise.all(Array.from({length:meta.count},async(_,i)=>{
           const file=await env.MUSE_MEDIA.get('refs/'+meta.ref+'/'+i)
           if(file)return 'data:'+file.httpMetadata.contentType+';base64,'+Buffer.from(await file.arrayBuffer()).toString('base64')
         }))
         if(images.every(Boolean))draft.images=images
       }
     }
     await verify()
     return draft
   }
   if(path==='/studio/result-reference'){
     permit(allowed(s,'movie')&&allowed(s,'image'))
     const job=await db.prepare("SELECT owner,urls FROM studio_jobs WHERE id=? AND kind='image' AND status='completed'").get(d.id)
     permit(job&&(job.owner===s.id||s.role==='admin'))
     const href=JSON.parse(job.urls)[d.index]
     check(Number.isInteger(d.index)&&d.index>=0&&https(href),'图片不存在，请重新选择生成结果')
     const url=new URL(href)
     check(!url.port&&/[.](tiktokcdn(-us|-eu)?|tiktok|tiktokv|byteoversea|byteimg|ibyteimg|ibytedtos|bytepluscdn|bytedance|ttwstatic)[.]com$/.test(url.hostname),'暂不支持该图片来源，请下载后上传')
     const response=await request(url,{redirect:'error',signal:AbortSignal.timeout(30000)}).catch(()=>null)
     check(response?.status===200&&response.body,'参考图读取失败，请更新图片链接或下载后上传')
     const max=10485760,parts=[]
     let size=0
     const reader=response.body.getReader()
     for(;;){
       const {done,value}=await reader.read()
       if(done)break
       size+=value.length
       if(size>max){await reader.cancel();throw Error('参考图超过 10 MB')}
       parts.push(value)
     }
     const bytes=Buffer.concat(parts)
     const type=bytes.subarray(0,3).toString('hex')==='ffd8ff'?'jpeg':
       bytes.subarray(0,8).toString('hex')==='89504e470d0a1a0a'?'png':
       bytes.toString('ascii',0,4)==='RIFF'&&bytes.toString('ascii',8,12)==='WEBP'?'webp':null
     check(type,'请下载并转为 JPG、PNG 或 WebP 后上传')
     await verify()
     return {image:'data:image/'+type+';base64,'+bytes.toString('base64')}
   }
   if(path==='/studio/download'){
     permit(allowed(s,'movie'))
     const job=await db.prepare("SELECT owner,urls,version FROM studio_jobs WHERE id=? AND kind='movie' AND status='completed'").get(d.id)
     permit(job&&(job.owner===s.id||s.role==='admin'))
     const href=JSON.parse(job.urls)[d.index]
     check(Number.isInteger(d.index)&&https(href),'视频不存在，请刷新生成结果')
     const url=new URL(href)
     if(job.version==='muse-hook'){
       check(env.MUSE_MEDIA&&/^https:\/\/videogrowai\.com\/muse\/media\/[0-9a-f]{64}\.mp4$/.test(href),'Muse 视频地址无效')
       const file=await env.MUSE_MEDIA.get('videos/'+url.pathname.split('/').pop())
       check(file,'Muse 视频已失效')
       await verify()
       return {stream:file.body,size:file.size}
     }
     if(job.version==='muse')muse.media(href)
     else check(!url.port&&/\.(tiktokcdn(-us|-eu)?|tiktok|tiktokv|byteoversea|byteimg|ibyteimg|ibytedtos|bytepluscdn|bytevod|bytedance|ttwstatic)\.com$/.test(url.hostname),'暂不支持该视频域名，请打开视频后另存')
     const response=await request(url,{redirect:'error',signal:AbortSignal.timeout(300000)}).catch(()=>null)
     const mime=response?.headers.get('content-type')?.split(';')[0].trim().toLowerCase()
     check(response?.status===200&&response.body&&['video/mp4','application/mp4','application/octet-stream','binary/octet-stream'].includes(mime),'视频下载失败，请在生成结果中更新链接后重试')
     await verify()
     return {stream:response.body,size:Number(response.headers.get('content-length'))}
   }
   if(path==='/studio/result-image'){
     permit(allowed(s,'image')&&allowed(s,'publish'))
     const job=await db.prepare("SELECT owner,urls FROM studio_jobs WHERE id=? AND kind='image' AND status='completed'").get(d.id)
     permit(job&&(job.owner===s.id||s.role==='admin'))
     const href=JSON.parse(job.urls)[d.index]
     check(Number.isInteger(d.index)&&https(href),'图片已变化，请刷新结果')
     const url=new URL(href)
     check(!url.port&&/\.(tiktokcdn(-us)?\.com|byteimg\.com|ibyteimg\.com|tiktok\.com|byteoversea\.com)$/.test(url.hostname),'仅支持 TikTok 素材域名')
     const response=await request(url,{redirect:'error',signal:AbortSignal.timeout(25000)}).catch(()=>null)
     const type=response?.headers.get('content-type')?.split(';')[0]
     check(response?.ok&&['image/webp','image/png','image/jpeg','image/avif'].includes(type),'无法读取图片，请先更新链接')
     const chunks=[]
     let size=0
     for await(const chunk of response.body){
       size+=chunk.length
       check(size<=20*1024*1024,'单张图片超过 20 MB')
       chunks.push(chunk)
     }
     await verify()
     return {type,bytes:Buffer.concat(chunks)}
   }
   const ids=s.role==='admin'?[]:(s.policy?.studioIds||[])
   const shared=ids.length?await db.prepare("SELECT p.version,p.accountId AS originalId,p.name,p.mode,p.enabled,p.web,p.ttoId IS NOT NULL AS official FROM studio_profiles p JOIN users u ON u.id=p.owner WHERE u.role='admin' AND u.enabled=1 AND p.version IN ("+ids.map(()=>'?').join(',')+") ORDER BY p.rowid").all(...ids):[]
   const delegated=shared.map(a=>({...a,accountId:'shared:'+a.version,shared:true,ttoId:a.official?'shared':null}))
   if(path==='/studio/results-delete'){
     const items=d.items,kinds=['image','movie'].filter(k=>allowed(s,k))
     permit(kinds.length)
     check(Array.isArray(items)&&items.length>0&&items.length<=300&&items.every(v=>typeof v?.id==='string'&&v.id.length>0&&v.id.length<=128&&Number.isInteger(v.index)&&v.index>=-1),'请选择 1–300 个生成结果')
     const keys=JSON.stringify(items.map(({id,index})=>[id,index]))
     await verify()
     // Hide only in this viewer's results. Keep stable source indices for scheduled posts.
     const rows=await db.prepare(`WITH requested AS (
       SELECT DISTINCT json_extract(value,'$[0]') id,json_extract(value,'$[1]') slot FROM json_each(?)
     ), eligible AS (
       SELECT r.id,r.slot FROM requested r
       LEFT JOIN studio_jobs j ON j.id=r.id
       LEFT JOIN creative_queue q ON j.id IS NULL AND q.id=r.id AND q.kind='image' AND q.state='failed' AND json_extract(q.plan,'$.origin') IS NULL
       WHERE (coalesce(j.owner,q.owner)=? OR ?=1) AND coalesce(j.kind,q.kind) IN (SELECT value FROM json_each(?))
         AND CASE WHEN r.slot=-1 THEN (j.status='failed' AND json_array_length(j.urls)=0) OR q.id IS NOT NULL
                  ELSE j.status='completed' AND json_type(j.urls,'$['||r.slot||']')='text' END
     )
     INSERT OR REPLACE INTO result_dismissals(viewer,job,slot)
     SELECT ?,id,slot FROM eligible WHERE (SELECT count(*) FROM eligible)=(SELECT count(*) FROM requested)
     RETURNING slot`).all(keys,s.id,Number(s.role==='admin'),JSON.stringify(kinds),s.id)
     check(rows.length,'所选结果不可用或无权删除，请刷新后重试')
     return {count:rows.length}
   }
   if(path==='/studio/results'){
     const kinds=['image','movie'].filter(k=>allowed(s,k))
     permit(kinds.length&&(!d.kind||kinds.includes(d.kind)))
     const admin=s.role==='admin'
     // Canvas jobs only enter studio_jobs when the image is available.
     const showQueue=canvasOnly&&kinds.includes('image')&&d.kind!=='movie'&&d.publication!=='published'
     const resultsTable=showQueue?`(
       SELECT id,owner,kind,version,remote,prompt,created,status,urls,vids FROM studio_jobs
       UNION ALL
       SELECT q.id,q.owner,q.kind,json_extract(q.plan,'$.station'),'',json_extract(q.plan,'$.prompt'),
              q.created,'canvas:'||q.state,'[]','[]'
       FROM creative_queue q
       WHERE q.kind='image' AND q.state IN ('queued','preparing','sending','uncertain','failed','paused')
         AND json_extract(q.plan,'$.origin') IS NULL AND NOT EXISTS(SELECT 1 FROM studio_jobs done WHERE done.id=q.id)
     )`:'studio_jobs'
     const params=admin?[]:[s.id]
     const scope=(admin?'':'j.owner=? AND ')+'j.kind IN ('+kinds.map(()=>'?').join(',')+')'
     params.push(...kinds)
     const from=' FROM '+resultsTable+' j LEFT JOIN studio_profiles p ON p.version=j.version LEFT JOIN users u ON u.id=j.owner '
     const fields="j.version AS channel,p.owner AS profileOwner,p.accountId,p.name,u.name AS submitter"
     const channels=admin?await db.prepare('SELECT DISTINCT '+fields+from+'WHERE '+scope+' ORDER BY submitter,p.name').all(...params):[]
     params.unshift(s.id)
     const publication=d.publication??'unpublished'
     check(['unpublished','published','all'].includes(publication),'发布状态无效')
     let filter=from+'LEFT JOIN creative_queue cq ON cq.id=j.id AND cq.owner=j.owner LEFT JOIN products pr ON pr.id=cq.product LEFT JOIN published pub ON pub.jobId=j.id LEFT JOIN replaced old ON old.id=j.id WHERE '+scope
     filter+=" AND (old.id IS NULL OR EXISTS(SELECT 1 FROM json_each(j.urls) img WHERE img.key NOT IN (SELECT value FROM json_each(old.slots))"+(publication==='all'?'':" AND img.key "+(publication==='published'?'IN':'NOT IN')+" (SELECT value FROM json_each(pub.indices))")+"))"
     if(d.batch){filter+=' AND cq.batch=?';params.push(String(d.batch))}
     if(d.source==='queue')filter+=" AND cq.id IS NOT NULL AND coalesce(json_extract(cq.plan,'$.single'),0)=0"
     if(d.source==='single')filter+=" AND (cq.id IS NULL OR json_extract(cq.plan,'$.single')=1)"
     if(publication==='published')filter+=' AND pub.jobId IS NOT NULL'
     if(publication==='unpublished')filter+=' AND (pub.jobId IS NULL OR json_array_length(pub.indices)<json_array_length(j.urls))'
     if(d.kind){filter+=' AND j.kind=?';params.push(d.kind)}
     if(admin&&d.channel){filter+=' AND j.version=?';params.push(String(d.channel))}
     const album="json_extract(cq.plan,'$.album')"
     if(d.layout==='album')filter+=' AND '+album+' IS NOT NULL'
     if(d.layout==='single')filter+=' AND '+album+' IS NULL'
     // Page by publication unit so a carousel never straddles two pages.
     const unit="coalesce(json_extract(cq.plan,'$.album.id'),json_extract(cq.plan,'$.video.id'),json_extract(cq.plan,'$.resultRoot'),j.id)"
     const total=(await db.prepare(publishedOutputs+'SELECT count(DISTINCT '+unit+') AS n'+filter).get(...params)).n
     const pages=Math.max(1,Math.ceil(total/12)),page=Math.min(pages,Math.max(1,parseInt(d.page)||1))
     const rows=await db.prepare(publishedOutputs+`
       SELECT * FROM (
         SELECT j.*,pub.indices,old.slots,${album} AS album,json_extract(cq.plan,'$.video') AS videoGroup,
           CASE WHEN json_extract(cq.plan,'$.single')=1 THEN NULL ELSE cq.batch END AS batch,
           json_extract(cq.plan,'$.name') AS productName,pr.id AS boundProduct,pr.sku AS boundSku,json_extract(pr.marketing,'$.titles') AS boundTitles,${fields},
           dense_rank() OVER (ORDER BY coalesce(json_extract(cq.plan,'$.resultCreated'),CASE WHEN json_extract(cq.plan,'$.video.id') IS NOT NULL THEN cq.created END,j.created) DESC,${unit}) AS position
         ${filter}
       ) WHERE position BETWEEN ? AND ? ORDER BY position,json_extract(album,'$.index'),json_extract(videoGroup,'$.index')`).all(...params,(page-1)*12+1,page*12)
     for(const row of rows){
       row.seedanceNumber=accountNumber(row.name)
       if(row.videoGroup)row.videoGroup=JSON.parse(row.videoGroup)
       if(row.album)row.album=JSON.parse(row.album)
       if(row.boundProduct&&row.boundSku)row.binding={id:row.boundProduct,sku:row.boundSku,name:row.productName,titles:JSON.parse(row.boundTitles||'[]')}
     }
     const reruns=rows.length?await db.prepare(`SELECT id,state,error,json_extract(plan,'$.origin') AS sourceId,json_extract(plan,'$.originIndex') AS idx
       FROM creative_queue WHERE json_extract(plan,'$.origin') IN (SELECT value FROM json_each(?))
       ORDER BY created DESC,rowid DESC`).all(JSON.stringify(rows.map(r=>r.id))):[]
     for(const row of rows){
       row.canRegenerate=canvasOnly&&row.kind==='image'&&row.owner===s.id
       row.reruns={}
       for(const r of reruns)if(r.sourceId===row.id)row.reruns[r.idx]??=r
     }
     const canvasPending=rows.some(row=>Object.values(row.reruns).some(r=>['queued','preparing','sending','uncertain'].includes(r.state)))||rows.some(row=>['canvas:queued','canvas:preparing','canvas:sending','canvas:uncertain'].includes(row.status))
     if(!admin)return {canvasPending,channels:[],total,page,pages,jobs:rows.map(row=>({...publicJob(row),canRegenerate:row.canRegenerate,reruns:row.reruns,replaced:JSON.parse(row.slots||"[]"),...(row.batch?{batch:row.batch,productName:row.productName,binding:row.binding,album:row.album||undefined}:{}),published:JSON.parse(row.indices||"[]"),kind:row.kind,active:row.channel==='muse-hook'?true:row.channel==='muse'?muse.available(s):!!row.accountId&&(row.profileOwner===s.id||ids.includes(row.channel))}))}
     for(const row of [...channels,...rows]){
       if(row.channel==='muse-hook'){row.name='Muse 原生';row.accountId='Hooks'}
       if(row.channel==='muse'){row.name='Muse';row.accountId='muse'}
       const share=delegated.find(a=>a.version===row.channel)
       if(share){row.originalId=share.originalId;row.accountId=share.accountId}
       else if(!admin&&row.profileOwner!==s.id){row.accountId=null;row.name=null}
       delete row.profileOwner
     }
     return {canvasPending,channels,total,page,pages,jobs:rows.map(row=>({...publicJob(row),canRegenerate:row.canRegenerate,reruns:row.reruns,replaced:JSON.parse(row.slots||"[]"),...(row.batch?{batch:row.batch,productName:row.productName,binding:row.binding,album:row.album||undefined}:{}),published:JSON.parse(row.indices||"[]"),kind:row.kind,canStopMuse:row.owner===s.id&&row.version==='muse-hook',channel:row.channel,originalId:row.originalId,accountId:row.accountId,name:row.name,submitter:row.submitter,active:row.channel==='muse'?muse.available(s):!!row.accountId}))}
   }
   const kind=d.kind
   permit(['image','movie'].includes(kind)&&allowed(s,kind))
   if(path==='/studio/muse-create'){
     permit(kind==='movie')
     return muse.create(db,d,s,verify)
   }
   const owner=s.id,accounts=[...await profiles(owner),...delegated]
   const auto=!!batch||s.role!=='admin'
   const pool=accounts.filter(a=>kind==='image'?a.web:a.enabled&&a.mode==='seedance'&&(a.web||a.ttoId))
   pool.sort((a,b)=>priority(a,kind)-priority(b,kind))
   const webPool=pool.filter(a=>a.web)
   const officialOnly=kind==='movie'&&pool.length>0&&pool.every(a=>a.ttoId)
   if(path.startsWith('/studio/canvas-')){
     permit(kind==='image'&&s.role==='admin')
     return station(db,path,d,s,verify,async()=>{
       const row=await byId(owner,d.accountId)
       permit(row?.web)
       const config=JSON.parse(unprotect(row.profile))
       return readBalance(config,false,client(config,request),request)
     },request)
   }
   if(canvasOnly&&kind==='image'&&['/studio/create','/studio/batch-add','/studio/regenerate'].includes(path)){
     check(!batch,'画布任务由在线画布领取')
     check(webPool.some(a=>s.role==='admin'||a.shared),'请联系管理员分配生成账号')
     if(path==='/studio/batch-add')return batches(db,path,d,s)
     await verify()
     if(path==='/studio/regenerate')return regenerateImage(db,d,s)
     return enqueueImage(db,d,s)
   }
   const id=d.accountId??(accounts.length===1?accounts[0].accountId:'default')
   if(path==='/studio/list'){
     const rows=await db.prepare('SELECT * FROM studio_jobs WHERE owner=? AND kind=? ORDER BY created DESC LIMIT 50').all(owner,kind)
     if(auto)return {hookReady:!!env.MUSE_MEDIA,museReady:muse.available(s),connected:!!pool.length,accounts:[],automatic:pool.length?{web:!!webPool.length,officialOnly}:null,
       jobs:rows.map(row=>({...publicJob(row),active:row.version==='muse-hook'?true:row.version==='muse'?muse.available(s):accounts.some(a=>a.version===row.version)}))}
     accounts.sort((a,b)=>priority(a,kind)-priority(b,kind))
     return {hookReady:!!env.MUSE_MEDIA,museReady:muse.available(s),connected:!!accounts.length,accounts:accounts.map(({version,...item})=>item),jobs:rows.map(row=>{
       if(row.version==='muse-hook')return {...publicJob(row),active:true,museAccount:JSON.parse(row.remote).account,name:JSON.parse(row.remote).account||'Muse 原生',accountId:'Hooks'}
       if(row.version==='muse')return {...publicJob(row),active:muse.available(s),name:'Muse',accountId:'muse'}
       const match=accounts.find(a=>a.version===row.version)
       return {...publicJob(row),active:!!match,accountId:match?.accountId,name:match?.name}
     })}
   }
   if(path==='/studio/connect'){
     const raw=d.profile||{}
     const accountId=String(raw.id||d.accountId||'default').trim()
     check(/^[a-zA-Z0-9_-]{1,48}$/.test(accountId),'账号 ID 支持 1–48 位字母、数字、下划线和短横线')
     const existing=await byId(owner,accountId)
     check(!existing||d.replace===true,'账号 ID 已存在，请选择更新登录或换一个 ID')
     const old=existing?JSON.parse(unprotect(existing.profile)):{}
     const hasWeb=raw.cookieString||raw.cookie||raw.cookies
     const data=hasWeb?profile(raw,old):{...old}
     if(old.accessToken)Object.assign(data,{accessToken:old.accessToken,ttoId:old.ttoId})
     if(raw.accessToken||raw.ttoId){
       permit(allowed(s,'movie'))
       data.ttoId=String(raw.ttoId||'').trim()
       data.accessToken=String(raw.accessToken||'').trim()
       check(!old.ttoId||old.ttoId===data.ttoId,'更换 TTO ID 请新增账号，以保留原任务关联')
       await official(data,request).verify()
     }
     check(hasWeb||raw.accessToken,'请填写登录配置或 API 授权')
     const name=String(raw.name||existing?.name||accountId).trim().slice(0,64)||accountId
     const mode=raw.generationMode||existing?.mode||'seedance'
     check(['agent','seedance'].includes(mode),'生成能力无效')
     if(hasWeb)await client(data,request).verify()
     await verify()
     check((await byId(owner,accountId))?.version===existing?.version,'账号已变更，请刷新')
     const version=existing?.version||randomUUID()
     await db.prepare('INSERT OR REPLACE INTO studio_profiles(owner,accountId,name,mode,enabled,profile,version,ttoId,web) VALUES(?,?,?,?,?,?,?,?,?)').run(owner,accountId,name,mode,raw.taskAssignmentEnabled===undefined?(existing?.enabled??1):Number(raw.taskAssignmentEnabled!==false),protect(JSON.stringify(data)),version,data.ttoId||null,+!!data.cookieString)
     return {connected:true,accountId}
   }
   if(path==='/studio/query'){
     const job=await db.prepare('SELECT * FROM studio_jobs WHERE id=? AND kind=?').get(d.id,kind)
     permit(job&&(job.owner===owner||s.role==='admin'))
     if(job.version==='muse-hook')return publicJob(job)
     if(job.version==='muse')return publicJob(await muse.query(db,job,s))
     const source=await db.prepare('SELECT profile,owner FROM studio_profiles WHERE version=?').get(job.version)
     permit(source&&(source.owner===job.owner||delegated.some(a=>a.version===job.version)||s.role==='admin'&&!!await db.prepare("SELECT id FROM users WHERE id=? AND role='admin' AND enabled=1").get(source.owner)))
     permit(source)
     if(job.status!=='processing'&&!(job.status==='completed'&&job.remote&&(job.urls==='[]'||d.refresh)))return publicJob(job)
     const config=JSON.parse(unprotect(source.profile))
     if(job.remote.startsWith('api2:')){
       const {status,url}=await official(config,request).query(job.remote.slice(5))
       await verify()
       if(status==='completed')check(https(url),'官方 API 暂未返回可用视频链接，请稍后刷新')
       job.status=status
       job.urls=JSON.stringify(status==='completed'?[url]:[])
       await db.prepare('UPDATE studio_jobs SET status=?,urls=? WHERE id=? AND owner=?').run(status,job.urls,job.id,job.owner)
       return publicJob(job)
     }
     const web=client(config,request)
     let result
     try{result=await web.query(job.remote)}
     catch(e){
       if(kind!=='movie')throw e
       result={}
     }
     await verify()
     let status=parseTaskStatus(result,'generate')
     let urls=status==='completed'?media(result,kind):[]
     if(kind==='movie'&&!urls.length){
       const history=await web.post(ENDPOINTS.getHistoryTasks,{pageOffset:0,pageLimit:100,edited:false,sorted:2},{headers:{'Agw-Js-Conv':'str','x-creative-source':'cue/i2v'}})
       await verify()
       const drafts=(history.data||history).draft_infos||[]
       const matches=drafts.filter(a=>{
         if(Number(a.draftType)!==1||Number(a.draftTaskStatus)!==0)return false
         let extra=a.extra
         if(typeof extra==='string')try{extra=JSON.parse(extra)}catch{extra=null}
         const remote=extra?.vg_async_task?.async_task_id||a.taskId||a.task_id
         return !!remote&&String(remote)===job.remote&&https(a.videoInfo?.playUrl)
       })
       if(matches.length){
         urls=[...new Set(matches.map(a=>a.videoInfo.playUrl))].slice(0,8)
         result={draft_infos:matches}
         status='completed'
       }
     }
     if(kind==='image'&&!urls.length&&status!=='failed'){
       const {assets}=await getGenerationImageAssets(web,{limit:100})
       await verify()
       const matching=assets.filter(a=>String(a.raw.taskId??a.raw.task_id)===job.remote&&a.status==='ready'&&https(a.imageUrl))
       urls=[...new Set(matching.map(a=>a.imageUrl))]
       if(urls.length)status='completed'
     }
     if(job.status==='completed'&&!urls.length)return publicJob(job)
     job.status=status==='completed'&&!urls.length?'processing':status
     if(urls.length)job.urls=JSON.stringify(urls)
     if(kind==='movie'&&job.status==='completed')job.vids=videoIds(result)
     await db.prepare('UPDATE studio_jobs SET status=?,urls=?,vids=? WHERE id=? AND owner=? AND (status=? OR ?=1)').run(job.status,job.urls,job.vids,job.id,job.owner,'processing',Number(urls.length>0))
     return publicJob(job)
   }
   const imageCount=d.imageCount===undefined?1:d.imageCount
   if(kind==='image')check([1,2,3,4].includes(imageCount),'出图张数须为 1–4 张')
   const preparationStart=Date.now()
   const files=batch?.files??(path==='/studio/create'&&d.productRefs?await productFiles(db,d.productRefs,kind,s):[])
   const loadProfile=a=>db.prepare('SELECT * FROM studio_profiles WHERE version=?').get(a.version)
   const index=d.poolIndex??0
   let account,prepared
   if(!auto)account=await byId(owner,id)
   else if(path==='/studio/create'){
     const variant=d.variant??'standard',seconds=Number(d.duration)
     const cost=kind==='image'?4:({standard:5,fast:3,mini:2})[variant]*seconds
     check(Number.isFinite(cost)&&cost>0,'请检查模型和时长')
     let unknown=false,compatible=false
     for(const candidate of pool){
       if(files.length&&!candidate.web)continue
       const officialVideo=kind==='movie'&&!!candidate.ttoId
       if(officialVideo&&variant!=='standard'&&d.type!=='R2V')continue
       if(Array.isArray(d.videos)&&d.videos.some(v=>https(v)!==officialVideo))continue
       compatible=true
       try{
         const row=await loadProfile(candidate)
         const config=JSON.parse(unprotect(row.profile))
         const api=config.cookieString?client(config,request):null
         const balance=await readBalance(config,officialVideo,api,request)
         if(balance<cost)continue
         prepared={config,api};account=row;break
       }catch{unknown=true}
     }
     check(compatible,'暂无可用的生成配置，请联系管理员')
     check(account,unknown?'暂时无法确认可用额度，请联系管理员':'当前生成额度不足，请联系管理员')
     await verify()
   }else{
     permit(['/studio/library','/studio/upload'].includes(path))
     const selected=webPool[path==='/studio/library'?index:0]
     check(Number.isSafeInteger(index)&&index>=0&&selected,'暂时无法读取素材库，请联系管理员')
     account=await loadProfile(selected)
   }
   check(account,'请选择已导入或获授权的 Symphony 账号')
   if(path==='/studio/remove'){
     await db.prepare('DELETE FROM studio_profiles WHERE owner=? AND accountId=?').run(owner,id)
     return {}
   }
   if(path==='/studio/configure'){
     check(['seedance','agent'].includes(d.mode)&&typeof d.enabled==='boolean','账号设置无效')
     await db.prepare('UPDATE studio_profiles SET name=?,mode=?,enabled=? WHERE owner=? AND accountId=?').run(String(d.name||account.name).trim().slice(0,64),d.mode,+d.enabled,owner,id)
     return {}
   }
   const config=prepared?.config??JSON.parse(unprotect(account.profile))
   const useOfficial=kind==='movie'&&!!config.accessToken
   check(config.cookieString||(useOfficial&&['/studio/create','/studio/credits'].includes(path)),'使用图片生成或网页素材库需要先添加 Symphony 网页登录')
   const api=prepared?.api??(config.cookieString?client(config,request):null)
   if(path==='/studio/credits'){
     return {balance:await readBalance(config,useOfficial,api,request)}
   }
   if(path==='/studio/library'){
     const {source='generations',page=1,advertiserIndex=0,video=false}=d
     check(['ads_manager','uploads','generations'].includes(source)&&Number.isSafeInteger(page)&&page>0&&Number.isSafeInteger(advertiserIndex)&&advertiserIndex>=0,'素材分页无效')
     if(video)permit(kind==='movie')
     let result
     try{result=await libraryPage(api,source,video,page,advertiserIndex)}
     catch(e){if(!auto)throw e;result={items:[],warning:'部分素材暂时无法读取'}}
     if(auto&&webPool.length>1)result.next=result.next?{...result.next,poolIndex:index}:index+1<webPool.length?{poolIndex:index+1}:null
     await verify()
     const items=result.items.map(({name,url,vid,cover})=>({name,url:https(url)?url:undefined,vid:/^[a-zA-Z0-9_-]{1,160}$/.test(vid||'')?vid:undefined,cover:https(cover)?cover:undefined}))
     return {...result,items:items.filter(a=>video?((auto?officialOnly:useOfficial)?a.url:a.vid):a.url)}
   }
   if(path==='/studio/upload'){
     const binary=d.bytes instanceof Uint8Array
     const match=binary?/^image\/(jpeg|png|webp)$/.exec(d.mime):/^data:image\/(jpeg|png|webp);base64,([a-zA-Z0-9+/=]+)$/.exec(d.file||'')
     check(match,'仅支持 JPG、PNG、WebP')
     const buffer=binary?Buffer.from(d.bytes.buffer,d.bytes.byteOffset,d.bytes.byteLength):Buffer.from(match[2],'base64')
     const header=buffer.subarray(0,12).toString('hex')
     check(buffer.length<=10*1024*1024&&({jpeg:header.startsWith('ffd8ff'),png:header.startsWith('89504e470d0a1a0a'),webp:header.startsWith('52494646')&&header.endsWith('57454250')})[match[1]],'请检查参考图格式，最大 10 MB')
     let upload
     try{upload=await uploadImageToCreativeStudio(api,{buffer,filename:randomUUID()+'.'+match[1],contentType:'image/'+match[1]})}
     catch{throw Error('Symphony 参考图上传失败，请检查登录和素材库权限')}
     await verify()
     check(https(upload.imageUrl),'素材库未返回图片地址')
     return {url:upload.imageUrl}
   }
   check(path==='/studio/create','未知操作')
   check(auto||d.official===undefined||d.official===useOfficial,'账号生成方式已变更，请刷新页面后再提交')
   const prompt=String(d.prompt||'').trim(),images=d.images||[],videos=d.videos||[],duration=Number(d.duration)
   const uploadStart=Date.now()
   let reused=false
   if(files.length){
     check(api,'上传产品图需要支持网页素材库的生成账号')
     check(Array.isArray(images)&&images.length+files.length<=(kind==='image'?4:d.type==='R2V'?9:d.type==='I2V'?2:0),'请检查参考图片数量和生成模式')
     const uploadProduct=async(file,fileIndex)=>{
       const buffer=Buffer.from(file.split(',')[1],'base64')
       try{
         const filename=randomUUID()+'.jpg'
         const upload=await uploadImageToCreativeStudio(api,{buffer,filename,contentType:'image/jpeg'})
         check(https(upload.imageUrl),'未获得参考图地址')
         return {url:upload.imageUrl,assetId:upload.assetId,filename}
       }catch(e){
         const reason=/^[\u4e00-\u9fff]|^(Symphony|TikTok)/.test(e.message)?e.message:/too many subrequests/i.test(e.message)?'单次执行请求次数达到上限':e.name==='TimeoutError'?'上传超时':'素材服务未正常响应'
         throw Error('第 '+(fileIndex+1)+' 张参考图上传失败，'+reason)
       }
     }
     if(kind==='image'){
       await verify()
       const result=await productImages(db,JSON.stringify([account.version,account.profile]),files,uploadProduct,{protect,unprotect},request,Date.now(),libraryLookup(api))
       images.push(...result.urls)
       reused=result.reused
     }else for(const [i,file] of files.entries()){
       await verify()
       images.push((await uploadProduct(file,i)).url)
     }
   }
   const type=kind==='image'?'I2I':d.type||(images.length?'I2V':'T2V')
   check(kind==='image'||['T2V','I2V','R2V'].includes(type),'视频模式无效')
   check(prompt.length<=3000&&(prompt||type==='I2V'),'请填写提示词，最多 3000 字符')
   check(Array.isArray(images)&&images.length<=({I2I:4,T2V:0,I2V:2,R2V:9})[type]&&images.every(v=>typeof v==='string'&&https(v)),'请检查参考图链接或数量')
   check(Array.isArray(videos)&&videos.length<=(type==='R2V'?3:0)&&videos.every(v=>typeof v==='string'&&(useOfficial?https(v):/^[a-zA-Z0-9_-]{1,160}$/.test(v))),useOfficial?'官方 API 需要 HTTPS 视频链接，最多 3 个':'请检查参考视频 VID，最多 3 个')
   if(type==='I2V')check(images.length,'图生视频需要 1–2 张图片')
   if(type==='R2V')check(images.length+videos.length,'关联视频至少需要一份素材')
   const variant=d.variant??'standard'
   if(kind==='movie'){
     check(['standard','fast','mini'].includes(variant),'视频模型无效')
     check(!useOfficial||variant==='standard'||type==='R2V','官方奖励积分仅在多素材参考模式支持 Fast 和 Mini')
     check(account.mode==='seedance'&&account.enabled,'该账号未启用 Seedance 视频任务')
     check(Number.isInteger(duration)&&duration>=4&&duration<=15,'时长须为 4 到 15 秒')
   }
   check(!pending.has(owner),'正在提交，请勿重复操作')
   pending.add(owner)
   try{
     if(!batch&&kind==='image'){
       await verify()
       check(Date.now()-preparationStart<85000,'准备素材超时，尚未发送生图请求')
     }
     if(batch)await batch.before()
     if(useOfficial){
       const remote=await official(config,request).create({type,prompt,images,videos,duration,variant})
       const id=batch?.id||randomUUID()
       await db.prepare('INSERT INTO studio_jobs VALUES(?,?,?,?,?,?,?,?,?,?)').run(id,owner,kind,account.version,'api2:'+remote,prompt,Date.now(),'processing','[]','[]')
       return {id}
     }
     // Creative Studio exposes Mini through its unified reference video model.
     const mode=kind==='movie'&&variant==='mini'?'R2V':type
     const generate={I2I:generateI2IImage,T2V:generateT2V,I2V:generateI2V,R2V:generateR2V}[mode]
     const model=kind==='image'?undefined:variant==='mini'?'2000009':variant==='fast'?{T2V:'5000006',I2V:'4000006',R2V:'2000012'}[mode]:undefined
     const sendStart=Date.now()
     const result=await generate(api,{prompt,images,videos,duration,model,imageCount})
     const remote=extractTaskId(result)
     const urls=remote?[]:media(result,kind)
     check(remote||urls.length,'未获得任务编号，请先到 Symphony 核对生成记录，避免重复扣费')
     const jobId=batch?.id||randomUUID()
     await db.prepare('INSERT INTO studio_jobs VALUES(?,?,?,?,?,?,?,?,?,?)').run(jobId,owner,kind,account.version,String(remote||''),prompt,Date.now(),urls.length?'completed':'processing',JSON.stringify(urls),kind==='movie'&&!remote?videoIds(result):'[]')
     if(kind==='image'&&!batch)return {id:jobId,timing:{prepare:uploadStart-preparationStart,images:sendStart-uploadStart,submit:Date.now()-sendStart,reused}}
     return {id:jobId}
   }finally{pending.delete(owner)}
 }
}
