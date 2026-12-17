import {onePublish,anchorAdmin,anchorPage} from './one-publish.mjs'
import {manageMuse,museRoute,dispatchMuse} from './muse-hooks.mjs'
import {WorkerEntrypoint} from 'cloudflare:workers'
import {dispatchImages,executeImage,collectImages,recheckImage} from './canvas.mjs'
import {drain,batches} from '../batch.mjs'
import {visibleTask as publicRecord,taskUpdates} from '../task-detail.mjs'
import {galleryTask} from '../gallery.mjs'
import {cloudRequest} from './request.mjs'
import site from './site.generated.mjs'
import {database,auth,check} from './auth.mjs'
import {vault} from './crypto.mjs'
import {studioService,publicationSources} from '../studio-service.mjs'
import {features,allowed,permit,phone,handle,normalize} from '../permissions.mjs'
import {call,scopedList,phoneSummary} from './geelark.mjs'
// Internal RPC only. Each image runs in its own Worker invocation.
export class ImageRunner extends WorkerEntrypoint {
 async submit(ref){
   return (await executeImage(database(this.env.DB),vault(this.env.STUDIO_KEY),ref))??null
 }
 async collect(){
   await collectImages(database(this.env.DB),vault(this.env.STUDIO_KEY))
 }
}
function fillSlots(db,v,ctx){
 return dispatchImages(db,v,{launch:ref=>ctx.exports.ImageRunner.submit(ref)})
}
const pending=new Set()
export default {
 async scheduled(event,env,ctx){
   const db=database(env.DB)
   // Keep long uploads and generation outside the HTTP waitUntil window.
   const v=vault(env.STUDIO_KEY)
   await Promise.all([dispatchMuse(db,env.MUSE_MEDIA),drain(db,studioService(db,cloudRequest,v),1),ctx.exports.ImageRunner.collect().then(()=>fillSlots(db,v,ctx))])
 },
 async fetch(req,env,ctx){
 const url=new URL(req.url),path=url.pathname
 const headers=new Headers({'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'self'; media-src blob: https:; img-src 'self' blob: data: https:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'"})
 function send(data,status=200){return Response.json(data,{status,headers})}
 try{
   if(url.protocol!=='https:'&&url.hostname!=='localhost'&&url.hostname!=='127.0.0.1')return Response.redirect('https://'+url.host+url.pathname,308)
   if(path==='/favicon.ico')return new Response(null,{status:204})
   if(req.method==='GET'&&Object.hasOwn(site,path)&&/\.(js|css)$/.test(path)){
     if(path==='/password-worker.js')headers.set('Cache-Control','private, max-age=86400')
     headers.set('Content-Type',path.endsWith('.css')?'text/css; charset=utf-8':'text/javascript; charset=utf-8')
     return new Response(site[path],{headers})
   }
   if(path==='/muse/setup'&&req.method==='GET')return new Response(site[path],{headers:{'Content-Type':'text/plain; charset=utf-8'}})
   if(path==='/muse/status'&&env.MUSE_POLL){
     const {success}=await env.MUSE_POLL.limit({key:req.headers.get('cf-connecting-ip')||'unknown'})
     if(!success)return send({has_task:false},429)
   }
   if(path.startsWith('/muse/'))return await museRoute(req,database(env.DB),env.MUSE_MEDIA,send)
   if(req.method!=='POST'&&!(path==='/'&&['GET','HEAD'].includes(req.method)))return send({error:'页面不存在'},404)
   if(!env.STUDIO_KEY)return send({error:'正在初始化'},503)
   const v=vault(env.STUDIO_KEY)
   const db=database(env.DB),access=auth(db,v,req,headers)
   const s=path!=='/salt'&&path!=='/login'&&req.headers.get('cookie')?.includes('__Host-tk=')?await access.session():null
   if(path==='/'&&req.method!=='POST'){
     headers.set('Content-Type','text/html; charset=utf-8')
     const anchors=anchorAdmin(s)&&!!env.TKAI
     const html=anchorPage(site[s&&!s.reset?'/index.html':'/login.html'],anchors)
     const rights=features.filter(k=>allowed(s,k))
     const scripts=['image','movie'].filter(k=>rights.includes(k)).map(k=>'<script src="/'+k+'.js"></script>').join('')
     return new Response(html.replace('<!--creative-->',scripts).replace('<html ', '<html data-tkai="'+Number(anchors)+'" data-script-ai="'+Number(!!env.KIE_API_KEY?.trim())+'" data-features="'+rights.join(',')+'" data-session="'+(s?.nonce||'')+'" data-role="'+(s?.role||'')+'" data-name="'+(s?.name||'')+'" '),{headers})
   }
   check(req.headers.get('origin')===url.origin&&req.headers.get('x-studio')==='1','来源无效',403)
   const size=Number(req.headers.get('content-length'))
   check(size>0&&size<=((path==='/studio/muse-create'||path==='/studio/muse-hook')?14500000:path==='/studio/reference-video'?12582912:path==='/upload'?100000000:path==='/studio/upload'?14500000:path.startsWith('/studio/batch-')?480000:path==='/studio/product-save'?1950000:path==='/admin/groups'?120000:path==='/works'?1950000:32000),'请求大小无效',413)
   let d
   if(path==='/studio/reference-video'){
     check(s&&!s.reset&&s.nonce===req.headers.get('x-session')&&(allowed(s,'movie')||allowed(s,'image')),'请检查登录和权限',403)
     d={bytes:new Uint8Array(await req.arrayBuffer())}
   }else if(path==='/studio/upload'&&req.headers.has('x-image-kind')){
     check(size<=10485760,'每张图片最多 10 MB',413)
     d={kind:req.headers.get('x-image-kind'),accountId:decodeURIComponent(req.headers.get('x-image-account')||''),mime:req.headers.get('content-type'),bytes:new Uint8Array(await req.arrayBuffer())}
   }else d=path==='/upload'?{}:await req.json()
   if(path==='/login'||path==='/salt')return send(await access.publicAuth(path,d))
   check(s&&s.nonce===req.headers.get('x-session'),'请重新登录',401)
   const verify=async()=>check((await access.session())?.nonce===s.nonce,'请重新登录',401)
   const admin=s.role==='admin'
   if(path==='/one-publish')return send(await onePublish({s,d,db,v,bridge:env.TKAI,verify,
     download:ref=>studioService(db,cloudRequest,v,env.KIE_API_KEY,true,env)('/studio/download',ref,s,verify)}))
   if(path.startsWith('/studio/')){
     if(['/studio/canvas-start','/studio/canvas-poll'].includes(path))return send({error:'已切换至云端自动生成，请刷新页面'},409)
     check(!s.reset,'请先修改初始密码',403)
     const lock=path==='/studio/create'||path==='/studio/muse-create'||path==='/studio/muse-hook'&&d.action==='create'
     if(lock){check(!pending.has(s.id),'正在提交，请勿重复操作');pending.add(s.id)}
     try{
       if(path==='/studio/muse-hook')return send(await manageMuse(db,env.MUSE_MEDIA,d,s,verify))
       const output=path==='/studio/batch-list'||path==='/studio/batch-action'||(path==='/studio/batch-add'&&d.kind==='movie'&&d.variant==='muse'&&env.MUSE_MEDIA)
         ?await batches(db,path,d,s,async(id,owner)=>{
           const found=await recheckImage(db,v,id,owner)
           await verify()
           return found
         },!!env.MUSE_MEDIA)
         :await studioService(db,cloudRequest,v,env.KIE_API_KEY,true,env)(path,d,s,verify)
       if((path==='/studio/batch-add'&&d.variant==='muse')||(path==='/studio/batch-action'&&['resume','retry'].includes(d.action)))ctx.waitUntil(dispatchMuse(db,env.MUSE_MEDIA))
       if(path==='/studio/batch-action'&&output.queued)ctx.waitUntil(fillSlots(db,v,ctx))
       if(d.kind==='image'&&(path==='/studio/create'||path==='/studio/batch-add'||(path==='/studio/regenerate'&&output.queued)))ctx.waitUntil(fillSlots(db,v,ctx))
       if(path==='/studio/results'&&output.canvasPending){
         const visible=output.jobs.filter(j=>j.status==='canvas:sending'||j.status==='canvas:uncertain').map(j=>j.id)
         for(const j of output.jobs)for(const r of Object.values(j.reruns))if(r.state==='sending'||r.state==='uncertain')visible.push(r.id)
         if(visible.length)ctx.waitUntil(collectImages(db,v,{visible}))
       }
       if(path==='/studio/download'){
         headers.set('Content-Type','video/mp4')
         headers.set('Content-Disposition','attachment; filename="Symphony.mp4"')
         return new Response(output.stream,{headers})
       }
       if(path==='/studio/result-image'){
         headers.set('Content-Type',output.type)
         return new Response(output.bytes,{headers})
       }
       return send(output)
     }finally{if(lock)pending.delete(s.id)}
   }
   const {account,token:key,remembered,restoreError}=s.reset?{}:await access.connection(s)
   const result=await access.action(path,d,s,account)
   if(result)return send(result)
   const targets=s.policy.targets||[]
   const visibleTask=t=>publicRecord(t,admin)
   if(path==='/state')return send({
     directory:true,account,remembered,restoreError,handles:s.policy.handles,
     publishHandles:allowed(s,'publish')?targets.map(t=>t.handle):[],
     records:account&&allowed(s,'history')? (await access.jobs(s,account)).map(visibleTask):[]
   })
   if(path==='/upload'){
     permit(allowed(s,'publish')&&(admin||targets.length))
     const {uploadUrl,resourceUrl}=await call('upload/getUrl',{fileType:'mp4'},key)
     const target=new URL(uploadUrl)
     check(target.protocol==='https:'&&resourceUrl,'上传地址无效')
     const r=await cloudRequest(target,{method:'PUT',body:req.body})
     check(r.ok,'视频上传失败 HTTP '+r.status)
     return send({video:resourceUrl})
   }
     if(path==='/disconnect'){
       permit(admin)
       check(account===d.account,'连接已变更，请刷新页面')
       await access.remember(s.id,null,false)
       return send({})
     }
     if(path==='/phones'){
       permit(admin)
       const candidate=d.token?.trim().replace(/^Bearer\s+/i,'')||key
       check(candidate&&/^[!-~]+$/.test(candidate),'请粘贴完整的 GeeLark API Token，不能含空格或换行')
       let step='获取云手机列表'
       try{
       const page=d.page||1
       check(Number.isInteger(page)&&page>0,'页码无效')
       const {items,total}=await call('phone/list',{page,pageSize:50},candidate)
       step='解析云手机信息'
       const phones=items.map(phoneSummary)
       step='校验登录状态'
       await verify()
       if(d.token){
         check(key===(await access.connection(s)).token,'连接已变更，请刷新页面')
         step='加密保存连接'
         await access.remember(s.id,candidate,d.remember===true)
       }
       else check(key===(await access.connection(s)).token,'连接已变更，请刷新页面')
       return send({phones,total})
       }catch(e){
         if(e.status||e.message.startsWith('GeeLark')||e.message.startsWith('连接已变更'))throw e
         return send({error:'GeeLark '+step+'失败，请重试（'+e.name+'）'},502)
       }
     }
     if(path==='/directory'&&!admin){
       permit(allowed(s,'accounts'))
       check(Number.isInteger(d.page)&&d.page>0,'页码无效')
       const names=s.policy.handles.filter(name=>name.includes(normalize(d.search)))
       return send({total:names.length,items:names.slice((d.page-1)*20,d.page*20).map(name=>[name,null])})
     }
     check(account && d.account===account,'连接已变更，请刷新页面')
     if(path==='/analytics'||path==='/directory'){
       const directory=path==='/directory'
       const endpoint=directory?'analytics/accounts/list':'analytics/data'
       permit(allowed(s,'accounts'))
       if(!admin&&d.search)permit(handle(s,d.search))
       check(Number.isInteger(d.page)&&d.page>0,'页码无效')
       const query={page:d.page,pageSize:20,channel:0}
       if(!directory&&d.dataDate)query.dataDate=d.dataDate
       if(d.search)query.account=normalize(d.search)
       const visible=directory?null:admin?await access.assigned(account):new Set(s.policy.handles)
       if(visible&&(!visible.size||query.account&&!visible.has(query.account)))return send({total:0,items:[]})
       const {total,items}=directory?await call(endpoint,query,key):await scopedList(s,endpoint,query,key,row=>{
         const name=normalize(row.account)
         return visible.has(name)&&(!query.account||name===query.account)
       })
       if(directory)return send({total,items:items.map(row=>[row.account,row.created_time])})
       return send({total,items:items.map(({account,dataDate,followerCount,playCount,diggCount,commentCount,collectCount,shareCount})=>
         [account,dataDate,followerCount,playCount,diggCount,commentCount,collectCount,shareCount])})
     }
     if(path==='/publish'){
       const {video,videoDesc,markAI,productId='',productTitle=''}=d
       check([productId,productTitle].every(v=>typeof v==='string'&&v.length<=200&&!/[\r\n]/.test(v)),'商品字段须为 200 字以内的单行文本')
       const target=targets.find(t=>t.handle===d.handle)
       if(!admin)permit(target&&d.envId===undefined&&handle(s,d.handle))
       const envId=admin?d.envId:target.id
       permit(allowed(s,'publish')&&phone(s,envId))
       check(typeof envId==='string'&&envId.trim(),'请选择云手机')
       const gallery=d.kind==='image'
       if(gallery)permit(allowed(s,'image'))
       else check(typeof video==='string'&&new URL(video).protocol==='https:','请提供 HTTPS 视频链接')
       check(typeof videoDesc==='string'&&videoDesc.length<=4000,'文案最多 4000 字符')
       const now=Math.floor(Date.now()/1000)
       const scheduleAt=d.scheduleAt??now
       check(Number.isSafeInteger(scheduleAt)&&scheduleAt>=now,'定时时间已过')
       const sources=await publicationSources(db,s,d)
       const base={envId,videoDesc,scheduleAt,...(productId.trim()?{productId:productId.trim()}:{}),...(productTitle.trim()?{productTitle:productTitle.trim()}:{}),markAI:markAI===true,maxTryTimes:0,needShareLink:true}
       const payload=gallery?await galleryTask(d,base,{
         call,key,request:cloudRequest,read:ref=>studioService(db,cloudRequest,v)('/studio/result-image',ref,s,verify)
       }):{taskType:1,list:[{...base,video}]}
       await verify()
       const {taskIds}=await call('task/add',payload,key)
       check(taskIds?.[0],'未返回任务 ID')
       const task={sources,createdAt:Date.now(),media:gallery?payload.list[0].images:[video],
         ...(!gallery?{content:{videoDesc,productId,productTitle,markAI:base.markAI}}:{}),...(gallery?{kind:'image',gallery:{videoDesc,videoTitle:d.videoTitle,productId,productTitle:d.productTitle,markAI:base.markAI,randomBgm:payload.list[0].randomBgm,videoId:payload.list[0].videoId,sameVideoVolume:d.sameVideoVolume}}:{}),id:taskIds[0],scheduleAt,envId,handle:target?.handle,name:admin?String(d.name||envId).slice(0,128):"@"+target.handle}
       await access.jobs(s,account,[task])
       return send(visibleTask(task))
     }
     if(path==='/tasks'){
       const sync=d.syncResults===true
       const saved=await access.jobs(s,account)
       const own=new Set(saved.map(t=>t.id))
       const ids=sync?saved.filter(t=>t.sources?.length&&![3,4,7].includes(Number(t.status))).map(t=>t.id):d.ids
       permit(allowed(s,sync?'publish':'history'))
       if(sync&&!ids.length)return send({changed:false})
       check(Array.isArray(ids)&&ids.length>0&&ids.length<=100&&ids.every(id=>typeof id==='string'),'任务编号无效')
       permit(ids.every(id=>own.has(id)))
       const {items}=await call('task/query',{ids},key)
       const latest=(await access.jobs(s,account))
       const updates=taskUpdates(items,ids,latest)
       const updateMap=new Map(updates.map(u=>[u.id,u]))
       const entries=latest.filter(t=>updateMap.has(t.id)).map(t=>({...t,...updateMap.get(t.id)}))
       await access.jobs(s,account,entries.reverse())
       if(sync)return send({changed:updates.some(t=>Number(t.status)===3)})
       return send(admin?updates:updates.map(({failDesc,...update})=>update))
     }
   return send({error:'未知接口'},404)
 }catch(e){
   const safe=e.status||/^[\u4e00-\u9fa5]|^(Symphony|GeeLark|TikTok|Seedance)/.test(e.message)
   return send({error:safe?e.message.slice(0,190):'服务暂不可用，请稍后重试'},e.status||400)
 }
}}
