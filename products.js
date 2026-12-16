function productBriefText(p){
 return p.profile||[p.benefit,p.description].filter(Boolean).join('。').slice(0,400)
}
function productOfferFields(offer){
 const node=(tag,text='')=>{const el=document.createElement(tag);el.textContent=text;return el}
 const fields=node('div');fields.className='offerFields'
 for(const [key,label,type] of [['currency','货币代码','text'],['original','商品原价','number'],['price','活动价格','number'],['discount','折扣幅度（减 %）','number'],['until','截止日期','date'],['shipping','确认包邮','checkbox']]){
   const wrap=node('label',label),el=node('input')
   el.type=type;el.name=key
   if(type==='number'){el.min='0.01';el.step='0.01';el.placeholder='选填'}
   if(key==='currency')el.maxLength=3
   if(type==='checkbox')el.checked=offer[key]
   else el.value=offer[key]||(key==='currency'?'USD':'')
   el.oninput=()=>{offer[key]=type==='checkbox'?el.checked:key==='currency'?el.value.toUpperCase():el.value}
   wrap.append(el);fields.append(wrap)
 }
 return fields
}
function offerExpired(o){
 return !!o?.until&&new Date(o.until+'T23:59:59')<new Date()
}
const productLibrary=(()=>{
 const root=$('products')
 if(!can('products'))return
 const make=(tag,text,cls='')=>{const e=document.createElement(tag);e.className=cls;e.textContent=text;return e}
 const button=(name,fn)=>{const b=make('button',name);b.type='button';b.onclick=fn;return b}
 const call=(op,d)=>api('studio/product'+op,d)
 function thumbnail(p){
   const e=make(p.thumb?'img':'div',p.thumb?'':p.name.slice(0,1),'prodThumb')
   if(p.thumb){e.src=p.thumb;e.alt=p.name}
   return e
 }
 function createList(host,selected,limit=4,onPick){
   host.innerHTML='<div class="row prodHead"><input type="search" aria-label="搜索产品" placeholder="搜索产品名称、商品 ID、卖点、人群或场景"></div><div class="prodList"></div><div class="row prodPages"><button>上一页</button><small></small><button>下一页</button></div>'
   const search=host.querySelector('input'),list=host.querySelector('.prodList'),pages=host.querySelector('.prodPages')
   const [prev,number,next]=pages.children
   let page=1,seq=0,timer
   async function load(n=page){
     const current=++seq
     list.textContent='正在加载产品…';pages.hidden=true
     try{
       const data=await call('s',{page:n,search:search.value})
       if(current!==seq)return
       if(!data.items.length&&n>1)return load(n-1)
       list.textContent=data.items.length?'':search.value?'未找到匹配的产品':'产品库为空，点击「新增产品」开始。'
       page=n;pages.hidden=n===1&&!data.more;prev.disabled=n===1;next.disabled=!data.more;number.textContent='第 '+page+' 页'
       for(const p of data.items){
         if(onPick){
           const line=button('',()=>onPick(p)),info=make('div','','prodInfo')
           line.className='prodLine'
           info.append(make('strong',p.name),make('small',p.sku?'商品 ID '+p.sku:'未设置商品 ID，选择后需手动填写'))
           line.append(thumbnail(p),info)
           list.append(line)
           continue
         }
         const line=make(selected?'label':'div','','prodLine')
         if(selected){
           const input=make('input','');input.type='checkbox';input.checked=selected.has(p.id)
           input.onchange=()=>{
             if(input.checked&&selected.size>=limit){input.checked=false;return alert('一次最多选择 '+limit+' 个产品')}
             if(input.checked)selected.set(p.id,p);else selected.delete(p.id)
             count.textContent='已选 '+selected.size+' / '+limit
           }
           line.append(input)
         }
         const info=make('div','','prodInfo')
         info.append(make('strong',p.name),make('small',p.sku?'商品 ID '+p.sku:''),make('div',p.benefit),make('small',[p.audience,p.scene].filter(Boolean).join(' · ')))
         line.append(thumbnail(p),info)
         if(!selected){
           if(can('image'))line.append(button('生成图文',()=>start('image',p)))
           if(can('movie'))line.append(button('生成视频',()=>start('movie',p)))
           if(can('topics'))line.append(button('批量创作',()=>window.dispatchEvent(new CustomEvent('batch-product',{detail:p}))))
           line.append(button('编辑',()=>edit(p)))
         }
         list.append(line)
       }
     }catch(e){if(current===seq)list.textContent=e.message}
   }
   search.oninput=()=>{clearTimeout(timer);timer=setTimeout(()=>load(1),180)}
   prev.onclick=()=>load(page-1);next.onclick=()=>load(page+1)
   host.querySelector('.prodHead').append(button('＋ 新增产品',()=> {
     if(selected)popup.close()
     location.hash='products/new'
   }))
   return load
 }
 if(can('publish')){
   const host=$('publishProducts'),toggle=$('choosePublishProduct'),field=$('productId'),hint=$('publishProductHint')
   function close(){
     host.hidden=true
     toggle.setAttribute('aria-expanded','false')
     toggle.textContent='选择商品'
   }
   const load=createList(host,null,1,p=>{
     field.value=p.sku||''
     hint.textContent=p.sku?'已选择 '+p.name:p.name+' 未设置商品 ID，已清空原值。请手动填写或在产品库补充。'
     close()
     field.focus()
   })
   const search=host.querySelector('input')
   search.onkeydown=e=>{
     if(e.isComposing)return
     if(e.key==='Enter')e.preventDefault()
     if(e.key==='Escape'){e.preventDefault();close();toggle.focus()}
   }
   toggle.onclick=()=>{
     if(!host.hidden)return close()
     host.hidden=false
     toggle.setAttribute('aria-expanded','true')
     toggle.textContent='收起'
     search.value=''
     load(1)
     search.focus()
   }
   field.addEventListener('input',()=>{hint.textContent='';close()})
   window.addEventListener('hashchange',close)
 }
 const section=make('section','')
 const createPage=make('section','','productCreate')
 root.append(section,createPage)
 const refresh=createList(section)
 const popup=make('dialog','','productDialog'),editDialog=make('dialog','','productDialog')
 document.body.append(popup,editDialog)
 popup.innerHTML='<div class="row"><h2>选择产品</h2><small></small><button class="end">取消</button></div><div class="prodPick"></div><button class="primary">确认选择</button>'
 const count=popup.querySelector('small')
 popup.querySelector('.end').onclick=()=>popup.close()
 let refreshPick
 function choose(items,done,limit){
   const chosen=new Map(items.map(p=>[p.id,p]))
   count.textContent='已选 '+chosen.size+' / '+limit
   refreshPick=createList(popup.querySelector('.prodPick'),chosen,limit)
   popup.querySelector('.primary').onclick=()=>{popup.close();done([...chosen.values()])}
   popup.showModal();popup.querySelector('input').focus();refreshPick()
 }
 async function resize(file){
   if(file.size>10485760||!['image/jpeg','image/png','image/webp'].includes(file.type))throw Error('请选择 10 MB 以内的 JPG、PNG 或 WebP 图片')
   const bitmap=await createImageBitmap(file)
   function jpeg(size,quality){
     const canvas=document.createElement('canvas'),scale=Math.min(1,size/Math.max(bitmap.width,bitmap.height))
     canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale))
     const ctx=canvas.getContext('2d')
     ctx.fillStyle='white';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(bitmap,0,0,canvas.width,canvas.height)
     return canvas.toDataURL('image/jpeg',quality)
   }
   try{
     let photo=jpeg(1440,.88)
     if(photo.length>350000)photo=jpeg(1080,.72)
     if(photo.length>350000)photo=jpeg(800,.68)
     if(photo.length>350000)photo=jpeg(640,.55)
     return {photo,thumb:jpeg(88,.65)}
   }finally{bitmap.close()}
 }
 function edit(p={}){
   const editor=p.id?editDialog:createPage
   editor.innerHTML=`<form class="prodForm">
     <div class="prodColumns">
       <div class="prodVisual">
         <h2>产品图片 <em>*</em></h2>
         <button type="button" class="prodDrop" aria-label="上传产品图片">
           <img hidden alt="产品主图预览">
           <div class="prodHint">
             <svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="9" width="34" height="32" rx="6"/><circle cx="15" cy="19" r="3"/><path d="m6 35 9-8 6 5 9-10 9 10"/><circle cx="38" cy="10" r="9" fill="currentColor"/><path d="M38 6v8m-4-4h8" stroke="white"/></svg>
             <strong>点击上传或拖入多张图片</strong>
             <small>JPG、PNG、WebP · 最大 10 MB</small>
           </div>
           <span hidden>添加图片</span>
         </button>
         <div class="prodStrip"></div><div class="prodTools"></div><input hidden multiple name="file" type="file" accept="image/jpeg,image/png,image/webp">
         <small class="prodFile" role="status">建议使用背景简洁、主体完整的产品图，方便后续生成图片和视频。</small>
       </div>
       <div class="prodFields">
         <h2></h2>
         <div class="prodPair">
           <label>产品名称 <em>*</em><input name="name" maxlength="80" required placeholder="例如，便携榨汁杯"></label>
           <label>商品 ID <em>*</em><input name="sku" required maxlength="64" pattern="[0-9]*" inputmode="numeric" placeholder="输入数字 ID"></label>
         </div>
         <label>核心卖点 <em>*</em><small class="prodCounter"></small><textarea name="benefit" required maxlength="350" placeholder="例如，一键榨汁，杯身可直接带走，减少清洗步骤"></textarea></label>
         <label>商品描述 <em>*</em><small class="prodCounter descCount"></small><textarea name="description" required maxlength="10000" placeholder="可粘贴完整商品详情，包含功能、规格、使用方式和限制。折扣请单独填写。"></textarea></label>
         <small class="profileHint" role="status"></small>
         <details class="profileEditor"><summary>查看或手动填写精简档案</summary>
           <textarea aria-label="精简档案" name="manualProfile" maxlength="400" placeholder="选填，最多 400 字。填写后直接使用，不调用 AI。请保留重要规格、用法和限制。"></textarea>
         </details>
         <label>商品折扣 <small>选填 · 减价百分比，填 20 表示减 20%，即八折</small>
           <input name="discount" type="number" min="0.01" max="99.99" step="0.01" placeholder="例如 20">
         </label>
       </div>
     </div>
     <div class="row prodActions"><button type="button" class="prodDelete">删除产品</button><p role="alert"></p><button type="button" class="end">取消</button><button type="submit">保存产品</button></div>
   </form>`
   const f=editor.querySelector('form'),error=f.querySelector('p'),del=f.querySelector('.prodDelete')
   f.querySelector('.prodFields h2').textContent=p.id?'编辑产品':'基本信息'
   const cancel=f.querySelector('.end')
   if(!p.id)cancel.textContent='返回产品库'
   cancel.onclick=()=>{if(p.id)editor.close();else location.replace('#products')}
   for(const k of ['name','sku','benefit','description'])f.elements[k].value=p[k]||''
   f.elements.discount.value=offerExpired(p.offer)?'':p.offer?.discount||''
   const {benefit,description,manualProfile}=f.elements
   const hint=f.querySelector('.profileHint')
   function updateProfile(){
     f.querySelector('.prodCounter').textContent=benefit.value.length+' / 350'
     f.querySelector('.descCount').textContent=description.value.length+' / 10000'
     const reuse=p.profile&&description.value.trim()===p.description&&benefit.value.trim()===p.benefit
     if(!manualProfile.dataset.edited)manualProfile.value=reuse?p.profile:''
     const local=description.value.trim().length<=300&&(benefit.value.trim()+'\n'+description.value.trim()).length<=400
     const ai=!manualProfile.value.trim()&&!reuse&&!local
     hint.textContent=ai?'保存时最多调用一次 AI 提炼文字，按量计费。后续创作复用档案。':
       reuse&&manualProfile.value===p.profile?'已保存精简档案，修改折扣不会重新提炼。':
       manualProfile.value.trim()?'使用手动档案，无需 AI 提炼。':'短资料在本地整理。描述超过 300 字或合计超过 400 字时使用 AI 提炼。'
     return ai
   }
   manualProfile.oninput=()=>{manualProfile.dataset.edited='1';updateProfile()}
   benefit.oninput=description.oninput=()=>{delete manualProfile.dataset.edited;updateProfile()}
   updateProfile()
   const drop=f.querySelector('.prodDrop'),file=f.elements.file,preview=drop.querySelector('img'),save=f.querySelector('[type=submit]'),note=f.querySelector('.prodFile')
   const strip=f.querySelector('.prodStrip'),tools=f.querySelector('.prodTools')
   const media=[]
   let active=0,replace=false
   function renderPhotos(){
     const current=media[active]
     if(current)preview.src=current.photo
     else preview.removeAttribute('src')
     preview.hidden=!current
     drop.querySelector('.prodHint').hidden=!!current
     drop.querySelector('span').hidden=!current
     drop.querySelector('span').textContent=media.length===4?'替换当前图片':'添加图片'
     if(current)drop.classList.remove('missing')
     strip.replaceChildren()
     media.forEach((item,i)=>{
       const b=button('',()=>{active=i;renderPhotos()})
       b.setAttribute('aria-pressed',String(active===i))
       const img=make('img','');img.src=item.thumb;img.alt='产品图 '+(i+1)
       b.append(img)
       if(!i)b.append(make('span','主图'))
       strip.append(b)
     })
     if(media.length&&media.length<4)strip.append(button('＋',()=>pick(false)))
     tools.hidden=!current
     tools.replaceChildren()
     if(active)tools.append(button('设为主图',()=>{
       media.unshift(...media.splice(active,1));active=0;renderPhotos()
     }))
     tools.append(button('替换',()=>pick(true)),button('删除此图',()=>{
       media.splice(active,1)
       active=Math.max(0,Math.min(active,media.length-1))
       renderPhotos()
     }))
     note.textContent='已选 '+media.length+' / 4 张 · 首张为主图，每张最大 10 MB'
   }
   function busy(value){save.disabled=drop.disabled=value;strip.inert=tools.inert=value}
   renderPhotos()
   if(p.thumb){
     busy(true)
     note.textContent='正在读取产品图…'
     call('-photo',{id:p.id,edited:p.edited,all:true}).then(r=>{
       media.push(...r.photos);renderPhotos();busy(false)
     }).catch(e=>{note.textContent='读取失败，请关闭后重试';error.textContent=e.message})
   }
   async function upload(files,replacing=false){
     if(!files.length||save.disabled)return
     if(replacing?files.length!==1:media.length+files.length>4){
       error.textContent=replacing?'请只选择一张替换图片':'最多 4 张，请减少图片数量或替换已有图片'
       return
     }
     busy(true)
     error.textContent=''
     note.textContent='正在处理图片…'
     try{
       const batch=[]
       for(const image of files){
         const next=await resize(image)
         if(next.photo.length>350000||next.thumb.length>12000)throw Error('图片压缩后仍过大，请换一张图片')
         batch.push(next)
       }
       if(replacing)media[active]=batch[0]
       else{active=media.length;media.push(...batch)}
     }catch(e){error.textContent=e.name==='EncodingError'?'图片无法读取，请重新选择':e.message}
     finally{renderPhotos();busy(false)}
   }
   function pick(single){replace=single;file.multiple=!single;file.click()}
   drop.onclick=()=>pick(media.length===4)
   file.onchange=()=>{upload(Array.from(file.files),replace);file.value=''}
   drop.ondragover=e=>{e.preventDefault();drop.classList.add('over')}
   drop.ondragleave=()=>drop.classList.remove('over')
   drop.ondrop=e=>{e.preventDefault();drop.classList.remove('over');upload(Array.from(e.dataTransfer.files))}
   const finish=()=>{
     window.dispatchEvent(new CustomEvent('product-changed',{detail:p.id}))
     try{localStorage.setItem('productsChanged',String(Date.now()))}catch{}
     if(p.id){editor.close();refresh()}
     else if(location.hash==='#products/new')location.replace('#products')
   }
   del.hidden=!p.id
   del.onclick=async()=>{
     if(!confirm('确认从团队产品库删除「'+p.name+'」？'))return
     try{await call('-delete',{id:p.id,edited:p.edited});finish()}catch(e){error.textContent=e.message}
   }
   f.onsubmit=async e=>{
     e.preventDefault()
     if(save.disabled)return
     if(!media.length){
       error.textContent='请先上传产品主图'
       drop.classList.add('missing')
       drop.focus()
       return
     }
     save.textContent='保存中…'
     save.disabled=del.disabled=true;error.textContent='正在保存…'
     try{
       const values=Object.fromEntries(new FormData(f))
       delete values.file
       values.offer={discount:values.discount}
       delete values.discount
       if(!manualProfile.dataset.edited)delete values.manualProfile
       if(updateProfile())error.textContent='正在整理商品档案，请勿重复提交…'
       await call('-save',{...values,photos:media,id:p.id,edited:p.edited})
       finish()
     }catch(ex){error.textContent=ex.message}
     finally{save.disabled=del.disabled=false;save.textContent='保存产品'}
   }
   if(p.id)editor.showModal()
 }
 const handlers={}
 function start(kind,p){location.hash=kind;handlers[kind]([p])}
 const show=()=>{
   const adding=location.hash==='#products/new'
   section.hidden=adding
   createPage.hidden=!adding
   if(adding)edit()
   else if(location.hash==='#products')refresh()
 }
 window.addEventListener('storage',e=>{
   if(e.key!=='productsChanged')return
   if(location.hash==='#products')refresh()
   if(popup.open)refreshPick()
 })
 window.addEventListener('hashchange',show);show()
 function mount(kind,prompt,attach){
   const image=kind==='image',area=make('div','','productBrief')
   area.innerHTML='<div class="briefHead"><strong>产品库</strong><button class="btn btn-outline" type="button">＋ 选择产品</button><span class="form-hint">可多选，同一条任务最多 '+(image?4:3)+' 个产品</span></div><div class="prodTags"></div>'
   prompt.closest('.form-group').before(area)
   const tags=area.querySelector('.prodTags'),limit=image?4:3
   let items=[]
   function set(next){
     if(next.length>limit)return alert('最多选择 '+limit+' 个产品')
     items=next
     const n=image?items.length:Math.min(limit,items.reduce((sum,p)=>sum+(p.photoCount??1),0))
     attach(items.map(({id,edited})=>({id,edited})),n)
     tags.replaceChildren()
     const loads=new Map()
     let shown=0
     for(let i=0;i<limit&&shown<n;i++)for(const p of items){
       if(i>=(p.photoCount??1)||shown>=n)continue
       const label=p.name+' · '+(i?'产品图 '+(i+1):'主图')
       const slot=make('span','','prodSlot')
       slot.title=label
       if(i===0){
         slot.append(thumbnail(p),make('span',p.name,'prodName'))
         const remove=button('×',()=>set(items.filter(x=>x!==p)))
         remove.setAttribute('aria-label','移除产品 '+p.name)
         slot.append(remove)
       }else{
         slot.textContent='…'
         if(!loads.has(p))loads.set(p,call('-photo',{id:p.id,edited:p.edited,thumbsOnly:true}))
         loads.get(p).then(({thumbs})=>{
           if(!thumbs[i])throw Error()
           slot.replaceChildren(thumbnail({name:label,thumb:thumbs[i]}))
         }).catch(()=>{slot.textContent='图 '+(i+1);slot.title=label+' · 缩略图加载失败'})
       }
       tags.append(slot)
       shown++
     }
     if(image)return
     updateBrief(n)
   }
   area.querySelector('button').onclick=()=>choose(items,set,limit)
   handlers[kind]=set
   if(image)return

   area.insertAdjacentHTML('beforeend','<div class="briefBody" hidden><div class="form-row"><label class="form-label">目标人群<input class="form-input" placeholder="谁需要它？有什么困扰？"></label><label class="form-label">使用场景<input class="form-input" placeholder="什么时候、在哪里、想做什么？"></label></div><details><summary>选题框架 · 产品 × 人群 × 场景 · 编辑框架</summary><textarea class="form-textarea"></textarea></details><div class="briefHead"><button type="button" class="btn btn-outline applyBrief">套用框架</button><span class="form-hint attachPhoto"></span></div><div role="status" class="form-hint"></div></div>' )
   const [who,where]=area.querySelectorAll('input'),body=area.querySelector('.briefBody')
   const template=area.querySelector('textarea'),hint=area.querySelector('[role=status]'),photo=area.querySelector('.attachPhoto')
   const base='选题方向：{人群}在「{场景}」时遇到的一个具体难题，如何用{产品}解决？只围绕一个真实需求展开。'
   template.value=base+'\n拍摄 9:16 竖屏短视频。开场展示人物在这个场景里的困扰，中段用近景演示产品如何解决问题，结尾展示实际使用效果。动作连贯，镜头自然。'+'\n近距离展示产品，轮廓完整，主体长边约占画面对应边的 50%–70%，场景只作背景。每款产品只出现一件，保持产品外观、颜色与标识一致。不要虚构参数、效果或价格。'
   let last=''
   const render=()=>{
     const products=items.map(p=>[p.name,productBriefText(p)].filter(Boolean).join('，')).join('、')
     return template.value.replace(/\{(产品|人群|场景)\}/g,(_,key)=>({'产品':products,'人群':who.value.trim()||'有相关需求的消费者','场景':where.value.trim()||'最能体现产品卖点的日常使用场景'})[key])
   }
   const apply=()=>{
     const text=render()
     if(!text.trim()||text.length>3000){hint.textContent='请检查框架内容，生成的提示词需在 3000 字以内';return}
     if(prompt.value.trim()&&prompt.value!==last&&!confirm('用当前框架替换已有提示词？'))return
     last=prompt.value=text;hint.textContent='已填入提示词，可继续编辑。'
   }
   function updateBrief(n){
     const prior=last
     photo.textContent='提交时自动使用 '+n+' 张产品图，优先主图'
     body.hidden=!items.length
     if(!items.length){if(prompt.value===last)prompt.value='';last='';return}
     const join=k=>[...new Set(items.map(p=>p[k]).filter(Boolean))].join('、')
     who.value=join('audience');where.value=join('scene')
     photo.hidden=!items.some(p=>p.thumb)
     if(!prompt.value.trim()||prompt.value===prior)apply()
     else hint.textContent='保留了已有提示词，点击「套用框架」可替换。'
   }
   for(const field of [who,where,template])field.oninput=()=>{
     if(last&&prompt.value===last)apply()
     else hint.textContent='点击「套用框架」更新提示词。'
   }
   area.querySelector('.applyBrief').onclick=apply
 }
 return {mount}
})()
