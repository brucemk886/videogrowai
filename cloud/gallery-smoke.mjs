import {createRequire} from 'node:module'
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
const puppeteer=createRequire(import.meta.url)(process.env.UI_TEST)
const browser=await puppeteer.launch({headless:true,executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'})
try{
 const page=await browser.newPage()
 const errors=[]
 page.on('pageerror',e=>errors.push(e.message))
 await page.setRequestInterception(true)
 page.on('request',r=>r.url().startsWith('data:')?r.continue():r.abort())
 await page.setContent(readFileSync('index.html','utf8').split('<script')[0])
 await page.addStyleTag({path:'panel.css'})
 await page.addScriptTag({path:'ui.js'})
 await page.addScriptTag({content:`
   const can=k=>k!=='history',isAdmin=false
   account='mock'
   targetsList=[1,2,3,4].map(n=>({value:'a'+n,label:'Account '+n}))
   window.sent=[]
   window.confirm=()=>true
   window.dashboard=()=>{}
   refresh=async()=>{}
   $('results').hidden=false
   window.addEventListener('hashchange',()=>{$('publish').hidden=location.hash!=='#publish';$('results').hidden=!$('publish').hidden})
   api=async(path,d)=>{
     if(path==='publish'){sent.push(d);if(sent.length===2)throw Error('mock fail');return {id:String(sent.length)}}
     if(path!=='studio/results')throw Error(path)
     return {page:1,pages:1,channels:[],total:5,jobs:Array.from({length:5},(_,i)=>({id:'p'+i,kind:'image',canRegenerate:true,created:1,status:'completed',prompt:'Group '+i,urls:Array(4).fill('data:image/gif;base64,R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs=')}))}
   }
 `})
 await page.addScriptTag({path:'gallery.js'})
 await page.addScriptTag({path:'results.js'})
 const testEditor=async (selector,change)=>page.evaluate(async(selector,change)=>{
   const original=api
   let request
   api=async(path,d)=>{if(path==='studio/regenerate'){request=d;if(change&&!d.versions)return {queued:false,changed:{count:4,versions:[123]}};return {queued:true}}return original(path,d)}
   const open=()=>document.querySelector(selector).click()
   open()
   const dialog=document.querySelector('.regenEditor')
   const field=dialog.querySelector('textarea')
   if(!field.value||!dialog.open)throw Error('empty editor')
   dialog.querySelector('button').click()
   if(request||dialog.open)throw Error('cancel failed')
   open()
   if(change)dialog.querySelector('textarea').value='edited'
   await dialog.querySelector('.primary').onclick()
   if(change){
     if(!dialog.open||!dialog.textContent.includes('4 张参考图'))throw Error('missing reference confirmation')
     await dialog.querySelector('.primary').onclick()
     if(request.versions[0]!==123||dialog.open)throw Error('reference confirmation failed')
   }
   api=original
   if(!request||request.prompt!==(change?'edited':undefined)||!!request.albumId!==change)throw Error('wrong image request')
 },selector,change)
 await testEditor('.regenImage',false)
 await page.evaluate(()=>document.querySelectorAll('.pickGroup button').forEach(b=>b.click()))
 await page.click('#batchGallery')
 assert.equal(await page.$$eval('.gTable img',nodes=>nodes.length),20)
 await page.click('.gNext')
 await page.click('.gAll')
 await page.evaluate(()=>{
   const same=document.querySelector('.gCommon [data-field=same]')
   const text=document.querySelectorAll('.gCommon input[type=text]')
   text[0].value='图集标题'
   text[1].value='厨房收纳盒'
   text[2].value='新品收纳盒'
   document.querySelector('.gCommon textarea').value='四篇通用文案'
   same.click()
   const link=Array.from(document.querySelectorAll('.gCommon input')).find(n=>n.placeholder.includes('tiktok.com'))
   link.value='https://www.tiktok.com/@x/video/1234'
   document.querySelector('.gPlan button').click()
   document.querySelector('.gCustom input').value='override'
 })
 await page.click('.gNext')
 const sent=await page.evaluate(()=>window.sent)
 assert.equal(sent.length,4)
 assert.equal(sent[0].videoTitle,'override')
 for(const [i,t] of sent.entries()){
   assert.equal(t.handle,'a'+(i+1))
   assert.equal(t.kind,'image')
   assert.equal(t.productId,'厨房收纳盒')
   assert.equal(t.productTitle,'新品收纳盒')
   assert.equal(t.videoDesc,'四篇通用文案')
   assert.equal(t.videoId,'https://www.tiktok.com/@x/video/1234')
   assert.deepEqual(t.sources,Array.from({length:5},(_,k)=>({id:'p'+k,index:i})))
 }
 await page.click('.gRetry')
 const again=await page.evaluate(()=>window.sent)
 assert.equal(again.length,5)
 assert.deepEqual(again[4],again[1])
 await page.click('.gClose')
 await page.evaluate(()=>{
   const checks=document.querySelectorAll('.pickMedia input')
   checks[2].click();checks[1].click()
 })
 await page.click('#publishSelected')
 await page.waitForSelector('#publish:not([hidden]) #pickedStrip img',{timeout:3000})
 assert.equal(await page.evaluate(()=>location.hash),'#publish')
 assert.equal(await page.$$eval('dialog[open]',nodes=>nodes.length),0)
 assert.equal(await page.$$eval('#pickedStrip img',nodes=>nodes.length),2)
 await page.click('#pickedStrip button[title=后移]')
 await page.evaluate(()=>{
   $('galleryTitle').value='新图集'
   $('productTitle').value='商品显示'
   $('sameSound').click();$('soundLink').value='1234'
   selectedTarget=targetsList[0];trigger.disabled=false
 })
 await page.click('#submitBtn')
 const direct=await page.evaluate(()=>sent.at(-1))
 assert.equal(direct.kind,'image')
 assert.equal(direct.videoTitle,'新图集')
 assert.equal(direct.videoId,'1234')
 assert.equal(direct.productTitle,'商品显示')
 assert.deepEqual(direct.sources.map(t=>t.index),[1,2])
 assert.equal(await page.evaluate(()=>$('photoFields').hidden),true)
 await page.evaluate(()=>{
   $('history').hidden=false
   records=[{id:'987',kind:'image',name:'@demo',scheduleAt:1770000000,status:2,gallery:{videoTitle:'测试图集',videoDesc:'示例文案',sameVideoVolume:0}}]
   api=async()=>{window.unexpectedQuery=true;throw Error('意外请求')}
   render()
 })
 await page.click('#historyList button')
 await page.waitForSelector('#publicationDetail dl',{timeout:3000})
 assert.equal(await page.evaluate(()=>!!window.unexpectedQuery),false)
 await page.evaluate(()=>{records[0].status=3;updateSummary();render()})
 const details=await page.$eval('#publicationDetail',el=>el.innerText)
 for(const text of ['已完成','示例文案','测试图集','0%'])assert.ok(details.includes(text))
 assert.ok(await page.$eval('#historyList',el=>el.innerText.includes('已完成')))
 await page.evaluate(()=>{
   historyDialog.close()
   $("home").hidden=true;window.scrollTo(0,0)
   $('publish').hidden=true
   $('heading').textContent='发布记录'
   records=Array.from({length:60},(_,i)=>({
     id:'6504710222852976'+String(100+i),name:i===1?'@demo_store_with_a_long_name_2026':'@shop_demo_'+(i+1),
     scheduleAt:1797240485-i*60,status:[2,3,4,1,7][i%5],kind:i%2?'movie':'image',
     failDesc:i%5===2?'网络连接超时，请检查发布设备的网络设置':'',gallery:{},shareLink:i%5===1?'https://example.org/test':''
   }))
   render()
 })
 for(const width of [1280,1440,1920]){
   await page.setViewport({width,height:900})
   const layout=await page.evaluate(()=>{
     const list=$('historyList')
     list.scrollTop=120;render()
     const result=[list.scrollWidth-list.clientWidth,list.scrollTop,...Array.from(list.querySelectorAll('tbody tr:first-child td')).map(td=>td.scrollWidth-td.clientWidth)]
     list.scrollTop=0
     return result
   })
   assert.deepEqual(layout,[0,120,0,0,0,0,0,0])
   if(width===1440&&process.env.HISTORY_PREVIEW)await page.screenshot({path:process.env.HISTORY_PREVIEW,clip:{x:232,y:120,width:1190,height:500}})
 }
 await page.evaluate(()=>{
   window.sent=[]
   window.offerExpired=()=>false
   selectedTarget=targetsList[0];trigger.disabled=false
   api=async(path,d)=>{
     if(path==='publish'){sent.push(d);if(sent.length===3)throw Error('mock failure');return {id:String(sent.length)}}
     if(path!=='studio/results')throw Error(path)
     const ids=d.page===2?[4,5,6]:[0,1,2,3]
     return {page:d.page,pages:2,channels:[],total:7,jobs:ids.flatMap(i=>[3,1,2,0].map(k=>({
       id:'job'+i+'-'+k,kind:'image',canRegenerate:true,created:1,status:'completed',prompt:'image',productName:'test',binding:{id:'p',sku:'123',name:'cup',titles:['First','Second']},
       urls:['data:image/gif;base64,R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs='],
       album:{id:'album'+i,group:i+1,size:4,index:k,title:'Title '+i,caption:'Text '+i,tags:'#tag',role:'scene'}
     })))}
   }
   location.hash='results'
 })
 await page.waitForSelector('.albumPick',{timeout:3000})
 await testEditor('.resultAlbum .regenImage',true)
 await page.evaluate(()=>{
   const picks=document.querySelectorAll('.albumPick')
   for(const i of [2,0,1,3,1,1])picks[i].click()
   document.querySelector('input[value="job2-0:0"]').click()
   if(!picks[2].indeterminate)throw Error('partial album selection')
   $('resultNext').click()
 })
 await page.waitForFunction(()=>document.querySelectorAll('.albumPick').length===3)
 await page.evaluate(()=>{
   document.querySelectorAll('.albumPick').forEach(p=>p.click())
   document.querySelector('input[value="job5-2:0"]').click()
   $('publishSelected').click()
 })
 await page.waitForSelector('#publish:not([hidden]) #albumSlots button',{timeout:3000})
 const first=await page.evaluate(()=>{
   const slots=()=>[...document.querySelectorAll('#albumSlots time')].map(t=>t.textContent)
   if($('albumDaily')||slots().length!==7||slots().some(v=>!v.includes(':')))throw Error('initial schedule')
   for(const id of ['publishAccount','productId','choosePublishProduct']){
     const field=$(id)
     if(!$('albumShared').contains(field)||field.getBoundingClientRect().bottom>$('albumStart').getBoundingClientRect().top)throw Error('misplaced '+id)
   }
   selectedTarget=targetsList[2]
   bindPublishProduct({sku:'456',name:'new product',titles:['First','Second']})
   $('albumStart').value='2035-05-10T23:45'
   $('albumGap').value=20
   $('albumGap').dispatchEvent(new Event('input'))
   const preview=slots()
   if(!preview[0].includes('23:45')||!preview[1].includes('00:05')||!preview[1].includes('11')||!preview[6].includes('01:45'))throw Error(preview.join(','))
   $('albumGap').value=30
   $('albumGap').dispatchEvent(new Event('change'))
   if(!slots()[1].includes('00:15'))throw Error('gap change')
   $('albumStart').value='2035-05-10T09:00'
   $('albumStart').oninput()
   const day=albumTimes($('albumStart').value,30,8)
   if(day[7]-day[0]!==7*1800||!slots()[6].includes('12:00'))throw Error('continuous slots')
   $('caption').value='edited first'
   if(!$('photoSound').hidden||!$('albumVolume').disabled)throw Error('unexpected sound controls')
   $('albumSoundLink').value='https://www.tiktok.com/@demo/video/123456789?test=1'
   $('albumSoundLink').dispatchEvent(new Event('input'))
   if($('albumVolume').disabled||$('albumVolume').value!=='80')throw Error('missing volume')
   $('albumVolume').value='35'
   $('albumSlots').children[1].click()
   if($('productTitle').value!=='Second'||$('productId').value!=='456')throw Error('title binding')
   $('productTitle').value='Manual'
   $('albumSlots').children[2].click()
   $('albumSlots').children[1].click()
   if($('productTitle').value!=='Manual')throw Error('title lost')
   $('submitBtn').click()
   return day[0]
 })
 await page.waitForFunction(()=>sent.length===7&&!busy,{timeout:3000})
 const batch=await page.evaluate(()=>sent)
 for(const [k,i] of [2,0,3,1,4,5,6].entries()){
   const task=batch[k]
   assert.equal(task.videoTitle,'Title '+i)
   assert.equal(task.videoId,'https://www.tiktok.com/@demo/video/123456789?test=1')
   assert.equal(task.sameVideoVolume,35)
   assert.equal(task.videoDesc,k?'Text '+i+'\n#tag':'edited first')
   assert.equal(task.productId,'456')
   assert.equal(task.handle,'a3')
   assert.equal(task.productTitle,k===1?'Manual':k%2?'Second':'First')
   assert.equal(task.scheduleAt,first+1800*k)
   assert.deepEqual(task.sources.map(v=>v.id),(i===2?[1,2,3]:i===5?[0,1,3]:[0,1,2,3]).map(n=>'job'+i+'-'+n))
 }
 assert.equal(await page.evaluate(()=>$('submitBtn').disabled&&$('msg').textContent.includes('6 / 7')),true)
 assert.equal(await page.evaluate(()=>{resetPicked();return $('singleDestination').contains($('publishAccount'))&&$('singleDestination').contains($('productId'))}),true)
 await page.evaluate(()=>{location.hash='results'})
 await page.waitForSelector('.publishAlbum',{timeout:3000})
 const partialResult=await page.evaluate(()=>{
   const id=document.querySelector('.albumPick').dataset.album.slice(5)
   for(const n of [3,0,2])document.querySelector('input[value="job'+id+'-'+n+':0"]').click()
   const b=document.querySelector('.publishAlbum')
   if(!b.textContent.includes('3 张'))throw Error('wrong selected count')
   b.click()
   return [id,photoItems.map(i=>i.id),$('galleryTitle').value]
 })
 assert.deepEqual(partialResult[1],[0,2,3].map(n=>'job'+partialResult[0]+'-'+n))
 assert.equal(partialResult[2],'Title '+partialResult[0])
 await page.evaluate(()=>{
   window.deleted=[]
   api=async(path,d)=>{
     if(path==='studio/results-delete'){deleted.push(...d.items);return {count:d.items.length}}
     if(path!=='studio/results')throw Error(path)
     const jobs=[0,1,2,3,4].map(i=>({id:'vid'+i,seedanceNumber:String(i%2+1),status:'completed',kind:'movie',productName:'Cup',videoGroup:{id:'topic'+i,group:i+1,index:1,topic:'Demo'},created:1,urls:['data:video/mp4;base64,AAAA']}))
     jobs.push({id:'failedMovie',videoSource:'Muse',kind:'movie',created:1,status:'failed',urls:[]},{id:'failedImage',kind:'image',created:1,status:'canvas:failed',urls:[]},{id:'running',kind:'movie',created:1,status:'processing',urls:[]})
     jobs.push({id:'photo',kind:'image',created:1,status:'completed',urls:['data:image/gif;base64,R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs=']})
     return {page:1,pages:1,channels:[],total:jobs.length-deleted.length,jobs:jobs.filter(j=>!deleted.some(v=>v.id===j.id))}
   }
   location.hash='results'
 })
 await page.waitForSelector('.videoTopic',{timeout:3000})
 for(const width of [1280,1440,1920]){
   await page.setViewport({width,height:900})
   const positions=await page.$$eval('#resultCards .mediaTile',nodes=>nodes.map(n=>n.getBoundingClientRect().top))
   assert.equal(positions[0],positions[3])
   assert.ok(positions[4]>positions[0])
 }
 assert.equal(await page.$$eval('.fromSeedance',nodes=>nodes.length),6)
 assert.deepEqual(await page.$$eval('.fromSeedance',nodes=>nodes.slice(0,2).map(n=>n.textContent)),['Seedance1','Seedance2'])
 assert.equal(await page.$$eval('.fromMuse',nodes=>nodes.length),1)
 const studio=readFileSync('studio.js','utf8')
 await page.addScriptTag({content:studio.slice(studio.indexOf('function referenceUploader('),studio.indexOf('function mountStudio('))})
 await page.addScriptTag({content:'function mountStudio(kind,html){document.getElementById(kind).innerHTML=html}\n'+readFileSync('movie.js','utf8')})
 await page.evaluate(async()=>{
   if(document.querySelectorAll('.movieResults[href="#results"]').length!==2||$('gen-result-card')||$('gen-wait'))throw Error('unexpected movie controls')
   if(document.querySelectorAll('.videoDownload').length!==5)throw Error('missing downloads')
   const el=id=>$('gen-'+id)
   mountMuse(el,()=>{throw Error('unexpected submission')},()=>{},()=>{})
   const old=api
   api=async(path,d)=>{
     if(path!=='studio/muse-draft'||d.id!=='failedMovie')throw Error('wrong draft')
     return {native:true,prompt:'new video',size:'16:9',duration:30,status:'failed',count:1,images:[]}
   }
   await document.querySelector('.museAgain').onclick()
   api=old
   if(location.hash!=='#movie'||el('platform').value!=='muse'||el('muse-duration').value!=='30'||el('muse-size').value!=='16:9'||el('muse-prompt').value!=='new video'||!el('muse-draft').textContent.includes('不可用'))throw Error('draft not loaded')
   await new Promise(resolve=>window.addEventListener('hashchange',resolve,{once:true}))
   location.hash='results'
 })
 await page.waitForSelector('.museAgain',{timeout:3000})
 const removed=await page.evaluate(async()=>{
   const checks=document.querySelectorAll('.pickMedia input')
   if(checks.length!==8)throw Error('incorrect selectable count')
   checks[5].click()
   if(!$('publishSelected').disabled||$('deleteSelected').hidden)throw Error('failed video selection')
   checks[6].click();checks[0].click();checks[7].click()
   if(!$('publishSelected').disabled||$('deleteSelected').hidden)throw Error('mixed selection')
   window.confirm=()=>false
   await $('deleteSelected').onclick()
   if(deleted.length)throw Error('cancelled delete')
   window.confirm=()=>true
   await $('deleteSelected').onclick()
   return [deleted,document.querySelectorAll('.mediaTile').length]
 })
 assert.deepEqual(removed,[[{id:'failedMovie',index:-1},{id:'failedImage',index:-1},{id:'vid0',index:0},{id:'photo',index:0}],5])
 assert.deepEqual(errors,[])
 console.log('gallery UI passed, 20 images, 4 posts, 4 accounts, overrides, direct photo navigation, reorder, partial albums and 7 scheduled posts')
}finally{await browser.close()}


