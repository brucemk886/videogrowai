import {PER_ACCOUNT} from './image-capacity.mjs'
import {readFileSync,writeFileSync} from 'node:fs'
const read=p=>readFileSync(p,'utf8')
const files={'/muse/setup':read('deploy/muse/native.md')+'\n```python\n'+read('deploy/muse/native.py')+'\n```\n'}
for(const path of ['index.html','login.html','login.js','panel.css','symphony.css','panel.js','ui.js','image.js','movie.js','studio.js','results.js','anchor.js','gallery.js','products.js','topics.js'])files['/'+path]=read(path)
files['/password-worker.js']=read('node_modules/scrypt-js/scrypt.js')+'\n;self.onmessage=({data})=>{const bytes=new TextEncoder();self.postMessage(scrypt.syncScrypt(bytes.encode(data.password),bytes.encode(data.salt),65536,8,2,32))}'
files['/auth.js']=read('cloud/browser.js')
for(const name of ['/index.html','/login.html'])files[name]=files[name].replace('<script src=', '<script src="/auth.js"></script><script src=')
files['/login.js']=files['/login.js'].replace(' const r=await fetch',' data=await credentials(path,data)\n const r=await fetch')
files['/ui.js']=files['/ui.js'].replace(' const res=await fetch', " if(path==='password'||path.startsWith('admin/')&&data.password!==undefined)data=await credentials(path,data)\n const res=await fetch")
for(const file of ['/index.html','/ui.js','/panel.js','/studio.js']){
 files[file]=files[file].replaceAll('500 MB','100 MB').replaceAll('524288000','100000000')
 .replaceAll('在此电脑加密保存，重启后自动恢复','在云端加密保存，下次登录自动恢复')
 .replaceAll('本地工作空间','云端工作空间').replaceAll('本机加密保存','云端加密保存')
 .replaceAll('本地登录配置','云端登录配置').replaceAll('本地数据','数据')
 .replaceAll('请在原 Windows 用户下启动或重新填写 Token','请重新填写 Token')
 .replaceAll('当前连接仅在本次服务运行期间有效','当前连接有效期为 12 小时')
}
// Local server keeps its browser adapter. Deployed Workers handle image jobs directly.
files['/image.js']=files['/image.js'].replace(/<div class="card" id="canvas-one"[\s\S]*?<div class="card">/,'<div class="card">').replace('本机接单与素材账号','素材库账号（生图自动分配）')
files['/studio.js']=files['/studio.js'].split('function mountCanvasOne(')[0].replace("if(imageMode&&isAdmin)mountCanvasOne(q('#canvas-one'),q('#image-account'))",'').replace('共享画布','云端单图')
files['/topics.js']=files['/topics.js'].replace('等待授权画布接单',`等待可用账号 · 每个账号最多同时生成 ${PER_ACCOUNT} 张图片`)
writeFileSync('cloud/site.generated.mjs','export default '+JSON.stringify(files))
const grow=process.argv.includes('--videogrow')
const domain=grow?'videogrowai.com':'xmyctk.com'
const name=grow?'videogrow-studio':'xmyctk'
const {account,db}=JSON.parse(read(grow?'private/videogrow-target.json':'private/cloud-target.json').replace(/^\uFEFF/,''))
const config={name,main:'cloud/worker.mjs',account_id:account,compatibility_date:'2025-12-01',compatibility_flags:['nodejs_compat'],workers_dev:true,preview_urls:false,d1_databases:[{binding:'DB',database_name:name+'-production',database_id:db}]}
if(grow){
 config.services=[{binding:'TKAI',service:'tkaitool',entrypoint:'VideoGrowBridge'}]
 config.workers_dev=false
 config.ratelimits=[{name:'MUSE_POLL',namespace_id:'519257',simple:{limit:60,period:60}}]
 config.r2_buckets=[{binding:'MUSE_MEDIA',bucket_name:'videogrow-studio-muse'}]
}
if(process.argv.includes('--live')){
 config.triggers={crons:['* * * * *']}
 config.workers_dev=false
 config.routes=[domain+'/*','www.'+domain+'/*'].map(pattern=>({pattern,zone_name:domain}))
}
writeFileSync(grow?'wrangler.videogrow.jsonc':'wrangler.jsonc',JSON.stringify(config,null,2))
