import {visibleTask as publicRecord,taskUpdates} from './task-detail.mjs'
import {galleryTask} from './gallery.mjs'
import {allowed,permit,phone,handle,features,normalize} from './permissions.mjs'
import {access} from './access.mjs'
import {isIP} from 'node:net'
import {createServer} from 'node:http'
import {readFile} from 'node:fs/promises'
import {randomUUID,createHash} from 'node:crypto'
import {pathToFileURL} from 'node:url'

function check(ok,msg){if(!ok) throw Error(msg)}
function phoneSummary({id,serialName,serialNo,remark,group,status,equipmentInfo,proxy}){
 const host=String(proxy?.server||'').trim()
 const server=isIP(host)||/^[a-z0-9._-]+$/i.test(host)?host:''
 const type=String(proxy?.type||'').toLowerCase()
 const port=Number(proxy?.port)
 return {
   id,name:[serialNo,serialName].filter(Boolean).join(' · ')||id,
   serialName:serialName||'',serialNo:serialNo??'',remark:remark||'',group:group?.name||'',
   status:status??null,network:equipmentInfo?.netType??null,
   proxyType:['http','https','socks5'].includes(type)?type.toUpperCase():'',
   proxyHost:server,proxyPort:server&&Number.isInteger(port)&&port>0&&port<=65535?port:null
 }
}
function explainError(e){
 const code=e.cause?.code
 if(code==='EACCES'||code==='EPERM')return '本地服务被禁止联网，请在允许联网的终端运行 npm start。'
 if(code==='ENOTFOUND'||code==='EAI_AGAIN')return '无法解析 GeeLark 域名，请检查本机 DNS。'
 if(e.name==='TimeoutError'||code==='UND_ERR_CONNECT_TIMEOUT'||code==='ETIMEDOUT')return '连接 GeeLark 超时，请检查网络后重试。'
 if(e.message==='fetch failed')return '无法连接 GeeLark，请检查网络或代理设置。'+(code?' ('+code+')':'')
 return e.message
}
export function app(request=fetch,initial=process.env.GEELARK_TOKEN?.trim(),config){
 const auth=access(initial,config,request)
 const fingerprint=key=>key?createHash('sha256').update(key).digest('hex').slice(0,20):null
 async function scopedList(s,path,query,key,filter){
   const results=[]
   for(let page=1;page<=100;page++){
     const {items,total}=await call(path,{...query,page,pageSize:100},key)
     results.push(...items.filter(filter))
     if(!items.length||page*100>=total)return {items:results.slice((query.page-1)*query.pageSize,query.page*query.pageSize),total:results.length}
   }
   throw Error('数据过多，请缩小查询范围')
 }
 const base='https://openapi.geelark.cn/open/v1/'
 async function call(path,body,key){
   check(key,'请先连接 GeeLark')
   const r=await request(base+path,{method:'POST',redirect:'error',signal:AbortSignal.timeout(30000),
     headers:{Authorization:'Bearer '+key,traceId:randomUUID(),'Content-Type':'application/json'},body:JSON.stringify(body)})
   check(r.ok,'GeeLark HTTP '+r.status)
   const result=await r.json()
   check(result.code!==40003,'GeeLark 40003 · 鉴权失败，请确认使用 GeeHub → API 中的 Token。')
   check(result.code===0,'GeeLark '+result.code+' · '+result.msg)
   if(['phone/list','analytics/data','analytics/accounts/list','task/query'].includes(path)){
     const items=result.data?.items??[]
     check(Array.isArray(items),'GeeLark 返回的列表格式异常')
     return {items,total:result.data?.total??items.length}
   }
   return result.data
 }
 const timer=setInterval(()=>auth.tick().catch(()=>console.error('队列执行失败')),15000)
 timer.unref()
 return createServer(async(req,res)=>{
   const send=data=>{res.setHeader('Content-Type','application/json');res.end(JSON.stringify(data))}
   res.setHeader('Cache-Control','no-store')
   res.setHeader('Content-Security-Policy',"default-src 'self'; media-src blob: https:; img-src 'self' blob: data: https:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'")
   try{
     const host='127.0.0.1:'+req.socket.localPort
     check(req.headers.host===host,'请使用 '+host)
     const path=req.url
     if(path==='/favicon.ico'){res.statusCode=204;return res.end()}
     const s=auth.session(req)
     if(req.method==='GET'&&path==='/'){
       res.setHeader('Content-Type','text/html; charset=utf-8')
       const html=await readFile(new URL(s&&!s.reset?'index.html':'login.html',import.meta.url),'utf8')
       const rights=features.filter(k=>allowed(s,k))
       const scripts=['image','movie'].filter(k=>rights.includes(k)).map(k=>'<script src="/'+k+'.js"></script>').join('')
       return res.end(html.replace('<!--creative-->',scripts).replace('<html ', '<html data-script-ai="'+Number(!!process.env.KIE_API_KEY?.trim())+'" data-features="'+rights.join(',')+'" data-session="'+(s?.nonce||'')+'" data-role="'+(s?.role||'')+'" data-name="'+(s?.name||'')+'" '))
     }
     if(req.method==='GET'&&['/image.js','/movie.js'].includes(path))permit(allowed(s,path.slice(1,-3)))
     if(req.method==='GET' && ['/image.js','/movie.js','/ui.js','/panel.js','/studio.js','/results.js','/products.js','/topics.js','/gallery.js','/anchor.js','/panel.css','/symphony.css','/login.js'].includes(path)){
       res.setHeader('Content-Type',(path==='/'?'text/html':path.endsWith('.css')?'text/css':'text/javascript')+'; charset=utf-8')
       return res.end(await readFile(new URL(path==='/'?'index.html':path.slice(1),import.meta.url)))
     }
     check(req.method==='POST' && req.headers.origin==='http://'+host && req.headers['x-studio']==='1','来源无效')
     if(path!=='/login')auth.verify(req,s)
     const admin=s?.role==='admin'
     const key=admin?auth.tokenFor(s):auth.delegated(s?.policy.scope,fingerprint)
     const account=fingerprint(key)
     const targets=s?.policy.targets||[]
     const visibleTask=t=>publicRecord(t,admin)
     if(path==='/state'&&!s.reset)return send({
       directory:true,account,...(admin?auth.connectionInfo(s):{}),handles:s.policy.handles,
       publishHandles:allowed(s,'publish')?targets.map(t=>t.handle):[],
       records:account&&allowed(s,'history')?auth.jobs(s,account).map(visibleTask):[]
     })
     if(path==='/upload'&&!s.reset){
       permit(allowed(s,'publish')&&(admin||targets.length))
       const size=Number(req.headers['content-length'])
       check(size>0 && size<=524288000,'视频大小须在 500 MB 以内且不能为空')
       const {uploadUrl,resourceUrl}=await call('upload/getUrl',{fileType:'mp4'},key)
       const url=new URL(uploadUrl)
       url.protocol='https:'
       check(url.protocol==='https:' && resourceUrl,'上传地址无效')
       const r=await request(url,{method:'PUT',headers:{'Content-Length':String(size)},body:req,duplex:'half',redirect:'error',signal:AbortSignal.timeout(600000)})
       check(r.ok,'视频上传失败 HTTP '+r.status)
       return send({video:resourceUrl})
     }
     let d
     if(path==='/studio/reference-video'||path==='/studio/upload'&&req.headers['x-image-kind']){
       const chunks=[]
       let size=0
       for await(const chunk of req){
         size+=chunk.length
         if(path==='/studio/reference-video')check(size<=12582912,'视频最多 12 MB')
         else check(size<=10485760,'每张图片最多 10 MB')
         chunks.push(chunk)
       }
       d={kind:req.headers['x-image-kind'],accountId:decodeURIComponent(req.headers['x-image-account']||''),mime:req.headers['content-type'],bytes:Buffer.concat(chunks)}
     }else{
       let body=''
       req.setEncoding('utf8')
       for await(const chunk of req){body+=chunk;check(body.length<(path==='/studio/muse-create'?14500000:path==='/studio/upload'?14500000:path.startsWith('/studio/batch-')?480000:path==='/studio/product-save'?1950000:path==='/admin/groups'?120000:path==='/works'?2000000:32000),'请求过长')}
       d=JSON.parse(body)
     }
     if(path==='/login')return send(auth.login(d,res))
     auth.verify(req,s)
     const result=auth.action(path,d,s,res,account)
     if(result)return send(result)
     if(path.startsWith('/studio/')){
       const output=await auth.studio(path,d,s,()=>auth.verify(req,s))
       if(path==='/studio/download'){
         res.setHeader('Content-Type','video/mp4')
         res.setHeader('Content-Disposition','attachment; filename="Symphony.mp4"')
         res.setHeader('X-Content-Type-Options','nosniff')
         try{
           let size=0
           for await(const chunk of output.stream){
             size+=chunk.byteLength
             if(res.destroyed)return
             if(!res.write(chunk))await new Promise(resolve=>{
               const done=()=>{res.off('drain',done);res.off('close',done);resolve()}
               res.once('drain',done);res.once('close',done)
             })
           }
           if(!size)return res.destroy()
           return res.end()
         }catch{return res.destroy()}
       }
       if(path==='/studio/result-image'){
         res.setHeader('Content-Type',output.type)
         return res.end(output.bytes)
       }
       return send(output)
     }
     if(path==='/disconnect'){
       permit(admin)
       check(account===d.account,'连接已变更，请刷新页面')
       auth.remember(s.id,null,false)
       return send({})
     }
     if(path==='/phones'){
       permit(admin)
       const candidate=d.token?.trim()||key
       const page=d.page||1
       check(Number.isInteger(page)&&page>0,'页码无效')
       const {items,total}=await call('phone/list',{page,pageSize:50},candidate)
       const phones=items.map(phoneSummary)
       auth.verify(req,s)
       if(d.token){
         check(key===auth.tokenFor(s),'连接已变更，请刷新页面')
         auth.remember(s.id,candidate,d.remember===true)
       }
       else check(key===auth.tokenFor(s),'连接已变更，请刷新页面')
       return send({phones,total})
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
       const visible=directory?null:admin?await auth.assigned(account):new Set(s.policy.handles)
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
       const sources=await auth.publicationSources(s,d)
       const base={envId,videoDesc,scheduleAt,...(productId.trim()?{productId:productId.trim()}:{}),...(productTitle.trim()?{productTitle:productTitle.trim()}:{}),markAI:markAI===true,maxTryTimes:0,needShareLink:true}
       const payload=gallery?await galleryTask(d,base,{
         call,key,request,resolve:request,read:ref=>auth.studio('/studio/result-image',ref,s,()=>auth.verify(req,s))
       }):{taskType:1,list:[{...base,video}]}
       auth.verify(req,s)
       const {taskIds}=await call('task/add',payload,key)
       check(taskIds?.[0],'未返回任务 ID')
       const task={sources,createdAt:Date.now(),media:gallery?payload.list[0].images:[video],
         ...(!gallery?{content:{videoDesc,productId,productTitle,markAI:base.markAI}}:{}),...(gallery?{kind:'image',gallery:{videoDesc,videoTitle:d.videoTitle,productId,productTitle:d.productTitle,markAI:base.markAI,randomBgm:payload.list[0].randomBgm,videoId:payload.list[0].videoId,sameVideoVolume:d.sameVideoVolume}}:{}),id:taskIds[0],scheduleAt,envId,handle:target?.handle,name:admin?String(d.name||envId).slice(0,128):"@"+target.handle}
       auth.jobs(s,account,[task])
       return send(visibleTask(task))
     }
     if(path==='/tasks'){
       const sync=d.syncResults===true
       const saved=auth.jobs(s,account)
       const own=new Set(saved.map(t=>t.id))
       const ids=sync?saved.filter(t=>t.sources?.length&&![3,4,7].includes(Number(t.status))).map(t=>t.id):d.ids
       permit(allowed(s,sync?'publish':'history'))
       if(sync&&!ids.length)return send({changed:false})
       check(Array.isArray(ids)&&ids.length>0&&ids.length<=100&&ids.every(id=>typeof id==='string'),'任务编号无效')
       permit(ids.every(id=>own.has(id)))
       const {items}=await call('task/query',{ids},key)
       const latest=auth.jobs(s,account)
       const updates=taskUpdates(items,ids,latest)
       const updateMap=new Map(updates.map(u=>[u.id,u]))
       const entries=latest.filter(t=>updateMap.has(t.id)).map(t=>({...t,...updateMap.get(t.id)}))
       auth.jobs(s,account,entries.reverse())
       if(sync)return send({changed:updates.some(t=>Number(t.status)===3)})
       return send(admin?updates:updates.map(({failDesc,...update})=>update))
     }
     throw Error('未知接口')
   }catch(e){
     res.statusCode=e.status||400
     send({error:explainError(e)})
   }
 }).on("close",()=>{clearInterval(timer);auth.close()})
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
 app().listen(3180,'127.0.0.1',()=>console.log('http://127.0.0.1:3180'))
}



