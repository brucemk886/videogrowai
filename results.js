if(can('results')){
 const publication=$('resultPublication')
 publication.value='unpublished'
 const root=$('results'),box=$('resultCards'),accountFilter=$('resultAccount'),kindFilter=$('resultKind')
 for(const [key,label] of [['image','图片'],['movie','视频']])if(can(key))kindFilter.add(new Option(label,key))
 if(can('image')){
   kindFilter.add(new Option('单图','single'))
   kindFilter.add(new Option('图集','album'))
 }
 const source=$('resultSource')
 let batch=''
 window.addEventListener('movie-results',()=>{
   batch=source.value=accountFilter.value=''
   kindFilter.value='movie'
 })
 window.addEventListener('batch-results',e=>{
   batch=e.detail
   source.querySelector('[value="batch"]')?.remove()
   source.add(new Option('本批结果','batch'))
   source.value='batch'
   kindFilter.value=accountFilter.value=''
   location.hash='results'
 })
 let current=1,revision=0,working=false,canvasPending=false,jobs=[]
 if(!isAdmin)accountFilter.hidden=true
 const notice=text=>$('resultNotice').textContent=text
 const accountLabel=a=>!a.channel?[a.submitter,'未分配账号'].filter(Boolean).join(' · '):[isAdmin&&a.submitter,a.name,a.originalId||a.accountId||'已移除账号 '+a.channel.slice(0,6)].filter(Boolean).join(' · ')
 const node=(tag,text,cls='')=>{
   const n=document.createElement(tag)
   n.className=cls
   if(text)n.textContent=text
   return n
 }
 const chosen=new Map()
 let preparing=false
 const publishButton=$('publishSelected')
 $('selectionBar').hidden=false
 publishButton.hidden=!can('publish')
 const channels=$('videoChannels')
 if(channels){
   $('channelCancel').onclick=()=>channels.close()
   $('cloudSelected').onclick=()=>{channels.close();startPublish(false)}
   $('anchorSelected').onclick=()=>{
     channels.close()
     if(!busy&&!preparing&&chosen.size&&window.openAnchors?.([...chosen.values()])){chosen.clear();selection()}
   }
 }
 const remove=$('deleteSelected')
 function selection(){
   const keys=[...chosen.keys()],image=chosen.values().next().value?.kind==='image'
   $('selectedCount').textContent=!keys.length?'勾选图片或视频':image?'已选 '+keys.length+' 张 · '+new Set([...chosen.values()].map(x=>x.id)).size+' 组':'已选 '+keys.length+' 条视频'
   publishButton.textContent=!keys.length?'发布':image?'发布图文':keys.length>1?'批量发布视频':'发布视频'
   const album=chosen.values().next().value?.album
   const mixed=new Set([...chosen.values()].map(v=>v.album?'album':v.kind)).size>1
   const failures=[...chosen.values()].filter(v=>v.index===-1).length
   const deleteOnly=mixed||failures>0
   if(failures){
     $('selectedCount').textContent='已选 '+keys.length+' 项 · 含 '+failures+' 项失败记录，仅支持删除'
     publishButton.textContent='发布'
   }else if(mixed){
     $('selectedCount').textContent='已选 '+keys.length+' 项 · 混选仅支持删除'
     publishButton.textContent='发布'
   }else if(album){
     const count=new Set([...chosen.values()].map(v=>v.album.id)).size
     $('selectedCount').textContent='已选 '+count+' 组图集 · '+keys.length+' 张'
     publishButton.textContent=count>1?'批量发布图集':'发布图集'
   }
   for(const pick of box.querySelectorAll('.albumPick')){
     const selected=[...chosen.values()].filter(v=>v.album?.id===pick.dataset.album)
     const n=selected.filter(v=>v.index!==-1).length
     const available=Number(pick.dataset.size)
     pick.checked=available>0&&n===available
     pick.indeterminate=n>0&&!pick.checked
     pick.disabled=preparing||!available
     const publish=pick.closest('.resultAlbum').querySelector('.publishAlbum')
     publish.disabled=preparing||!available||selected.length!==n
     publish.textContent=n?'发布已选 '+n+' 张':'发布图集'
   }
   remove.hidden=!keys.length
   remove.disabled=preparing
   $('batchGallery').hidden=!can('publish')||deleteOnly||!!album||!image||keys.length<2
   $('clearSelected').disabled=preparing||!keys.length
   publishButton.disabled=deleteOnly||preparing||!keys.length
   for(const check of box.querySelectorAll('.pickMedia input')){
     const order=keys.indexOf(check.value)
     check.checked=order!==-1
     check.disabled=preparing
     check.nextElementSibling.textContent=check.checked?'已选 '+(order+1):'选择'
     check.closest('.mediaTile').classList.toggle('picked',check.checked)
   }
 }
 remove.onclick=async()=>{
   if(preparing||!chosen.size)return
   const items=[...chosen.values()].map(({id,index})=>({id,index}))
   if(items.length>300)return notice('每次最多删除 300 个结果，请分批选择')
   if(!confirm('从当前账号的生成结果中删除所选 '+items.length+' 项？包含跨页勾选。\n保留原文件、生成任务和发布记录，不影响已安排的发布。'))return
   preparing=true
   selection()
   try{
     const {count}=await api('studio/results-delete',{items})
     for(const v of items)chosen.delete(v.id+':'+v.index)
     if(!root.hidden)await load(current)
     if(!$('resultNotice').textContent)notice('已删除 '+count+' 项结果')
   }catch(e){notice(e.message)}
   finally{preparing=false;selection()}
 }
 $('clearSelected').onclick=()=>{chosen.clear();selection();notice('')}
 selection()
 function startPublish(grouped,onlyAlbum){
   if(preparing||!chosen.size||!can('publish'))return
   if(busy)return notice('请等待当前发布任务完成')
   const items=[...chosen.values()].filter(v=>onlyAlbum===undefined||v.album?.id===onlyAlbum)
   if(!items.length||items.some(v=>v.index===-1))return
   window.useCloudChannel?.()
   const album=items[0].album
   if(album){
     const groups=new Map()
     for(const item of items){
       const a=item.album
       if(!groups.has(a.id))groups.set(a.id,[])
       groups.get(a.id).push(item)
     }
     for(const group of groups.values())group.sort((a,b)=>a.album.index-b.album.index)
     if(groups.size>1){
       openAlbumSchedule([...groups.values()])
       chosen.clear();selection();location.hash='publish'
       return
     }
     items.sort((a,b)=>a.album.index-b.album.index)
   }
   else if(grouped||items[0].kind==='movie'&&items.length>1){
     openGallery(items,grouped,used=>{
       for(const {id,index} of used)chosen.delete(id+':'+index)
       selection()
     })
     return
   }
   select(null)
   const photo=items[0].kind==='image'
   if($('url').hidden!==photo)$('mode').click()
   $('url').value=photo?'':items[0].url
   showPicked(items)
   bindPublishProduct(sharedProduct(items))
   if(!photo&&items[0].videoGroup){
     $('caption').value=items[0].videoGroup.caption
     $('caption').dispatchEvent(new Event('input',{bubbles:true}))
   }
   if(album){
     $('galleryTitle').value=(album.title||album.theme||'').slice(0,90)
     $('caption').value=[album.caption,album.promo&&!offerExpired(album)?album.promo:'',album.tags].filter(Boolean).join('\n')
     for(const id of ['galleryTitle','caption'])$(id).dispatchEvent(new Event('input',{bubbles:true}))
   }
   $('file').value=''
   $('ai').checked=true
   msg(album?.until&&offerExpired(album)?'优惠已过期，未附加优惠文字。请检查图片内的价格和日期后再发布。':photo?'已带入 '+items.length+' 张图片，第一张为首图':'已带入所选视频，请核对发布账号、文案和时间')
   chosen.clear()
   selection()
   location.hash='publish'
 }
 publishButton.onclick=()=>{
   if(channels&&window.openAnchors&&chosen.size&&[...chosen.values()].every(x=>x.kind==='movie'&&x.url)){
     $('channelSummary').textContent='已选 '+chosen.size+' 条视频 · 按勾选顺序发布'
     channels.showModal()
     return
   }
   startPublish(false)
 }
 $('batchGallery').onclick=()=>startPublish(true)
 const pending=j=>j.active&&(j.status==='processing'||j.status==='completed'&&!j.urls.length)
 const detail=node('dialog','','assetDetail')
 root.append(detail)
 detail.onclick=e=>{if(e.target===detail)detail.close()}
 function showInfo(j){
   const close=node('button','关闭','end'),head=node('div','','row')
   close.onclick=()=>detail.close()
   head.append(node('strong','生成详情'),close)
   detail.replaceChildren(head,node('p',new Date(j.created).toLocaleString('zh-CN')))
   if(isAdmin)detail.append(node('p',accountLabel(j)))
   detail.append(node('div',j.prompt||'未填写提示词'))
   detail.showModal()
 }
 const editor=node('dialog','','regenEditor')
 root.append(editor)
 function editImage(j,index){
   const preview=node('img'),body=node('div'),field=node('textarea'),label=node('label','生图提示词')
   const count=node('small','','end'),error=node('small'),actions=node('div','','row')
   const cancel=node('button','取消','end'),submit=node('button','重新生成','primary')
   preview.src=j.urls[index];preview.alt='原图';preview.referrerPolicy='no-referrer'
   label.className='row';label.htmlFor=field.id='regenPrompt';label.append(count)
   field.value=j.prompt||'';field.maxLength=3000
   let versions
   field.oninput=()=>{
     count.textContent=field.value.length+' / 3000'
     submit.disabled=!field.value.trim()||field.value.length>3000
     if(!versions)error.textContent=''
   }
   field.oninput()
   cancel.onclick=()=>editor.close()
   editor.oncancel=e=>{if(cancel.disabled)e.preventDefault()}
   submit.onclick=async()=>{
     if(submit.disabled)return
     cancel.disabled=submit.disabled=field.disabled=true
     submit.textContent='提交中…'
     try{
       const result=await api('studio/regenerate',{kind:'image',id:j.id,index,albumId:j.album?.id,prompt:field.value===j.prompt?undefined:field.value,checkRefs:true,versions})
       if(result.changed){
         versions=result.changed.versions
         error.textContent='产品资料已更新。将按原位置使用产品库当前的 '+result.changed.count+' 张参考图，请确认。'
         cancel.disabled=submit.disabled=field.disabled=false
         submit.textContent='确认使用当前图片并生成'
         return
       }
       if(!result.queued)throw Error('未能确认提交状态，请刷新结果')
       chosen.delete(j.id+':'+index)
       editor.close()
       selection()
       await load(current)
     }catch(e){
       versions=undefined
       error.textContent=e.message
       cancel.disabled=submit.disabled=field.disabled=false
       submit.textContent='重新生成'
     }
   }
   actions.append(cancel,submit)
   error.setAttribute('role','alert')
   body.append(node('strong','修改提示词并重新生成'),node('small',j.album?'仅重生成图集第 '+(j.album.index+1)+' 张。':'仅重生成当前图片。'),label,field,error,node('small','成功后替换原图，失败保留原图。按 1 张图片计费。'),actions)
   editor.replaceChildren(preview,body)
   editor.showModal()
   field.focus()
 }
 const clock=new Intl.DateTimeFormat('zh-CN',{month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false})
 const phases={
   'canvas:queued':'正在生成','canvas:preparing':'正在生成','canvas:sending':'正在生成',
   'canvas:uncertain':'正在核对结果，请勿重复提交','canvas:failed':'生成失败','canvas:paused':'已暂停'
 }
 const replacing=(job,index)=>['queued','preparing','sending','paused','uncertain'].includes(job.reruns?.[index]?.state)
 function card(j){
   const group=node('div','','assetGroup'),image=j.kind==='image'
   for(const [i,url] of (j.urls.length?j.urls:[null]).entries()){
     if(j.replaced?.includes(i)){chosen.delete(j.id+':'+i);continue}
     const published=j.published?.includes(i)??false
     if(publication.value!=='all'&&published!==(publication.value==='published')){
       chosen.delete(j.id+':'+i)
       continue
     }
     const item=node('section','','mediaTile'),frame=node('div','','assetFrame')
     const title=image?'图片':'视频'
     if(!url){
       frame.classList.add('assetEmpty')
       if(phases[j.status]){
         frame.append(node('strong',phases[j.status]))
       }else frame.append(node('strong',j.status==='failed'?'生成失败':j.active?'生成中…':'原连接不可用'))
       if(pending(j)){
         const retry=node('button','重新同步')
         retry.onclick=()=>load(current,true)
         frame.append(retry)
       }
     }else{
       const media=node(image?'img':'video')
       if(image){
         const link=node('a')
         link.href=url;link.target='_blank';link.rel='noreferrer'
         link.setAttribute('aria-label','查看原图 '+(i+1))
         media.alt=j.prompt||'生成图片';media.loading='lazy';media.referrerPolicy='no-referrer'
         link.append(media);frame.append(link)
       }else{
         media.controls=true;media.preload='metadata';media.playsInline=true;frame.append(media)
       }
       media.onerror=()=>{media.hidden=true;frame.append(node('small','预览暂不可用','assetError'))}
       media.src=url
       if(j.urls.length>1)frame.append(node('span',(i+1)+' / '+j.urls.length,'assetIndex'))
     }
     const failed=!j.urls.length&&['failed','canvas:failed'].includes(j.status)
     if(!failed)chosen.delete(j.id+':-1')
     if(replacing(j,i))chosen.delete(j.id+':'+i)
     else if(url||failed){
       const index=failed?-1:i
       const key=j.id+':'+index,label=node('label','','pickMedia'),check=node('input')
       check.type='checkbox';check.value=key
       check.setAttribute('aria-label',failed?'选择生成失败的'+title:'选择'+title+(i+1))
       const entry={videoGroup:j.videoGroup,binding:j.binding,album:j.album,id:j.id,index,kind:j.kind,url,prompt:j.prompt}
       if(chosen.has(key))chosen.set(key,entry)
       check.onchange=()=>{
         if(check.checked){
           chosen.set(key,entry)
         }else chosen.delete(key)
         selection()
       }
       label.append(check,node('span'));frame.append(label)
     }
     const caption=node('div','','assetCaption'),prompt=node('button',j.prompt||title+'生成','assetPrompt')
     prompt.title='查看生成详情';prompt.onclick=()=>showInfo(j)
     const footer=node('div','','assetFooter')
     const sourceName=j.videoSource||((j.nativeMuse||['muse','muse-hook'].includes(j.channel))?'Muse':'Seedance')
     if(!image){
       const badge=node('span',sourceName==='Seedance'&&j.seedanceNumber?'Seedance'+j.seedanceNumber:sourceName,'videoSource '+(sourceName==='Muse'?'fromMuse':'fromSeedance'))
       frame.append(badge)
     }
     footer.append(node('small',title+(published?' · 已发布':'')+' · '+clock.format(j.created)))
     if(image&&url&&can('movie')){
       const convert=node('button','转为视频','assetConvert')
       convert.onclick=()=>{
         window.dispatchEvent(new CustomEvent('studio-image',{detail:{url,id:j.id,index:i,accountId:j.accountId}}))
         location.hash='movie'
       }
       footer.append(convert)
     }
     if(!image&&url&&j.status==='completed'){
       const download=videoDownload(j,i)
       download.classList.add('assetConvert')
       footer.append(download)
     }
     if(isAdmin&&j.canStopMuse&&j.status==='processing'){
       const stop=node('button','关闭任务','assetConvert')
       stop.onclick=async()=>{
         if(!confirm('这里只关闭站内任务，已在 Muse 开始的生成仍可能消耗额度。确认已核对？'))return
         stop.disabled=true
         try{await api('studio/muse-hook',{action:'stop',id:j.id});await load(current)}
         catch(e){notice(e.message);stop.disabled=false}
       }
       footer.append(stop)
     }
     if(!image&&sourceName==='Muse'&&can('movie')){
       const reuse=node('button','转用 Muse 生成','assetConvert museAgain')
       reuse.onclick=async()=>{
         reuse.disabled=true
         try{
           const draft=await api('studio/muse-draft',{id:j.id})
           if(!root.hidden&&window.openMuseDraft(draft))location.hash='movie'
         }catch(e){notice(e.message)}
         finally{reuse.disabled=false}
       }
       footer.append(reuse)
     }
     if(j.videoGroup){
       const g=j.videoGroup,topic=node('strong',[j.productName,'选题 '+g.group,g.topic].filter(Boolean).join(' · '),'videoTopic')
       topic.title=topic.textContent
       caption.append(topic,node('small','版本 '+g.index,'assetOwner'))
     }
     else if(j.album)caption.append(node('small',(j.album.index+1)+' / '+j.album.size+' · '+j.album.role,'assetOwner'))
     else if(j.batch)caption.append(node('small','批量队列 · '+j.productName,'assetOwner'))
     caption.append(prompt)
     if(isAdmin)caption.append(node('small',accountLabel(j),'assetOwner'))
     caption.append(footer)
     if(image&&url&&j.status==='completed'&&j.canRegenerate){
       const run=j.reruns?.[i],phase=run&&phases['canvas:'+run.state]
       const edit=node('button','修改提示词并重新生成','assetConvert regenImage')
       if(run?.state==='failed')caption.append(node('small',run.error||'重新生成失败，原图已保留'))
       else if(phase){edit.disabled=true;edit.textContent=phase}
       edit.onclick=()=>editImage(j,i)
       caption.append(edit)
     }
     item.append(frame,caption);group.append(item)
   }
   if(image&&group.children.length>1){
     const head=node('div','','pickGroup'),pick=node('button','选择整组')
     head.append(pick,node('span',j.prompt||'图片任务'))
     pick.onclick=()=>{
       const checks=[...group.querySelectorAll('.pickMedia input')]
       const all=checks.every(c=>c.checked)
       for(const c of checks)if(c.checked===all)c.click()
     }
     group.prepend(head)
   }
   return group
 }
 function drawResults(){
   const albums=new Map()
   for(const j of jobs){
     if(!j.album){box.append(card(j));continue}
     const a=j.album
     if(!albums.has(a.id)){
       const block=node('div','','resultAlbum'),head=node('div','','row'),grid=node('div','','albumGrid')
       grid.style.gridTemplateColumns='repeat('+Math.max(4,a.size)+',minmax(0,1fr))'
       const members=jobs.filter(v=>v.album?.id===a.id)
       const ready=members.filter(v=>v.urls[0]&&!v.replaced?.includes(0)&&!replacing(v,0)&&(publication.value==='all'||!!v.published?.includes(0)===(publication.value==='published')))
       {
         const label=node('label'),pick=node('input','','albumPick')
         pick.type='checkbox';pick.dataset.album=a.id;pick.dataset.size=ready.length
         const choose=()=>{
           for(const v of ready)chosen.set(v.id+':0',{id:v.id,index:0,kind:'image',url:v.urls[0],prompt:v.prompt,binding:v.binding,album:v.album})
           selection()
         }
         pick.onchange=()=>{
           if(pick.checked)choose()
           else{for(const v of ready)chosen.delete(v.id+':0');selection()}
         }
         label.append(pick,members.some(v=>['failed','canvas:failed'].includes(v.status))?' 全选可用图片':' 全选本组');head.append(label)
         const publish=node('button','发布图集','end primary publishAlbum')
         publish.hidden=!can('publish')
         publish.onclick=()=>{
           if(busy)return notice('请等待当前发布任务完成')
           if(![...chosen.values()].some(v=>v.album?.id===a.id))choose()
           startPublish(false,a.id)
         }
         head.append(publish)
       }
       const info=node('strong',j.productName+' · 图集 '+a.group+' · '+a.theme)
       head.prepend(info,node('small',ready.length+' / '+a.size+' 张可用'))
       block.append(head,grid);box.append(block);albums.set(a.id,grid)
     }
     albums.get(a.id).append(card(j))
   }
 }
 async function load(page,manual=false){
   const seq=++revision
   working=true
   notice('')
   try{
     const channel=accountFilter.value
     const data=await api('studio/results',{page,channel,source:source.value,batch:source.value==='batch'?batch:undefined,kind:['album','single'].includes(kindFilter.value)?'image':kindFilter.value,layout:kindFilter.value,publication:publication.value})
     if(seq!==revision)return
     current=data.page
     accountFilter.replaceChildren(new Option('全部生成账号',''))
     for(const a of data.channels)if(a.channel)accountFilter.add(new Option(accountLabel(a),a.channel))
     accountFilter.value=channel
     $('resultPage').textContent='共 '+data.total+' 条任务 · '+current+' / '+data.pages+' 页'
     $('resultPrev').disabled=current===1
     $('resultNext').disabled=current===data.pages
     box.replaceChildren()
     canvasPending=!!data.canvasPending
     jobs=data.jobs
     if(!jobs.length)box.append(node('section',source.value==='batch'?'本批暂无匹配的生成记录，请检查发布筛选或返回队列查看任务状态。':'暂无符合条件的生成任务'))
     drawResults()
     selection()
     const active=jobs.filter(pending)
     if(active.length)notice('正在同步 '+active.length+' 条任务…')
     let error=''
     for(const j of active){
       if(seq!==revision||root.hidden)return
       try{
         const result=await api('studio/query',{kind:j.kind,id:j.id})
         if(seq!==revision)return
         Object.assign(j,result)
         box.replaceChildren();drawResults();selection()
       }catch(e){error=e.message==='Failed to fetch'?'同步请求中断，15 秒后自动重试，无需重新生成':e.message}
     }
     if(seq===revision)notice(error||(jobs.some(pending)?'生成中的任务每 15 秒自动查询一次':manual?'已刷新':''))
   }catch(e){if(seq===revision)notice(e.message)}
   finally{if(seq===revision)working=false}
 }
 window.addEventListener('image-submitted',()=>{if(!root.hidden)load(1)})
 window.addEventListener('publicationchange',event=>{
   if(!root.hidden&&publication.value==='unpublished'){
     for(const r of event.detail||[])chosen.delete(r.id+':'+r.index)
   }
   if(!root.hidden)load(current)
 })
 source.onchange=publication.onchange=accountFilter.onchange=kindFilter.onchange=()=>{chosen.clear();selection();load(1)}
 $('resultPrev').onclick=()=>load(current-1)
 $('resultNext').onclick=()=>load(current+1)
 $('resultRefresh').onclick=()=>load(current,true)
 window.addEventListener('hashchange',()=>{
   if(!root.hidden){publication.value=source.value==='batch'?'all':'unpublished';load(1)}
   else{batch='';source.value='';source.querySelector('[value="batch"]')?.remove();revision++;chosen.clear();selection();box.replaceChildren();working=false}
 })
 setInterval(()=>{if(!document.hidden&&!root.hidden&&!working&&!preparing&&(canvasPending||jobs.some(pending)||source.value==='batch'&&!jobs.length)&&![...box.querySelectorAll('video')].some(v=>!v.paused))load(current)},15000)
 if(!root.hidden)load(1)
}
