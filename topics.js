if(can('topics'))(function(){
 const root=$('topics'),queue=$('queue')
 const node=(tag,text='',cls='')=>{const el=document.createElement(tag);el.className=cls;el.textContent=text;return el}
 const btn=(label,action)=>{const el=node('button',label);el.onclick=action;return el}
 const call=(path,d={})=>api('studio/batch-'+path,d)
 const names=['选题方向','展示形式','视觉风格']
 const defaults=[
 '反常识|从常见误区提出反问，再用产品演示解释;框人群|直接点名特定人群和他们的需求;痛点切入|先展示一个具体困扰，再展示解决过程;卖点直击|用一个细节动作突出核心优势;痛点＋卖点|让每个痛点对应一个真实功能;场景代入|从日常场景中的小麻烦开场;前后对比|对照使用前后的操作差异;产品对比|客观比较两种解决方式;意外用途|展示符合产品说明的非典型用法;避坑指南|列出购买时容易忽略的细节;悬念好奇|先给局部线索，最后揭示用途;极限测试|设计安全、可验证的功能测试;成本算账|解释成本构成，无依据不报数字;懒人经济|突出能省掉的操作步骤;情绪价值|聚焦使用时的心情变化;身份认同|展示目标群体在意的生活习惯;送礼需求|说明送给谁、为什么合适;教程干货|分步骤展示实用技巧;真实体验|记录实际操作过程，不虚构证言;视觉冲击|用色彩或形态变化吸引注意;解压治愈|突出顺滑动作和细节质感;生活升级|展示一个生活细节的改善;误区纠正|示范常见错误和正确操作;一物多用|在不同场景展示真实用途;消除顾虑|回应一个购买前常见疑问',
 '真人出镜分享;第一人称 POV;产品特写;使用过程演示;前后对比;左右分屏对比;开箱展示;清单式推荐;教程步骤;微剧情;街头采访||movie;真人口播||movie;ASMR 沉浸式||movie;产品旋转展示||movie;多场景快切||movie;评论区回复;聊天记录式;FAQ 问答式;杂志海报||image;信息图表||image;漫画分镜;纯产品静物',
 'UGC 手机随手拍;欧美达人种草;居家生活 Vlog;高级商业广告;极简白底电商;暖色生活氛围;暗调高级质感;户外自然光;复古胶片;美式社交媒体;轻松搞笑;专业测评'
 ].map(line=>line.split(';').map(text=>{const [name,desc='',kind='both']=text.split('|');return {name,desc,kind}}))
 window.addEventListener('batch-product',e=>{
   clearTimeout(timer);searchSeq++;products=[e.detail];search.value=''
   list.replaceChildren(new Option(e.detail.name,e.detail.id));select();location.hash='topics'
 })
 let catalog=structuredClone(defaults),tab=3,product,page=1,searchSeq=0,ready=false
 let lastCore=3,lastExpression=1
 const selected=[new Set(),new Set(),new Set()]
 root.innerHTML=`<div class="topicLayout"><div>
 <section class="topicProduct">
 <div class="topicChooser"><div class="row"><h2>选择产品</h2><a class="end" href="#products/new">＋ 新增产品</a></div>
 <div class="row topicSearch"><input type="search" placeholder="搜索名称、商品 ID 或卖点"><select aria-label="产品"></select></div></div>
 <div class="productBriefCard" hidden><img class="topicHero" alt="产品主图"><div><div class="row"><h2></h2><button class="end">更换产品</button></div>
 <div class="photoNote"></div><small class="refCount"></small></div></div></section>
 <section class="strategyPanel"><div class="strategyGroups">
 <button class="strategyCore"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="2"/><path d="M12 1v5m0 12v5M1 12h5m12 0h5"/></svg>核心策略<small></small></button>
 <button class="strategyExpression"><svg viewBox="0 0 24 24"><path d="m2 7 10-5 10 5-10 5zM2 12l10 5 10-5M2 17l10 5 10-5"/></svg>内容表达<small></small></button></div>
 <div class="topicTabs coreTabs"></div><div class="topicTabs expressionTabs"></div>
 <div class="targetTags"></div><small class="tagState" role="status"></small><div class="row topicTools"></div><div class="topicGrid"></div></section></div>
 <section class="topicConfig"><div class="row"><h2>批量生成</h2><a class="end" href="#queue">查看队列 →</a></div>
 <div class="row topicKinds"></div>
 <label>目标市场<input name="market" value="美国" list="markets"></label><datalist id="markets"><option>美国</option><option>英国</option><option>法国</option><option>德国</option><option>日本</option><option>墨西哥</option><option>东南亚</option></datalist>
 <label>内容语言<input name="lang" value="英语" list="languages"></label><datalist id="languages"><option>英语</option><option>中文</option><option>西班牙语</option><option>日语</option><option>德语</option><option>法语</option></datalist>
 <div class="topicMovie"><label>视频模型<select name="variant"><option value="mini">Seedance 2.0 Mini</option><option value="fast">Seedance 2.0 Fast</option><option value="standard">Seedance 2.0</option></select></label><label>视频时长<select name="duration">${Array.from({length:12},(_,i)=>'<option value="'+(i+4)+'" '+(i===1?'selected':'')+'>'+(i+4)+' 秒</option>').join('')}</select></label></div>
 <div class="topicImage">
 <label>创作模式<select name="layout"><option value="album">图集</option><option value="single">单图</option></select></label>
 <div class="albumOptions"><label>每组张数<select name="size"><option value="2">2 张</option><option value="3">3 张</option><option value="4" selected>4 张</option><option value="5">5 张</option></select></label>
 <label>图集结构<select name="structure"><option value="">智能匹配</option></select></label></div></div>
 <label>组合方式<select name="mode"><option value="smart">智能组合</option><option value="random">随机组合</option><option value="all">全排列</option></select></label>
 <div class="topicQuantity">任务数量<div><button aria-label="减少任务">−</button><input name="count" aria-label="任务数量" type="number" value="1" min="1" max="30"><button aria-label="增加任务">＋</button></div></div>
 <small class="topicTip"></small><p role="alert"></p><button class="primary planBtn">生成描述词</button><small class="previewHint"></small><button class="templateBtn" hidden>免费查看模板草稿</button>
 <details class="combination"><summary>本次组合</summary><div class="topicSummary"></div></details></section></div>`
 const q=sel=>root.querySelector(sel),field=name=>q('[name='+name+']')
 const list=q('select'),search=q('[type=search]'),warn=q('[role=alert]')
 const structures={
   反常识型:['打破认知','揭晓真相','实际验证','总结价值'],
   痛点解决型:['展示痛点','具体困扰','产品解决','使用结果'],
   框人群型:['锁定人群','引发共鸣','推荐产品','购买理由'],
   前后对比型:['结果吸引','使用之前','使用过程','使用之后'],
   生活种草型:['生活场景','产品出现','使用体验','推荐理由'],
   好物测评型:['提出疑问','细节展示','实际测试','测评结论'],
   多卖点型:['产品亮相','核心卖点一','核心卖点二','价值总结'],
   教程攻略型:['成品展示','准备材料','操作步骤','最终成果']
 }
 for(const key of Object.keys(structures))field('structure').add(new Option(key,key))
 const counts={album:1,single:4,movie:4}
 const isAlbum=()=>kind==='image'&&field('layout').value==='album'
 const hasAI=document.documentElement.dataset.scriptAi==='1'
 const kinds=['image','movie'].filter(can)
 let kind=kinds[0],products=[],timer
 const tagBox=q('.targetTags'),tagState=q('.tagState')
 const presets=[
   ['上班族','宝妈','学生党','健身人群','独居青年','家庭主妇','中老年人','精致女性','懒人群体','送礼人群'],
   ['家庭厨房','办公室','健身房','户外露营','旅行途中','卧室','早晨起床','下班回家','周末聚会']
 ]
 const dimensions=[...names,'目标人群','使用场景']
 const core=[3,0,4],expression=[1,2],order=[...core,...expression]
 const missing=()=>core.filter(i=>!chosen(i).length)
 const draft=presets.map(()=>({picked:[],custom:[]}))
 let tags=draft,saving=Promise.resolve(),tagVersion=0
 function saveTags(){
   if(!product)return
   const version=++tagVersion
   const payload={product:product.id,config:structuredClone(tags)}
   tagState.textContent='保存中…'
   saving=saving.then(()=>call('tags',payload)).then(()=>{
     if(version===tagVersion)tagState.textContent='已保存到我的产品偏好'
   }).catch(e=>{
     if(version===tagVersion)tagState.replaceChildren(e.message,btn('重试',saveTags))
   })
 }
 function renderTags(){
   tagBox.replaceChildren()
   tags.forEach(({picked,custom},i)=>{
     const group=tags[i],wrap=node('div','','tagGroup'),bar=node('div','','row'),chips=node('div','','tagChips')
     wrap.hidden=tab!==i+3
     const update=()=>{render();saveTags()}
     bar.append(node('strong',i?'选择使用场景':'选择目标人群'),node('small',picked.length?'已选 '+picked.length:'必选'))
     const clear=btn('清空',()=>{group.picked=[];update()})
     clear.className='end';clear.disabled=!picked.length;bar.append(clear)
     const options=new Set([...groupDefaults(i),...presets[i],...custom,...picked])
     for(const name of options){
       const chip=node('div','','tagChip')
       const b=btn(name,()=>{
         if(picked.includes(name))group.picked=picked.filter(x=>x!==name)
         else if(picked.length<40)picked.push(name)
         else return alert('最多选择 40 项')
         update()
       })
       b.setAttribute('aria-pressed',String(picked.includes(name)));chip.append(b)
       if(custom.includes(name)){
         const del=btn('×',()=>{
           group.custom=custom.filter(x=>x!==name);group.picked=picked.filter(x=>x!==name);update()
         })
         del.setAttribute('aria-label','删除自定义标签 '+name);chip.append(del)
       }
       chips.append(chip)
     }
     const add=btn(i?'＋ 自定义场景':'＋ 自定义人群',()=>{
       const input=node('input'),form=node('div','','row tagAdd')
       input.maxLength=180;input.placeholder=i?'例如，出差住酒店':'例如，新手爸妈'
       const commit=()=>{
         const name=input.value.trim()
         if(!name)return input.focus()
         if((!options.has(name)&&custom.length>=40)||(!picked.includes(name)&&picked.length>=40))return alert('最多 40 项')
         if(!options.has(name))custom.push(name)
         if(!picked.includes(name))picked.push(name)
         update()
       }
       input.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing)commit();if(e.key==='Escape')renderTags()}
       form.append(input,btn('添加',commit),btn('取消',renderTags));add.replaceWith(form);input.focus()
     })
     add.className='tagNew';chips.append(add);wrap.append(bar,chips);tagBox.append(wrap)
   })
 }
 function groupDefaults(i){
   const raw=(i?product?.scene:product?.audience)||''
   return [...new Set(raw.split(/[、,，;；\n]+/).map(x=>x.trim()).filter(Boolean))].slice(0,40)
 }
 async function readTags(p){
   const version=++tagVersion
   tags=p?[]:draft;render()
   tagState.textContent=p?'正在读取偏好…':'可先勾选，选择产品后自动保存。'
   if(!p)return
   try{
     await saving
     const {config}=await call('tags',{product:p.id})
     if(version!==tagVersion)return
     tags=config||presets.map((_,i)=>({picked:groupDefaults(i),custom:[]}))
     tagState.textContent='按产品自动保存，仅自己可见'
     const pending=draft.some(x=>x.picked.length||x.custom.length)
     if(pending){
       draft.forEach((g,i)=>{
         if(g.picked.length)tags[i].picked=[...g.picked]
         tags[i].custom=[...new Set([...g.custom,...tags[i].custom])].slice(0,40)
         g.picked=[];g.custom=[]
       })
       saveTags()
     }
     render()
   }catch(e){
     if(version===tagVersion)tagState.replaceChildren(e.message,btn('重试',()=>readTags(p)))
   }
 }
 const eligible=i=>catalog[i].filter(x=>x.kind==='both'||x.kind===kind)
 const chosen=i=>i>=3?(tags[i-3]?.picked||[]):eligible(i).filter(x=>selected[i].has(x.name))
 const groups=()=>[chosen(0),...expression.map(i=>chosen(i).length?chosen(i):field('mode').value==='all'?[null]:eligible(i)),chosen(3),chosen(4)]
 const cost=n=>n*(kind==='image'?1:({mini:2,fast:3,standard:5})[field('variant').value]*Number(field('duration').value))
 const msg=e=>warn.textContent=e.message
 function refLimit(){return Math.min(photoCount,kind==='movie'?3:1)}
 function summary(){
   q('.refCount').textContent=photoCount?'自动使用'+(refLimit()===photoCount?'全部 ':'前 ')+refLimit()+' 张产品图作为参考':''

   const sets=groups(),total=sets.reduce((a,b)=>a*b.length,1)
   q('.topicSummary').replaceChildren(...order.map(i=>{
     const name=dimensions[i]
     const el=node('div',name)
     const current=chosen(i)
     el.append(node('strong',current.length?current.length+' 项':core.includes(i)?'待选择':'智能匹配'))
     el.classList.toggle('needsChoice',core.includes(i)&&!current.length)
     return el
   }))
   const all=field('mode').value==='all'
   const counter=field('count'),unit=kind==='movie'?'movie':field('layout').value
   if(counter.dataset.unit!==unit||counter.disabled&&!all)counter.value=counts[unit]
   counter.dataset.unit=unit
   if(!all&&counter.valueAsNumber>=1&&counter.valueAsNumber<=30)counts[unit]=counter.valueAsNumber
   field('count').disabled=all
   for(const b of root.querySelectorAll('.topicQuantity button'))b.disabled=all
   if(all)field('count').value=total
   const needs=missing()
   q('.planBtn').disabled=!!needs.length||!product||!photoCount
   const n=Number(field('count').value)
   const distribution=n>total?'用完组合后重复搭配，变换开场':all?'每种组合各一条':'每条使用不同组合'
   q('.topicTip').textContent=!product?'请先选择产品':needs.length?'请选择'+needs.map(i=>dimensions[i]).join('、'):!Number.isInteger(n)||n<1||n>30?'每批支持 1–30 条任务':total+' 种组合 · '+n+' 条任务'+(isAdmin?' · 生成预计 '+cost(n)+' 积分':'')+'。'+(total===1&&n>1?'同一组合，变化开场或侧重点':distribution)
   const album=isAlbum(),size=+field('size').value
   q('.albumOptions').hidden=!album
   q('.topicQuantity').firstChild.nodeValue=album?'图集数量':'任务数量'
   counter.setAttribute('aria-label',album?'图集数量':'任务数量')
   if(album&&product&&!needs.length&&Number.isInteger(n)&&n>=1&&n<=30)
     q('.topicTip').textContent=total+' 种组合 · '+n+' 组图集 · 共 '+n*size+' 张'+(isAdmin?' · 预计 '+cost(n*size)+' 积分':'')
   q('.topicMovie').hidden=kind==='image'
   q('.topicImage').hidden=kind!=='image'
   q('.topicTip').classList.toggle('incomplete',!product||!!needs.length)
   const valid=Number.isInteger(n)&&n>=1&&n<=30
   const media=album?'图集':kind==='image'?'图文':'视频'
   const main=q('.planBtn'),free=q('.templateBtn')
   main.disabled=main.disabled||!valid
   main.textContent=hasAI?'AI 生成'+media+'描述词':'查看模板草稿'
   free.textContent=album?'免费查看模板草稿 / 导入已有结果':'免费查看模板草稿'
   free.hidden=!hasAI
   free.disabled=main.disabled
   q('.previewHint').textContent=(hasAI&&valid?'预计调用 AI 服务 '+(album?n:Math.ceil(n/3))+' 次，按量计费。':'')+'确认提交后才生成'+media

 }
 function render(){
   const tools=q('.topicTools'),grid=q('.topicGrid')
   for(const el of root.querySelectorAll('.topicTabs'))el.replaceChildren()
   tools.replaceChildren();grid.replaceChildren()
   const primary=core.includes(tab)
   if(primary)lastCore=tab
   else lastExpression=tab
   q('.strategyPanel').classList.toggle('expressing',!primary)
   q('.coreTabs').hidden=!primary
   q('.expressionTabs').hidden=primary
   q('.strategyCore').setAttribute('aria-pressed',String(primary))
   q('.strategyExpression').setAttribute('aria-pressed',String(!primary))
   q('.strategyCore small').textContent=missing().length?'必选 · '+(3-missing().length)+'/3':'已完成 3/3'
   const manual=expression.filter(i=>chosen(i).length).length
   q('.strategyExpression small').textContent=['智能匹配','部分自选','已自选'][manual]
   order.forEach(i=>{
     const tabs=q(core.includes(i)?'.coreTabs':'.expressionTabs')
     const b=btn(dimensions[i],()=>{tab=i;render()})
     b.dataset.dimension=i
     const count=chosen(i).length
     b.append(node('small',count||(core.includes(i)?'待选':'智能匹配'),count?'':core.includes(i)?'needed':'auto'))
     b.setAttribute('aria-pressed',String(tab===i))
     b.classList.toggle('active',tab===i);tabs.append(b)
   })
   tagBox.hidden=tagState.hidden=tab<3
   tools.hidden=grid.hidden=tab>=3
   renderTags()
   for(const el of q('.topicKinds').children)el.classList.toggle('active',el.value===kind)
   if(tab>=3){summary();return}
   const add=btn('＋ 新增',()=>edit())
   const rows=eligible(tab)
   tools.append(node('strong','选择'+dimensions[tab]),node('small',tab===0?'至少勾选一个选题方向':'留空由系统智能匹配'),btn('全选',()=>{selected[tab]=new Set(rows.map(x=>x.name));render()}),btn(tab===0?'清空':'恢复智能匹配',()=>{selected[tab].clear();render()}))
   tools.append(add)
   for(const item of rows){
     const box=node('div','','topicItem'),label=node('label'),input=node('input')
     input.type='checkbox';input.checked=selected[tab].has(item.name)
     input.onchange=()=>{if(input.checked)selected[tab].add(item.name);else selected[tab].delete(item.name);render()}
     label.append(input,item.name)
     if(item.desc)label.append(node('small',item.desc))
     const more=btn('编辑',()=>edit(item))
     box.append(label,more);grid.append(box)
   }
   summary()
 }
 function edit(item){
   const modal=node('dialog')
   modal.innerHTML='<h2></h2><small>仅修改你的选题库</small><label>名称<input maxlength="60"></label><label>提示词框架<textarea maxlength="300" placeholder="描述这个方向如何呈现产品、人群和场景"></textarea></label><label>适用类型<select><option value="both">图文和视频</option><option value="image">仅图文</option><option value="movie">仅视频</option></select></label><p role="alert"></p><div class="row"></div>'
   const [title,input,desc,scope,error,bar]=modal.querySelectorAll('h2,input,textarea,select,p,.row')
   title.textContent=(item?'编辑':'新增')+names[tab]
   input.value=item?.name||'';desc.value=item?.desc||'';scope.value=item?.kind||'both'
   async function save(remove){
     const name=input.value.trim(),next=catalog[tab].filter(x=>x!==item)
     if(!remove){
       if(!name||next.some(x=>x.name===name)){error.textContent='请输入不重复的名称';return}
       next.splice(item?catalog[tab].indexOf(item):next.length,0,{name,desc:desc.value.trim(),kind:scope.value})
     }
     const config=catalog.slice();config[tab]=next
     try{
       await call('templates',{config})
       catalog=config
       if(item&&selected[tab].delete(item.name)&&!remove)selected[tab].add(name)
       modal.close();render()
     }catch(e){error.textContent=e.message}
   }
   if(item)bar.append(btn('删除',()=>{if(confirm('删除此模板？'))save(true)}))
   const close=btn('取消',()=>modal.close());close.className='end'
   bar.append(close,btn('保存',()=>save(false)))
   document.body.append(modal);modal.onclose=()=>modal.remove();modal.showModal()
 }
 let photoCount=0
 async function select(){
   photoCount=0
   q('.refCount').textContent=''
   const p=product=products.find(x=>x.id===list.value)
   q('.photoNote').textContent=''
   q('.topicChooser').hidden=!!p
   q('.productBriefCard').hidden=!p
   q('.productBriefCard h2').textContent=p?.name||''
   q('.topicHero').hidden=!p?.thumb
   if(p?.thumb)q('.topicHero').src=p.thumb
   readTags(p)
   if(!p)return
   q('.photoNote').textContent='读取产品图中…'
   try{
     const {photo,count}=await api('studio/product-photo',{id:p.id,edited:p.edited,preview:true,coverOnly:true})
     if(product!==p)return
     q('.topicHero').src=photo
     photoCount=count

     summary()
     q('.photoNote').textContent=p.benefit
   }catch(e){if(product===p)q('.photoNote').textContent=e.message}
 }
 async function find(auto=true){
   const seq=++searchSeq
   try{
     const result=await api('studio/products',{search:search.value})
     if(seq!==searchSeq)return
     products=result.items
     list.replaceChildren(new Option(products.length?'选择产品'+(result.more?'（前 24 项，可搜索）':''):'未找到产品',''),...products.map(p=>new Option(p.name+(p.sku?' · '+p.sku:''),p.id)))
     if(auto&&products.length===1)list.selectedIndex=1
     await select()
   }catch(e){msg(e)}
 }
 q('.productBriefCard button').onclick=()=>{
   q('.topicChooser').hidden=false;search.focus();search.select()
   clearTimeout(timer);search.value='';find(false)
 }
 q('.strategyCore').onclick=()=>{tab=lastCore;render()}
 q('.strategyExpression').onclick=()=>{tab=lastExpression;render()}
 root.querySelectorAll('.topicQuantity button').forEach((b,i)=>b.onclick=()=>{
   const count=field('count')
   count.value=Math.max(1,Math.min(30,Math.trunc(+count.value)+(i?1:-1)))
   summary()
 })
 search.oninput=()=>{clearTimeout(timer);timer=setTimeout(()=>find(false),250)}
 list.onchange=()=>{clearTimeout(timer);searchSeq++;select()}
 for(const k of kinds){
   const b=btn(k==='image'?'图文':'视频',()=>{kind=k;render()})
   b.value=k;q('.topicKinds').append(b)
 }
 q('.topicConfig').oninput=summary
 field('mode').onchange=()=>{if(field('mode').value!=='all'&&!(+field('count').value>=1&&+field('count').value<=30))field('count').value=4;summary()}
 function shuffle(a){
   for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]]}
   return a
 }
 async function plan(useAI){
   const p=product,n=+field('count').value,mode=field('mode').value,variant=field('variant').value,duration=+field('duration').value
   const refs=Array.from({length:refLimit()},(_,i)=>i)
   if(!p)throw Error('请先选择产品')
   if(missing().length)throw Error('请补全核心策略')
   if(!Number.isInteger(n)||n<1||n>30)throw Error('每批 1–30 条，请缩小勾选范围或调整数量')
   if(kind==='movie'&&(!Number.isInteger(duration)||duration<4||duration>15))throw Error('请输入 4–15 秒的整数时长')
   if(!refs.length)throw Error('请先确认产品图片已加载')
   if(tags.length!==2)throw Error('请等人群和场景加载完成')
   const sets=groups(),total=sets.reduce((a,x)=>a*x.length,1)
   if(!total)throw Error('请为每个维度保留至少一个可用模板')
   const recent=await call('history',{product:p.id,kind})
   const history=new Set(mode==='smart'?recent.keys:[])
   const offset=recent.count??recent.keys.length
   if(p!==product)throw Error('产品已变化，请重新预览')
   // Sample distinct indices without materializing the full Cartesian product.
   const limit=Math.min(total,Math.max(3000,history.size+n)),indices=new Set()
   for(let i=total-limit;i<total;i++){
     const j=Math.floor(Math.random()*(i+1))
     indices.add(indices.has(j)?i:j)
   }
   const autoFormats=shuffle(eligible(1)),autoStyles=shuffle(eligible(2))
   if(!autoFormats.length||!autoStyles.length)throw Error('请先添加可用的展示形式和视觉风格')
   const combos=Array.from(indices,(index,position)=>{
     const [scene,people,style,format,a]=sets.slice().reverse().map(group=>{
       const item=group[index%group.length];index=Math.floor(index/group.length);return item
     })
     const b=format||autoFormats[position%autoFormats.length]
     const compatible=autoStyles.filter(x=>!(/真人|口播|采访/.test(b.name)&&/白底|静物/.test(x.name)))
     const styles=compatible.length?compatible:autoStyles
     const c=style||styles[position%styles.length]
     const key=JSON.stringify([a.name,b.name,c.name,people,scene])
     return {a,b,c,people,scene,key}
   })
   if(mode!=='all')shuffle(combos)
   const used=new Map(),rows=[],pool=[]
   const hooks=['以具体问题开场','先展示结果再揭示过程','用产品细节特写开场','以用户的日常动作开场','先呈现使用前的困扰','从手触产品的瞬间切入','围绕一个购买疑问展开','从使用步骤切入']
   const angles=[
     '认知反转：原以为只能这样用，哪个真实细节能推翻这个想法？',
     '消费反思：在一次熟悉的购买选择前停下来，展示另一种实际做法',
     '习惯改变：抓住日常固定动作，展示这次为什么做出了不同选择',
     '意外发现：从一次偶然注意到的产品细节引出新的理解',
     '家人质疑：用一次实际操作回应家人提出的具体疑问',
     '准备失误：拍下临时状况，展示如何利用已有物品调整计划',
     '选择标准：把最初在意的外观和真正使用时在意的细节放在一起',
     '第一次上手：以新手最犹豫的一步为核心，展示亲手尝试',
     '生活取舍：从有限的空间或时间中展示一个具体选择',
     '使用之后：从使用完成的现场倒推之前的决定'
   ]
   const story=i=>angles[i%angles.length]+'。'+['聚焦自己的判断','聚焦身边人的不同看法','聚焦一次临时改变计划的经历'][Math.floor(i/angles.length)%3]
   const layouts=[
     '从使用者视线向下俯拍，手部动作从画面对角线切入，产品占据画面中部偏右，左上留白放短问句',
     '平视近景，产品占据左侧近处，使用结果紧邻产品且不遮挡，右侧留出呼吸空间，标题贴近结果',
     '侧向近拍，同时看清产品完整轮廓和手部接触的结构，背景轻微虚化，仅在边缘做一句短注释',
     '贴近操作位置拍摄，镜头与产品主体齐平，一只手从画面边缘伸入演示关键动作，周围只保留少量场景线索，文案置于下方',
     '低角度近拍，产品在画面左侧，右侧捕捉正在发生的动作，利用明暗反差引导视线',
     '斜上方近拍，清晰展示产品正面和操作位置，辅料仅在边缘点缀',
     '近距离展示解决困扰的关键动作，产品靠近镜头偏右，前方无遮挡，窄幅侧边文案',
     '从正侧方近拍使用后的瞬间，产品在近处清晰对焦，手与使用结果紧邻主体，标题顺着视线排列'
   ]
   const lights=['清晨冷调窗光，浅灰蓝环境色','午后高反差侧光，暖色点缀','柔和漫射光，低饱和绿色背景','傍晚暖灯与冷色环境对比','明亮自然光，清爽中性色','柔和侧光，产品正面清晰明亮','阴天柔光，低对比生活质感']
   const design=index=>hooks[(index+Math.floor(index/layouts.length))%hooks.length]+'。'+layouts[index%layouts.length]+'。'+lights[index%lights.length]
   for(let i=0;i<n;i++){
     if(!pool.length)for(const combo of combos)pool.push(combo)
     let idx=0
     if(mode==='smart'){
       let best=Infinity
       pool.forEach(({a,b,c,people,scene,key},j)=>{
         const score=(history.has(key)?1000:0)+(used.get(a)||0)*5+(used.get(b)||0)*3+(used.get(c)||0)*2+(used.get('p:'+people)||0)*6+(used.get('s:'+scene)||0)*4+(/真人|口播|采访/.test(b.name)&&/白底|静物/.test(c.name)?15:0)+(/对比/.test(a.name)&&/对比/.test(b.name)?-2:0)
         if(score<best){best=score;idx=j}
       })
     }
     const {a,b,c,people,scene,key}=pool.splice(idx,1)[0]
     for(const x of [a,b,c,'p:'+people,'s:'+scene])used.set(x,(used.get(x)||0)+1)
     const brief=x=>x.name+(x.desc?'，'+x.desc:'')
     const index=offset+i
     const direction=design(index)
     const prompt=[kind==='image'?'制作一张 9:16 竖版带货图文，突出一个视觉焦点，标题简洁。':'制作 '+duration+' 秒 9:16 竖版带货短视频，动作连贯，结尾展示产品使用效果。',
       '产品：'+p.name+(p.benefit?'。核心卖点：'+p.benefit:''),
       '目标人群：'+(people||'根据产品选择一个具体的目标群体')+'。场景：'+(scene||'选择一个真实使用场景'),
       '市场：'+field('market').value+'。画面文案和语音使用'+field('lang').value,
       '选题：'+brief(a),'呈现：'+brief(b),'风格：'+brief(c),
       '产品近景优先：只展示一件主体，产品在近处清晰对焦，长边约占画面对应边的 50%–70%，轮廓完整、正面明亮。场景仅作背景，手和文字避开关键结构。'+(kind==='movie'?'多张参考图是同一件产品的不同角度。首帧即看清产品，保持同一件产品连续出镜。':''),
       '创意任务：'+story(index),
       '优先真实生活记录，让产品自然出现。未指定时避免电商海报、居中陈列与详情页。反常识选题须展示误解与事实的反差，摄影建议以用户指定视角和风格为准。',
       (kind==='image'?'画面设计：':'开场镜头设计：')+direction,
       '参考图仅用于识别产品本体，保持真实外形、比例、颜色、结构与标识。重新搭建环境，禁止沿用参考图底图、道具摆放、构图、广告文字、边框和拼贴版式。不虚构功能、数据或证言。'].join('\n')
     rows.push({topic:a.name,format:b.name,style:c.name,people,scene,prompt,key})
   }
   if(isAlbum())return reviewAlbums({product:p.id,edited:p.edited,kind,refs,batch:crypto.randomUUID()},rows,p.name,useAI)
   review({product:p.id,edited:p.edited,kind,refs,variant,duration,batch:crypto.randomUUID(),rows},p.name,useAI,i=>design(offset+i),i=>story(offset+i))
 }
 function reviewAlbums(data,rows,name,useAI){
   const size=+field('size').value
   const groups=rows.map((row,i)=>{
     const match=['反常识|反转','痛点|困扰','人群','对比','生活|种草','测评','卖点','教程|攻略'].findIndex(x=>new RegExp(x).test(row.topic))
     const structure=field('structure').value||Object.keys(structures)[match<0?i%8:match]
     const [a,b,c,d]=structures[structure]
     const roles=({2:[a,d],3:[a,c,d],4:[a,b,c,d],5:[a,b,c,'细节特写',d]})[size]
     const shots=['侧前方近景','手部交互特写','俯拍操作细节','侧面近拍使用结果','正面近拍成品和产品']
     return {row,structure,roles,selected:!useAI,ready:false,error:'',theme:row.topic,title:'',caption:'',tags:'',
       prompts:roles.map((v,j)=>row.prompt.split('\n画面设计：')[0]+'\n本图只表现「'+v+'」，'+shots[j]+'。保持全组人物、服装、背景、光线一致，仅参考产品外观，不照搬底图。')}
   })
   const modal=node('dialog','','topicReview albumReview'),heading=node('div','','row'),list=node('div','','draftList')
   const cancel=btn('返回调整',()=>modal.close()),footer=node('div','','draftFooter'),total=node('strong'),status=node('small'),error=node('p')
   const submit=node('button','','primary')
   cancel.className='end'
   heading.append(node('h2',name+' · 图集描述词预览'),cancel)
   footer.append(total,submit)
   modal.append(heading,status,list,error,footer)
   document.body.append(modal)
   let busy=false
   modal.oncancel=e=>{if(busy)e.preventDefault()}
   modal.onclose=()=>modal.remove()
   const selected=()=>groups.filter(g=>g.selected)
   status.setAttribute('role','status')
   function strategy(g){
     const {people,topic,scene,format,style}=g.row
     const line=node('div','','albumStrategy')
     for(const [label,value] of [['目标人群',people],['选题方向',topic],['使用场景',scene],['展示形式',format],['视觉风格',style]]){
       const item=node('span')
       item.append(node('small',label),node('strong',value))
       line.append(item)
     }
     return line
   }
   function importer(g){
     const details=node('details','','albumImport'),input=node('textarea'),note=node('p')
     input.placeholder='粘贴本组完整的 JSON 结果，包含 '+size+' 条描述词。导入不会调用 AI。'
     input.maxLength=30000
     const apply=btn('导入并预览',async()=>{
       if(busy||!input.value.trim())return
       busy=true;update()
       try{
         const out=await call('prompts',{kind:'image',album:{roles:g.roles},importText:input.value})
         Object.assign(g,out,{ready:true,selected:true,error:''})
         busy=false;draw()
         status.textContent='已导入描述词，请核对产品和提示词。确认后才会生成图片。'
       }catch(e){note.textContent=e.message;busy=false;update()}
     })
     details.append(node('summary','导入已有结果'),input,apply,note)
     return details
   }
   function update(){
     const n=selected().length
     total.textContent='已选 '+n+' 组 · '+n*size+' 张'+(isAdmin?' · 预计 '+n*size+' 积分':'')
     submit.textContent='确认提交生成图集'
     submit.disabled=busy||!n
     cancel.disabled=list.inert=busy
   }
   function input(g,key,label,max,multi=false){
     const wrap=node('label',label),el=node(multi?'textarea':'input')
     el.maxLength=max;el.value=g[key];el.oninput=()=>g[key]=el.value
     wrap.append(el);return wrap
   }
   function draw(){
     list.replaceChildren()
     modal.classList.remove('planning')
     footer.hidden=!groups.some(g=>g.ready||!useAI)
     groups.forEach((g,i)=>{
       const block=node('div','','albumDraft'),head=node('div','','row'),pick=node('input')
       pick.type='checkbox';pick.checked=g.selected;pick.disabled=useAI&&!g.ready
       pick.onchange=()=>{g.selected=pick.checked;update()}
       if(!pick.disabled)head.append(pick)
       head.append(node('strong','图集 '+(i+1)+(g.ready?' · '+g.theme:'')+' · '+size+' 张'))
       if(hasAI){
         const redo=btn(g.ready?'重新策划本组':g.error?'重试本组':'生成本组描述词',()=>generate([g]))
         redo.className='end';head.append(redo)
       }
       block.append(head)
       block.append(strategy(g))
       if(g.error)block.append(node('p',g.error))
       if(g.error||!g.ready)block.append(importer(g))
       if(g.ready||!useAI){
         if(g.visual)block.append(node('div',g.visual,'draftAngle'))
         const grid=node('div','','albumGrid')
         grid.style.gridTemplateColumns='repeat('+size+',minmax(0,1fr))'
         g.roles.forEach((role,j)=>{
           const cell=input(g.prompts,j,(j+1)+' · '+role,3000,true)
           if(hasAI)cell.append(btn('重写这一张',()=>generate([g],j)))
           grid.append(cell)
         })
         block.append(grid,input(g,'title','发布标题',90),input(g,'caption','发布文案',3000,true),input(g,'tags','话题标签',500))
       }
       list.append(block)
     })
     update()
   }
   async function generate(targets,index){
     if(busy)return
     busy=true;error.textContent='';update()
     let done=0
     for(const g of targets){
       modal.classList.add('planning')
       footer.hidden=true
       list.replaceChildren(strategy(g),node('small','无需再次点击。描述词生成后可预览和编辑，确认提交后才会生成图片。'))
       status.textContent='正在生成第 '+(groups.indexOf(g)+1)+' 组的'+(index==null?size+' 条描述词':'第 '+(index+1)+' 条描述词')+'…'+(targets.length>1?'（'+(targets.indexOf(g)+1)+' / '+targets.length+' 组）':'')
       try{
         const avoid=groups.filter(x=>x.ready).map(x=>x.theme)
         const brief=g.row.prompt+(index==null?'':'\n保持主题和视觉设定，改写第'+(index+1)+'张。'+g.theme+' '+(g.visual||'')+' 原稿：'+g.prompts[index].slice(0,500))
         const out=await call('prompts',{...data,album:{structure:g.structure,roles:g.roles},prompts:[g.row.prompt],briefs:[brief.slice(0,3000)],avoid:index==null?avoid:[]})
         if(index==null)Object.assign(g,out,{ready:true,selected:true})
         else g.prompts[index]=out.prompts[index]
         g.error='';done++
       }catch(e){g.error=e.message+(g.ready?'。已保留原稿。':'')}
     }
     busy=false;draw()
     status.textContent=done===targets.length?'描述词已生成，可编辑。确认提交后才会生成图片。':done?'部分描述词生成失败，已保留其他组。':'未获取到新的描述词，尚未提交生图。'
   }
   submit.onclick=async()=>{
     if(busy||!selected().length)return
     const rows=selected().map(({row,theme,roles,title,caption,tags,prompts})=>({...row,album:{theme,roles,title,caption,tags,prompts}}))
     if(rows.some(r=>r.album.prompts.some(v=>!v.trim()||v.length>3000))){error.textContent='请检查每张描述词，不能为空或超过 3000 字';return}
     const payload={...data,rows:rows.map(({prompt,...row})=>row)}
     if(new Blob([JSON.stringify(payload)]).size>=480000){error.textContent='本批文字过多，请减少勾选组数';return}
     busy=true;update();submit.textContent='正在提交…'
     try{
       await call('add',payload)
       modal.close();page=1;queueFilter='total';location.hash='queue'
     }catch(e){error.textContent=e.message;busy=false;update()}
   }
   status.textContent='模板草稿 · 可逐张编辑，确认后才开始生图'
   if(useAI)generate(groups)
   else draw()
   modal.showModal()
 }
 function review(data,name,useAI,design,story){
   const briefs=new Map(data.rows.map(r=>[r,r.prompt.split('\n创意任务：')[0]]))
   const ideas=new Map(),past=[]
   const theme=new Map(data.rows.map((r,i)=>[r,story(i)]))
   const renderIdea=row=>{
     const target=editors.get(row).previousElementSibling,idea=ideas.get(row)
     target.replaceChildren()
     if(!idea){target.textContent='创意方向 · '+theme.get(row);return}
     for(const [label,key] of [['核心观点','point'],['心理触发','trigger'],['故事','story'],['视觉钩子','hook']]){
       const line=node('span')
       line.append(node('strong',label),document.createTextNode(idea[key]))
       target.append(line)
     }
   }
   const designs=new Map(data.rows.map((r,i)=>[r,design(i)]))
   let nextDesign=data.rows.length
   const modal=node('dialog','','topicReview')
   const heading=node('div','','row'),cancel=btn('返回调整',()=>modal.close()),submit=node('button','','primary'),error=node('p')
   cancel.className='end';heading.append(node('h2',name+' · '+(kind==='image'?'图文':'视频')+'描述词预览'),cancel)
   const media=data.kind==='image'?'图文':'视频'
   const list=node('div','','draftList'),footer=node('div','','draftFooter'),selection=node('strong')
   const keys=new Set(data.rows.map(r=>r.key))
   modal.append(heading,node('small',keys.size+' 种组合 · '+data.rows.length+' 条草稿 · 每条参考 '+data.refs.length+' 张产品图。可直接修改描述词，取消勾选的草稿不会提交。'))
   const editors=new Map(),before=new Map(),ai=node('div','','row scriptAiBar'),status=node('small')
   const optimize=node('button','更换创意并重新生成'),undo=node('button','恢复上次内容')
   undo.hidden=true
   ai.append(optimize,undo,status)
   if(hasAI)modal.append(ai)
   else if(isAdmin)modal.append(node('p','描述词生成未启用，请配置服务密钥。'))
   const updateEstimate=()=>{
     optimize.disabled=!chosen.size
     status.textContent=chosen.size?'保留选题，更换观点和故事。主图和草稿将发送至 AI 服务，预计调用 '+Math.ceil(chosen.size/3)+' 次，另计费。':'请选择任务'
   }
   const write=(row,{prompt,direction,idea,angle})=>{
     row.prompt=prompt;designs.set(row,direction);ideas.set(row,idea);theme.set(row,angle)
     editors.get(row).value=prompt;renderIdea(row)
   }
   undo.onclick=()=>{
     if(!confirm('恢复到上次 AI 生成前的内容？'))return
     for(const [row,previous] of before)write(row,previous)
     before.clear();undo.hidden=true;updateEstimate()
   }
   modal.oncancel=e=>{if(cancel.disabled)e.preventDefault()}
   const generate=async initial=>{
     const rows=data.rows.filter(r=>chosen.has(r))
     if(rows.some(r=>!r.prompt.trim()||r.prompt.length>3000)){error.textContent='请检查提示词内容及长度';return}
     const inputs=modal.querySelectorAll('textarea,input')
     for(const el of inputs)el.disabled=true
     optimize.disabled=undo.disabled=cancel.disabled=submit.disabled=true
     before.clear();error.textContent=''
     if(initial)list.hidden=true
     submit.textContent='正在生成描述词…'
     let credits=0,known=true,done=0
     try{
       if(!initial&&nextDesign%10===0)nextDesign+=3
       for(let i=0;i<rows.length;i+=3){
         const part=rows.slice(i,i+3)
         status.textContent='正在生成描述词 · '+done+' / '+rows.length
         const indices=part.map(r=>initial?data.rows.indexOf(r):nextDesign++)
         const directions=indices.map(design)
         const angles=indices.map(story)
         const specs=part.map((r,j)=>briefs.get(r)+'\n本次创意任务：'+angles[j])
         const avoid=[...new Set([...past,...ideas.values()].filter(Boolean).flatMap(v=>[v.point,v.story]))].slice(-90)
         const out=await call('prompts',{briefs:specs,avoid,directions,kind:data.kind,product:data.product,edited:data.edited,refs:[0],prompts:part.map(r=>r.prompt)})
         if(out.credits==null)known=false
         else credits+=out.credits
         part.forEach((r,j)=>{
           before.set(r,{prompt:r.prompt,direction:designs.get(r),idea:ideas.get(r),angle:theme.get(r)})
           past.push(out.ideas[j])
           write(r,{prompt:out.prompts[j],direction:directions[j],idea:out.ideas[j],angle:angles[j]})
           done++
         })
       }
     }catch(e){
       if(initial){
         for(const r of rows.slice(done)){
           chosen.delete(r)
           const line=editors.get(r).closest('.row')
           line.querySelector('input').checked=false
           line.querySelector('.draftAngle').prepend('仅模板，未生成 · ')
         }
       }
       error.textContent=e.message+(initial?'。未生成的模板已取消勾选。':'。未完成的条目保留原文。')
     }
     finally{
       list.hidden=false
       for(const el of inputs)el.disabled=false
       cancel.disabled=undo.disabled=false;undo.hidden=!done;update()
       status.textContent='已生成描述词 '+done+' / '+rows.length+' 条'+(done&&known?' · 描述词消耗 '+Number(credits.toFixed(3))+' 积分':'')+' · 再次生成描述词会重新计费'
       if(done)editors.get(rows[0]).closest('details').open=true
     }
   }
   optimize.onclick=()=>generate(false)
   const chosen=new Set(data.rows)
   const update=()=>{
     updateEstimate()
     submit.disabled=!chosen.size
     selection.textContent='已选 '+chosen.size+' / '+data.rows.length+' 条'+(isAdmin?' · 预计 '+cost(chosen.size)+' 积分'+(kind==='image'?'（每条 1 张）':''):'')
     submit.textContent='确认提交生成'+media+' · '+chosen.size+' 条'
   }
   data.rows.forEach((r,i)=>{
     const line=node('div','','row'),box=node('input'),details=node('details'),text=node('textarea')
     box.type='checkbox';box.checked=true;box.onchange=()=>{if(box.checked)chosen.add(r);else chosen.delete(r);update()}
     editors.set(r,text)
     details.open=true
     box.setAttribute('aria-label','选择第 '+(i+1)+' 条任务')
     text.setAttribute('aria-label','第 '+(i+1)+' 条描述词')
     text.value=r.prompt;text.maxLength=3000;text.oninput=()=>r.prompt=text.value
     details.append(node('summary',[i+1,r.people,r.topic,r.scene,r.format,r.style].filter(Boolean).join('  ·  ')),text)
     text.before(node('div','','draftAngle'))
     renderIdea(r)
     line.append(box,details);list.append(line)
   })
   submit.onclick=async()=>{
     const rows=data.rows.filter(r=>chosen.has(r))
     if(!rows.length||rows.some(r=>!r.prompt.trim()||r.prompt.length>3000)){error.textContent='请填写勾选的描述词，每条最多 3000 字';return}
     list.inert=true
     error.textContent=''
     optimize.disabled=undo.disabled=submit.disabled=cancel.disabled=true
     try{
       await call('add',{...data,rows:rows.map(r=>({...r,idea:ideas.get(r)?.point||theme.get(r)}))})
       modal.close();page=1;queueFilter='total';location.hash='queue'
     }catch(e){list.inert=false;error.textContent=e.message;cancel.disabled=undo.disabled=false;update()}
   }
   error.setAttribute('role','alert');footer.append(selection,submit);update();modal.append(list,error,footer);document.body.append(modal);modal.onclose=()=>modal.remove();modal.showModal()
   if(useAI)generate(true)
 }
 q('.planBtn').onclick=q('.templateBtn').onclick=async e=>{
   const b=e.currentTarget;b.disabled=true;warn.textContent=''
   q('.topicConfig').inert=true
   try{await plan(hasAI&&b===q('.planBtn'))}catch(e){msg(e)}finally{b.disabled=false;q('.topicConfig').inert=false;summary()}
 }
 const states={queued:'排队中',paused:'已暂停',preparing:'准备素材',sending:'提交中',processing:'生成中',checking:'同步中',completed:'已完成',failed:'失败',cancelled:'已取消',uncertain:'待核对'}
 const filters={total:'全部批次',active:'进行中',attention:'需处理',finished:'已结束'}
 let queueFilter='total',revision=0,changing=false
 const folded=new Set()
 queue.innerHTML='<div class="qToolbar"><div class="qTabs"></div><small>后台自动执行</small><button class="qRefresh"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M20 10a8 8 0 1 0 0 5M20 4v6h-6"/></svg>刷新</button></div><p role="alert"></p><div class="queueItems"></div><div class="row prodPages"></div>'
 const notice=queue.querySelector('p'),entries=queue.querySelector('.queueItems'),refresh=queue.querySelector('.qRefresh')
 const tabs=Object.entries(filters).map(([key,label])=>{
   const button=btn(label,()=>{queueFilter=key;page=1;load()})
   button.append(node('span','0'))
   queue.querySelector('.qTabs').append(button)
   return {key,button}
 })
 const dateFormat=new Intl.DateTimeFormat('zh-CN',{month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'})
 const queueTags=r=>[r.people,r.topic,r.scene,r.format,r.style].filter(Boolean).join(' · ')
 function titleFor(r){
   if(r.album)return '图集 '+r.album.group+' · '+(r.album.index+1)+'/'+r.album.size+' '+r.album.role+' · '+r.album.theme
   const text=r.prompt.trim()
   return r.idea||text.match(/创意任务：([^\n]+)/)?.[1]||text.match(/[“"]([^”"\n]{4,90})[”"]/)?.[1]||
     text.split('\n').find(v=>/开场|切入|购买疑问/.test(v))||text.split('\n')[0]
 }
 const control=(label,action,target)=>btn(label,async e=>{
   if(changing)return
   if((action==='cancel'||action==='retry')&&!confirm(action==='cancel'?'确认取消尚未提交的任务？':'重新生成可能消耗积分，确认重试？'))return
   const button=e.currentTarget
   changing=true;button.disabled=true
   try{await call('action',{action,...target});notice.textContent=''}
   catch(e){notice.textContent=e.message}
   finally{button.disabled=false;changing=false}
   await load()
 })
 function batchCard(part,cover,open){
   const {plan,kind,batch,created}=part[0],total=part.length
   const card=node('section','','qCard'),head=node('div','','queueHead'),body=node('div','','qBody')
   const toggle=btn('',()=>{if(folded.has(batch))folded.delete(batch);else folded.add(batch);sync()})
   toggle.className='qFold'
   const sync=()=>{
     body.hidden=folded.has(batch)
     toggle.setAttribute('aria-expanded',String(!body.hidden))
     toggle.setAttribute('aria-label',body.hidden?'展开批次':'收起批次')
   }
   sync()
   const thumb=node(cover?'img':'div',cover?'':plan.name.slice(0,1),'qThumb')
   if(cover){thumb.src=cover;thumb.alt=''}
   const identity=node('div','','qIdentity'),name=node('div')
   name.append(node('b',plan.name),node('span',kind==='image'?'图文':'视频','qKind '+kind))
   identity.append(name,node('small',dateFormat.format(created)+' 提交 · 共 '+total+' 条'))
   const progress=node('div','','qProgress'),track=node('div','','qTrack')
   const done=part.filter(t=>t.state==='completed').length
   const issues=part.filter(t=>['failed','uncertain'].includes(t.state)).length
   const progressLabel=node('div','已完成 '+done+' / '+total)
   if(issues)progressLabel.append(node('span',issues+' 条需处理'))
   for(const t of part){
     const segment=node('div','','qs-'+t.state)
     segment.title=states[t.state]
     track.append(segment)
   }
   progress.append(progressLabel,track)
   head.append(thumb,identity,progress)
   const actions=node('div','','qActions')
   if(part.some(t=>t.state==='queued'))actions.append(control('暂停本批','pause',{batch}),control('取消排队','cancel',{batch}))
   if(part.some(t=>t.state==='paused'))actions.append(control('继续本批','resume',{batch}))
   if(can('results')){
     const link=btn('查看本批结果',()=>window.dispatchEvent(new CustomEvent('batch-results',{detail:batch})))
     link.className='qView';actions.append(link)
   }
   head.prepend(toggle);head.append(actions)
   const common=part.every(t=>queueTags(t.plan)===queueTags(plan))
   if(common&&queueTags(plan))body.append(node('div',queueTags(plan),'qBrief'))
   part.forEach(({id,plan:r,state,error,hasJob},i)=>{
     const row=node('div','','queueItem'),detail=node('details'),summary=node('summary')
     detail.dataset.task=id;detail.open=open.has(id)
     const label=node('div',titleFor(r),'qTitle')
     summary.append(label)
     if(!common)summary.append(node('small',queueTags(r)))
     detail.append(summary,node('p',r.prompt))
     const message=kind==='image'&&state==='queued'?'等待授权画布接单':state==='uncertain'?'平台可能已接收，请先核对生成记录，避免重复扣费':state==='failed'&&hasJob===0&&error==='后台处理异常，请核对配置'?'提交前准备失败，未发送生成请求':error
     const content=node('div','','qContent')
     content.append(detail)
     if(message)content.append(node('div',message,'qError'))
     const status=node('strong',states[state]||state,'qState qs-'+state)
     row.append(node('span',String(i+1).padStart(2,'0'),'qNumber'),content,status)
     if(state==='queued'||state==='paused')row.append(control('取消','cancel',{id}))
     if(state==='failed')row.append(control('重试','retry',{id}))
     body.append(row)
   })
   card.append(head,body)
   return card
 }
 async function load(manual=false){
   const seq=++revision
   if(manual)notice.textContent=''
   refresh.disabled=true
   try{
     const data=await call('list',{page,filter:queueFilter})
     if(seq!==revision)return
     page=data.page
     for(const {key,button} of tabs){
       button.setAttribute('aria-pressed',String(queueFilter===key))
       button.lastChild.textContent=data.counts[key]
     }
     const open=new Set([...entries.querySelectorAll('details[open]')].map(d=>d.dataset.task))
     const batches=new Map(),covers=new Map(data.covers.map(c=>[c.id,c.thumb]))
     for(const row of data.rows){
       if(!batches.has(row.batch))batches.set(row.batch,[])
       batches.get(row.batch).push(row)
     }
     entries.replaceChildren(...Array.from(batches.values(),part=>batchCard(part,covers.get(part[0].product),open)))
     if(!data.rows.length){
       const empty=node('section','','qEmpty')
       empty.append(node('h2',queueFilter==='total'?'还没有批量任务':'暂无符合条件的批次'))
       const link=node('a','前往选题库 →');link.href='#topics';empty.append(link);entries.append(empty)
     }
     const prev=btn('上一页',()=>{page--;load()}),next=btn('下一页',()=>{page++;load()})
     prev.disabled=page===1;next.disabled=!data.more
     const pager=queue.querySelector('.prodPages')
     pager.hidden=data.pages<=1
     pager.replaceChildren(prev,node('small',page+' / '+data.pages),next)
   }catch(e){if(seq===revision)notice.textContent=e.message}
   finally{if(seq===revision)refresh.disabled=false}
 }
 refresh.onclick=()=>load(true)
 async function show(){
   if(location.hash==='#queue')load()
   if(location.hash!=='#topics')return
   if(!ready){
     try{
       const {config}=await call('templates')
       if(config)catalog=config
       ready=true
     }catch(e){msg(e);return}
   }
   render();if(!product)await find()
 }
 setInterval(()=>{if(!queue.hidden&&!document.hidden&&!changing&&!refresh.disabled&&!entries.querySelector('details[open]'))load()},15000)
 window.addEventListener('hashchange',show);show()
})()
