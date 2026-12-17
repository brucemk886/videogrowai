;(function(){
 if(!isAdmin||document.documentElement.dataset.tkai!=='1')return
 const apiOne=(action,data)=>api('one-publish',{...data,action})
 const message=t=>$('oneMsg').textContent=t
 const creator=$('oneCreator'),project=$('oneCampaign'),start=$('oneStart'),gap=$('oneGap')
 let items=[],checked=null,page=0,cursor='',connected=false,working=false
 const ids=()=>({creatorConnectionId:creator.value,campaignId:project.value})
 function channel(anchor){
   $('editor').hidden=anchor
   $('anchorPanel').hidden=!anchor
   $('cloudChannel').classList.toggle('primary',!anchor)
   $('anchorChannel').classList.toggle('primary',anchor)
   for(const v of $('publish').querySelectorAll('video'))v.pause()
 }
 async function run(fn){
   if(working)return
   working=true
   $('anchorPanel').inert=$('channels').inert=true
   message('处理中…')
   try{await fn();message('')}catch(e){message(e.message)}
   finally{working=false;$('anchorPanel').inert=$('channels').inert=false;times()}
 }
 const clock=new Intl.DateTimeFormat('sv-SE',{year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'})
 $('oneZone').textContent='本地时区 · '+Intl.DateTimeFormat().resolvedOptions().timeZone
 function times(){
   const ms=Date.parse(start.value),step=Number(gap.value)
   const pending=items.filter(x=>!x.sent)
   const batch=items.length>1
   const validGap=Number.isSafeInteger(step)&&step>0
   $('oneSchedule').hidden=!batch
   const slots=$('oneSlots')
   slots.replaceChildren()
   for(const [i,row] of items.entries()){
     const name='视频 '+String(i+1).padStart(2,'0')
     if(!row.sent){
       const time=ms+(i?i*step*60000:0)
       const ready=Number.isFinite(new Date(time).getTime())&&(!i||validGap)
       row.scheduleAt=ready?time:0
       row.when=ready?clock.format(time):!start.value?(batch?'待设置起始时间':'立即发布'):!validGap?'请填写有效间隔':'时间无效'
       row.label.textContent=name+' · 预计发布 '+row.when
     }
     if(batch){
       const slot=document.createElement('div'),stamp=document.createElement('strong')
       stamp.textContent=row.when
       slot.append(name+(row.sent?' · 已提交':''),stamp)
       slots.append(slot)
     }
   }
   $('oneCount').textContent='视频素材 · '+items.length+' 条'
   $('sendOne').textContent=pending.length?'确认发布 '+pending.length+' 条':items.length?'已全部提交':'确认发布'
   $('sendOne').disabled=working||!pending.length||!checked?.joined
 }
 function render(selected){
   $('oneRows').replaceChildren()
   items=selected.map(item=>{
     const article=document.createElement('article'),clip=document.createElement('video'),box=document.createElement('div')
     const label=document.createElement('strong'),text=document.createElement('textarea'),note=document.createElement('small')
     clip.controls=true;clip.preload='metadata';clip.src=item.url
     text.value=item.videoGroup?.caption||'';text.maxLength=2200;text.placeholder='填写这条视频的独立发布文案'
     text.setAttribute('aria-label','视频文案')
     note.textContent='正在读取视频时长…'
     clip.onloadedmetadata=()=>note.textContent=clip.duration.toFixed(1)+' 秒'
     clip.onerror=()=>note.textContent='视频无法加载，请在生成结果中刷新链接'
     const heading=document.createElement('div'),count=document.createElement('small')
     heading.className='row';count.className='end'
     const update=()=>{count.textContent='视频文案 · '+text.value.length+' / 2200'}
     text.oninput=update;update()
     heading.append(label,count)
     box.append(heading,text,note);article.append(clip,box);$('oneRows').append(article)
     return {item,clip,text,note,label,requestId:crypto.randomUUID()}
   })
   if(!items.length)$('oneRows').textContent='在生成结果勾选一条或多条视频，点击「发布」后选择「TikTok One · 挂锚点发布」。'
   times()
 }
 async function accounts(){
   const data=await apiOne('accounts',{cursor})
   for(const a of data.accounts)creator.add(new Option(a.name,a.id))
   cursor=data.cursor;$('moreAccounts').hidden=!cursor
 }
 async function projects(){
   const data=await apiOne('projects',{page:page+1})
   for(const p of data.projects)project.add(new Option(p.name,p.id))
   page++;$('moreOne').hidden=page>=data.pages
 }
 function reset(){
   checked=null;$('joinOne').hidden=true;$('oneAnchor').textContent=''
 }
 async function prepare(){
   reset()
   if(!creator.value||!project.value)return
   const data=await apiOne('prepare',ids())
   checked=data
   $('oneAnchor').textContent='锚点 · '+data.name+'　'+(data.url||'未返回落地页')+'　'+(data.joined?'已加入项目':'待加入项目')
   $('joinOne').hidden=data.joined
 }
 async function load(){
   reset()
   const info=await apiOne('status')
   connected=info.connected
   $('oneIdentity').textContent=connected?info.displayName+' · '+info.brand:'未连接'
   $('pairOne').hidden=connected
   $('oneSettings').hidden=$('unlinkOne').hidden=!connected
   if(!connected)return
   creator.replaceChildren(new Option('请选择已授权账号',''))
   project.replaceChildren(new Option('请选择带锚点的项目',''))
   page=0;cursor=''
   await accounts();await projects()
   if(creator.length===1||project.length===1)$('oneAnchor').textContent='当前列表没有可用账号或项目，请加载更多或前往 TKAI Tool 核对授权与项目。'
 }
 if(can('publish')){
   $('channels').hidden=false
   window.useCloudChannel=()=>channel(false)
   $('cloudChannel').onclick=window.useCloudChannel
   window.openAnchors=selected=>{
     if(working||busy||selected.some(i=>i.kind!=='movie'||!i.url))return false
     if(items.some(x=>!x.sent)&&!confirm('替换当前挂锚点发布草稿？'))return false
     render(selected);channel(true);location.hash='publish'
     if(!connected)run(load)
     return true
   }
   $('anchorChannel').onclick=()=>{
     if(!items.length&&pickedSources?.length===1&&!photoItems.length&&$('url').value){
       render([{...pickedSources[0],url:$('url').value,videoGroup:{caption:$('caption').value}}])
     }
     channel(true);if(!connected)run(load)
   }
   $('oneReload').onclick=()=>run(load)
   $('linkOne').onclick=()=>run(async()=>{
     const code=$('oneCode').value.trim()
     $('oneCode').value=''
     if(!/^[0-9a-f]{48}$/.test(code))throw Error('请粘贴完整授权码')
     await apiOne('bind',{code});await load()
   })
   $('unlinkOne').onclick=()=>confirm('解除绑定后，已排期的视频仍会发布。继续吗？')&&run(async()=>{await apiOne('unbind');await load()})
   $('moreOne').onclick=()=>run(projects)
   $('moreAccounts').onclick=()=>run(accounts)
   creator.onchange=project.onchange=()=>run(prepare)
   $('joinOne').onclick=()=>confirm('确认使用 '+creator.selectedOptions[0].text+' 加入 '+project.selectedOptions[0].text+'？')&&run(async()=>{await apiOne('join',ids());await prepare()})
   start.oninput=start.onchange=gap.oninput=gap.onchange=times
   render([])
 }
 $('sendOne').onclick=()=>run(async()=>{
   times()
   const pending=items.filter(r=>!r.sent)
   if(!checked?.joined||!pending.length)return
   if(items.length>1&&(!start.value||!gap.value||!gap.checkValidity()||pending.some(r=>!r.scheduleAt)))throw Error('请填写起始时间和正整数间隔')
   for(const r of pending){
     if(!Number.isFinite(r.clip.duration)||r.clip.duration<3||r.clip.duration>Math.min(600,checked.max))throw Error('请检查视频是否加载成功，时长需在 3 至 '+checked.max+' 秒内')
     if(r.text.value.length>2200)throw Error('单条文案最多 2200 字符')
     if(r.scheduleAt&&(r.scheduleAt<Date.now()+30000||r.scheduleAt>Date.now()+14*86400000))throw Error('请将所有待发布视频排在 30 秒至 14 天内，预留视频传输时间')
   }
   if(!confirm('确认用 '+creator.selectedOptions[0].text+' 发布 '+pending.length+' 条视频？\n项目 · '+project.selectedOptions[0].text+'\n'+$('oneAnchor').textContent+'\n'+pending.map(x=>x.label.textContent).join('\n')))return
   busy=true
   try{
     for(const r of pending){
       const {id,index,url}=r.item
       message('正在传输 '+r.label.textContent+'，请勿关闭页面')
       r.note.textContent='提交中…'
       try{
         await apiOne('submit',{...ids(),anchorId:checked.anchorId,video:url,sources:[{id,index}],duration:r.clip.duration,caption:r.text.value,scheduleAt:r.scheduleAt,requestId:r.requestId})
         r.sent=true;r.text.disabled=true;r.note.textContent='已提交 · 请在发布记录查看进度'
       }catch(e){r.note.textContent=e.message;throw Error('已暂停剩余提交，请先核对发布记录。'+e.message)}
     }
   }finally{busy=false}
 })
 const labels={scheduled:'已排期',queued:'排队中',published:'已发布',canceled:'已取消',failed:'失败',status_timeout:'结果待确认',submitting:'提交中',processing:'处理中',enqueue_failed:'入队失败'}
 let loading=false
 async function history(){
   if(!can('history')||loading||location.hash!=='#history')return
   loading=true
   $('oneSync').textContent='同步中…'
   try{
     const data=await apiOne('history')
     $('oneHistory').hidden=false
     table('oneTasks',['账号','项目','计划时间','发布状态','锚点','操作'],data.tasks.map(t=>{
       const action=document.createElement('span')
       if(t.status==='scheduled'&&can('publish')){
         const b=document.createElement('button');b.textContent='取消排期'
         b.onclick=async()=>{
           if(!confirm('确认取消这条视频的排期？'))return
           b.disabled=true
           try{await apiOne('cancel',{taskId:t.id});await history()}catch(e){$('oneSync').textContent=e.message;b.disabled=false}
         }
         action.append(b)
       }else if(t.itemId&&/^\d+$/.test(t.itemId)){
         const a=document.createElement('a');a.target='_blank';a.rel='noopener noreferrer'
         a.href='https://www.tiktok.com/player/v1/'+t.itemId;a.textContent='查看视频 ↗';action.append(a)
       }
       return [t.name,t.campaign,new Date(t.scheduleAt||t.created).toLocaleString(),(labels[t.status]||'待确认')+(t.error?' · '+t.error:''),t.missing?'未挂载':t.verified?'已核验':t.status==='published'?'待核验':'—',action]
     }),'暂无挂锚点发布记录')
     $('oneSync').textContent='最近 100 条'
   }catch(e){
     $('oneTasks').replaceChildren()
     $('oneHistory').hidden=e.message.includes('请先连接')
     $('oneSync').textContent=e.message
   }finally{loading=false}
 }
 async function syncResults(){
   if(location.hash!=='#results'||!can('publish')||document.hidden)return
   try{
     const r=await apiOne('sync')
     if(r.changed)window.dispatchEvent(new Event('publicationchange'))
   }catch{/* A disconnected integration must not block browsing results. */}
 }
 window.addEventListener('hashchange',syncResults)
 $('resultRefresh').addEventListener('click',syncResults)
 syncResults()
 $('syncOne').onclick=history
 window.addEventListener('hashchange',()=>{history();if(location.hash!=='#publish')for(const r of items)r.clip.pause()})
 history()
})()
