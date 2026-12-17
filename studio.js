if(can('profiles')){
 const panel=document.createElement('section')
 panel.className='studio'
 $('profiles').append(panel)
 panel.innerHTML=`
 <div class="row"><h2>TikTok Symphony <span id="profileCount"></span></h2><button class="addAccount green end">＋ 导入账号</button></div>
 <p>每个账号单独保存登录信息，可在图片和视频生成页切换。</p>
 <div class="accountPanel" hidden>
 <div class="row"><strong class="accountTitle"></strong><button class="end cancelAccount">关闭</button></div>
 <p>只使用你有权操作的账号。登录配置用于请求 TikTok，验证成功后在本机加密保存。</p>
 <div class="accountFields">
 <label>账号 ID<input class="alias" maxlength="48" placeholder="例如 studio01"></label>
 <label>账号名称<input class="nickname" maxlength="64" placeholder="可选，默认使用账号 ID"></label>
 <label>生成能力<select class="capability"><option value="seedance">支持 Seedance</option><option value="agent">不支持 Seedance · 仅用于图片</option></select></label>
 <label class="switch"><input type="checkbox" class="enabled" checked> 参与视频任务分配</label>
 </div>
 <div class="apiSettings">
 <p><strong>视频生成 · Symphony API 2.0</strong>　<a href="https://business-api.tiktok.com/portal/docs/get-started-with-symphony-api/v2.0" target="_blank" rel="noreferrer">官方授权说明 ↗</a></p>
 <div class="accountFields">
 <label>TTO ID<input class="tto" inputmode="numeric" placeholder="官方授权的 TTO 账号 ID"></label>
 <label>Access Token<input class="apiToken" type="password" autocomplete="off" placeholder="留空保留现有授权"></label>
 </div><p>验证后视频使用官方 API 和奖励积分。只接入视频 API 可留空 Cookie。图片生成、上传和网页素材库需网页登录。</p>
 </div>
 <label>本人账号 Cookie<input class="credential" type="password" autocomplete="off" placeholder="仅在新增或更新登录时填写"></label>
 <label>Device ID（可选）<input class="did" inputmode="numeric" placeholder="新账号留空自动生成"></label>
 <label>或选择旧版账号 JSON<input class="json" type="file" accept=".json"></label>
 <div class="row"><button class="linkAccount green">验证并保存</button><button class="saveSettings">只保存设置</button><button class="removeAccount end">移除账号</button></div>
 </div>
 <div role="status" class="notice"></div>
 <div id="profileRows" style="overflow:auto"></div>`
 const q=selector=>panel.querySelector(selector)
 const message=text=>q('.notice').textContent=text
 const picker={value:''},form=q('.accountPanel')
 q('.apiSettings').hidden=!can('movie')
 const kind=can('image')?'image':'movie'
 let accounts=[],editing=false
 const selected=()=>accounts.find(a=>a.accountId===picker.value)
 const call=(path,data={})=>api('studio/'+path,{kind,accountId:picker.value||undefined,...data})
 async function refresh(){
   try{
     accounts=(await call('list')).accounts
     $('profileCount').textContent=' · '+accounts.length+' 个账号'
     table('profileRows',['账号名称','账号 ID','生成能力','视频任务','可用积分','操作'],accounts.map(a=>{
       const btn=document.createElement('button')
       const wallet=document.createElement('button')
       wallet.textContent='查询积分'
       wallet.title='点击查询或刷新此账号积分'
       wallet.onclick=async()=>{
         wallet.disabled=true;wallet.textContent='查询中…'
         try{
           const {balance}=await call('credits',{kind:a.web?kind:'movie',accountId:a.accountId})
           wallet.textContent=balance.toLocaleString('zh-CN')+' 积分 ↻'
         }catch(e){wallet.textContent='重新查询';message(e.message)}
         finally{wallet.disabled=false}
       }
       btn.textContent='管理'
       btn.onclick=()=>{picker.value=a.accountId;openForm(true)}
       return [a.name,a.originalId||a.accountId,[a.web?'图片':'',a.mode==='seedance'?(a.ttoId?'Seedance · 官方 API':'Seedance · 网页'):''].filter(Boolean).join(' / '),a.mode==='seedance'&&a.enabled?'已启用':'未启用',wallet,a.shared?'管理员共享':btn]
     }),'暂未添加账号，点击「导入账号」开始')
   }catch(e){message(e.message)}
 }
 window.addEventListener('hashchange',()=>{closeForm();if(!$('profiles').hidden)refresh()})
 if(!$('profiles').hidden)refresh()
 function closeForm(){
   form.hidden=true;q('.apiToken').value=q('.credential').value=q('.json').value=q('.did').value=''
 }
 function openForm(edit){
   closeForm()
   editing=edit
   if(!edit)picker.value=''
   const a=edit?selected():null
   q('.alias').value=a?.accountId||''
   q('.alias').disabled=edit
   q('.tto').value=a?.ttoId||'';q('.tto').disabled=!!a?.ttoId
   q('.nickname').value=a?.name||''
   q('.enabled').checked=a?!!a.enabled:true
   q('.capability').value=a?.mode||'seedance'
   q('.saveSettings').hidden=q('.removeAccount').hidden=!edit
   q('.accountTitle').textContent=edit?'管理当前账号':'添加 Symphony 账号'
   q('.linkAccount').textContent=edit?'验证并更新授权':'验证并保存'
   message('')
   form.hidden=false
 }
 q('.cancelAccount').onclick=closeForm
 q('.addAccount').onclick=()=>openForm(false)

 const changed=accountId=>{closeForm();refresh();window.dispatchEvent(new CustomEvent('studiochange',{detail:accountId}))}
 q('.linkAccount').onclick=async()=>{
   const file=q('.json').files[0]
   const btn=q('.linkAccount')
   btn.disabled=true
   try{
     if(file?.size>32000)throw Error('请选择 32 KB 以内的 JSON 文件')
     const raw=file?JSON.parse(await file.text()):{}
     const id=q('.alias').value.trim()||raw.id
     if(!id)throw Error('请填写账号 ID')
     const profile={id,name:q('.nickname').value.trim()||raw.name,deviceId:q('.did').value.trim()||raw.deviceId,
       cookieString:q('.credential').value.trim()||raw.cookieString||raw.cookie,cookies:raw.cookies,
       generationMode:file&&!editing&&raw.generationMode?raw.generationMode:q('.capability').value,
       taskAssignmentEnabled:q('.enabled').checked&&raw.taskAssignmentEnabled!==false}
     if(q('.apiToken').value.trim()){
       profile.accessToken=q('.apiToken').value.trim()
       profile.ttoId=q('.tto').value.trim()
       if(!profile.ttoId)throw Error('请填写官方 TTO ID')
     }
     if(!profile.cookieString&&!profile.cookies&&!profile.accessToken)throw Error('请填写网页登录信息或官方 API 授权')
     message('正在验证账号…')
     const result=await call('connect',{profile,replace:editing})
     changed(result.accountId);message('账号已验证并加密保存')
   }catch(e){message(e instanceof SyntaxError?'配置文件格式错误':e.message)}
   finally{btn.disabled=false;q('.apiToken').value=q('.credential').value=''}
 }
 q('.saveSettings').onclick=async()=>{
   try{
     await call('configure',{mode:q('.capability').value,enabled:q('.enabled').checked,name:q('.nickname').value.trim()})
     changed(picker.value);message('设置已保存')
   }catch(e){message(e.message)}
 }
 q('.removeAccount').onclick=async()=>{
   if(!confirm('移除 '+picker.value+' 的本地登录配置？此账号的在途任务将停止同步。'))return
   try{await call('remove');changed('');message('账号已移除')}catch(e){message(e.message)}
 }
}

function referenceUploader(prefix){
 return `<div class="refDrop">
   <div class="refStrip">
     <div class="refThumbs"></div>
     <button type="button" class="refChoose"><b>＋</b>上传图片</button>
     <input type="file" accept="image/jpeg,image/png,image/webp" multiple hidden>
   </div>
   <button type="button" class="refClear" hidden>清空参考图</button>
   <div class="form-hint refHint"></div>
 </div>
 <div class="reference-picker-grid" id="${prefix}-reference-grid" hidden></div>
 ${prefix==="image"?`<input type="hidden" id="image-reference-urls">`:`<details class="refLinks"><summary>导入或编辑图片 URL</summary>
   <textarea class="form-textarea" id="${prefix}-reference-urls" aria-label="参考图片 URL" placeholder="每行一个 HTTPS 图片链接"></textarea>
 </details>`}
 `
}
function mountMuse(el,call,reload,removeResult){
 const platform=el('platform'),card=el('muse'),files=el('muse-files'),button=el('muse-submit'),status=el('muse-status')
 let selected=[],ready=false,sending=false,proxy=false,device
 let shared=false
 const native=()=>shared||!el('hook').hidden&&el('channel').value==='native'
 const manage=(action,data={})=>call('muse-hook',{action,...data})
 const clear=()=>{el('secret').value='';el('secret-box').hidden=true}
 let devices=[],revision=0,changing=false
 function refreshDevice(){
   el('device').hidden=el('pool').hidden=!native()
   el('setup').hidden=!native()||!device
   el('target').textContent=device?'正在配置 · '+device.name:''
   const before=ready
   ready=native()?devices.some(d=>d.seen&&d.enabled&&d.quotaUntil==null):proxy
   button.disabled=!ready||sending
   if(!ready||!before)status.textContent=ready?'使用 Muse 账号额度，实际时长和比例以成片为准。':native()?'请先添加、验证并启用至少一个 Muse 账号。':'Muse 代理尚未连接或未授权。'
 }
 function showSetup(d,key){
   if(device?.device!==d.device&&!el('secret-box').hidden&&!confirm('切换账号后当前密钥将无法再次查看，确认已保存？'))return
   if(device?.device!==d.device)clear()
   device=d
   if(key){el('secret').value=key;el('secret-box').hidden=false}
   refreshDevice()
 }
 async function change(action,d={}){
   if(changing)return
   if(['bind','rotate'].includes(action)&&!el('secret-box').hidden&&!confirm('当前密钥将无法再次查看，确认已保存？'))return
   let name
   if(['bind','rename'].includes(action)){
     name=prompt('输入 Muse 账号名称（最多 40 字）',d.name||'')?.trim()
     if(!name)return
   }
   if(['rotate','revoke'].includes(action)&&!confirm((action==='rotate'?'重置密钥后需要重新验证':'撤销后该账号将无法接单')+'，确定操作「'+d.name+'」？'))return
   changing=true
   try{
     const result=await manage(action,{device:d.device,name})
     if(result.key){clear();showSetup(action==='bind'?{device:result.device,name}:d,result.key)}
     if(action==='revoke'&&device?.device===d.device){clear();device=null}
     await inspect()
   }catch(e){status.textContent=e.message}finally{changing=false}
 }
 async function inspect(){
   const seq=++revision
   try{
     const data=await manage('info')
     if(seq!==revision)return
     if(shared){
       const before=ready
       ready=data.ready===true
       button.disabled=!ready||sending
       if(!ready||!before)status.textContent=ready?'使用共享 Muse 账号池自动分配，每条独立生成。':'暂无可用 Muse 账号，请联系管理员。'
       return
     }
     devices=data.devices
     if(device){
       device=devices.find(d=>d.device===device.device)
       if(!device||device.seen)clear()
     }
     const online=d=>d.poll>0&&data.now-d.poll<=60000
     el('device-info').textContent=devices.filter(d=>online(d)&&d.enabled&&d.quotaUntil==null&&!d.currentJob).length+' 空闲 · '+devices.filter(d=>d.currentJob).length+' 处理中 · '+data.queued+' 排队'
     const body=el('devices')
     body.replaceChildren()
     for(const d of devices){
       const row=body.insertRow()
       const title=row.insertCell()
       title.textContent=d.name
       title.title=d.device
       const badge=document.createElement('span')
       const exhausted=d.quotaUntil!=null
       badge.textContent=exhausted?(d.quotaUntil?'额度用尽 · '+new Date(d.quotaUntil*1000).toLocaleString()+' 恢复':'额度用尽 · 已暂停'):!d.enabled?'已暂停':!d.seen?'待验证':d.currentJob?'处理中':online(d)?'空闲':d.poll?'轮询中断':'已认证 · 等待轮询'
       badge.className=exhausted||!d.enabled?'paused':d.currentJob?'running':online(d)?'online':'waiting'
       row.insertCell().append(badge)
       row.insertCell().textContent=d.poll?new Date(d.poll).toLocaleString():'—'
       row.insertCell().textContent=d.currentJob?.slice(0,8)||'—'
       const ops=row.insertCell()
       const add=(label,fn,disabled=false)=>{
         const b=document.createElement('button')
         b.textContent=label;b.type='button';b.onclick=fn;b.disabled=disabled
         ops.append(b)
       }
       if(exhausted)add('恢复接单',()=>{if(confirm('已确认该账号额度恢复？'))change('resume',d)})
       else add(d.enabled?'暂停':'恢复',()=>change(d.enabled?'pause':'resume',d))
       add('复制更新指令',()=>copy('更新已安装的 VideoGrow 连接器，设备 '+d.device+'。请读取 https://videogrowai.com/muse/setup ，仅更新原 Python 辅助程序和运行规则，支持额度耗尽与未生成回报。保留现有凭据、设备和钩子，勿重复安装、领取或生成。更新后只运行 verify 核对设备标识。'),!!d.currentJob)
       add('接入指令',()=>showSetup(d))
       add('改名',()=>change('rename',d))
       add('重置密钥',()=>change('rotate',d),!!d.currentJob)
       add('撤销',()=>change('revoke',d),!!d.currentJob)
     }
     refreshDevice()
   }catch(e){status.textContent=e.message}
 }
 el('channel').onchange=()=>{refreshDevice();if(native())inspect()}
 el('check').onclick=inspect
 el('clear-key').onclick=clear
 el('bind').onclick=()=>change('bind')
 setInterval(()=>{if(native()&&!document.hidden&&!changing&&!sending&&card.getClientRects().length)inspect()},15000)
 async function copy(value){
   try{await navigator.clipboard.writeText(value);status.textContent='已复制'}catch{status.textContent='复制失败，请允许剪贴板权限'}
 }
 el('copy-key').onclick=()=>copy(el('secret').value)
 el('copy-guide').onclick=()=>copy('请为我配置 VideoGrow 的 Muse 原生视频连接器。设备标识 '+device.device+'。请读取 https://videogrowai.com/muse/setup 的安装文档和辅助程序，先检查内容，按文档配置。只通过 credentials.request_api_access 安全链接收取密钥，禁止在聊天中索要密钥。先完成验证和 hooks.dry_run，保持钩子停用，等待我明确同意后才启用。不要生成视频或上传文件。')
 platform.onchange=()=>{
   card.hidden=platform.value!=='muse'
   el('symphony').hidden=!card.hidden
   if(!card.hidden&&native())inspect()
 }
 const draftNote=el('muse-draft')
 let originalCount=0,processingDraft=false
 window.openMuseDraft=draft=>{
   if(sending)throw Error('Muse 正在提交，请稍后再试')
   if((selected.length||el('muse-prompt').value.trim())&&!confirm('将原任务带入 Muse，替换当前提示词和参考图？'))return false
   const images=draft.images.map((data,i)=>{
     const [prefix,body]=data.split(',')
     const type=prefix.slice(5,-7)
     return new File([Uint8Array.from(atob(body),v=>v.charCodeAt(0))],'参考图 '+(i+1),{type})
   })
   originalCount=draft.count||0
   processingDraft=draft.status==='processing'
   platform.value='muse'
   el('channel').value=draft.native||!isAdmin?'native':'proxy'
   platform.onchange()
   el('muse-prompt').value=draft.prompt
   el('muse-duration').value=draft.duration||5
   el('muse-size').value=draft.size||'9:16'
   el('muse-count').value='1'
   selected=images
   files.value=''
   preview()
   draftNote.hidden=false
   draftNote.textContent=(processingDraft?'原任务仍在生成，重复提交会另计额度。':'将生成新视频，保留原任务。')+
     (!draft.native?'旧记录仅保留提示词，请核对时长、比例和参考图。':images.length<originalCount?'原 '+originalCount+' 张参考图已不可用，请重新选择。':images.length?'已带入 '+images.length+' 张原参考图。':'')
   return true
 }
 function preview(){
   const box=el('muse-preview')
   box.replaceChildren()
   selected.forEach((file,i)=>{
     const remove=document.createElement('button'),img=document.createElement('img')
     remove.type='button';remove.title='移除 '+file.name
     img.width=72;img.height=72;img.style.objectFit='contain';img.alt=file.name
     if(file.url){
       img.referrerPolicy='no-referrer'
       img.src=file.url
     }else{
       img.onload=img.onerror=()=>URL.revokeObjectURL(img.src)
       img.src=URL.createObjectURL(file)
     }
     remove.append(img,' ×')
     remove.onclick=()=>{if(!sending){selected.splice(i,1);if(file.url)removeResult(file.url);preview()}}
     box.append(remove)
   })
 }
 files.onchange=()=>{
   const next=selected.concat([...files.files])
   files.value=''
   if(next.length>4||next.some(f=>!f.url&&!['image/png','image/jpeg','image/webp'].includes(f.type))||next.reduce((n,f)=>n+f.size,0)>10485760)return status.textContent='请选择最多 4 张 JPG、PNG 或 WebP 图片，合计不超过 10 MB'
   selected=next;preview()
   if(selected.length&&originalCount)draftNote.textContent='当前已选 '+selected.length+' 张参考图，提交前请核对。'
   if(ready)status.textContent=''
 }
 button.onclick=async()=>{
   if(!ready||sending)return
   const prompt=el('muse-prompt').value.trim(),size=el('muse-size').value,duration=Number(el('muse-duration').value)
   if(!prompt)return status.textContent='请填写视频提示词'
   if(!Number.isInteger(duration)||duration<4||duration>30)return status.textContent='请选择 4 至 30 秒的时长'
   const count=Number(el('muse-count').value)
   if(![1,2,3,4].includes(count))return
   const warn=(processingDraft?'原任务仍在生成，可能重复扣费。':'')+(originalCount&&!selected.length?'未选择参考图，将改为纯文字生成。':'')
   if(!confirm(warn+'生成 '+count+' 条视频，每条独立使用额度。向 Muse 提交 '+(selected.length?selected.length+' 张参考图和':'')+'提示词？将使用 Muse 账号额度。'))return
   let sent=0
   sending=el('muse-count').disabled=files.disabled=button.disabled=platform.disabled=el('channel').disabled=true
   status.textContent='正在提交到 Muse…'
   try{
     const images=await Promise.all(selected.map(file=>file.url?
       call('result-reference',{id:file.id,index:file.index}).then(r=>r.image):new Promise((resolve,reject)=>{
       const reader=new FileReader()
       reader.onload=()=>resolve(reader.result)
       reader.onerror=()=>reject(Error('读取图片失败'))
       reader.readAsDataURL(file)
     })))
     if(images.some(v=>!v)||images.reduce((sum,v)=>sum+v.length,0)>13981200)throw Error('参考图读取失败或合计超过 10 MB')
     for(;sent<count;sent++){
       status.textContent='正在提交第 '+(sent+1)+' / '+count+' 条视频…'
       if(native())await manage('create',{prompt,size,duration,images})
       else await call('muse-create',{prompt,size,duration,images})
     }
     draftNote.hidden=true;originalCount=0;processingDraft=false
     status.textContent='已提交 '+sent+' 条视频，生成进度将在下方和「生成结果」中更新。'
     await reload().catch(()=>{status.textContent='已提交，请在生成结果中刷新查看。'})
   }catch(e){status.textContent='已确认提交 '+sent+' / '+count+' 条。'+e.message+'。已停止后续提交，请先核对任务记录再重试。'}
   finally{sending=el('muse-count').disabled=files.disabled=platform.disabled=el('channel').disabled=false;button.disabled=!ready}
 }
 return {
   ready(value,hooks){
     proxy=!!value
     if(!isAdmin&&hooks){
       if(!shared){shared=true;inspect()}
       return
     }
     if(isAdmin&&hooks){
       if(el('hook').hidden){el('hook').hidden=false;inspect()}
       return
     }
     if(ready!==!!value||!value)status.textContent=value?'使用 Muse 账号额度，实际时长和比例以成片为准。':'Muse 尚未连接或未授权，请联系管理员。'
     ready=!!value;button.disabled=!ready||sending
   },
   useResult({url,id,index}){
     if(sending)return false
     if(selected.some(f=>!f.url)&&!confirm('用这张生成结果替换 Muse 中已选的参考图？'))return false
     draftNote.hidden=true;originalCount=0;processingDraft=false
     selected=[{url,id,index,name:'生成结果',size:0}]
     preview()
     return true
   },
   resultUrl(){return selected[0]?.url||''},
   syncResult(urls){
     if(selected[0]?.url&&!urls.includes(selected[0].url)){selected.shift();preview()}
   }
 }
}
function mountStudio(kind,html){
 const root=$(kind),panel=root.attachShadow({mode:'open'}),imageMode=kind==='image'
 panel.innerHTML='<link rel="stylesheet" href="/symphony.css">'+html
 const q=selector=>panel.querySelector(selector)
 if(!isAdmin)q('a[href="#profiles"]')?.remove()
 if(imageMode&&isAdmin)mountCanvasOne(q('#canvas-one'),q('#image-account'))
 const noAccount=isAdmin?'请先在「生成账号管理」导入账号':'请联系管理员分配 Symphony 账号'
 const el=id=>q('#'+(imageMode?'image':'gen')+'-'+id)
 const picker=el('account'),method=el('type'),refs=el('reference-urls'),grid=el('reference-grid'),submit=el('submit')
 const message=text=>{
   const notice=!imageMode&&!el('muse').hidden?el('muse-status'):q('.notice')
   notice.textContent=text
 }
 const call=(path,data={})=>api('studio/'+path,{kind,accountId:picker.value||undefined,...data})
 const museUI=imageMode?null:mountMuse(el,call,()=>list(),url=>{
   refs.value=images().filter(v=>v!==url).join('\n')
   update()
 })
 let jobs=[],accounts=[],submitting=false,reading=false,uploading=false,round=0
 const selected=()=>accounts.find(a=>a.accountId===picker.value)
 const type=()=>imageMode?'I2I':method.value
 const max=()=>({I2I:4,T2V:0,I2V:2,R2V:9})[type()]
 const images=()=>[...new Set(refs.value.trim().split(/\s+/).filter(Boolean))]
 const drop=q('.refDrop'),choose=q('.refChoose'),input=drop.querySelector('input[type=file]'),thumbs=q('.refThumbs')
 const links=q('.refLinks'),queue=[],previews=new Map(),clearRefs=q('.refClear')
 clearRefs.onclick=()=>{
   libraryVersion++
   refs.value=''
   update()
 }
 let previewKey='',lastWeb
 const lines=el('reference-video-lines'),videoGrid=el('reference-video-grid')
 const officialMode=()=>!imageMode&&!!selected()?.ttoId
 const vids=()=>[...new Set((lines?.value||'').split(/\r?\n/).map(v=>officialMode()?v.trim():v.split('|')[0].trim()).filter(Boolean))]
 const buttonText=submit.textContent.trim()
 el('prompt').maxLength=3000
 const model=el('model'),duration=el('duration'),wallet=q('.wallet'),refreshBalance=q('.refreshBalance')
 if(!isAdmin){
   const group=picker.closest('.form-group')
   if(imageMode)group.parentElement.style.gridTemplateColumns='1fr 1fr'
   group.style.display='none'
   q('.creditSummary').style.display='none'
   q('.billingNote').style.display='none'
   if(model)for(const opt of model.options)opt.textContent=opt.textContent.split(' · ')[0]
   if(!imageMode)q('.page-desc').textContent='选择生成方式和模型，提交视频任务'
 }
 let balance=null,creditKey='',creditRound=0,creditMessage='',loadingCredits=false
 const quantity=imageMode?el('count'):null
 const imageCount=()=>quantity?Number(quantity.value):undefined
 if(quantity)quantity.onchange=update
 const videoCount=()=>imageMode?1:Number(el('count').value)
 if(!imageMode)el('count').onchange=update
 const estimate=()=>imageMode?imageCount():Number(model.selectedOptions[0].dataset.rate)*Number(duration.value)*videoCount()
 const format=n=>n.toLocaleString('zh-CN')
 const unsupported=()=>officialMode()&&type()!=='R2V'&&model.value!=='standard'
 function pricing(){
   if(!isAdmin)return
   const cost=estimate(),known=balance!==null
   const remaining=known?balance-cost:null
   const text=known?format(balance):creditMessage||'—'
   wallet.textContent=text
   q('.cost').textContent=format(cost)+' 积分'
   q('.left').textContent=known?(remaining<0?'不足 '+format(-remaining):format(remaining)):'—'
   q('.left').classList.toggle('low',known&&remaining<0)
   refreshBalance.disabled=loadingCredits||!selected()||submitting
   el('account-credits').textContent=selected()?(officialMode()?'官方 API · 奖励积分':'网页账号')+' · 可用积分 '+text:noAccount
   let note=imageMode?'共享画布 · 每张预计 1 积分，按授权和余额自动分配账号':model.selectedOptions[0].textContent+' × '+duration.value+' 秒 × '+videoCount()+' 条'
   if(unsupported())note='官方 API 使用奖励积分时，Fast 和 Mini 请选择「关联视频/素材」，或改用标准版。'
   else if(!imageMode&&!officialMode()&&model.value==='mini'&&type()==='I2V')note+=' · Mini 将图片用作参考素材，不固定首尾帧'
   q('.billingNote').textContent=note+' · 以平台实际扣费为准'
 }
 async function credits(force=false){
   if(!isAdmin)return
   const key=picker.value+'|'+officialMode()
   if(!force&&creditKey===key)return
   creditKey=key
   const seq=++creditRound
   balance=null;creditMessage='';loadingCredits=false
   if(!selected()||root.hidden){creditKey='';pricing();return}
   loadingCredits=true;creditMessage='查询中…';pricing()
   try{
     const data=await call('credits')
     if(seq===creditRound){balance=data.balance;wallet.title=''}
   }catch(e){
     if(seq===creditRound){creditMessage='读取失败';wallet.title=e.message;if(force)message(e.message)}
   }finally{
     if(seq===creditRound){loadingCredits=false;pricing()}
   }
 }
 refreshBalance.onclick=()=>credits(true)
 if(model){
   model.onchange=update
   duration.onchange=pricing
 }
 function update(){
   const a=selected(),enabled=a&&a.enabled&&a.mode==='seedance'
   if(!imageMode){
     museUI.syncResult(images())
     el('mode-banner').textContent=!a?noAccount:enabled?isAdmin?'🎞️ Seedance 视频生成：该账号支持 Dreamina Seedance 2.0':'Dreamina Seedance 2.0':'此账号未启用 Seedance 视频任务'
     el('seedance-options').style.display=enabled?'grid':'none'
     el('reference-panel').style.display=max()&&enabled?'block':'none'
     el('reference-videos-group').style.display=type()==='R2V'?'block':'none'
     el('reference-video-count').textContent='已选 '+vids().length+' 个视频'
     videoGrid.hidden=el('reference-videos-group').querySelector('button').hidden=!a?.web
     lines.placeholder=officialMode()?'每行一个 HTTPS 视频链接':'每行一个视频 VID'
     lines.nextElementSibling.textContent=officialMode()?'官方 API 支持最多 3 条可访问的 HTTPS 视频链接。':'最多 3 个视频 VID。'
     method.disabled=uploading||submitting||!!queue.length
   }
   if(model)el('count').disabled=model.disabled=duration.disabled=uploading||submitting
   if(!isAdmin&&!a&&round>0)q('.notice').textContent=noAccount
   credits();pricing()
   el('reference-count').textContent='已选 '+(images().length+queue.length+productCount)+'/'+max()+' 张'+(productCount?'（含产品图 '+productCount+' 张）':'')
   renderUploads(a)
   for(const item of panel.querySelectorAll('.reference-picker-item')){
     item.classList.toggle('selected',item.dataset.vid?vids().includes(item.dataset.vid):images().includes(item.dataset.url))
   }
   submit.disabled=unsupported()||!a||submitting||uploading||!!(max()&&queue.length)||(!imageMode&&!enabled)

   if(quantity)quantity.disabled=submitting
   submit.textContent=submitting?'正在提交…':imageMode?'生成 '+imageCount()+' 张图片':videoCount()>1?'生成 '+videoCount()+' 条视频':buttonText
   picker.disabled=uploading||submitting||!accounts.length
   for(const b of panel.querySelectorAll('button.btn-sm:not(.sync)'))b.disabled=!a||uploading||submitting||!!queue.length||(!a.web&&!b.closest('#gen-reference-videos-group'))
 }
 function clearAssets(){
   libraryVersion++
   for(const item of queue)URL.revokeObjectURL(item.src)
   queue.length=0
   uploading=false
   grid.hidden=true
   refs.value=museUI?.resultUrl()||''
   grid.textContent='点击“读取 Library”选择参考图'
   if(lines){lines.value='';videoGrid.textContent='可读取已生成且带 VID 的视频'}
 }
 picker.onchange=()=>{if(officialMode())model.value='standard';clearAssets();message('');render()}
 refs.oninput=update
 if(lines)lines.oninput=update
 if(method)method.onchange=update
 function tile(box,name,url,vid){
   const btn=document.createElement('button')
   btn.className='reference-picker-item'
   btn.title=name
   if(url){
     btn.dataset.url=url
     const img=document.createElement('img')
     img.loading='lazy';img.referrerPolicy='no-referrer';img.src=url;img.alt=name
     btn.append(img)
   }
   if(vid)btn.dataset.vid=vid
   const label=document.createElement('div')
   label.className='picker-label';label.textContent=name;btn.append(label)
   btn.onclick=()=>{
     if(uploading||submitting||queue.length)return
     try{
       if(vid){
         if(vids().includes(vid))lines.value=lines.value.split('\n').filter(v=>v.split('|')[0].trim()!==vid).join('\n')
         else if(vids().length>=3)throw Error('最多选择 3 个视频')
         else lines.value=(lines.value.trim()+'\n'+vid).trim()
       }else if(images().includes(url))refs.value=images().filter(v=>v!==url).join('\n')
       else add(url)
       message('');update()
     }catch(e){message(e.message)}
   }
   box.append(btn)
 }
 let libraryVersion=0
 async function library(random,video=false){
   const owner=picker.value,version=++libraryVersion
   const box=video?videoGrid:grid,source=el('reference-source').value
   box.hidden=false
   const sources=source==='all'?['ads_manager','generations','uploads']:[source]
   const seen=new Set(),errors=new Set(),values=[]
   const valid=()=>owner===picker.value&&version===libraryVersion
   box.replaceChildren()
   message('正在读取素材…')
   function append(item){
     const key=video?(officialMode()?item.url:item.vid):item.url
     if(!key||seen.has(key))return
     seen.add(key);values.push(key)
     tile(box,item.name,video?item.cover:item.url,video?key:null)
   }
   if(video&&!officialMode()&&source!=='ads_manager'&&source!=='uploads'){
     for(const j of jobs.filter(j=>j.accountId===owner))for(const vid of j.vids)append({vid,name:vid})
   }
   await Promise.all(sources.map(async src=>{
     const pages=new Set()
     let cursor={page:1,advertiserIndex:0}
     try{
       while(cursor&&valid()){
         const data=await call('library',{source:src,video,...cursor})
         if(!valid())return
         if(data.warning)errors.add(data.warning)
         const signature=(cursor.poolIndex||0)+'|'+(cursor.advertiserIndex||0)+'|'+JSON.stringify(data.items.map(a=>a.vid||a.url?.split('?')[0]))
         if(data.items.length&&pages.has(signature)){errors.add('素材库返回重复页，已停止该来源');break}
         pages.add(signature)
         for(const item of data.items)append(item)
         cursor=data.next
         message('已读取 '+seen.size+' 项素材…')
       }
     }catch(e){errors.add(e.message)}
   }))
   if(!valid())return
   if(!seen.size)box.textContent=video?'暂无可用的参考视频':'暂无可用的参考图片'
   if(random&&values.length&&!uploading&&!queue.length&&!submitting)add(values[Math.floor(Math.random()*values.length)])
   update();message('已读取 '+seen.size+' 项素材'+(errors.size?' · '+[...errors].join('，'):''))
 }
 if(videoGrid)el('reference-videos-group').querySelector('button').onclick=()=>library(false,true)
 el('reference-source').onchange=()=>{libraryVersion++;grid.textContent='点击“读取 Library”选择参考图';if(videoGrid)videoGrid.textContent='点击读取视频 Library'}
 const [loadAssets,randomAsset]=el('reference-source').parentElement.querySelectorAll('button')
 loadAssets.onclick=()=>library(false)
 randomAsset.onclick=()=>library(true)
 function render(){
   update()
   if(imageMode)return
   const box=el('result')
   el('result-card').style.display=jobs.length?'block':'none'
   box.textContent=jobs.length?'':'暂无任务'
   for(const job of jobs){
     const row=document.createElement('article')
     const status={processing:job.active?'生成中':'原连接不可用',completed:'已完成',failed:'生成失败'}[job.status]
     const label=document.createElement('strong')
     label.textContent=!isAdmin?[status,new Date(job.created).toLocaleString()].join(' · '):[job.name||'已移除账号',job.accountId==='muse'?'视频':job.official?'官方 API':'网页',status,new Date(job.created).toLocaleString()].join(' · ')
     const prompt=document.createElement('div')
     prompt.textContent=job.prompt
     row.append(label,prompt)
     if(job.nativeMuse&&job.status==='processing'&&isAdmin){
       if(job.museAccount)label.textContent=job.museAccount+' · 处理中 · '+new Date(job.created).toLocaleString()
       const stop=document.createElement('button')
       stop.className='btn btn-outline'
       stop.textContent='关闭任务'
       stop.onclick=async()=>{
         if(!confirm('这里只关闭站内任务，已在 Muse 开始的生成仍可能消耗额度。确认已核对？'))return
         try{await call('muse-hook',{action:'stop',id:job.id});await list()}catch(e){message(e.message)}
       }
       row.append(job.claimed?'设备已领取，等待回传 ':'等待设备领取 ',stop)
     }
     if(job.status==='completed'&&!job.urls.length)row.append('请到创作平台查看成品')
     for(const [i,url] of job.urls.entries()){
       const a=document.createElement('a')
       a.textContent='查看成品 '+(i+1)+' ↗　';a.href=url;a.target='_blank';a.rel='noreferrer'
       const preview=document.createElement(imageMode?'img':'video')
       if(imageMode){preview.loading='lazy';preview.referrerPolicy='no-referrer';preview.alt='生成图片'}
       else{preview.controls=true;preview.preload='none'}
       preview.src=url
       row.append(preview,a,videoDownload(job,i))
       if(can(imageMode?'movie':'publish')){
         const use=document.createElement('button')
         use.className='btn btn-outline btn-sm'
         use.textContent=imageMode?'转为视频':'用于发布'
         use.onclick=()=>{
           if(imageMode){
             window.dispatchEvent(new CustomEvent('studio-image',{detail:{url,id:job.id,index:i,accountId:job.accountId}}))
             location.hash='movie'
           }else{
             if(busy)return
             select(null)
             if($('url').hidden)$('mode').click()
             $('url').value=url;$('ai').checked=true
             showPicked([{kind:'movie',url,id:job.id,index:i}])
             location.hash='publish'
           }
         }
         row.append(use)
       }
     }
     box.append(row)
   }
 }
 if(!imageMode)window.addEventListener('studio-image',e=>{
   const target=accounts.find(a=>a.accountId===e.detail.accountId&&a.enabled&&a.mode==='seedance')
   if(uploading||submitting)return message('当前视频任务正在提交或上传，请稍后再试')
   if(!museUI.useResult(e.detail))return message('未替换当前参考图')
   clearAssets()
   if(target)picker.value=target.accountId
   method.value='I2V';refs.value=e.detail.url;update()
 })
 async function list(preferred){
   const current=++round
   const state=await call('list')
   if(current!==round)return
   museUI?.ready(state.museReady,state.hookReady)
   const previous=picker.value
   const previousChannel=officialMode()
   accounts=isAdmin?state.accounts.filter(a=>!imageMode||a.web):state.automatic?[{accountId:'auto',name:'自动分配',mode:'seedance',enabled:true,web:state.automatic.web,ttoId:state.automatic.officialOnly}]:[];jobs=state.jobs
   picker.replaceChildren()
   if(!accounts.length)picker.add(new Option(noAccount,''))
   for(const a of accounts)picker.add(new Option(a.name+' · '+(a.originalId||a.accountId)+(a.shared?' · 共享':'')+(a.enabled&&a.mode==='seedance'?'':' · 仅图片'),a.accountId))
   const next=uploading||submitting?previous:preferred??previous
   if(accounts.some(a=>a.accountId===next))picker.value=next
   else if(!imageMode)picker.value=accounts.find(a=>a.mode==='seedance'&&a.enabled)?.accountId||picker.value
   if(!imageMode&&officialMode()&&(!previous||!previousChannel))model.value='standard'
   if(previous&&(picker.value!==previous||previousChannel!==officialMode())){clearAssets()}
   render()
 }
 async function sync(manual){
   if(reading)return
   reading=true
   try{
     if(manual)await list()
     const active=jobs.filter(j=>(j.status==='processing'||j.status==='completed'&&!j.urls.length)&&j.active)
     if(!manual&&!active.length)return
     let failed=0
     for(const job of active){
       try{Object.assign(job,await call('query',{id:job.id}))}catch(e){failed++;message(e.message)}
     }
     render()
     if(manual&&!failed)message('已刷新')
   }catch(e){message(e.message)}finally{reading=false}
 }
 if(!imageMode)q('.sync').onclick=()=>sync(true)
 function add(url){
   const urls=new Set(images())
   if(urls.has(url))return
   if(urls.size>=max())throw Error('已达到当前模式的参考图数量上限')
   urls.add(url);refs.value=[...urls].join('\n')
 }
 function renderUploads(account){
   const urls=images(),busy=uploading||submitting
   for(const [url,item] of previews)if(!urls.includes(url)){
     URL.revokeObjectURL(item.src);previews.delete(url)
   }
   if(links&&account&&lastWeb!==!!account.web){
     lastWeb=!!account.web
     links.open=!lastWeb
   }
   clearRefs.hidden=!urls.length||busy||!!queue.length
   input.disabled=choose.disabled=!account?.web||submitting||(!uploading&&!!queue.length)||urls.length+queue.length>=max()
   refs.disabled=busy||!!queue.length
   q('.refHint').textContent=!account?noAccount:!account.web?
     imageMode?'当前账号无法上传参考图，请联系管理员。':'本地上传需要 Symphony 网页登录。当前账号可在下方导入 HTTPS 图片链接。':
     '点击、拖入或按 Ctrl+V 粘贴图片 · JPG、PNG、WebP · 每张最多 10 MB'
   const key=JSON.stringify([urls,queue.map(v=>[v.src,v.active,v.url,v.error]),busy,type(),!!account?.web])
   if(key===previewKey)return
   previewKey=key
   thumbs.replaceChildren()
   function card(src,index,remove){
     const div=document.createElement('div'),img=new Image(),tag=document.createElement('span')
     const label=type()==='I2V'?(index?'尾帧':'首帧'):'参考图 '+(index+1)
     div.className='refCard'
     img.alt=label;img.referrerPolicy='no-referrer'
     img.onerror=()=>{img.hidden=true;tag.textContent='无法预览'}
     if(src)img.src=src
     tag.textContent=src?label:'链接无效'
     const del=document.createElement('button')
     del.type='button';del.title='移除'+label;del.setAttribute('aria-label',del.title)
     del.textContent='×';del.disabled=busy;del.onclick=remove
     div.append(img,tag,del);thumbs.append(div)
     return div
   }
   urls.slice(0,9).forEach((url,i)=>{
     const local=previews.get(url)
     const div=card(local?.src||(/^https:\/\/\S+$/i.test(url)?url:''),i,()=>{
       refs.value=images().filter(v=>v!==url).join('\n')
       update()
     })
     if(local&&imageMode)div.querySelector('span').hidden=true
   })
   queue.forEach((item,i)=>{
     const div=card(item.src,urls.length+i,()=>{
       queue.splice(i,1);URL.revokeObjectURL(item.src)
       sendQueue()
     })
     item.label=div.querySelector('span')
     item.label.hidden=!item.active
     item.label.textContent=item.active?item.percent+'%':''
     if(item.error&&!busy){
       const retry=document.createElement('button')
       retry.type='button';retry.className='refRetry';retry.textContent='重试'
       retry.title=item.error
       retry.disabled=!account?.web
       retry.onclick=()=>{item.error='';sendQueue()}
       div.append(retry)
     }
   })
 }
 function uploadReference(item){
   return new Promise((resolve,reject)=>{
     const xhr=new XMLHttpRequest()
     xhr.open('POST','/studio/upload')
     xhr.responseType='json'
     xhr.timeout=240000
     xhr.setRequestHeader('X-Studio','1')
     xhr.setRequestHeader('X-Session',document.documentElement.dataset.session)
     xhr.setRequestHeader('X-Image-Kind',kind)
     xhr.setRequestHeader('X-Image-Account',encodeURIComponent(picker.value))
     function paint(percent){
       item.percent=percent
       if(item.label)item.label.textContent=percent+'%'
     }
     xhr.upload.onprogress=e=>{if(e.lengthComputable)paint(Math.floor(e.loaded*100/e.total))}
     xhr.upload.onload=()=>paint(100)
     xhr.onload=()=>{
       if(xhr.status===401)location.replace('/')
       if(xhr.status===200&&xhr.response?.url)resolve(xhr.response)
       else reject(Error(xhr.response?.error||'服务器响应异常 HTTP '+xhr.status))
     }
     xhr.onerror=()=>reject(Error('网络连接失败'))
     xhr.ontimeout=()=>reject(Error('等待超时，请先核对素材库'))
     xhr.onabort=()=>reject(Error('上传已取消'))
     xhr.send(item.file)
   })
 }
 async function transfer(item){
   try{
     const {url}=await uploadReference(item)
     if(!url)throw Error('未收到图片地址')
     item.url=url
   }catch(e){
     item.error=e.message||'上传失败'
   }finally{
     item.active=false
     if(queue.includes(item))sendQueue()
   }
 }
 function sendQueue(){
   // Commit only the ready prefix so a faster upload cannot become the first frame.
   while(queue[0]?.url){
     const item=queue[0]
     if(images().includes(item.url)){
       item.error='平台返回了已选图片的地址，请移除或重试'
       item.url=''
       break
     }
     add(item.url)
     previews.set(item.url,{src:item.src,name:item.file.name})
     queue.shift()
   }
   let active=queue.filter(item=>item.active).length
   if(!submitting&&selected()?.web){
     for(const item of queue){
       if(active>=2)break
       if(item.active||item.error||item.url)continue
       item.active=true
       item.percent=0
       active++
       transfer(item)
     }
   }
   uploading=active>0
   update()
 }
 function receive(files){
   if(!files.length||submitting)return
   if(!selected()?.web)return message('本地上传需要 Symphony 网页登录')
   if(queue.length&&!uploading)return message('请先处理待上传图片')
   const existing=images().length+queue.length
   if(files.length+existing>max())return message('已有 '+existing+' 张，本次选择 '+files.length+' 张超过上限，未添加。请先移除旧图。')
   if(files.some(f=>!['image/jpeg','image/png','image/webp'].includes(f.type)))return message('仅支持 JPG、PNG、WebP 图片')
   if(files.some(f=>!f.size||f.size>10485760))return message('图片不能为空，每张最多 10 MB')
   if(!confirm((existing?'保留已选的 '+existing+' 张参考图，再':'')+'上传 '+files.length+' 张图片到'+(isAdmin?picker.value+' 的':'')+'素材库？\n'+files.map(f=>f.name).join('\n')))return
   libraryVersion++
   message('')
   for(const file of files)queue.push({file,src:URL.createObjectURL(file)})
   sendQueue()
 }
 let productRefs=[],productCount=0
 productLibrary.mount(kind,el('prompt'),(items,count)=>{
   productRefs=items
   productCount=count
   if(imageMode)update()
   if(!imageMode&&count){method.value='R2V';update()}
 })
 choose.onclick=()=>input.click()
 input.onchange=()=>{const files=Array.from(input.files);input.value='';receive(files)}
 drop.ondragover=e=>{e.preventDefault();drop.classList.add('dragging')}
 drop.ondragleave=e=>{if(!drop.contains(e.relatedTarget))drop.classList.remove('dragging')}
 drop.ondrop=e=>{
   e.preventDefault();drop.classList.remove('dragging')
   receive(Array.from(e.dataTransfer.files))
 }
 document.addEventListener('paste',e=>{
   if(root.hidden||!max()||!drop.getClientRects().length||e.defaultPrevented)return
   const files=Array.from(e.clipboardData?.files||[]).filter(f=>f.type.startsWith('image/'))
   if(files.length){e.preventDefault();receive(files)}
 })
 submit.onclick=async()=>{
   const prompt=el('prompt').value.trim(),typeName=type(),pictures=max()?images():[]
   const videos=typeName==='R2V'?vids():[]
   if(!prompt&&typeName!=='I2V')return message('请填写提示词')
   if(productCount+pictures.length>max()||videos.length>3)return message('请检查参考素材数量')
   if(!productCount&&(typeName==='I2V'&&!pictures.length||typeName==='R2V'&&!pictures.length&&!videos.length))return message('请先选择参考素材')
   if(officialMode()&&videos.some(v=>!v.startsWith('https://')))return message('请填写 HTTPS 视频链接')
   if(unsupported()||submitting)return
   if(!imageMode&&loadingCredits)return message('正在查询余额，请稍后提交')
   const count=videoCount()
   if(![1,2,3,4].includes(count))return
   if(!isAdmin&&count>1&&!confirm('确认生成 '+count+' 条视频？每条独立提交和计费。'))return
   let sent=0
   const cost=estimate()
   const modelName=imageMode?'Nano Banana':model.selectedOptions[0].textContent.split(' · ')[0]+' · '+duration.value+' 秒'
   const summary=balance===null?'余额暂时未知':'当前余额 '+format(balance)+' 积分'+(balance<cost?'，预计积分不足':'')
   if(isAdmin&&!confirm([picker.value+' · '+modelName,summary,imageMode?'生成 '+imageCount()+' 张竖图，预计 '+cost+' 积分。确认提交？':'生成 '+count+' 条视频，预计消耗 '+cost+' 积分，确认提交'+(officialMode()?'官方 API':'至 TikTok Symphony')+'？'].join('\n')))return
   submitting=true
   try{
     update()
     message('正在提交…')
     const payload={imageCount:imageCount(),variant:model?.value,official:officialMode(),prompt,type:typeName,productRefs,images:pictures,videos,duration:Number(el('duration')?.value)}
     let result
     for(;sent<count;sent++){
       if(count>1)message('正在提交第 '+(sent+1)+' / '+count+' 条视频…')
       result=await call('create',payload)
     }
     if(imageMode&&result.queued)window.dispatchEvent(new Event('image-submitted'))
     if(imageMode)return message(result.queued?'已提交 '+imageCount()+' 张图片，可在「生成结果」查看每张进度。':'请在「生成结果」核对任务')
     credits(true)
     message('已提交 '+sent+' 条视频，'+(el('wait').checked?'当前页面每 15 秒更新一次进度':'可手动刷新结果'))
     await list()
   }catch(e){
     const uncertain=['TimeoutError','AbortError','SyntaxError','TypeError'].includes(e.name)
     message((count>1?'已确认提交 '+sent+' / '+count+' 条。':'')+(uncertain?'未收到提交确认，请先查看「生成结果」和平台记录，避免重复扣费。':e.message+'。请先核对创作平台记录再重试。'))
   }finally{submitting=false;update()}
 }
 const load=e=>{creditKey='';return list(e?.detail).then(()=>{if(!imageMode&&!root.hidden&&el('wait').checked)return sync(false)}).catch(e=>message(e.message))}
 window.addEventListener('studiochange',load)
 window.addEventListener('hashchange',()=>{if(!root.hidden)load();else{creditKey='';for(const v of panel.querySelectorAll('video'))v.pause()}})
 if(!imageMode)setInterval(()=>{if((el('wait').checked||!el('muse').hidden)&&!document.hidden&&!root.hidden)sync(false)},15000)
 update();load()
}


function mountCanvasOne(card,picker){
 if(!card)return
 card.hidden=false
 const button=card.querySelector('button'),status=card.querySelector('[role=status]')
 let active=false,accountId='',timer,working=false
 const tell=text=>status.textContent=text
 const call=(op,data={})=>api('studio/canvas-'+op,{kind:'image',accountId,...data})
 function bridge(op,data={},timeout=12000){
   const rid=crypto.randomUUID()
   return new Promise((resolve,reject)=>{
     const alarm=setTimeout(()=>{cleanup();reject(Error('扩展未响应，请检查画布与扩展版本'))},timeout)
     function cleanup(){clearTimeout(alarm);window.removeEventListener('message',receive)}
     function receive(e){
       if(e.origin!==location.origin||e.source!==window||e.data?.type!=='xmyc-station-reply'||e.data.rid!==rid)return
       cleanup()
       resolve(e.data.result)
     }
     window.addEventListener('message',receive)
     window.postMessage({type:'xmyc-station',op,rid,accountId,...data},location.origin)
   })
 }
 function stop(reason){
   active=false;clearTimeout(timer)
   button.textContent='开启接单'
   tell(reason)
   bridge('disable').catch(()=>{})
   if(accountId)call('stop').catch(()=>{})
 }
 async function tick(){
   if(!active||working)return
   working=button.disabled=true
   let ref,clicked=false,done=false
   try{
     const probe=await bridge('probe')
     if(!probe.ok)throw Error(probe.error)
     const job=await call('poll')
     if(!job.id){
       tell(accountId+' · '+(job.empty?'积分不足，其他授权账号可接单，等待余额恢复':'在线，等待任务'))
       return
     }
     ref={id:job.id,claim:job.claim}
     tell('已领取任务，正在带入 '+job.files.length+' 张参考图')
     const prepared=await bridge('prepare',{id:job.id,files:job.files,prompt:job.prompt},160000)
     if(!prepared.ok)throw Error(prepared.error)
     const {started}=await call('start',ref)
     if(!started){ref=null;tell('余额、权限或优先账号已变化，任务已退回队列');return}
     tell('正在生成，请勿切换画布节点')
     clicked=true
     const result=await bridge('execute',{id:job.id},265000)
     if(result.beforeClick)clicked=false
     if(!result.url)throw Error(result.error||'未收到画布结果')
     for(let i=0;i<3;i++){
       try{await call('finish',{...ref,url:result.url});done=true;break}
       catch{await new Promise(r=>setTimeout(r,1500))}
     }
     if(!done)throw Error('图片回传失败，请核对画布')
     tell('已回传 1 张图片，继续接单')
   }catch(e){
     if(ref&&!done)await call('abort',{...ref,beforeClick:!clicked}).catch(()=>{})
     stop((e.message||'连接失败')+' · 接单已停止，请核对后重新开启')
   }finally{
     working=button.disabled=false
     if(active)timer=setTimeout(tick,done?1200:9000)
   }
 }
 button.onclick=async()=>{
   if(active)return stop('已停止接单')
   if(document.documentElement.dataset.xmycCanvas!=='2')return tell('请更新单图扩展至 2.0，刷新网站和画布，再重新绑定节点')
   accountId=picker.value
   if(!accountId)return tell('请选择本机登录的素材账号')
   button.disabled=true
   try{
     const result=await bridge('enable',{},90000)
     if(!result.ok)throw Error(result.error)
     active=true;button.textContent='停止接单'
     tell('检查画布和账号…')
     await tick()
   }catch(e){stop(e.message)}
   finally{button.disabled=false}
 }
 tell('尚未接单 · 仅需在管理员的生成电脑开启')
}
