import {randomUUID,createHash} from 'node:crypto'
import {permit} from './permissions.mjs'
export const productSchema="CREATE TABLE IF NOT EXISTS products(id TEXT PRIMARY KEY,name TEXT NOT NULL,sku TEXT,benefit TEXT,audience TEXT,scene TEXT,thumb TEXT,photo TEXT,edited INTEGER NOT NULL,marketing TEXT)"
const check=(ok,msg)=>{if(!ok)throw Error(msg)}
function clean(raw){
 return [...new Set(raw.split(/\r?\n/).map(v=>v.replace(/https?:\/\/\S+/gi,'').replace(/\s+/g,' ').trim()).filter(Boolean))].join('\n')
}
function discountOnly(offer){
 const discount=String(offer?.discount??'').trim()
 if(!discount)return undefined
 check(/^\d{1,2}(\.\d{1,2})?$/.test(discount)&&+discount>0&&+discount<100,'减价幅度须大于 0、小于 100，最多两位小数')
 return {discount}
}
async function marketing(d,benefit,previous,summarize){
 const description=String(d.description??'').trim()
 check(description&&description.length<=10000,'商品描述必填，最多 10000 字')
 const offer=discountOnly(d.offer)
 const source={benefit:clean(benefit),description:clean(description)}
 check(source.benefit&&source.description,'请填写有效的核心卖点和商品描述')
 const fingerprint=createHash('sha256').update(JSON.stringify(source)).digest('hex')
 const local=clean(source.benefit+'\n'+source.description)
 let profile=String(d.manualProfile??'').trim()
 if(!profile&&previous.fingerprint===fingerprint)profile=previous.profile
 if(!profile){
   if(source.description.length<=300&&local.length<=400)profile=local
   else{
     check(summarize,'请手动填写精简档案')
     profile=await summarize(source)
   }
 }
 check(typeof profile==='string'&&profile.trim()&&profile.length<=400,'精简档案最多 400 字')
 return JSON.stringify({description,offer,profile,fingerprint})
}
export async function products(db,path,d,user,summarize){
 permit(user&&!user.reset&&['admin','user'].includes(user.role))
 if(path==='/studio/products'){
   const q=String(d.search||'').trim().slice(0,100)
   const page=Number(d.page||1)
   check(Number.isSafeInteger(page)&&page>=1&&page<100000,'页码无效')
   const rows=await db.prepare("SELECT id,name,sku,benefit,audience,scene,thumb,edited,marketing,CASE WHEN substr(photo,1,1)='[' THEN json_array_length(photo) WHEN photo IS NOT NULL AND photo<>'' THEN 1 ELSE 0 END AS photoCount FROM products WHERE instr(lower(name||' '||sku||' '||benefit||' '||audience||' '||scene),lower(?))>0 ORDER BY edited DESC,id LIMIT 25 OFFSET ?").all(q,(page-1)*24)
   return {items:rows.slice(0,24).map(({marketing,...row})=>{
     const {description='',profile,offer}=JSON.parse(marketing||'{}')
     const discount=offer?.discount
     return {...row,description,profile,offer:discount?{discount,...(offer.until?{until:offer.until}:{})}:undefined}
   }),more:rows.length>24}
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
   const existing=d.id?await db.prepare('SELECT marketing,audience,scene,length(photo) AS size FROM products WHERE id=? AND edited=?').get(id,d.edited):null
   check(!d.id||existing,'产品已变更，请刷新后再试')
   const fields=['name','sku','benefit','audience','scene'].map(k=>String(d[k]??existing?.[k]??'').trim())
   check(fields[0]&&fields.every((v,i)=>v.length<=[80,64,350,160,180][i]),'请填写产品名称，并检查字段长度')
   check(/^\d{1,64}$/.test(fields[1]),'商品 ID 必填，只允许数字')
   check(fields[2],'请填写核心卖点')
   const keep=d.id&&d.photo===undefined&&d.photos===undefined
   let photo,thumb
   if(keep){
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
   const info=await marketing(d,fields[2],JSON.parse(existing?.marketing||'{}'),summarize)
   if(!d.id)out=await db.prepare('INSERT INTO products(id,name,sku,benefit,audience,scene,thumb,photo,edited,marketing) VALUES(?,?,?,?,?,?,?,?,?,?)').run(id,...fields,thumb,photo,now,info)
   else{
     out=await db.prepare('UPDATE products SET name=?,sku=?,benefit=?,audience=?,scene=?,edited=?,marketing=?'+(keep?'':',thumb=?,photo=?')+' WHERE id=? AND edited=?').run(...fields,now,info,...(keep?[]:[thumb,photo]),id,d.edited)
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
