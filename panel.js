const routes={home:'运营概览',profiles:'生成账号管理',products:'产品库',topics:'创作中心',queue:'生成队列',image:'图片生成',movie:'视频生成',results:'生成结果',publish:'视频发布',history:'发布记录',videos:'视频数据',accounts:'账号数据'}
const identity=document.documentElement.dataset
const isAdmin=identity.role==='admin'
const can=k=>k==='profiles'?isAdmin:['topics','queue','results'].includes(k)?(can('image')||can('movie')):k==='home'||k==='products'||isAdmin||identity.features.split(',').includes(k)

$('connect').hidden=!isAdmin
$('metrics').hidden=$('home').querySelector('.split').hidden=!can('history')
$('home').querySelector('.hero p').textContent=isAdmin?'使用 Symphony 创作图片和视频，安排下一次发布。':identity.features?'选择已授权的功能开始工作。':'暂未分配功能，请联系管理员。'
for(const a of document.querySelectorAll('.hero a'))a.hidden=!can(a.hash.slice(1))
if(!isAdmin)for(const k of ['history','videos','accounts']){
 if(can(k)&&!document.querySelector('.hero a:not([hidden])')){
 const a=document.createElement('a');a.href='#'+k;a.textContent=routes[k];document.querySelector('.hero .row').append(a)
 }
}
if(isAdmin){routes.devices='云手机';routes.users='用户管理'}
const paths=[
'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
'M3 3h18v18H3zM3 17l6-6 4 4 3-3 5 5M16 7h.5v.5H16z',
'M2 5h14v14H2zM16 10l6-4v12l-6-4',
'M3 10L21 3l-7 18-4-7zM10 14L21 3',
'M3 12a9 9 0 1 0 3-7L3 8m0-5v5h5M12 7v6l4 2',
'M3 21V3M3 21h18M8 16v-5M13 16V5M18 16V9',
'M8 12a4 4 0 1 0 0-8 4 4 0 1 0 0 8M1 21a7 6 0 0 1 14 0M16 4q7 4 0 8M17 15q5 1 5 6',
'M4 12l5 5L20 6','M5 5l14 14M19 5L5 19','M7 2h10a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2M11 18h2']
paths.push('M3 7l9-5 9 5v10l-9 5-9-5zM3 7l9 5 9-5M12 12v10M7.5 4.5l9 5v4')
function icon(i){return '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="'+paths[i]+'"/></svg>'}
Object.entries(routes).forEach(([id,label],i)=>{
 if(!can(id))return
 const group={ [isAdmin?'profiles':'products']:'内容创作',publish:'发布管理',videos:'数据分析',devices:'系统管理'}[id]
 $('menu').insertAdjacentHTML('beforeend',(group?'<small>'+group+'</small>':'')+'<a href="#'+id+'">'+icon(({home:0,profiles:6,products:10,topics:1,queue:4,image:1,movie:2,results:4,publish:3,history:4,videos:5,accounts:6,devices:9,users:6})[id])+label+'</a>')
})
function route(){
 const creating=location.hash==='#products/new'
 const id=creating?'products':Object.hasOwn(routes,location.hash.slice(1))&&can(location.hash.slice(1))?location.hash.slice(1):'home'
 for(const k in routes)$(k).hidden=k!==id
 for(const a of $('menu').children)a.classList.toggle('active',a.hash==='#'+id)
 $('heading').textContent=creating?'新增产品':routes[id]
 if(id!=='publish'){video.pause();$('pickedStrip').querySelector('video')?.pause()}
 else if(isAdmin&&account)loadPublishAccounts()
 $('heading').parentElement.hidden=['movie','image'].includes(id)
 if(id==='accounts')analytics(1)
 if(id==='devices')loadDevices(1)
 if(id==='users')users()
 window.scrollTo(0,0)
}
const colors=['#6057ee','#f6a53c','#10b88c','#f06680']
function cards(id,labels,values,icons){
 $(id).innerHTML=labels.map((l,i)=>'<section><i style="background:'+colors[i]+'18;color:'+colors[i]+'">'+icon(icons[i])+'</i><div><small>'+l+'</small><b>'+values[i].toLocaleString()+'</b></div></section>').join('')
}
function table(id,headers,rows,empty){
 const box=$(id)
 box.replaceChildren()
 if(!rows.length){box.innerHTML='<div class="empty">'+icon(4)+empty+'</div>';return}
 const t=document.createElement('table')
 box.append(t)
 for(const [i,row] of [headers,...rows].entries()){
 const tr=t.insertRow()
 for(const value of row){
 const cell=document.createElement(i?'td':'th')
 cell.append(value??'—')
 tr.append(cell)
 }
 }
}
function dashboard(){
 const done=records.filter(r=>r.status===3).length
 const failed=records.filter(r=>r.status===4).length
 const cancelled=records.filter(r=>r.status===7).length
 const pending=records.length-done-failed-cancelled
 cards('metrics',['发布任务','待执行 / 执行中','已完成','发布失败'],[records.length,pending,done,failed],[3,4,7,8])
 const status={1:'等待执行',2:'执行中',3:'已完成',4:'失败',7:'已取消'}
 table('recent',[isAdmin?'云手机':'发布账号','计划时间','状态'],records.slice(0,4).map(r=>[r.name,new Date(r.scheduleAt*1000).toLocaleString('zh-CN'),status[r.status]||'已提交']),can('publish')?'暂无发布记录<a href="#publish">创建首个任务 →</a>':'暂无发布记录')
 let angle=0
 const values=[done,pending,failed,cancelled],inks=[colors[2],colors[1],colors[3],'#afb6cc']
 const stops=values.map((n,i)=>inks[i]+' '+angle+'deg '+(angle+=360*n/(records.length||1))+'deg')
 $('distribution').innerHTML='<div class="ring" style="background:'+(records.length?'conic-gradient('+stops.join(',')+')':'#edeef6')+'"><div><b>'+records.length+'</b><small>总任务</small></div></div><div class="legend">'+['已完成','进行中','失败','已取消'].map((l,i)=>'<div><em style="background:'+inks[i]+'"></em>'+l+'<strong>'+values[i]+'</strong></div>').join('')+'</div>'

}
let currentPage=1,seq=0,hasDirectory=false,source='directory'
const emptyStats='当前范围暂无统计数据，请核对账号分配、日期和 GeeLark 数据分析设置。'
function sourceChanged(state){
 hasDirectory=!!state.directory
 if(isAdmin&&location.hash==='#devices'&&state.account)$('deviceTable').textContent='正在获取云手机…'
 $('directory').hidden=!hasDirectory
 if(!hasDirectory&&source==='directory')source='numbers'
 if(can('accounts')&&location.hash==='#accounts')analytics(1)
}
for(const key of ['directory','numbers'])$(key).onclick=()=>{
 source=key
 $('search').value=''
 analytics(1)
}
$('syncAccounts').onclick=()=>analytics(1)
async function analytics(n){
 const round=++seq
 const directory=source==='directory'
 for(const b of $('sources').children)b.classList.toggle('selected',b.id===source)

 $('day').hidden=directory
 $('sourceNote').textContent=!isAdmin&&directory?'仅显示管理员分配给你的 TikTok 账号。':directory?'这里列出已加入 GeeLark 数据分析的 TikTok 账号，包括暂无统计的账号。':'仅统计已分配给启用用户的账号。日期留空查询最新数据，— 表示暂无数据。'
 $('pager').hidden=true
 if(!account&&(isAdmin||!directory)){$('stats').textContent=isAdmin?'请先点击右上角连接 GeeLark。':'请联系管理员连接 GeeLark 并分配账号。';return}
 $('stats').textContent='查询中…'
 try{
 const data=await api(directory?'directory':'analytics',{page:n,search:$('search').value.trim(),dataDate:!directory&&$('day').value?Date.parse($('day').value+'T00:00')/1000:undefined})
 if(round!==seq)return
 const size=20
 currentPage=n
 const items=data.items||[]
 if(directory)table('stats',['TikTok 账号',isAdmin?'添加日期':'发布权限','操作'],items.map(([name,time])=>{
   const view=document.createElement('button')
   view.textContent='查看统计'
   view.onclick=()=>{source='numbers';$('search').value=name;$('day').value='';analytics(1)}
   return ['@'+name.replace(/^@/,''),isAdmin?(time>0?new Date(time*1000).toLocaleDateString():'—'):(publishHandles.includes(name)?'已分配':'未分配'),view]
 }),$('search').value?'未找到匹配的账号':isAdmin?'未查到 TikTok 账号，请先在 GeeLark 数据分析中添加用户名。':'暂无可见账号，请联系管理员检查分配范围。')
 else table('stats',['账号','日期','粉丝','播放','点赞','评论','收藏','分享'],items.map(row=>row.map((v,i)=>v===-1?'—':i===1&&v?new Date(v*1000).toLocaleDateString():v?.toLocaleString())),emptyStats)
 $('pager').hidden=data.total<=size
 $('pages').textContent=n+' / '+Math.ceil(data.total/size)
 $('prev').disabled=n===1
 $('next').disabled=n*size>=data.total
 }catch(e){if(round===seq)$('stats').textContent=e.message.includes("null (reading 'map')")?emptyStats:e.message}
}
$('prev').onclick=()=>analytics(currentPage-1)
$('next').onclick=()=>analytics(currentPage+1)
$('query').onsubmit=e=>{e.preventDefault();analytics(1)}
let works=[]
async function saveWorks(next){
 try{works=(await api('works',{works:next})).works;showWorks();return true}
 catch(e){alert(e.message);return false}
}
function showWorks(){

 const fields=['views','likes','comments','shares']
 cards('totals',['总播放','总点赞','总评论','总分享'],fields.map(k=>works.reduce((s,w)=>s+Number(w[k]),0)),[2,7,4,3])
 table('works',['账号','作品','播放','点赞','评论','分享','互动率','操作'],works.map(w=>{
 const a=document.createElement('a'),del=document.createElement('button'),edit=document.createElement('button'),actions=document.createElement('div')
 a.href=w.link;a.target='_blank';a.rel='noreferrer';a.textContent=w.link.split('/').filter(Boolean).pop().slice(-20)
 del.textContent='删除';del.onclick=()=>{if(confirm('删除这条本地数据？')){saveWorks(works.filter(x=>x!==w))}}
 edit.textContent='编辑';edit.onclick=()=>{for(const k in w)$('entry').elements[k].value=w[k]}
 actions.append(edit,del)
 return [w.author,a,...fields.map(k=>w[k]),+w.views?((+w.likes + +w.comments + +w.shares)*100/w.views).toFixed(2)+'%':'—',actions]
 }),'暂无作品数据')
}
$('entry').onsubmit=async e=>{
 e.preventDefault()
 const w=Object.fromEntries(new FormData(e.target))
 if(await saveWorks([w,...works.filter(x=>x.link!==w.link)]))e.target.reset()
}
const poster=$('poster'),frames=$('frames')
let bg,slides=[],clip
function drawFit(c,img,scale=1){
 const ratio=Math.max(c.width/img.width,c.height/img.height)*scale
 const w=img.width*ratio,h=img.height*ratio
 c.getContext('2d').drawImage(img,(c.width-w)/2,(c.height-h)/2,w,h)
}
let devicePage=1,deviceRound=0
window.onhashchange=route
dashboard()
if(can('videos'))saveWorks()
route()
$('profile').textContent=identity.name+' · '+(identity.role==='admin'?'管理员':'用户')
$('profile').title='修改密码'
$('logout').onclick=async()=>{await api('logout');location.replace('/')}
$('profile').onclick=()=>openUser('self')
$('createUser').onclick=()=>openUser('create')
$('cancel').onclick=()=>$('manage').close()
$('manage').onclose=()=>$('userForm').reset()
function openUser(mode,target){
 const form=$('userForm'),f=form.elements
 form.reset()
 $('userError').textContent=''
 $('formTitle').textContent=mode==='self'?'修改我的密码':mode==='create'?'新增用户':'重置密码 · '+target.name
 $('usernameLabel').hidden=$('roleLabel').hidden=f.username.disabled=mode!=='create'
 $('oldLabel').hidden=f.old.disabled=mode!=='self'
 form.onsubmit=async e=>{
   e.preventDefault()
   const password=f.password.value
   if(password!==f.confirm.value){$('userError').textContent='两次密码不一致';return}
   const button=e.submitter
   button.disabled=true
   try{
     if(mode==='self'){
       await api('password',{old:f.old.value,password})
       location.replace('/')
       return
     }
     const result=mode==='create'?await api('admin/create',{name:f.username.value,role:f.role.value,password}):await api('admin/change',{id:target.id,password})
     displayUsers(result.users)
     $('manage').close()
   }catch(err){$('userError').textContent=err.message}
   finally{button.disabled=false}
 }
 $('manage').showModal()
}
async function users(){
 try{displayUsers((await api('admin/list')).users)}
 catch(e){$('userTable').textContent=e.message}
}
function displayUsers(list){
 table('userTable',['登录账号','角色','状态','权限范围','操作'],list.map(u=>{
   const actions=document.createElement('div')
   function button(label,action){
     const b=document.createElement('button')
     b.textContent=label;b.onclick=action;actions.append(b)
   }
   async function change(label,role,enabled){
     if(!confirm('确认'+label+'「'+u.name+'」？'))return
     try{displayUsers((await api('admin/change',{id:u.id,role,enabled})).users)}
     catch(e){alert(e.message)}
   }
   const admin=u.role==='admin'
   if(u.name===identity.name)button('修改密码',()=>openUser('self'))
   else if(u.name!=='admin'){
     if(!admin)button('分配权限',()=>openRights(u))
     const label=admin?'设为用户':'设为管理员',toggle=u.enabled?'停用':'启用'
     button(label,()=>change(label,admin?'user':'admin',!!u.enabled))
     button('重置密码',()=>openUser('reset',u))
     button(toggle,()=>change(toggle,u.role,!u.enabled))
   }else actions.textContent='初始管理员'
   return [u.name,admin?'管理员':'普通用户',!u.enabled?'已停用':u.reset?'待改密':'正常',admin?'全部':u.policy.features.length+' 项功能 · '+u.policy.phones.length+' 台设备 · '+u.policy.handles.length+' 个账号'+(u.policy.groupNames?.length?' · '+u.policy.groupNames.join('、'):''),actions]
 }))
}
window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()})
setInterval(async()=>{
 if(document.hidden||busy)return
 try{
   const state=await api('state')
   if(state.account!==account&&!$('settings').open){
     if(!file&&!$('caption').value&&!$('url').value&&!document.querySelector('dialog[open]')&&['#home','#devices','#accounts'].includes(location.hash))location.reload()
     else msg('连接已变化，请刷新页面')
   }
 }catch{}
},60000)
function openRights(user){
 const config=user.policy
 const switching=config.scope&&config.scope!==account
 const form=$('rightsForm')
 form.reset()
 $('rightsTitle').textContent='分配权限 · '+user.name
 $('rightsError').textContent=''
 $('checks').replaceChildren()
 $('binding').textContent=switching?'该用户绑定了另一连接，当前可保留原绑定。':account?'使用当前 GeeLark 连接。':'连接 GeeLark 后可选择云手机和云端账号。'
 $('bindRow').hidden=!switching||!account
 for(const k of ['image','movie','publish','history','videos','accounts']){
   const label=document.createElement('label'),box=document.createElement('input')
   box.type='checkbox';box.name='features';box.value=k;box.checked=config.features.includes(k)
   label.append(box,routes[k]);$('checks').append(label)
 }
 const save=form.querySelector('.primary'),search=$('groupSearch')
 const selected=new Set(config.groupIds||[])
 const shares=$('studioShares')
 shares.textContent='正在读取 Symphony 账号…'
 let sharesReady=false
 const scope=account
 let catalog={revision:0,groups:[]},ready=false
 $('keepDirect').checked=true
 $('legacyLabel').textContent='保留原先单独授权的账号或设备（'+(config.directCount||0)+'）'
 search.onkeydown=e=>{if(e.key==='Enter')e.preventDefault()}
 function draw(){
   const active=scope&&(!switching||$('bind').checked)
   const groups=active?catalog.groups:[]
   const members=new Set(groups.filter(g=>selected.has(g.id)).flatMap(g=>g.members.map(m=>m.id)))
   $('legacyRow').hidden=!config.directCount||!!switching
   search.hidden=!active
   $('choices').replaceChildren()
   save.disabled=!sharesReady||!!active&&!ready
   const q=search.value.trim().replace(/^@/,'').toLowerCase()
   for(const g of groups){
     if(![g.name,...g.members.map(m=>m.handle)].some(s=>s.toLowerCase().includes(q)))continue
     const label=document.createElement('label'),input=document.createElement('input'),info=document.createElement('small')
     input.type='checkbox';input.checked=selected.has(g.id)
     input.onchange=()=>{if(input.checked)selected.add(g.id);else selected.delete(g.id);draw()}
     const names=g.members.map(m=>'@'+m.handle)
     info.textContent=names.slice(0,3).join('、')+(names.length>3?' …':'')
     label.title=names.join('、')
     label.append(input,' '+g.name+' · '+names.length+' 个账号',info)
     $('choices').append(label)
   }
   $('groupSummary').textContent=!active?'保留原账号范围':!ready?'正在读取分组…':!groups.length?'暂无分组，请到「云手机 → 分组管理」新建。':!$('choices').children.length?'没有匹配的分组':'已选 '+groups.filter(g=>selected.has(g.id)).length+' 组，共 '+members.size+' 个分组账号'
 }
 search.oninput=draw
 $('bind').onchange=draw
 $('closeRights').onclick=()=>$('rightsDialog').close()
 form.onsubmit=async e=>{
   e.preventDefault()
   if(save.disabled)return
   save.disabled=true
   try{
     const bind=!!scope&&(!switching||$('bind').checked)
     const result=await api('admin/permissions',{id:user.id,scope:config.scope,connection:scope,bind,features:new FormData(form).getAll('features'),studioIds:new FormData(form).getAll('studioIds'),groupIds:catalog.groups.filter(g=>selected.has(g.id)).map(g=>g.id),groupRevision:catalog.revision,keepDirect:$('keepDirect').checked&&!switching})
     displayUsers(result.users)
     $('rightsDialog').close()
   }catch(err){$('rightsError').textContent=err.message}
   finally{save.disabled=false}
 }
 draw()
 $('rightsDialog').showModal()
 api('admin/studio-options').then(({options})=>{
   if(search.oninput!==draw)return
   shares.textContent=options.length?'':'暂无可共享的账号，请先在「生成账号管理」中导入。'
   for(const o of options){
     const label=document.createElement('label'),box=document.createElement('input')
     box.type='checkbox';box.name='studioIds';box.value=o.version;box.checked=config.studioIds?.includes(o.version)||false
     label.append(box,' '+o.name+' · '+o.accountId+' （'+o.adminName+'）')
     shares.append(label)
   }
   sharesReady=true;draw()
 }).catch(e=>{if(search.oninput===draw)shares.textContent=e.message+'，请重新打开权限窗口'})
 if(scope)api('admin/groups').then(data=>{
   if(search.oninput!==draw)return
   catalog=data;ready=true;draw()
 }).catch(e=>{if(search.oninput===draw){$('rightsError').textContent=e.message;$('groupSummary').textContent='读取失败，请重新打开'}})
}

if(isAdmin){
 const manager=$('groupsDialog'),editor=$('groupEditor'),rows=$('groupRows')
 let catalog,scope,round=0
 const groupApi=data=>{
   if(!scope||account!==scope)throw Error('连接已变更，请重新打开')
   return api('admin/groups',data)
 }
 function showGroups(){
   rows.replaceChildren()
   $('newGroup').disabled=false
   $('groupNotice').textContent=catalog.groups.length?'':'暂无分组，请点击「新建分组」'
   for(const g of catalog.groups){
     const line=document.createElement('div'),info=document.createElement('div'),detail=document.createElement('small')
     line.className='row';info.className='groupInfo'
     info.textContent=g.name+' · '+g.members.length+' 个账号'
     detail.textContent=g.members.slice(0,4).map(m=>'@'+m.handle).join('、')+(g.members.length>4?' …':'')
     info.append(detail);line.append(info)
     for(const title of ['编辑','删除']){
       const button=document.createElement('button')
       button.textContent=title
       button.onclick=async()=>{
         if(title==='编辑')return editGroup(g)
         if(!confirm('删除「'+g.name+'」？用户将失去通过此组获得的权限。'))return
         button.disabled=true
         try{
           catalog=await groupApi({op:'delete',id:g.id,revision:catalog.revision})
           showGroups();loadDevices(devicePage||1)
         }catch(e){$('groupNotice').textContent=e.message;button.disabled=false}
       }
       line.append(button)
     }
     rows.append(line)
   }
 }
 $('manageGroups').onclick=async()=>{
   if(!account){$('connect').click();return}
   scope=account
   rows.replaceChildren();$('newGroup').disabled=true
   manager.showModal();$('groupNotice').textContent='正在读取分组…'
   const seq=++round
   try{const data=await groupApi({});if(seq===round){catalog=data;showGroups()}}
   catch(e){$('groupNotice').textContent=e.message}
 }
 $('closeGroups').onclick=()=>manager.close()
 $('newGroup').onclick=()=>editGroup()
 $('cancelGroup').onclick=()=>editor.close()
 async function editGroup(group){
   const seq=++round
   const list=$('memberRows'),search=$('memberSearch'),save=$('saveGroup'),error=$('memberError')
   const chosen=new Set(group?.members.map(m=>m.id)||[])
   const handles=new Map(catalog.groups.flatMap(g=>g.members.map(m=>[m.id,m.handle])))
   const devices=new Map()
   let only=false
   $('groupTitle').textContent=group?'编辑分组':'新建分组'
   $('groupName').value=group?.name||''
   search.value='';list.replaceChildren();save.disabled=true
   $('memberCount').textContent='加载中…';error.textContent=''
   $('onlyChosen').textContent='只看已选'
   $('selectMatches').disabled=$('onlyChosen').disabled=true
   editor.showModal()
   const matches=p=>[p.name,p.id,p.remark,p.group,handles.get(p.id)].join(' ').toLowerCase().includes(search.value.trim().replace(/^[@#]/,'').toLowerCase())
   const count=()=>$('memberCount').textContent='已选 '+chosen.size+' / '+devices.size+' 台'
   function render(){
     list.replaceChildren();count()
     for(const p of devices.values()){
       if(!matches(p)||only&&!chosen.has(p.id))continue
       const line=document.createElement('div'),label=document.createElement('label'),check=document.createElement('input'),note=document.createElement('small'),input=document.createElement('input')
       line.className='row'
       check.type='checkbox';check.checked=chosen.has(p.id)
       note.textContent=[p.group,p.remark,'ID '+p.id].filter(Boolean).join(' · ')
       label.append(check,' '+p.name,note)
       input.type='text';input.placeholder='TikTok 用户名';input.maxLength=65;input.value=handles.get(p.id)||''
       input.setAttribute('aria-label',p.name+' 的 TikTok 用户名')
       input.oninput=()=>handles.set(p.id,input.value)
       check.onchange=()=>{if(check.checked)chosen.add(p.id);else chosen.delete(p.id);count();if(only)render()}
       line.append(label,input);list.append(line)
     }
     if(!list.children.length)list.textContent='没有匹配的设备'
   }
   search.oninput=render
   $('onlyChosen').onclick=()=>{only=!only;$('onlyChosen').textContent=only?'显示全部':'只看已选';$('selectMatches').disabled=only;render()}
   $('selectMatches').onclick=()=>{for(const p of devices.values())if(matches(p))chosen.add(p.id);render()}
   try{
     for(let page=1;;page++){
       const data=await api('phones',{page})
       if(seq!==round||!editor.open)return
       if(scope!==account)throw Error('连接已变更，请重新打开')
       for(const p of data.phones){
         devices.set(p.id,p)
         const name=String(p.serialName||'').trim().replace(/^新/,'').replace(/^@/,'').toLowerCase()
         if(!handles.has(p.id)&&/^[a-z0-9._]{1,64}$/.test(name))handles.set(p.id,name)
       }
       if(!data.phones.length||page*50>=data.total)break
     }
     for(const id of chosen)if(!devices.has(id))devices.set(id,{id,name:'当前列表中未找到此设备'})
     render()
     save.disabled=$('selectMatches').disabled=$('onlyChosen').disabled=false
   }catch(e){error.textContent=e.message;$('memberCount').textContent='加载失败';return}
   save.onclick=async()=>{
     save.disabled=true
     try{
       const members=[...chosen].map(id=>({id,handle:(handles.get(id)||'').trim().replace(/^@/,'').toLowerCase()}))
       const invalid=members.find(m=>! /^(?:[a-z0-9._]{1,64})$/.test(m.handle))
       if(invalid)throw Error('请核对 '+devices.get(invalid.id).name+' 的 TikTok 用户名')
       catalog=await groupApi({op:'save',id:group?.id,name:$('groupName').value,members,revision:catalog.revision})
       editor.close();showGroups();loadDevices(devicePage||1)
     }catch(e){error.textContent=e.message}
     finally{save.disabled=false}
   }
 }
}

function deviceRow(p,targets,groups){
 function cell(title,note){
   const box=document.createElement('div')
   box.textContent=title||'—'
   if(note){
     const detail=document.createElement('small')
     detail.textContent=note
     box.append(detail)
   }
   return box
 }
 const label=[p.serialNo!==''&&p.serialNo!=null?'#'+p.serialNo:'',p.serialName].filter(Boolean).join('  ')
 const handles=[...new Set((targets||[]).filter(t=>t.id===p.id).map(t=>'@'+t.handle))]
 const name=cell(label||p.name,'ID '+p.id)
 const binding=cell(handles.join('、')||(targets?'未绑定':'读取失败'))
 const network=({0:'Wi-Fi',1:'移动网络'})[p.network]||'—'
 const host=p.proxyHost?.includes(':')?'['+p.proxyHost+']':p.proxyHost
 const endpoint=host?host+(p.proxyPort?':'+p.proxyPort:''):''
 const proxy=cell(endpoint||p.proxyType,endpoint?p.proxyType:'')
 const status=document.createElement('span')
 status.className='deviceStatus'
 status.dataset.code=String(p.status)
 status.textContent=({0:'运行中',1:'启动中',2:'已关机'})[p.status]||'未知'
 return [name,p.remark||'—',network,proxy,p.group||'—',groups?groups.filter(g=>g.members.some(m=>m.id===p.id)).map(g=>g.name).join('、')||'—':'读取失败',status,binding]
}
async function loadDevices(n,loaded){
 if(!isAdmin)return
 const round=++deviceRound
 $('devicePager').hidden=true
 $('deviceTotal').textContent=''
 if(!account){$('deviceTable').textContent='请先点击右上角连接 GeeLark。';return}
 $('deviceTable').textContent='正在获取云手机…'
 try{
   const [data,targets,catalog]=await Promise.all([loaded||api('phones',{page:n}),assignedTargets(account).catch(()=>null),api('admin/groups').catch(()=>null)])
   if(round!==deviceRound)return
   devicePage=n
   $('deviceTotal').textContent='共 '+data.total+' 台'
   table('deviceTable',['云手机名称 / ID','备注','网络类型','代理服务器','GeeLark 分组','面板分组','设备状态','面板绑定账号'],data.phones.map(p=>deviceRow(p,targets,catalog?.groups)),'暂无可用云手机')
   $('devicePager').hidden=data.total<=50
   $('devicePage').textContent=n+' / '+Math.ceil(data.total/50)
   $('backPage').disabled=n===1
   $('forwardPage').disabled=n*50>=data.total
 }catch(e){if(round===deviceRound)$('deviceTable').textContent=e.message}
}
$('syncDevices').onclick=()=>loadDevices(1)
$('backPage').onclick=()=>loadDevices(devicePage-1)
$('forwardPage').onclick=()=>loadDevices(devicePage+1)

