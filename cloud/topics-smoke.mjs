import {createRequire} from 'node:module'
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
const browser=await createRequire(import.meta.url)(process.env.UI_TEST).launch({headless:true,executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'})
try{
 const page=await browser.newPage()
 page.setDefaultTimeout(3500)
 await page.setViewport({width:1440,height:1000})
 const errors=[]
 page.on('pageerror',e=>{errors.push(e.message);console.log(e.message)})
 await page.setRequestInterception(true)
 page.on('request',r=>r.abort())
 await page.setContent(readFileSync('index.html','utf8').split('<script')[0])
 await page.addStyleTag({path:'panel.css'})
 await page.addScriptTag({content:`
   const $=id=>document.getElementById(id),can=k=>k==='topics'||k==='image'||k==='movie',isAdmin=false
   $('topics').hidden=false;$('home').hidden=true
   document.documentElement.dataset.scriptAi='1'
   location.hash='topics'
   crypto.randomUUID??=()=> 'mock'
   window.sent=[]
   const bank=[]
   async function api(path,d){
     const reference={voice:'private transcript',captions:'private captions',variants:[
       {name:'夏日冰饮',hook:'酷暑里来一杯？',angle:'冰块与香料的反差',shots:['冰块落杯','阳光穿过窗户','按下开关','成品与机器同框']},
       {name:'厨房清洁',hook:'又要洗多少东西？',angle:'从用完后的清理切入',shots:['水槽里的滤网','冲洗工具','展示清洗模式','收拾好的台面']}
     ],name:'墨西哥米饮',body:'俯拍大米和肉桂\\n00:00-00:04 倒米\\n00:04-00:08 浸泡\\n00:08-00:15 搅打\\n00:15-00:20 试饮'}
     if(path==='studio/reference-library')return {items:[reference]}
     if(path==='studio/reference-video')return {...reference,cached:false}
     if(path==='studio/products')return {items:[{id:'p',name:'豆浆机',benefit:'植物饮品',edited:1}]}
     if(path==='studio/product-photo')return {photo:'',count:4}
     if(path==='studio/batch-topics'){
       if(d.items)bank.push(...d.items)
       return {items:bank}
     }
     if(path==='studio/batch-add'){window.payload=d;return {}}
     if(path==='studio/batch-prompts'){
       sent.push(d)
       const title=d.album.topic?.name||'smart'
       const plan=d.album.structure==='遵循原选题'?{roles:['倒米','传统做法','操作','成品'],shots:[true,false,true,true].map(useRef=>({useRef,scale:useRef?'自然入镜':'不出镜',subject:'米',shot:'近景',action:'倒入'}))}:{}
       return {...plan,theme:title,title,caption:title,tags:'#tag',visual:'home',headlines:['A','B','C','D'],prompts:['a','b','c','d'],englishPrompts:['a','b','c','d']}
     }
     return {}
   }`})
 for(const path of ['products.js','topics.js'])await page.addScriptTag({path})
 const click=selector=>page.click(selector)
 await page.waitForSelector('.ideaTabs button',{visible:true})
 assert.equal(await page.$eval('.ideaTabs button',b=>b.ariaPressed),'true')
 await click('.ideaTabs button:nth-child(2)')
 await click('.ideaPanel>.row:last-of-type button:nth-child(2)')
 await page.type('.ideaDialog[open] textarea','Horchata\nCinnamon drink\n\nAtole\nCookie drink')
 await click('.ideaBar .primary')
 await click('.ideaStep button:last-child')
 assert.equal(await page.$eval('.storyCards button[aria-pressed=true] strong',b=>b.textContent),'遵循原选题')
 await click('.storyCards button:nth-child(4)')
 await page.select('[name=lang]','西班牙语')
 if(process.env.TOPIC_PREVIEW)await page.screenshot({path:process.env.TOPIC_PREVIEW})
 await click('.inspectIdeas')
 await page.waitForSelector('.ideaDialog select')
 assert.equal(await page.$$eval('.ideaDialog option',xs=>xs.length),3)
 assert.equal(await page.evaluate(()=>sent.length),0)
 await click('.ideaDialog .end')
 await click('.planBtn')
 await page.waitForFunction(()=>sent.length===3)
 const calls=await page.evaluate(()=>sent)
 assert.deepEqual(calls.map(d=>d.album.topic.name),['Horchata','Horchata','Atole'])
 assert.deepEqual(calls.map(d=>d.album.structure),['遵循原选题','文字钩子种草','遵循原选题'])
 assert.ok(calls.every(d=>d.prompts[0].includes('西班牙语')))
 assert.equal(calls[1].avoid.length,1)
 assert.ok(!JSON.stringify(calls[2]).includes('Horchata'))
 assert.ok(!calls[0].briefs[0].includes('不使用参考图'))
 await page.waitForSelector('.albumReview .storyFrame')
 assert.deepEqual(await page.$$eval('.albumReview .frameRef input',xs=>xs.slice(0,4).map(x=>x.checked)),[true,false,true,true])
 await click('.albumReview .draftFooter .primary')
 await page.waitForFunction(()=>window.payload)
 assert.deepEqual(await page.evaluate(()=>payload.rows[0].album.useRefs),[true,false,true,true])
 await page.evaluate(()=>location.hash='topics')
 await click('.ideaTabs button:first-child')
 await click('.planBtn')
 await page.waitForFunction(()=>sent.length===4)
 assert.equal(await page.evaluate(()=>sent[3].album.topic),undefined)
 await page.evaluate(()=>document.querySelector('.albumReview').close())
 await click('.ideaTabs button:nth-child(2)')
 await click('.ideaPanel>.row:last-of-type button:first-child')
 await page.type('.ideaDialog[open] input','Saved')
 await page.type('.ideaDialog[open] textarea','Saved body')
 await click('.ideaBar button:first-child')
 await click('.ideaPanel .end')
 await click('.ideaList input[type=checkbox]')
 await click('.ideaBar .primary')
 assert.equal(await page.$$eval('.ideaPanel .ideaStep',e=>e.length),3)
 assert.equal(await page.evaluate(()=>sent.length),4)
 await click('.ideaTabs button:last-child')
 assert.equal(await page.$eval('.planBtn',b=>b.disabled),true)
 await click('.ideaPanel>.row:last-of-type button:first-child')
 const picker='.referenceUpload input[type=file]'
 assert.equal(await page.$eval(picker,el=>el.hidden),true)
 if(process.env.UPLOAD_PREVIEW)await (await page.$('.referenceUpload')).screenshot({path:'private/upload-empty.png'})
 await page.$eval(picker,el=>{
   const dt=new DataTransfer()
   dt.items.add(new File(['test'],'test.txt'))
   el.files=dt.files;el.dispatchEvent(new Event('change'))
 })
 assert.equal(await page.$eval('.referenceUpload .primary',b=>b.disabled),true)
 if(process.env.UPLOAD_PREVIEW){
   await (await page.$(picker)).uploadFile(process.env.UPLOAD_PREVIEW)
   await page.waitForFunction(()=>document.querySelector('.referencePlayer')?.readyState>=2)
   await (await page.$('.referenceUpload')).screenshot({path:'private/upload-selected.png'})
   await click('.refInfo button:last-child')
 }
 await page.$eval(picker,el=>{
   const dt=new DataTransfer()
   dt.items.add(new File(['test'],'test.mp4',{type:'video/mp4'}))
   el.files=dt.files;el.dispatchEvent(new Event('change'))
 })
 assert.equal(await page.$eval('.refInfo strong',el=>el.textContent),'test.mp4')
 await click('.ideaDialog[open] .primary')
 await page.waitForSelector('.ideaDialog[open] textarea')
 if(process.env.REFERENCE_PREVIEW){
   await page.$eval('.ideaDialog[open] input',el=>el.value='Horchata · 热浪天的墨西哥大米肉桂冰饮')
   await page.$eval('.ideaDialog[open] textarea',el=>el.value=['开头钩子 · 热浪天想喝点清凉的，镜头里却出现一把生米。','视觉风格 · 棋盘格砧板，俯拍手部动作，转入杯口特写。','00–07 秒　倒入大米，加入肉桂和八角。','07–18 秒　加水、搅拌、盖好后放入冰箱。','18–29 秒　取出浸泡后的原料，加奶和香草精，搅打。','29–41 秒　过滤、加水，倒入冰杯后试喝。','注意 · 原片使用滤网，免浸泡只是一种猜测。'].join('\n'))
 }
 await click('.ideaDialog[open] .primary')
 if(process.env.REFERENCE_PREVIEW){
   await page.$eval('.ideaPanel',el=>el.scrollIntoView({block:'start'}))
   await page.screenshot({path:process.env.REFERENCE_PREVIEW})
   await (await page.$('.videoBoard')).screenshot({path:'private/board.png'})
 }
 await click('.planBtn')
 await page.waitForFunction(()=>sent.length===5)
 assert.equal(await page.evaluate(()=>sent[4].album.frames.length),4)
 assert.match(await page.evaluate(()=>sent[4].album.frames[1]),/浸泡|冷藏|冰箱/)
 assert.ok(!await page.evaluate(()=>sent[4].album.topic.body.includes('00:04')))
 assert.ok(await page.evaluate(()=>sent[4].album.topic.body.includes('俯拍')))
 assert.equal(await page.evaluate(()=>sent[4].album.structure),'遵循原选题')
 await page.evaluate(()=>document.querySelector('.albumReview').close())
 await click('.refModes button:last-child')
 assert.equal(await page.$eval('.planBtn',b=>b.disabled),true)
 await page.select('.variantQty','1')
 assert.equal(await page.$$eval('.variantList input:checked',xs=>xs.length),1)
 await click('.variantList+.row button')
 assert.equal(await page.$$eval('.variantMenu option',xs=>xs.length),2)
 await page.$eval('.videoBeat textarea',el=>{el.value='特写冰块落杯';el.dispatchEvent(new Event('input'))})
 await page.select('.variantMenu','1')
 assert.equal(await page.$eval('.videoBeat textarea',el=>el.value),'水槽里的滤网')
 await click('.variantList+.row button:last-of-type')
 await page.waitForFunction(()=>bank.some(x=>x.body.includes('特写冰块落杯')))
 if(process.env.VARIANT_PREVIEW)await (await page.$('.ideaPanel')).screenshot({path:process.env.VARIANT_PREVIEW})
 await click('.planBtn')
 await page.waitForFunction(()=>sent.length===7)
 const split=await page.evaluate(()=>sent.slice(5))
 assert.deepEqual(split.map(d=>d.album.topic.name),['夏日冰饮','厨房清洁'])
 assert.match(split[0].album.frames[0],/特写冰块落杯/)
 assert.doesNotMatch(JSON.stringify(split),/private transcript|private captions/)
 assert.doesNotMatch(JSON.stringify(split[1]),/冰块落杯/)
 await page.evaluate(()=>document.querySelector('.albumReview').close())
 await click('.topicKinds button:last-child')
 await click('.ideaPanel>.row button:nth-child(2)')
 await page.waitForSelector('.referenceRow button')
 await click('.referenceRow button')
 await click('.ideaDialog[open] .primary')
 await click('.templateBtn')
 await page.waitForSelector('.topicReview textarea')
 assert.ok(await page.$eval('.topicReview textarea',el=>el.value.includes('俯拍大米和肉桂')))
 assert.deepEqual(errors,[])
 console.log('Album direction preview, multi-topic planning, isolation and smart mode passed')
}finally{await browser.close()}
