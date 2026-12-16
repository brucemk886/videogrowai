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
   const $=id=>document.getElementById(id),can=k=>k==='topics'||k==='image',isAdmin=false
   $('topics').hidden=false;$('home').hidden=true
   document.documentElement.dataset.scriptAi='1'
   location.hash='topics'
   crypto.randomUUID??=()=> 'mock'
   window.sent=[]
   const bank=[]
   async function api(path,d){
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
 await click('.ideaTabs button:last-child')
 await click('.ideaPanel>.row:last-of-type button:nth-child(2)')
 await page.type('.ideaDialog textarea','Horchata\nCinnamon drink\n\nAtole\nCookie drink')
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
 await click('.ideaTabs button:last-child')
 await click('.ideaPanel>.row:last-of-type button:first-child')
 await page.type('.ideaDialog input','Saved')
 await page.type('.ideaDialog textarea','Saved body')
 await click('.ideaBar button:first-child')
 await click('.ideaPanel .end')
 await click('.ideaList input[type=checkbox]')
 await click('.ideaBar .primary')
 assert.equal(await page.$$eval('.ideaPanel .ideaStep',e=>e.length),3)
 assert.equal(await page.evaluate(()=>sent.length),4)
 assert.deepEqual(errors,[])
 console.log('Album direction preview, multi-topic planning, isolation and smart mode passed')
}finally{await browser.close()}
