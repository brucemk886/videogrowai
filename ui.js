const $=id=>document.getElementById(id)
let publishHandles=[],account,page=0,file,records=[],busy=false
const video=$('video'),date=$('date'),msg=t=>$('msg').textContent=t
async function api(path,data={}){
 const signal=path==='studio/create'&&data.kind==='image'?AbortSignal.timeout(125000):undefined
 const res=await fetch('/'+path,{signal,method:'POST',headers:{'X-Studio':'1','X-Session':document.documentElement.dataset.session},body:data instanceof File?data:JSON.stringify({...data,account})})
 if(res.status===401){location.replace('/');throw Error('请重新登录')}
 const result=await res.json()
 if(!res.ok)throw Error(result.error)
 return result
}
$('zone').textContent='本地时区 · '+Intl.DateTimeFormat().resolvedOptions().timeZone
for(let n=0;n<38;n++){
 const path=document.createElementNS('http://www.w3.org/2000/svg','path')
 path.setAttribute('d','M-20 '+(130+n*4)+' C90 '+(100+n*9)+' 145 '+(450-n*5)+' 280 '+(170-n*3))
 path.setAttribute('stroke','#75eac438')
 path.setAttribute('fill','none')
 $('art').append(path)
}
$('connect').onclick=()=>$('settings').showModal()
$('close').onclick=()=>$('settings').close()
$('settings').onclose=()=>$('token').value=''
const trigger=$('publishAccount'),popup=$('accountPopup'),searchBox=$('accountSearch'),choices=$('accountChoices')
let publishRound=0,loadedFor='',phoneRows=[],phoneTotal=0,targetsList=[],selectedTarget=null,pendingHandle='',focusIndex=-1
async function assignedTargets(scope){
 const {users}=await api('admin/list')
 return users.filter(u=>u.role==='user'&&u.enabled&&u.policy.scope===scope).flatMap(u=>u.policy.targets||[])
}
function closeTargets(){
 popup.hidden=true
 trigger.setAttribute('aria-expanded','false')
 pendingHandle=''
 searchBox.value=''
}
function selectTarget(target){
 selectedTarget=target
 trigger.textContent=target?.label||(targetsList.length?'选择发布账号（'+targetsList.length+'）':isAdmin?'暂无可用云手机':'未分配可发布账号')
 $('name').textContent=target?.handle?'@'+target.handle:'@ TikTok'
 closeTargets()
}
function showTargets(){
 const query=searchBox.value.trim().toLowerCase().replace(/^[@#]/,'')
 const list=pendingHandle?phoneRows.map(p=>({value:p.id,handle:pendingHandle,label:'@'+pendingHandle+' · '+p.name,extra:p.remark})):targetsList
 $('accountBack').hidden=!pendingHandle
 $('accountBack').textContent='← 返回账号 · 为 @'+pendingHandle+' 选择云手机'
 searchBox.placeholder=isAdmin?'搜索账号、设备名、编号或备注':'搜索 TikTok 账号'
 choices.replaceChildren()
 focusIndex=-1
 for(const t of list){
   if(![t.label,t.value,t.extra].join(' ').toLowerCase().includes(query))continue
   const btn=document.createElement('button')
   btn.type='button'
   btn.textContent=t.label
   btn.setAttribute('role','option')
   btn.setAttribute('aria-selected',String(t.value===selectedTarget?.value&&t.handle===selectedTarget?.handle))
   btn.onclick=()=>{
     if(!t.value){
       pendingHandle=t.handle;searchBox.value='';showTargets();searchBox.focus()
       return
     }
     selectTarget(t);trigger.focus()
   }
   choices.append(btn)
 }
 if(!choices.children.length)choices.textContent='没有匹配的账号'
 choices.scrollTop=0
}
trigger.onclick=()=>{
 if(!popup.hidden)return closeTargets()
 popup.hidden=false;trigger.setAttribute('aria-expanded','true')
 showTargets();searchBox.focus()
}
$('accountBack').onclick=()=>{pendingHandle='';searchBox.value='';showTargets();searchBox.focus()}
searchBox.oninput=showTargets
searchBox.onkeydown=e=>{
 if(!['ArrowDown','ArrowUp','Enter'].includes(e.key))return
 e.preventDefault()
 const rows=choices.children
 if(!rows.length)return
 if(e.key==='Enter')return rows[Math.max(0,focusIndex)].click()
 rows[focusIndex]?.classList.remove('highlight')
 focusIndex=Math.max(0,Math.min(rows.length-1,focusIndex+(e.key==='ArrowDown'?1:-1)))
 rows[focusIndex].classList.add('highlight')
 rows[focusIndex].scrollIntoView({block:'nearest'})
}
$('publishPicker').onkeydown=e=>{if(e.key==='Escape'){closeTargets();trigger.focus()}}
document.addEventListener('click',e=>{if(!e.composedPath().includes($('publishPicker')))closeTargets()})
$('publishPicker').onfocusout=e=>{if(e.relatedTarget&&!$('publishPicker').contains(e.relatedTarget))closeTargets()}
window.addEventListener('hashchange',closeTargets)
async function loadPublishAccounts(force=false){
 if(!isAdmin||!account||!page||(!force&&loadedFor===account))return
 const round=++publishRound,scope=account
 const valid=()=>round===publishRound&&scope===account
 const previous=loadedFor===scope?selectedTarget:null
 closeTargets()
 trigger.disabled=true
 trigger.textContent='正在同步发布账号…'
 $('publishHint').textContent=''
 const handles=new Set(),errors=[]
 const readAccounts=async()=>{
   for(let n=1;valid();n++){
     const data=await api('directory',{page:n})
     for(const [h] of data.items)if(h)handles.add(String(h).replace(/^@/,'').toLowerCase())
     if(!data.items.length||n*20>=data.total)break
   }
 }
 const readDevices=async()=>{
   for(let n=page+1;valid()&&(n-1)*50<phoneTotal;n++){
     const data=await api('phones',{page:n})
     if(!valid()||!data.phones.length)return
     phoneRows.push(...data.phones);page=n
   }
 }
 const [mapping]=await Promise.all([assignedTargets(scope).catch(()=>{errors.push('绑定信息读取失败');return []}),readAccounts().catch(()=>errors.push('账号目录读取失败')),readDevices().catch(()=>errors.push('部分设备加载失败'))])
 if(!valid())return
 const bound=new Set()
 targetsList=[]
 for(const p of new Map(phoneRows.map(p=>[p.id,p])).values()){
   const names=[...new Set(mapping.filter(t=>t.id===p.id).map(t=>t.handle))]
   if(!names.length)names.push('')
   for(const handle of names){
     if(handle)bound.add(handle)
     targetsList.push({value:p.id,handle,label:(handle?'@'+handle+' · ':'')+p.name,extra:p.remark})
   }
 }
 for(const h of handles)if(!bound.has(h))targetsList.push({handle:h,label:'@'+h+' · 选择云手机 ›'})
 loadedFor=scope
 trigger.disabled=false
 $('publishHint').textContent=errors.join('，')
 selectTarget(previous&&targetsList.find(t=>t.value===previous.value&&t.handle===previous.handle))
}
function showConnection(state){
 if(!isAdmin)return
 $('connect').textContent=state.account?'GeeLark · 正在同步设备':state.restoreError?'GeeLark · 需重新验证':'连接 GeeLark'
 $('connect').className='end'
 $('connectionInfo').textContent=state.restoreError?'无法解密原连接，请在原 Windows 用户下启动或重新填写 Token。':state.managed?'正在使用服务器环境变量。':state.remembered?'已在本机加密保存。':state.account?'当前连接仅在本次服务运行期间有效。':''
 $('disconnect').hidden=state.managed||(!state.account&&!state.restoreError)
 $('retryConnection').hidden=!state.account
}
function syncError(error){
 const invalid=/40003|HTTP 401|HTTP 403/.test(error.message)
 $('connect').textContent=invalid?'GeeLark · 需重新验证':'GeeLark · 同步失败'
 $('connect').className='end'
 $('err').textContent=error.message
 if(location.hash==='#devices')$('deviceTable').textContent=error.message
 msg(error.message)
}
$('retryConnection').onclick=async()=>{
 $('retryConnection').disabled=true
 $('err').textContent='正在同步…'
 try{await phones();$('err').textContent='';$('settings').close();msg('')}
 catch(e){syncError(e)}
 finally{$('retryConnection').disabled=false}
}
$('disconnect').onclick=async()=>{
 if(!confirm('确认移除当前管理员保存的 GeeLark 连接？使用该连接的用户将无法继续调用接口。'))return
 try{await api('disconnect');location.reload()}catch(e){$('err').textContent=e.message}
}
let phoneVersion=0
async function phones(num=1,token,existing){
 const version=++phoneVersion
 if(!isAdmin){
   const state=await api('state')
   account=state.account
   publishHandles=state.publishHandles||[]
   targetsList=publishHandles.map(handle=>({handle,label:'@'+handle,value:handle}))
   trigger.disabled=false
   selectTarget(targetsList.find(t=>t.handle===selectedTarget?.handle))
   update()
   return
 }
 const data=await api('phones',{page:num,token,remember:!!token&&$('remember').checked})
 if(version!==phoneVersion)return
 const state=existing||await api('state')
 if(version!==phoneVersion)return
 showConnection(state)
 account=state.account
 records=state.records
 if(!existing&&num===1)sourceChanged(state)
 if(num===1&&location.hash==='#devices')loadDevices(1,data)
 page=num
 phoneRows=data.phones
 phoneTotal=data.total
 $('connect').textContent='● GeeLark 已连接 · '+data.total+' 台云手机'
 $('connect').className='green end'
 if(num===1){
   if(location.hash==='#publish')loadPublishAccounts(true)
   else {loadedFor='';publishRound++}
 }

 update()
 render()
}
$('login').onsubmit=async e=>{
 e.preventDefault()
 $('err').textContent='正在验证…'
 e.submitter.disabled=true
 try{
 const token=$('token').value.trim().replace(/^Bearer\s+/i,'')
 if(!token)throw Error('请填写 Token')
 await phones(1,token)
 $('settings').close()
 $('err').textContent=''
 msg('')
 refresh()
 }catch(e){$('err').textContent=e.message}finally{$('login').querySelector('.primary').disabled=false}
}
$('reload').onclick=()=>account?phones().catch(e=>msg(e.message)):$('connect').click()
let albumSchedule=null
function sharedProduct(items){
 const p=items[0]?.binding
 return p&&items.every(item=>item.binding?.id===p.id&&item.binding.sku===p.sku)?p:null
}
$('productTitleOptions').onchange=()=>{
 const picker=$('productTitleOptions')
 if(picker.value)$('productTitle').value=picker.value
 picker.selectedIndex=0
}
function clearTitleBinding(){
 $('productTitleOptions').replaceChildren(new Option('切换产品标题',''))
 $('productTitleOptions').hidden=true
 $('productTitle').value=''
 $('titleBindingHint').textContent=''
 if(albumSchedule)for(const row of albumSchedule.rows)row.productTitle=''
}
function bindPublishProduct(p){
 clearTitleBinding()
 $('productId').value=p?.sku||''
 $('publishProductHint').textContent=p?'已选择 '+p.name:''
 const titles=p?.titles||[]
 $('productTitleOptions').hidden=titles.length<2
 for(const title of titles)$('productTitleOptions').append(new Option(title,title))
 if(albumSchedule)albumSchedule.rows.forEach((row,i)=>row.productTitle=titles.length?titles[i%titles.length]:'')
 $('productTitle').value=albumSchedule?.rows[albumSchedule.active]?.productTitle??titles[0]??''
 $('titleBindingHint').textContent=albumSchedule?'当前图集的商品标题，可逐组修改。'+(titles.length>1?'已按 '+titles.length+' 个标题轮换。':''):titles.length>1?'可从 '+titles.length+' 个标题中选择，也可直接修改。':''
}
function update(){
 if(albumSchedule){
   $('submitBtn').textContent='确认排期 · '+albumSchedule.rows.length+' 条图集'
   return
 }
 $('submitBtn').textContent=!account?(isAdmin?'连接 GeeLark 后发布':'等待管理员连接 GeeLark'):date.hidden?'立即发布':'创建定时任务'
 $('later').className=date.hidden?'':'selected'
 $('now').className=date.hidden?'selected':''
}
$('now').onclick=()=>{date.hidden=true;update()}
$('later').onclick=()=>{date.hidden=false;update()}
$('caption').oninput=e=>{
 $('count').textContent=e.target.value.length+' / 4000'
 $('copy').textContent=e.target.value||$('descLabel').textContent+'将在这里显示'
}
let pickedSources,photoItems=[]
$('galleryTitle').oninput=()=>{$('galleryCount').textContent=$('galleryTitle').value.length+' / 90'}
$('randomBgm').onchange=()=>{
 if($('randomBgm').checked){
   $('sameSound').checked=false
   $('sameSound').onchange()
 }
}
$('sameSound').onchange=()=>{
 if($('sameSound').checked)$('randomBgm').checked=false
 $('soundVolume').disabled=$('soundOptions').hidden=!$('sameSound').checked
}
function photoMode(on){
 $('editor').classList.toggle('photoMode',on)
 $('switchVideo').hidden=$('photoFields').hidden=$('photoPreview').hidden=!on
 $('photoSound').hidden=!on||!!albumSchedule
 $('materialHeading').textContent=on?'图文素材':'视频素材'
 $('mediaPreviewHeading').textContent=on?'图文预览':'视频预览'
 $('descLabel').textContent=on?'图集文案':'视频文案'
 $('caption').placeholder=on?'请添加图集文案':'写下视频描述，添加 #话题'
 $('caption').oninput({target:$('caption')})
 $('replacePicked').textContent=on?'更换图片':'更换素材'
 if(!on){
   $('photoPreview').removeAttribute('src')
   $('galleryTitle').value=$('soundLink').value=''
   $('galleryTitle').oninput()
   $('randomBgm').checked=$('sameSound').checked=false;$('sameSound').onchange()
   $('soundVolume').value=80
 }
}
function showPhotos(index=0){
 const strip=$('pickedStrip')
 strip.replaceChildren()
 pickedSources=photoItems.map(({id,index})=>({id,index}))
 $('pickedLabel').textContent=(albumSchedule?'图集 '+(albumSchedule.active+1)+' · ':'已选 ')+photoItems.length+' 张 · 第一张为首图'
 function preview(i){
   $('photoPreview').src=photoItems[i].url
   Array.from(strip.children).forEach((tile,k)=>tile.classList.toggle('current',k===i))
 }
 photoItems.forEach(({url},i)=>{
   const tile=document.createElement('div'),img=new Image(),badge=document.createElement('span')
   const control=(text,title,action,disabled=false)=>{
     const b=document.createElement('button')
     b.type='button';b.title=title;b.textContent=text;b.disabled=disabled;b.onclick=action
     tile.append(b)
   }
   img.referrerPolicy='no-referrer';img.src=url;img.alt='预览第 '+(i+1)+' 张';img.onclick=()=>preview(i)
   badge.textContent=i?String(i+1):'首图'
   tile.append(img,badge)
   for(const [delta,text] of [[-1,'←'],[1,'→']]){
     control(text,delta<0?'前移':'后移',()=>{
       photoItems.splice(i+delta,0,...photoItems.splice(i,1))
       showPhotos(i+delta)
     },!photoItems[i+delta])
   }
   control('×','移除图片',()=>{photoItems.splice(i,1);showPhotos()},photoItems.length===1)
   strip.append(tile)
 })
 preview(index)
}
function resetPicked(){
 if(albumSchedule){
   albumSchedule=null
   $('singleDestination').append($('publishDestination'))
   bindPublishProduct(null)
   $('albumSchedule').hidden=true
   $('albumSlots').replaceChildren()
   $('timeRow').hidden=$('timeLabel').hidden=false
   for(const id of ['albumStart','albumGap','albumSoundLink','albumVolume','albumRandomBgm'])$(id).disabled=true
   $('submitBtn').disabled=false
   $('caption').value=''
   update()
 }
 if(photoItems.length){photoItems=[];photoMode(false)}
 pickedSources=undefined
 $('editor').classList.remove('hasPicked')
 $('pickedPreview').hidden=true
 $('pickedStrip').replaceChildren()
}
function showPicked(items){
 if(items[0].kind==='image'){
   photoItems=items.slice()
   photoMode(true)
   $('editor').classList.add('hasPicked')
   $('pickedPreview').hidden=false
   showPhotos()
   return
 }
 pickedSources=items.map(({id,index})=>({id,index}))
 const url=items[0].url
 const clip=document.createElement('video')
 clip.controls=true;clip.playsInline=true;clip.preload='metadata';clip.src=url
 clip.onplay=()=>video.pause()
 $('pickedStrip').replaceChildren(clip)
 $('editor').classList.add('hasPicked')
 $('pickedPreview').hidden=false
 $('pickedLabel').textContent='已选 1 条视频'
 video.hidden=false;video.src=url;$('hint').textContent=''
}
$('switchVideo').onclick=()=>{select(null);msg('')}
$('replacePicked').onclick=()=>{
 if(photoItems.length){location.hash='results';return}
 select(null)
 $('file').value=$('url').value=''
 if(!$('url').hidden)$('mode').click()
 msg('')
}
function select(f){
 resetPicked()
 if(video.src)URL.revokeObjectURL(video.src)
 video.removeAttribute('src')
 video.load()
 file=null
 $('filename').textContent='点击选择或拖入视频'
 $('hint').textContent='等待添加视频'
 if(!f)return
 if(!/\.mp4$/i.test(f.name)||!f.size||f.size>524288000)return msg('请选择 500 MB 以内的 MP4 视频')
 file=f
 msg('')
 $('filename').textContent=f.name
 video.src=URL.createObjectURL(f)
 $('hint').textContent=''
}
$('file').onchange=e=>select(e.target.files[0])
$('drop').ondragover=e=>e.preventDefault()
$('drop').ondrop=e=>{e.preventDefault();if(!busy)select(e.dataTransfer.files[0])}
$('url').addEventListener('input',resetPicked)
$('mode').onclick=()=>{
 resetPicked()
 const link=$('url').hidden
 $('url').hidden=!link
 $('url').disabled=!link
 $('drop').hidden=link
 $('mode').textContent=link?'使用本地文件':'使用链接'
 video.pause()
 video.hidden=link
 $('hint').textContent=link?'链接素材不在本地预览':file?'':'等待添加视频'
}
video.onerror=()=>{if(video.src)$('hint').textContent='当前浏览器无法预览'}
$('play').onclick=()=>{if(video.hidden)return;if(!video.src)return $('file').click();if(video.paused)video.play().catch(()=>{});else video.pause()}
video.onplay=()=>{$('pickedStrip').querySelector('video')?.pause();$('play').style.opacity=0}
video.onpause=()=>$('play').style.opacity=1
const historyDialog=document.createElement('dialog')
historyDialog.id='publicationDetail'
historyDialog.setAttribute('aria-label','发布详情')
document.body.append(historyDialog)
const historyStatus=r=>({1:'等待执行',2:'执行中',3:'已完成',4:'失败',7:'已取消'})[r.status]||'已提交'
let openRecord,updateSummary
historyDialog.onclose=()=>{openRecord=null;updateSummary=null;historyDialog.replaceChildren()}
function viewPublication(record){
 openRecord=record
 const create=(tag,text='')=>{const el=document.createElement(tag);el.textContent=text;return el}
 const close=create('button','关闭'),header=create('div'),info=create('div'),content=create('div')
 header.className='row'
 const title=create('h2','发布详情')
 close.className='end'
 header.append(title,close)
 close.onclick=()=>historyDialog.close()
 historyDialog.replaceChildren(header,info,content)
 if(!historyDialog.open)historyDialog.showModal()
 historyDialog.scrollTop=0
 function fields(parent,values){
   const dl=create('dl')
   for(const [key,value] of values)if(value!==undefined&&value!==null&&value!=='')dl.append(create('dt',key),create('dd',String(value)))
   parent.append(dl)
 }
 function link(url,text){
   const a=create('a',text)
   a.href=url;a.rel='noreferrer';a.target='_blank'
   return a
 }
 function media(heading,urls,image){
   const list=(urls||[]).filter(u=>/^https:\/\//i.test(u))
   if(!list.length)return
   const strip=create('div')
   strip.className='historyMedia'
   list.forEach((url,i)=>{
     const a=link(url,image?'':'查看原视频 ↗')
     if(image){
       const img=create('img')
       img.alt='图片 '+(i+1);img.loading='lazy';img.referrerPolicy='no-referrer'
       img.onerror=()=>{a.textContent='第 '+(i+1)+' 张预览已失效'}
       img.src=url;a.append(img)
     }
     strip.append(a)
   })
   content.append(create('h3',heading),strip)
 }
 function summary(){
   info.replaceChildren()
   fields(info,[['发布状态',(record.kind==='image'?'图文':'视频')+' · '+historyStatus(record)],['发布账号',record.name],
     ['任务 ID',record.id],['提交时间',record.createdAt&&new Date(record.createdAt).toLocaleString()],
     ['计划时间',new Date(record.scheduleAt*1000).toLocaleString()],['执行耗时',record.cost!=null?record.cost+' 秒':null],
     ['最近同步',record.syncedAt?new Date(record.syncedAt).toLocaleString():'尚未同步'],
     ['失败原因',Number(record.status)===4?[record.failCode,record.failDesc].filter(Boolean).join(' · '):null]])
   if(/^https:\/\//i.test(record.shareLink))info.append(link(record.shareLink,'查看 TikTok 作品 ↗'))
 }
 summary()
 updateSummary=summary
 const v=record.gallery||record.content
 content.append(create('h3','发布内容'))
 if(v)fields(content,[['图集标题',v.videoTitle],['文案',v.videoDesc||'未填写'],['商品ID或商品标题',v.productId],
   ['视频内商品标题',v.productTitle],['拍同款视频 ID',v.videoId],['同款音量',v.sameVideoVolume!=null?v.sameVideoVolume+'%':null],
   ['随机匹配 BGM',v.randomBgm===undefined?null:v.randomBgm?'开启':'关闭'],
   ['AI 标签',v.markAI===undefined?null:v.markAI?'开启':'关闭']])
 else content.append(create('p','这条旧记录没有保存文案和商品设置。'))
 if(record.media?.length)media('发布素材',record.media,record.kind==='image')
 else if(record.sources?.length)fields(content,[['素材数量',record.sources.length+(record.kind==='image'?' 张图片':' 条视频')]])
}
const publishedTime=new Intl.DateTimeFormat('sv-SE',{year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'})
function render(){
 dashboard()
 const box=$('historyList'),table=document.createElement('table')
 table.setAttribute('aria-label','发布记录')
 const header=table.createTHead().insertRow()
 for(const title of ['发布账号','类型','状态','计划时间','任务 ID','操作']){
   const th=document.createElement('th')
   th.scope='col';th.textContent=title;header.append(th)
 }
 const body=table.createTBody()
 if(!records.length){
   const empty=body.insertRow().insertCell()
   empty.colSpan=6;empty.textContent='暂无发布记录'
 }
 for(const r of records){
   const row=body.insertRow()
   const accountCell=row.insertCell()
   accountCell.textContent=r.name||'—';accountCell.title=r.name||''
   row.insertCell().textContent=r.kind==='image'?'图文':'视频'
   const state=row.insertCell(),badge=document.createElement('span')
   badge.textContent=historyStatus(r)
   badge.dataset.status=r.status
   state.append(badge)
   if(Number(r.status)===4&&(r.failDesc||r.failCode)){
     const error=document.createElement('small')
     error.textContent=error.title=r.failDesc||String(r.failCode)
     state.append(error)
   }
   const dateCell=row.insertCell()
   dateCell.textContent=r.scheduleAt&&Number.isFinite(new Date(r.scheduleAt*1000).getTime())?publishedTime.format(r.scheduleAt*1000):'—'
   const idCell=row.insertCell()
   idCell.textContent=idCell.title=r.id
   const actions=document.createElement('div')
   actions.className='historyActions'
   row.insertCell().append(actions)
   function action(title,fn){
     const button=document.createElement('button')
     button.type='button';button.textContent=title;button.onclick=fn
     actions.append(button)
     return button
   }
   action('查看详情',()=>viewPublication(r))
   if(/^https:\/\//i.test(r.shareLink)){
     const a=document.createElement('a')
     a.href=r.shareLink;a.rel='noreferrer';a.target='_blank';a.textContent='查看作品'
     actions.append(a)
     if(can('videos'))action('查看数据',()=>{location.hash='videos'})
   }
   if(r.gallery&&Number(r.status)===4&&can('publish')&&can('image')){
     const retry=action('重试图文',()=>retryGallery(r,retry))
   }
 }
 const top=box.scrollTop,left=box.scrollLeft
 box.replaceChildren(table)
 box.scrollTop=top;box.scrollLeft=left
}
async function refresh(){
 if(!can('history')){
   if(account&&can('publish')&&can('results')){
     try{
       const result=await api('tasks',{syncResults:true})
       if(result.changed)window.dispatchEvent(new Event('publicationchange'))
     }catch(e){msg('同步发布状态失败 · '+e.message)}
   }
   return
 }
 if(!records.length)return
 const list=records
 const hint=$('historySync')
 hint.textContent='同步中…'
 try{
 const items=await api('tasks',{ids:list.map(r=>r.id)})
 if(list!==records)return
 hint.textContent=items.length?'已同步 '+items.length+' 条 · '+new Date().toLocaleTimeString():'GeeLark 暂未返回任务，保留原状态'
 const changed=list.filter(r=>Number(r.status)!==3&&items.some(t=>t.id===r.id&&Number(t.status)===3))
 for(const r of list){
   const row=items.find(t=>t.id===r.id)
   if(row&&!([3,4,7].includes(Number(r.status))&&[1,2].includes(Number(row.status))))Object.assign(r,row)
 }
 if(historyDialog.open&&list.includes(openRecord))updateSummary?.()
 if(changed.length)window.dispatchEvent(new CustomEvent('publicationchange',{detail:changed.flatMap(r=>r.sources||[])}))
 render()
 
 }catch(e){hint.textContent='同步失败 · '+e.message}
}
$('refresh').onclick=refresh
window.addEventListener('hashchange',()=>{if(location.hash==='#history')refresh()})
document.addEventListener('visibilitychange',()=>{
 if(!document.hidden&&account&&(location.hash==='#history'||records.some(r=>![3,4,7].includes(Number(r.status)))))refresh()
})
setInterval(()=>{if(!document.hidden&&(records.some(r=>![3,4,7].includes(r.status))||(!can('history')&&location.hash==='#results')))refresh()},30000)
$('editor').onsubmit=async e=>{
 e.preventDefault()
 if(busy)return
 if(!account)return isAdmin?$('connect').click():msg('请联系管理员连接 GeeLark')
 const photo=photoItems.length>0,upload=!photo&&$('url').hidden
 const data={sources:pickedSources,[isAdmin?'envId':'handle']:selectedTarget?.value,video:$('url').value.trim(),videoDesc:$('caption').value,markAI:$('ai').checked,scheduleAt:date.hidden?null:Date.parse(date.value)/1000}
 const productId=$('productId').value.trim()
 if(productId)data.productId=productId
 const productTitle=$('productTitle').value.trim()
 if(productTitle)data.productTitle=productTitle
 if(photo){
   data.kind='image';delete data.video
   data.videoTitle=$('galleryTitle').value.trim()
   const link=$(albumSchedule?'albumSoundLink':'soundLink').value.trim()
   data.randomBgm=$(albumSchedule?'albumRandomBgm':'randomBgm').checked
   if(!data.randomBgm&&(albumSchedule?link:$('sameSound').checked)){
     const volume=$(albumSchedule?'albumVolume':'soundVolume').value
     if(!link||!/^\d+$/.test(volume)||Number(volume)>100)return msg('请填写同款视频链接或 ID 和 0–100 的整数音量')
     if(!/^\d{1,32}$/.test(link)&&!/^https:\/\/(?:(?:www|m|vm|vt)\.)?tiktok\.com\/(?:[^?#]*\/video\/\d{1,32}|(?:t\/)?[a-z0-9_-]+)\/?(?:[?#].*)?$/i.test(link))return msg('请填写有效的 TikTok 视频链接或视频 ID')
     data.videoId=link
     data.sameVideoVolume=Number(volume)
   }
 }else if(upload?!file:!/^https:\/\//i.test(data.video))return msg('请先选择视频或填写 HTTPS 直链')
 if(trigger.disabled)return msg('正在同步发布账号，请稍候')
 if(!selectedTarget?.value)return msg('请选择发布账号')
 if(albumSchedule)return sendAlbumSchedule({...data,name:selectedTarget.label})
 if(!date.hidden&&!(data.scheduleAt>Date.now()/1000))return msg('请选择未来的发布时间')
 const name=selectedTarget.label
 if(!confirm((photo?'图文 · '+photoItems.length+' 张图片\n':'')+'确认通过 '+name+' '+(date.hidden?'立即发布':new Date(date.value).toLocaleString()+' 发布')+'？'+(productId?'\n挂载商品：'+productId+'\n':'')+'请确认 TikTok 账号，任务可能消耗 GeeLark 额度。'))return
 busy=true
 $('editor').inert=true
 $('connect').disabled=true
 let sent=false,id
 try{
 if(upload){msg('正在上传视频…');data.video=(await api('upload',file)).video}
 msg('提交中…')
 sent=true
 const task=await api('publish',{...data,name})
 id=task.id
 if(can('history'))records=[{...task,name},...records].slice(0,100)
 render()
 select(null)
 $('productTitle').value=$('productId').value=$('file').value=$('url').value=$('caption').value=''
 $('productId').dispatchEvent(new Event('input'))
 $('caption').oninput({target:$('caption')})
 $('ai').checked=false
 
 msg(can('history')?'任务已提交，执行结果请查看发布记录。':'任务已提交 · '+id)
 refresh()
 }catch(e){msg(id?'已提交 '+id+'，记录保存失败':e.message+(sent?'。重试前请在 GeeLark 核对任务，避免重复。':''))}
 finally{busy=false;$('editor').inert=false;$('connect').disabled=false}
}
window.addEventListener('load',()=>api('state').then(async state=>{publishHandles=state.publishHandles||[];account=state.account
 records=state.records
 showConnection(state)
 sourceChanged(state)
 if(!isAdmin){
   $('connect').onclick=()=>msg('请联系管理员连接 GeeLark 并授权')
   if(can('videos')){
     const author=$('entry').elements.author,sel=document.createElement('select')
     sel.name='author';sel.required=true;sel.setAttribute('aria-label','账号')
     sel.add(new Option(state.handles.length?'选择账号':'未分配账号',''))
     for(const h of state.handles)sel.add(new Option('@'+h,h))
     author.replaceWith(sel)
   }
   if(can('accounts'))$('search').placeholder='精确查询已授权账号'
   if(!account&&can('publish'))msg('请联系管理员连接 GeeLark 并分配发布账号')
 }
 render()
 update()
 if(account){
   if(can('publish'))await phones(1,undefined,state)
   refresh()
 }
}).catch(e=>isAdmin?syncError(e):msg(e.message)))

function videoDownload(job,index){
 const button=document.createElement('button')
 button.type='button'
 button.className='btn btn-outline btn-sm videoDownload'
 button.textContent='↓ 下载视频'
 button.onclick=async()=>{
   button.disabled=true
   button.textContent='下载中…'
   try{
     const response=await fetch('/studio/download',{method:'POST',headers:{'X-Studio':'1','X-Session':identity.session},body:JSON.stringify({id:job.id,index})})
     if(response.status===401)throw Error('登录已过期，请刷新页面重新登录')
     if(!response.ok)throw Error((await response.json()).error)
     const blob=await response.blob()
     if(!blob.size||blob.type!=='video/mp4')throw Error('没有收到有效视频，请稍后重试')
     const link=document.createElement('a')
     link.href=URL.createObjectURL(blob)
     link.download='Symphony-'+new Date(job.created).toLocaleDateString('sv-SE')+'-'+job.id.slice(0,8)+'-'+(index+1)+'.mp4'
     document.body.append(link)
     link.click()
     link.remove()
     setTimeout(()=>URL.revokeObjectURL(link.href),60000)
   }catch(e){alert(e instanceof TypeError?'下载中断，请检查网络后重试':e.message)}
   finally{button.disabled=false;button.textContent='↓ 下载视频'}
 }
 return button
}
