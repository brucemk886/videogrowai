import {createRequire} from 'node:module'
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
const puppeteer=createRequire(import.meta.url)(process.env.UI_TEST)
const browser=await puppeteer.launch({headless:true,executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'})
try{
 const page=await browser.newPage(),errors=[]
 page.on('pageerror',e=>(console.error(e.message),errors.push(e.message)))
 await page.setViewport({width:1440,height:900})
 await page.setRequestInterception(true)
 page.on('request',r=>r.url()==='https://mock.test/'?r.respond({contentType:'text/html',body:readFileSync('index.html','utf8').split('<script')[0]}):r.abort())
 await page.goto('https://mock.test/')
 await page.addStyleTag({path:'panel.css'})
 await page.addScriptTag({path:'ui.js'})
 await page.addScriptTag({content:`
   document.documentElement.dataset.tkai='1'
   const can=()=>true,isAdmin=true
   window.confirm=()=>true
   window.sent=[]
   window.videoDownload=()=>document.createElement('button')
   window.table=(id,h,rows)=>$(id).textContent=rows.flat().join('|')
   $('results').hidden=false
   window.addEventListener('hashchange',()=>{for(const k of ['publish','results','history'])$(k).hidden=location.hash!=='#'+k})
   Object.defineProperty(HTMLMediaElement.prototype,'duration',{get:()=>15})
   api=async(path,d)=>{
     if(path==='studio/results')return {page:1,pages:1,channels:[],total:2,jobs:[1,2].map(i=>({id:'j'+i,kind:'movie',created:1,status:'completed',prompt:'video',videoGroup:{caption:i===1?'original':''},urls:['https://mock.test/'+i+'.mp4']}))}
     if(path!=='one-publish')throw Error(path)
     if(d.action==='submit'){sent.push(d);return {id:'job'}}
     return ({status:{connected:true,displayName:'test',brand:'Demo'},accounts:{accounts:[{id:'1',name:'A'}]},projects:{projects:[{id:'2',name:'P'}],pages:1},prepare:{anchorId:'3',name:'Shop',joined:true,max:60},history:{tasks:[{name:'A',campaign:'P',status:'published',verified:true,created:1}]}})[d.action]
   }
 `})
 for(const path of ['gallery.js','anchor.js','results.js'])await page.addScriptTag({path})
 await page.waitForSelector('.pickMedia input',{timeout:4000})
 await page.evaluate(()=>document.querySelectorAll('.pickMedia input').forEach(i=>i.click()))
 await page.click('#publishSelected')
 await page.click('#channelCancel')
 assert.equal(await page.evaluate(()=>document.querySelectorAll('.pickMedia input:checked').length),2)
 await page.click('#publishSelected')
 await page.click('#anchorSelected')
 assert.deepEqual(await page.evaluate(()=>[...document.querySelectorAll('#anchorPanel textarea')].map(r=>r.value)),['original',''])
 await page.waitForSelector('#oneCreator option[value="1"]',{timeout:3000})
 await page.select('#oneCreator','1');await page.select('#oneCampaign','2')
 await page.evaluate(()=>{
   const t=new Date();t.setDate(t.getDate()+1);t.setHours(23,45,0,0)
   $('oneStart').value=new Date(+t-t.getTimezoneOffset()*60000).toISOString().slice(0,16)
   $('oneStart').dispatchEvent(new Event('input'))
   document.querySelectorAll('#oneRows textarea').forEach((r,i)=>r.value='copy'+i)
 })
 const preview=()=>page.evaluate(()=>[...document.querySelectorAll('#oneSlots strong')].map(e=>e.innerText))
 assert.deepEqual((await preview()).map(x=>x.slice(-5)),['23:45','00:15'])
 await page.evaluate(()=>{$('oneGap').value='45';$('oneGap').dispatchEvent(new Event('input'))})
 const times=await preview()
 assert.deepEqual(times.map(x=>x.slice(-5)),['23:45','00:30'])
 assert.notEqual(times[0].slice(0,10),times[1].slice(0,10))
 await page.click('#sendOne')
 await page.waitForFunction(()=>sent.length===2,{timeout:3000})
 const sent=await page.evaluate(()=>sent)
 assert.equal(sent[1].scheduleAt-sent[0].scheduleAt,2700000)
 assert.deepEqual(sent.map(x=>x.scheduleAt),times.map(t=>Date.parse(t.replace(' ','T'))))
 assert.deepEqual(sent.map(x=>x.caption),['copy0','copy1'])
 await page.evaluate(()=>location.hash='history')
 await page.waitForFunction(()=>$('oneTasks').textContent.includes('已核验'),{timeout:3000})
 assert.deepEqual(errors,[])
 console.log('Anchor desktop smoke passed')
}finally{await browser.close()}