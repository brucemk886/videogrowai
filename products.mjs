import {randomUUID} from 'node:crypto'
import {permit} from './permissions.mjs'
export const productSchema="CREATE TABLE IF NOT EXISTS products(id TEXT PRIMARY KEY,name TEXT NOT NULL,sku TEXT,benefit TEXT,audience TEXT,scene TEXT,thumb TEXT,photo TEXT,edited INTEGER NOT NULL,marketing TEXT)"
const check=(ok,msg)=>{if(!ok)throw Error(msg)}
function marketing(d){
 const description=String(d.description??'').trim()
 check(description.length<=1000,'商品描述最多 1000 字')
 const o=d.offer||{}
 const [currency,original,price,discount,until]=['currency','original','price','discount','until'].map(k=>String(o[k]??'').trim())
 const shipping=o.shipping===true
 if(!original&&!price&&!discount&&!until&&!shipping)return JSON.stringify({description})
 check(/^[A-Z]{3}$/.test(currency),'请填写三位大写货币代码')
 check([original,price,discount].every(n=>!n||(/^\d{1,10}(\.\d{1,2})?$/.test(n)&&+n>0))&&+discount<100,'请检查价格和折扣，减价幅度须小于 100%')
 check(!original||price&&+price<+original,'活动价格须低于原价')
 check(!original||!discount||Math.abs(+original*(1-discount/100)-price)<=0.011,'折扣与价格不符')
 check(!until||(/^\d{4}-\d{2}-\d{2}$/.test(until)&&Number.isFinite(Date.parse(until))&&new Date(until).toISOString().startsWith(until)),'请检查截止日期')
 check(price||discount||shipping,'请填写活动价格、折扣或包邮信息')
 return JSON.stringify({description,offer:{currency,original,price,discount,until,shipping}})
}
export async function products(db,path,d,user){
 permit(user&&!user.reset&&['admin','user'].includes(user.role))
 if(path==='/studio/products'){
   const q=String(d.search||'').trim().slice(0,100)
   const page=Number(d.page||1)
   check(Number.isSafeInteger(page)&&page>=1&&page<100000,'页码无效')
   const rows=await db.prepare("SELECT id,name,sku,benefit,audience,scene,thumb,edited,marketing,CASE WHEN substr(photo,1,1)='[' THEN json_array_length(photo) WHEN photo IS NOT NULL AND photo<>'' THEN 1 ELSE 0 END AS photoCount FROM products WHERE instr(lower(name||' '||sku||' '||benefit||' '||audience||' '||scene),lower(?))>0 ORDER BY edited DESC,id LIMIT 25 OFFSET ?").all(q,(page-1)*24)
   return {items:rows.slice(0,24).map(({marketing,...row})=>({...row,...JSON.parse(marketing||'{}')})),more:rows.length>24}
 }
 if(path==='/studio/product-photo'){
   const row=await db.prepare('SELECT photo,thumb FROM products WHERE id=? AND edited=?').get(d.id,d.edited)
   check(row?.photo,'产品图片已变更，请重新选择')
   const photos=row.photo.startsWith('[')?JSON.parse(row.photo):[row]
   if(d.thumbsOnly===true)return {thumbs:photos.map(p=>p.thumb)}
   if(d.preview===true)return {photo:photos[0].photo,count:photos.length,...(d.coverOnly?{}:{thumbs:photos.map(p=>p.thumb)})}
   return d.all?{photos}:{photo:photos[0].photo}
 }
 const id=d.id||randomUUID()
 let out
 if(path==='/studio/product-delete'){
   out=await db.prepare('DELETE FROM products WHERE id=? AND edited=?').run(id,d.edited)
 }else{
   check(path==='/studio/product-save','未知操作')
   const fields=['name','sku','benefit','audience','scene'].map(k=>String(d[k]??'').trim())
   check(fields[0]&&fields.every((v,i)=>v.length<=[80,64,350,160,180][i]),'请填写产品名称，并检查字段长度')
   check(/^\d{0,64}$/.test(fields[1]),'商品 ID 只允许数字')
   const keep=d.id&&d.photo===undefined&&d.photos===undefined
   let photo,thumb
   if(keep){
     const existing=await db.prepare("SELECT length(photo) AS size FROM products WHERE id=? AND edited=?").get(id,d.edited)
     check(existing,'产品已变更，请刷新后再试')
     check(existing.size,'请上传产品主图')
   }else{
     const images=d.photos===undefined?[d]:d.photos
     check(Array.isArray(images)&&images.length&&images.length<=4,'请上传 1 至 4 张产品主图或细节图')
     const clean=images.map(item=>{
       check(item?.photo&&item.thumb,'请上传产品主图')
       check([item.photo,item.thumb].every((v,i)=>typeof v==='string'&&v.length<=[750000,12000][i]&&/^data:image\/jpeg;base64,\/9j\/[a-z0-9+/]+=*$/i.test(v)),'请重新选择产品图片')
       return {photo:item.photo,thumb:item.thumb}
     })
     thumb=clean[0].thumb
     photo=clean.length===1?clean[0].photo:JSON.stringify(clean)
     check(photo.length<=1900000,'图片总大小超限，请压缩后重试')
   }
   const now=Math.max(Date.now(),Number(d.edited||0)+1)
   const info=d.description===undefined&&d.offer===undefined?null:marketing(d)
   if(!d.id)out=await db.prepare('INSERT INTO products(id,name,sku,benefit,audience,scene,thumb,photo,edited,marketing) VALUES(?,?,?,?,?,?,?,?,?,?)').run(id,...fields,thumb,photo,now,info)
   else{
     out=await db.prepare('UPDATE products SET name=?,sku=?,benefit=?,audience=?,scene=?,edited=?,marketing=coalesce(?,marketing)'+(keep?'':',thumb=?,photo=?')+' WHERE id=? AND edited=?').run(...fields,now,info,...(keep?[]:[thumb,photo]),id,d.edited)
   }
 }
 check((out.meta?.changes??out.changes)===1,'产品已变更，请刷新后再试')
 return {id}
}

export async function productFiles(db,refs,kind,user){
 const limit=kind==='movie'?3:4
 check(Array.isArray(refs)&&refs.length<=limit&&new Set(refs.map(p=>p?.id)).size===refs.length,'请检查所选产品数量')
 const sets=[]
 for(const ref of refs){
   check(typeof ref?.id==='string'&&Number.isSafeInteger(ref.edited),'请重新选择产品')
   const {photos}=await products(db,'/studio/product-photo',{id:ref.id,edited:ref.edited,all:true},user)
   sets.push(photos)
 }
 const files=[]
 for(let i=0;i<limit;i++)for(const set of sets){
   if(set[i]?.photo)files.push(set[i].photo)
   if(files.length===limit)return files
 }
 return files
}
