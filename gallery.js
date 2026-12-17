function galleryRows(items,grouped){
 if(items[0].kind==='movie')return [items.slice()]
 if(!grouped)return items.map(item=>[item])
 const rows=new Map()
 for(const item of items){
   if(!rows.has(item.id))rows.set(item.id,[])
   rows.get(item.id).push(item)
 }
 return [...rows.values()]
}

async function submitGalleryTask(data){
 const task=await api('publish',data)
 if(can('history')){
   records=[task,...records].slice(0,100)
   render()
 }
 return task
}

async function retryGallery(r,button){
 if(busy||!confirm('确认重新向 '+r.name+' 发布这篇图文？请先核对原任务，避免重复发布。'))return
 busy=true;button.disabled=true
 try{
   await submitGalleryTask({...r.gallery,kind:'image',sources:r.sources,name:r.name,...(isAdmin?{envId:r.envId}:{handle:r.handle})})
   refresh()
 }catch(e){button.disabled=false;alert(e.message)}
 finally{busy=false}
}

function openGallery(items,grouped,onSent){
 const photo=items[0].kind==='image',noun=photo?'图文':'视频'
 const dialog=document.createElement('dialog')
 dialog.className='gallery'
 dialog.setAttribute('aria-label',noun+'发布')
 dialog.innerHTML=`
 <div class="gTop"><strong>${grouped||!photo?'批量':''}${noun}发布</strong><span class="gStep"></span><button class="end gClose">关闭</button></div>
 <div class="gBody">
   <div class="gArrange">
     <div class="row"><b class="gSummary"></b><button class="gRandom end">随机打乱</button></div>
     <p>${grouped?'每列是一篇图文。点选同一行的两张图交换位置，或拖动交换。取消勾选可跳过整列。':photo?'按下方顺序发布，第一张为首图。可用箭头调整顺序。':'每条视频分别创建发布任务。'}</p>
     <div class="gTable"></div>
   </div>
   <div class="gSetup" hidden>
     <div class="gSplit">
       <div><h2>选择账号 <small class="gCount"></small></h2>
         <input class="gSearch" type="search" placeholder="搜索账号或云手机" aria-label="搜索账号">
         <div class="row"><select class="gGroup" aria-label="云手机分组"><option value="">全部分组</option></select><button class="gAll">全选</button><button class="gNone">清空</button></div>
         <div class="gTargets"></div>
       </div>
       <div><h2>统一设置</h2><div class="gCommon"></div>
       <div class="row"><label>同账号间隔（分钟）<input class="gGap" type="number" value="0" min="0" step="1"></label>
       <label>账号分配<select class="gMode"><option value="one">一对一</option><option value="cycle">轮流分配</option><option value="manual">手动分配</option></select></label></div>
       </div>
     </div>
     <h2>任务预览</h2><div class="gPlans"></div>
   </div>
 </div>
 <div class="gBottom"><span role="status"></span><button class="gBack end" hidden>上一步</button><button class="primary gNext">下一步 · 选择账号</button></div>`
 document.body.append(dialog)
 const q=s=>dialog.querySelector(s),el=(tag,text='')=>{const n=document.createElement(tag);n.textContent=text;return n}
 const btn=(text,fn)=>{const b=el('button',text);b.onclick=fn;return b}
 const next=q('.gNext'),back=q('.gBack'),note=q('[role=status]'),body=q('.gBody')
 const rows=galleryRows(items,grouped),count=Math.min(...rows.map(r=>r.length)),width=Math.max(...rows.map(r=>r.length))
 const enabled=new Set(Array.from({length:count},(_,i)=>i)),assigned=new Map(),overrides=new Map(),selected=new Map()
 const columns=()=>[...enabled].sort((a,b)=>a-b)
 let pick=null,sending=false,locked=false,scope=account,available=[],loaded=false
 function close(){if(!sending)dialog.close()}
 q('.gClose').onclick=close
 dialog.oncancel=e=>{if(sending)e.preventDefault()}
 dialog.onclose=()=>dialog.remove()
 function thumb(item){
   const img=el(photo?'img':'video')
   img.src=item.url;img.referrerPolicy='no-referrer'
   if(photo)img.alt='图片 '+(item.index+1)
   else{img.controls=true;img.preload='metadata'}
   return img
 }
 function swap(r,c){
   if(pick&&pick.r===r){
     const a=rows[r]
     ;[a[c],a[pick.c]]=[a[pick.c],a[c]]
     pick=null
   }else pick={r,c}
   draw()
 }
 function draw(){
   const table=q('.gTable')
   table.replaceChildren()
   table.style.gridTemplateColumns='150px repeat('+width+',minmax(112px,1fr))'
   table.append(el('b',photo?'图片顺序':'视频'))
   for(let c=0;c<width;c++){
     const label=el('label'),check=el('input')
     check.type='checkbox';check.checked=enabled.has(c);check.disabled=c>=count
     check.onchange=()=>{if(check.checked)enabled.add(c);else enabled.delete(c);summary()}
     label.append(check,c<count?noun+' '+(c+1):'备选')
     table.append(label)
   }
   rows.forEach((row,r)=>{
     const head=el('div'),title=el('strong',photo?(r===0?'01 · 首图':String(r+1).padStart(2,'0')+' · 配图'):'所选视频')
     head.append(title)
     if(photo){
       const desc=el('small',row[0].prompt||'图片');desc.title=desc.textContent;head.append(desc)
       for(const [delta,text] of [[-1,'↑'],[1,'↓']]){
         const move=btn(text,()=>{rows.splice(r+delta,0,...rows.splice(r,1));pick=null;draw()})
         move.disabled=!rows[r+delta];move.title=delta<0?'上移':'下移';head.append(move)
       }
     }
     table.append(head)
     for(let c=0;c<width;c++){
       if(!row[c]){table.append(el('div','—'));continue}
       const cell=el('div'),img=thumb(row[c])
       cell.append(img)
       if(grouped){
         cell.tabIndex=0;cell.setAttribute('role','button');cell.draggable=true;img.draggable=false
         cell.title='点击或拖动交换 · '+(r+1)+' 组 '+(c+1)+' 号'
         cell.className=pick?.r===r&&pick.c===c?'gPicked':''
         cell.onclick=()=>swap(r,c)
         cell.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();swap(r,c)}}
         cell.ondragstart=e=>{pick={r,c};e.dataTransfer.setData('text/plain',String(c))}
         cell.ondragover=e=>{if(pick?.r===r)e.preventDefault()}
         cell.ondrop=e=>{e.preventDefault();if(pick?.r===r)swap(r,c)}
       }
       table.append(cell)
     }
   })
   summary()
 }
 function summary(){
   q('.gSummary').textContent=photo?rows.length+' 张 / 篇 · 已选 '+enabled.size+' 篇'+(width>count?' · 多出的图片可交换使用':''):'已选 '+enabled.size+' 条视频'
   next.disabled=!enabled.size
 }
 q('.gRandom').hidden=!grouped
 q('.gRandom').onclick=()=>{
   for(const row of rows)for(let i=row.length-1;i>0;i--){
     const j=Math.floor(Math.random()*(i+1))
     ;[row[i],row[j]]=[row[j],row[i]]
   }
   pick=null;draw()
 }
 function settings(host,initial={}){
   const fields={}
   function field(key,label,type='text',max){
     const wrap=el('label',label),n=el(type==='textarea'?'textarea':'input')
     if(type!=='textarea')n.type=type
     if(max)n.maxLength=max
     if(type==='checkbox'){n.checked=initial[key]??(key==='markAI');wrap.prepend(n)}
     else{n.value=initial[key]??'';wrap.append(n)}
     if(key==='videoTitle'||key==='videoDesc'){
       const counter=el('small')
       counter.style.float='right'
       n.oninput=()=>{counter.textContent=n.value.length+' / '+max}
       n.oninput();wrap.insertBefore(counter,n)
       wrap.style.gridColumn='1 / -1'
     }
     n.dataset.field=key;fields[key]=n;host.append(wrap)
     return n
   }
   if(photo)field('videoTitle','图集标题','text',90).placeholder='最多 90 字'
   field('videoDesc',photo?'图集文案':'视频文案','textarea',4000).placeholder=!photo&&rows[0].some(v=>v.videoGroup?.caption)?'留空沿用各版本的发布文案':'请添加文案'
   field('productId','商品ID或商品标题','text',200).placeholder='请填写商品ID或商品标题'
   field('productTitle','视频内商品标题','text',200).placeholder='请添加商品展示标题'
   if(photo){
     const random=field('randomBgm','随机匹配 BGM','checkbox')
     const same=field('same','拍同款','checkbox')
     const link=field('videoId','TikTok 视频链接或 ID')
     link.placeholder='https://www.tiktok.com/@…/video/…'
     const volume=field('sameVideoVolume','同款音量（%）','number')
     volume.min=0;volume.max=100;volume.value=initial.sameVideoVolume??80
     random.onchange=()=>{if(random.checked){same.checked=false;same.onchange()}}
     same.onchange=()=>{
       if(same.checked)random.checked=false
       link.parentElement.hidden=volume.parentElement.hidden=!same.checked
     }
     same.onchange()
   }
   field('markAI','AI 生成内容','checkbox')
   field('when','发布时间 · 留空立即发布','datetime-local')
   return ()=>Object.fromEntries(Object.entries(fields).map(([key,n])=>[key,n.type==='checkbox'?n.checked:n.value.trim()]))
 }
 const binding=sharedProduct(items)
 const common=settings(q('.gCommon'),{productId:binding?.sku,productTitle:binding?.titles[0]}),mode=q('.gMode')
 const commonFields=q('.gCommon').querySelectorAll('[data-field=productId],[data-field=productTitle]')
 let rotate=!!binding?.titles.length
 for(const field of commonFields)field.addEventListener('input',()=>{
   if(field.dataset.field==='productId'&&binding)commonFields[1].value=''
   rotate=false
 })
 if(binding?.titles.length>1)q('.gCommon').append(el('small','商品标题按顺序轮换，编辑统一标题后整批使用所填标题。'))
 function targets(){
   const list=q('.gTargets'),search=q('.gSearch').value.trim().toLowerCase(),group=q('.gGroup').value
   list.replaceChildren()
   const shown=available.filter(a=>(!group||a.group===group)&&(a.label+' '+(a.extra||'')).toLowerCase().includes(search))
   for(const a of shown){
     const label=el('label'),check=el('input')
     check.type='checkbox';check.checked=selected.has(a.value)
     check.onchange=()=>{if(check.checked)selected.set(a.value,a);else selected.delete(a.value);plans()}
     label.append(check,a.label);list.append(label)
   }
   if(!shown.length)list.append(el('p','没有匹配的账号'))
   q('.gAll').onclick=()=>{for(const a of shown)selected.set(a.value,a);targets();plans()}
   q('.gNone').onclick=()=>{selected.clear();targets();plans()}
 }
 q('.gSearch').oninput=q('.gGroup').onchange=targets
 function plans(){
   const list=q('.gPlans'),accounts=[...selected.values()]
   list.replaceChildren()
   q('.gCount').textContent='已选 '+accounts.length
   next.disabled=!accounts.length||locked
   columns().forEach((c,i)=>{
     const line=el('div'),preview=el('div'),target=el('select'),custom=el('div')
     line.className='gPlan';preview.className='gPreview';custom.className='gCustom'
     for(const row of rows)preview.append(thumb(row[c]))
     target.add(new Option('请选择账号',''))
     for(const a of accounts)target.add(new Option(a.label,a.value))
     const value=mode.value==='manual'?assigned.get(c):accounts[mode.value==='cycle'?i%accounts.length:i]?.value
     target.value=selected.has(value)?value:''
     assigned.set(c,target.value)
     target.onchange=()=>{assigned.set(c,target.value);mode.value='manual'}
     const change=btn(overrides.has(c)?'恢复统一设置':'单独设置',()=>{
       if(overrides.has(c))overrides.delete(c)
       else overrides.set(c,settings(custom,{...common(),...(rotate?{productTitle:binding.titles[columns().indexOf(c)%binding.titles.length]}:{})}))
       plans()
     })
     if(photo){
       for(const [index,img] of [...preview.children].entries()){
         const link=el('a')
         link.target='_blank';link.rel='noreferrer';link.href=rows[index][c].url
         link.title='查看第 '+(index+1)+' 张原图'
         img.replaceWith(link);link.append(img)
       }
     }
     line.append(el('strong',noun+' '+(c+1)),preview,target,change)
     if(overrides.has(c)){
       overrides.set(c,settings(custom,overrides.get(c)()))
       line.append(custom)
     }
     const state=el('small');state.dataset.column=c;line.append(state)
     list.append(line)
   })
 }
 mode.onchange=plans
 async function setup(){
   if(!account)return note.textContent='请先连接 GeeLark 并配置发布账号'
   note.textContent='正在加载账号…';next.disabled=true
   try{
     if(!loaded){
       scope=account
       if(isAdmin&&!page)await phones()
       await loadPublishAccounts()
       if(account!==scope)throw Error('连接已变更，请重新打开')
       const groups=new Map(phoneRows.map(p=>[p.id,p.group]))
       available=[...new Map(targetsList.filter(a=>a.value).map(a=>[a.value,{...a,group:groups.get(a.value)}])).values()]
       if(!available.length)throw Error('暂无已绑定的发布账号，请先检查账号配置')
       for(const group of new Set(available.map(a=>a.group).filter(Boolean)))q('.gGroup').add(new Option(group,group))
       loaded=true
     }
     targets();plans()
     q('.gArrange').hidden=true;q('.gSetup').hidden=false;back.hidden=false
     q('.gStep').textContent='02 / 02 · 分配账号'
     next.textContent='确认发布 '+enabled.size+(photo?' 篇':' 条')
     note.textContent='发布前请核对账号和素材，任务可能消耗 GeeLark 额度'
     body.scrollTop=0
   }catch(e){note.textContent=e.message;next.disabled=false}
 }
 back.onclick=()=>{
   q('.gArrange').hidden=false;q('.gSetup').hidden=true;back.hidden=true
   q('.gStep').textContent='01 / 02 · 确认素材'
   next.textContent='下一步 · 选择账号';note.textContent='';body.scrollTop=0;draw()
 }
 function buildPlans(){
   if(scope!==account)throw Error('连接已变更，请重新打开')
   const seen=new Map(),gap=Number(q('.gGap').value)
   if(!Number.isSafeInteger(gap)||gap<0)throw Error('间隔请填写非负整数')
   const result=columns().map((c,i)=>{
     const a=selected.get(assigned.get(c)),v=(overrides.get(c)||common)()
     if(!a)throw Error('请为每条任务分配账号，可选择轮流分配')
     const n=seen.get(a.value)||0
     seen.set(a.value,n+1)
     const when=v.when?Date.parse(v.when):Date.now()
     if(v.when&&!(when>Date.now()))throw Error('定时发布请选择未来时间')
     const data={kind:photo?'image':'movie',name:a.label,[isAdmin?'envId':'handle']:a.value,
       videoDesc:v.videoDesc||(!photo&&rows[0][c].videoGroup?.caption)||'',productId:v.productId,productTitle:rotate&&!overrides.has(c)?binding.titles[i%binding.titles.length]:v.productTitle,markAI:v.markAI,
       sources:rows.map(row=>({id:row[c].id,index:row[c].index}))}
     const offset=overrides.has(c)&&v.when?0:gap*n*60
     if(v.when||offset)data.scheduleAt=Math.floor(when/1000)+offset
     if(photo){
       data.videoTitle=v.videoTitle
       data.randomBgm=v.randomBgm
       if(v.same){
         if(!v.videoId||!v.sameVideoVolume||!/^\d+$/.test(v.sameVideoVolume)||Number(v.sameVideoVolume)>100)throw Error('请填写同款视频及 0–100 的整数音量')
         if(!/^\d{1,32}$/.test(v.videoId)&&!/^https:\/\/(?:(?:www|m|vm|vt)\.)?tiktok\.com\//i.test(v.videoId))throw Error('请填写 TikTok 视频链接或数字 ID')
         data.videoId=v.videoId;data.sameVideoVolume=Number(v.sameVideoVolume)
       }
     }else data.video=rows[0][c].url
     return {c,data,state:q('[data-column="'+c+'"]')}
   })
   if(seen.size!==selected.size)throw Error('有账号未分配素材，请取消多余勾选或手动分配')
   return result
 }
 async function send(tasks){
   if(sending||busy)return
   if(scope!==account)return note.textContent='连接已变更，请关闭并重新打开'
   if(tasks.some(t=>t.data.scheduleAt&&t.data.scheduleAt<Date.now()/1000)){
     if(!confirm('原定时间已过，改为立即发布？'))return
     for(const t of tasks)if(t.data.scheduleAt<Date.now()/1000)delete t.data.scheduleAt
   }
   const summary=tasks.map(({c,data})=>noun+(c+1)+' → '+data.name+' · '+(data.scheduleAt?new Date(data.scheduleAt*1000).toLocaleString():'立即发布')).join('\n')
   if(!confirm(summary+'\n确认提交 '+tasks.length+' 个发布任务？可能消耗 GeeLark 额度。'))return
   sending=busy=locked=true
   back.hidden=next.hidden=true
   q('.gClose').disabled=true;body.inert=true
   for(const n of body.querySelectorAll('input,textarea,select,button:not(.gRetry)'))n.disabled=true
   try{
     for(const [i,t] of tasks.entries()){
       const {c,data,state}=t
       note.textContent='正在提交 '+(i+1)+' / '+tasks.length+'，请保持页面打开'
       state.textContent='提交中…'
       try{
         if(scope!==account)throw Error('连接已变更')
         const task=await submitGalleryTask(data)
         state.textContent='已提交 · '+task.id
         onSent(data.sources)
       }catch(e){
         state.textContent=e.message+' · 请先核对记录，避免重复发布。'
         const retry=btn('单独重试',()=>send([t]))
         retry.className='gRetry';state.append(retry)
       }
     }
   }finally{
     body.inert=false;sending=busy=false;q('.gClose').disabled=false
     note.textContent='提交结束 · '+(q('.gRetry')?'请检查失败项':'执行结果请查看发布记录')
     refresh()
   }
 }
 next.onclick=()=>{
   if(back.hidden)return setup()
   try{send(buildPlans())}catch(e){note.textContent=e.message}
 }
 back.onclick()
 dialog.showModal()
}

function albumTimes(start,gap,count){
 const first=Date.parse(start)
 if(!Number.isFinite(first))throw Error('请选择起始时间')
 if(!Number.isSafeInteger(gap)||gap<1)throw Error('间隔分钟数必须为正整数')
 return Array.from({length:count},(_,i)=>{
   const slot=first+i*gap*60000
   if(!Number.isFinite(+new Date(slot)))throw Error('间隔过大，请缩短间隔')
   return Math.floor(slot/1000)
 })
}
function saveAlbumSlot(){
 const row=albumSchedule.rows[albumSchedule.active]
 if(!row||albumSchedule.locked)return
 row.productTitle=$('productTitle').value.trim()
 row.items=photoItems.slice()
 row.title=$('galleryTitle').value
 row.caption=$('caption').value
 row.label.textContent=row.title||'未填写标题'
 row.button.querySelector('img').src=row.items[0].url
}
function editAlbumSlot(i){
 saveAlbumSlot()
 const batch=albumSchedule,row=batch.rows[i]
 batch.active=i
 batch.rows.forEach((r,k)=>r.button.setAttribute('aria-pressed',String(i===k)))
 showPicked(row.items)
 $('productTitle').value=row.productTitle||''
 $('galleryTitle').value=row.title
 $('galleryTitle').oninput()
 $('caption').value=row.caption
 $('caption').oninput({target:$('caption')})
 $('pickedLabel').textContent='图集 '+(i+1)+' · '+row.items.length+' 张 · 第一张为首图'
}
function previewAlbumTimes(){
 const batch=albumSchedule
 if(!batch||batch.locked)return
 const zone=Intl.DateTimeFormat().resolvedOptions().timeZone
 try{
   const times=albumTimes($('albumStart').value,Number($('albumGap').value),batch.rows.length)
   batch.rows.forEach((row,i)=>{
     row.time.textContent=new Date(times[i]*1000).toLocaleString('zh-CN',{month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'})
   })
   const past=times[0]*1000<=Date.now()
   $('albumZone').classList.toggle('invalid',past)
   $('albumZone').textContent=zone+' · 共 '+times.length+' 条'+(past?' · 起始时间已过，请重新选择':'')
   if(past)return
   return times
 }catch(e){
   batch.rows.forEach(row=>row.time.textContent='待设置')
   $('albumZone').classList.add('invalid')
   $('albumZone').textContent=zone+' · '+e.message
 }
}
function openAlbumSchedule(groups){
 select(null)
 if(!$('url').hidden)$('mode').click()
 $('url').value=$('file').value=''
 $('ai').checked=true
 $('timeRow').hidden=$('timeLabel').hidden=true
 $('albumSchedule').hidden=false
 $('albumShared').append($('publishDestination'))
 const start=new Date(Math.ceil(Date.now()/60000)*60000+10*60000)
 $('albumStart').value=new Date(+start-start.getTimezoneOffset()*60000).toISOString().slice(0,16)
 $('albumGap').value=30
 const link=$('albumSoundLink'),volume=$('albumVolume'),random=$('albumRandomBgm')
 random.checked=random.disabled=false
 random.onchange=()=>{
   link.disabled=random.checked
   link.oninput()
 }
 link.value=''
 link.disabled=false
 volume.value=80
 link.oninput=()=>{volume.disabled=random.checked||!link.value.trim()}
 link.oninput()
 for(const id of ['albumStart','albumGap']){
   $(id).disabled=false
   $(id).oninput=$(id).onchange=previewAlbumTimes
 }
 const rows=groups.map((items,i)=>{
   const a=items[0].album,title=(a.title||a.theme||'').slice(0,90)
   const caption=[a.caption,a.promo&&!offerExpired(a)?a.promo:'',a.tags].filter(Boolean).join('\n')
   const button=document.createElement('button'),label=document.createElement('span'),time=document.createElement('time'),img=new Image()
   button.type='button'
   img.referrerPolicy='no-referrer';img.src=items[0].url;img.alt=''
   label.textContent=title||'未填写标题'
   button.append(String(i+1),img,label,time)
   button.onclick=()=>editAlbumSlot(i)
   $('albumSlots').append(button)
   return {items,title,caption,button,label,time}
 })
 albumSchedule={rows,active:-1,locked:false}
 editAlbumSlot(0)
 bindPublishProduct(sharedProduct(groups.flat()))
 previewAlbumTimes()
 update()
 msg(groups.some(g=>offerExpired(g[0].album))?'部分图集优惠已过期，请核对图片和文案。':'请核对起始时间、间隔和发布账号。')
}
async function sendAlbumSchedule(common){
 const batch=albumSchedule,scope=account
 if(batch.locked)return msg('本批已提交过，请先核对发布记录。')
 saveAlbumSlot()
 const times=previewAlbumTimes()
 if(!times)return msg($('albumZone').textContent)
 const tasks=batch.rows.map((row,i)=>({...common,productTitle:row.productTitle||undefined,videoTitle:row.title.trim(),videoDesc:row.caption,scheduleAt:times[i],sources:row.items.map(({id,index})=>({id,index}))}))
 const invalid=tasks.findIndex(t=>t.videoDesc.length>4000||t.videoTitle.length>90||!t.sources.length)
 if(invalid>=0)return msg('请核对图集 '+(invalid+1)+' 的图片及文案长度')
 const sound=common.randomBgm?'全部图集随机匹配 BGM':common.videoId?'全部拍同款 · 音量 '+common.sameVideoVolume+'%\n'+common.videoId:'本批不拍同款'
 if(!confirm(['确认向 '+common.name+' 提交 '+tasks.length+' 条独立图集？',new Date(times[0]*1000).toLocaleString()+' 至 '+new Date(times.at(-1)*1000).toLocaleString(),common.productId?'全部挂载商品 '+common.productId:'不挂载商品',sound,'任务可能消耗 GeeLark 额度。请保持页面打开直到提交完成。'].join('\n')))return
 if(times[0]*1000<=Date.now())return msg('起始时间已过，请重新设置')
 batch.locked=busy=$('editor').inert=$('connect').disabled=true
 let sent=0
 try{
   for(const [i,data] of tasks.entries()){
     const row=batch.rows[i]
     if(scope!==account||data.scheduleAt*1000<=Date.now()){
       row.time.textContent='未提交'
       continue
     }
     msg('正在提交 '+(i+1)+' / '+tasks.length+'，请保持页面打开')
     try{
       const task=await submitGalleryTask(data)
       sent++
       row.time.textContent+=' · 已提交'
       row.button.title='任务 ID '+task.id
     }catch(e){
       row.time.textContent+=' · 待核对'
       row.button.title=e.message
     }
   }
 }finally{
   busy=$('editor').inert=$('connect').disabled=false
   $('submitBtn').disabled=true
   for(const id of ['albumStart','albumGap','albumSoundLink','albumVolume','albumRandomBgm'])$(id).disabled=true
   msg('已提交 '+sent+' / '+tasks.length+' 条。'+(sent===tasks.length?'执行结果请查看发布记录。':'请悬停查看失败原因并核对发布记录。未自动重试，避免重复发布。'))
   refresh()
 }
}
