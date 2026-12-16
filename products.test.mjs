import {productFiles} from './products.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {productSchema,products} from './products.mjs'
test('team product library, access, search, image retrieval and stale edits',async t=>{
 const db=new DatabaseSync(':memory:')
 db.exec(productSchema)
 t.after(()=>db.close())
 const admin={role:'admin'},reader={role:'user',policy:{features:[]}}
 const call=(op,d={},s=admin)=>products(db,'/studio/product'+op,d,s)
 const photo='data:image/jpeg;base64,/9j/AA=='
 const minimal={name:'测试产品',photo,thumb:photo}
 await assert.rejects(call('-save',{...minimal,name:' '},reader),/产品名称/)
 await assert.rejects(call('-save',minimal,reader),/商品 ID/)
 const product={name:'便携榨汁杯',sku:'123456789123456789',benefit:'便携',description:'随身携带',audience:'上班族',scene:'清晨',thumb:photo,photo}
 await assert.rejects(call('-save',product,{...reader,reset:true}),{status:403})
 await assert.rejects(call('s',{},null),{status:403})
 await assert.rejects(call('-save',{...product,photo:undefined,thumb:undefined},reader),/主图/)
 db.exec("INSERT INTO products(id,name,benefit,photo,edited) VALUES('old','legacy','demo','',1)")
 await assert.rejects(call('-save',{id:'old',name:'legacy',sku:'1',description:'demo',benefit:'demo',edited:1},reader),/主图/)
 await call('-delete',{id:'old',edited:1},reader)
 await assert.rejects(call('-save',{...product,titles:['x'.repeat(201)]}),/产品标题/)
 await assert.rejects(call('-save',{...product,titles:['a\nb']}),/产品标题/)
 const {id}=await call('-save',{...product,titles:[' First ','Second','','First']},reader)
 const [item]=(await call('s',{search:'清晨'},reader)).items
 await assert.rejects(call('-save',{...item,photo:'',thumb:''},reader),/主图/)
 assert.deepEqual(item.titles,['First','Second'])
 assert.equal(item.sku,product.sku)
 assert.equal(item.photo,undefined)
 assert.equal((await call('-photo',item,reader)).photo,photo)
 await assert.rejects(call('-delete',{...item,edited:1},reader))
 await assert.rejects(call('-save',{...item,edited:1}))
 await call('-save',{...item,benefit:'一杯两用'},reader)
 const [latest]=(await call('s',{search:'两用'})).items
 assert.equal(latest.id,id)
 assert.equal((await call('-photo',latest)).photo,photo)
 const first={photo,thumb:photo},second={photo:photo.replace('AA','BA'),thumb:photo.replace('AA','BA')}
 for(const photos of [[],Array(5).fill(first),[first,{}]])await assert.rejects(call('-save',{...latest,photos},reader))
 assert.deepEqual(latest.titles,['First','Second'])
 await call('-save',{...latest,titles:[],photos:[second,first,first,first]},reader)
 const [multi]=(await call('s')).items
 assert.deepEqual(multi.titles,[])
 assert.equal(multi.thumb,second.thumb)
 assert.deepEqual(await call('-photo',{...multi,thumbsOnly:true}),{thumbs:[second.thumb,first.thumb,first.thumb,first.thumb]})
 assert.equal(multi.photoCount,4)
 assert.deepEqual(await productFiles(db,[multi],'movie',reader),[second.photo,first.photo,first.photo])
 assert.deepEqual(await productFiles(db,[multi],'image',reader),[second.photo,first.photo,first.photo,first.photo])
 assert.deepEqual(await call('-photo',{...multi,preview:true,coverOnly:true}),{photo:second.photo,count:4})
 assert.equal((await call('-photo',multi)).photo,second.photo)
 assert.deepEqual((await call('-photo',{...multi,all:true})).photos,[second,first,first,first])
 await call('-save',{...multi,photos:[first]},reader)
 await call('-delete',(await call('s')).items[0],reader)
 assert.equal((await call('s')).items.length,0)
})
