import test from 'node:test'
import assert from 'node:assert/strict'
import {galleryTask,sameVideoId} from './gallery.mjs'

test('native random BGM is a gallery task boolean and excludes same-video audio',async()=>{
 const sources=[{id:'image',index:0}]
 for(const randomBgm of [true,false]){
   const payload=await galleryTask({sources,randomBgm},{},{
     read:async()=>({bytes:new Uint8Array(1),type:'image/png'}),
     call:async()=>({uploadUrl:'https://cdn.example/upload',resourceUrl:'https://cdn.example/image'}),
     request:async()=>new Response(null)
   })
   assert.deepEqual(payload,{taskType:3,list:[{randomBgm,images:['https://cdn.example/image']}]})
 }
 await assert.rejects(galleryTask({sources,randomBgm:true,videoId:'123',sameVideoVolume:80},{},{}),/只能选择一种/)
 await assert.rejects(galleryTask({sources,randomBgm:'false'},{},{}),/设置无效/)
})

test('image set uploads original files in order and forwards the matching video and zero volume',async()=>{
 const sources=[{id:'two',index:3},{id:'one',index:1}]
 const base={envId:'mobile',markAI:true,scheduleAt:900,videoDesc:'文案',productId:'123'}
 const uploads=[]
 const payload=await galleryTask({sources,videoTitle:'标题',productTitle:'商品',videoId:'https://www.tiktok.com/@user/video/1234567890123456789?lang=en',sameVideoVolume:0},base,{
   read:async ref=>({bytes:Buffer.from(ref.id),type:'image/webp'}),
   call:async(path,params)=>{
     assert.equal(path,'upload/getUrl')
     assert.deepEqual(params,{fileType:'webp'})
     return {uploadUrl:'https://cdn.example/upload',resourceUrl:'https://cdn.example/'+uploads.length}
   },
   request:async(url,options)=>{
     assert.equal(options.method,'PUT')
     uploads.push(options.body.toString())
     return new Response(null)
   }
 })
 assert.deepEqual(uploads,['two','one'])
 assert.deepEqual(payload,{taskType:3,list:[{...base,images:['https://cdn.example/0','https://cdn.example/1'],videoTitle:'标题',productTitle:'商品',videoId:'1234567890123456789',sameVideoVolume:0}]})
})

test('same video accepts ID or TikTok short URL and rejects unrelated redirects and invalid volume',async()=>{
 assert.equal(await sameVideoId('123456'),'123456')
 const short='https://vt.tiktok.com/xyz/'
 assert.equal(await sameVideoId(short,async()=>Response.redirect('https://www.tiktok.com/@name/video/12345')),'12345')
 await assert.rejects(sameVideoId(short,async()=>Response.redirect('https://other.example/video/12345')))
 await assert.rejects(galleryTask({sources:[{id:'a',index:0}],videoId:'123',sameVideoVolume:101},{},{}),/音量/)
})
