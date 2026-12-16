function check(ok,message){if(!ok)throw Error(message)}

export async function sameVideoId(input,request=fetch){
 const value=String(input||'').trim()
 if(/^\d{1,32}$/.test(value))return value
 let url
 try{url=new URL(value)}catch{throw Error('请输入 TikTok 视频链接或视频 ID')}
 for(let step=0;step<4;step++){
   check(url.protocol==='https:'&&!url.port&&!url.username&&!url.password&&
     /^(?:(?:www|m|vm|vt)\.)?tiktok\.com$/.test(url.hostname),'请使用 TikTok 视频链接')
   const id=url.pathname.match(/\/video\/(\d{1,32})\/?$/)?.[1]
   if(id)return id
   if(!/^\/(?:t\/)?[a-zA-Z0-9_-]+\/?$/.test(url.pathname))break
   const res=await request(url,{method:'GET',redirect:'manual',signal:AbortSignal.timeout(8000)})
   await res.body?.cancel()
   const loc=res.headers.get('location')
   if(!loc||res.status<300||res.status>=400)break
   url=new URL(loc,url)
 }
 throw Error('短链接无法解析，请填写完整视频链接或视频 ID')
}

export async function galleryTask(d,base,{read,call,key,request,resolve}){
 check(Array.isArray(d.sources)&&d.sources.length,'请先选择图片')
 check(new Set(d.sources.map(r=>r.id+':'+r.index)).size===d.sources.length,'同一篇图文不能重复使用同一张图')
 const task={...base,images:[]}
 if(d.randomBgm!==undefined){
   check(typeof d.randomBgm==='boolean','随机匹配 BGM 设置无效')
   check(!d.randomBgm||(!d.videoId&&d.sameVideoVolume==null),'随机匹配 BGM 和拍同款只能选择一种')
   task.randomBgm=d.randomBgm
 }
 for(const [field,max] of [['videoTitle',90],['productTitle',200]]){
   if(d[field]){
     check(typeof d[field]==='string'&&d[field].length<=max,'标题过长')
     if(d[field].trim())task[field]=d[field].trim()
   }
 }
 if(d.videoId){
   check(Number.isInteger(d.sameVideoVolume)&&d.sameVideoVolume>=0&&d.sameVideoVolume<=100,'同款音量请填写 0 至 100 的整数')
   task.videoId=await sameVideoId(d.videoId,resolve)
   task.sameVideoVolume=d.sameVideoVolume
 }
 // Resolve each original through the same ownership and CDN checks as the result viewer.
 for(const source of d.sources){
   const {bytes,type}=await read(source)
   const fileType={'image/jpeg':'jpg','image/png':'png','image/webp':'webp'}[type]
   check(fileType,'图集只支持 JPG、PNG、WebP 图片')
   const {uploadUrl,resourceUrl}=await call('upload/getUrl',{fileType},key)
   const target=new URL(uploadUrl)
   check(['http:','https:'].includes(target.protocol)&&/^https:\/\//.test(resourceUrl),'图片上传地址无效')
   target.protocol='https:'
   const response=await request(target,{method:'PUT',body:bytes,redirect:'error',signal:AbortSignal.timeout(60000)})
   await response.body?.cancel()
   check(response.ok,'图片上传失败 HTTP '+response.status)
   task.images.push(resourceUrl)
 }
 return {taskType:3,list:[task]}
}
