import {randomUUID} from 'node:crypto'
import {allowed,permit} from './permissions.mjs'

export const topicSchema="CREATE TABLE IF NOT EXISTS album_topics(id TEXT PRIMARY KEY,owner TEXT NOT NULL,product TEXT NOT NULL,name TEXT NOT NULL,body TEXT NOT NULL,uses INTEGER NOT NULL DEFAULT 0,updated INTEGER NOT NULL,UNIQUE(owner,product,name,body));"
function check(ok,message){if(!ok)throw Error(message)}
export function cleanTopic(topic){
 const {name,body}=topic||{}
 check(typeof name==='string'&&name.trim()&&name.length<=100,'请填写选题名称，最多 100 字符')
 check(typeof body==='string'&&body.trim()&&body.length<=1500,'请填写选题内容，最多 1500 字符')
 return {name:name.trim(),body:body.trim()}
}
export async function saveTopics(db,owner,product,topics,uses=0){
 check(Array.isArray(topics)&&topics.length>=1&&topics.length<=30,'每次可保存 1–30 条选题')
 const values=topics.map(t=>({...cleanTopic(t),id:randomUUID()}))
 await db.prepare(`INSERT INTO album_topics(id,owner,product,name,body,uses,updated)
 SELECT json_extract(value,'$.id'),?,?,json_extract(value,'$.name'),json_extract(value,'$.body'),?,?
 FROM json_each(?) WHERE true
 ON CONFLICT(owner,product,name,body) DO UPDATE SET uses=album_topics.uses+excluded.uses,updated=excluded.updated`)
 .run(owner,product,uses,Date.now(),JSON.stringify(values))
}
export async function topicLibrary(db,d,user){
 permit(allowed(user,'image'))
 const {product,action}=d
 check(typeof product==='string'&&await db.prepare('SELECT id FROM products WHERE id=?').get(product),'请重新选择产品')
 const args=[user.id,product]
 if(action==='save')await saveTopics(db,user.id,product,d.items)
 else if(action==='delete'){
   check(typeof d.id==='string'&&await db.prepare('DELETE FROM album_topics WHERE owner=? AND product=? AND id=? RETURNING id').get(...args,d.id),'选题已变化，请刷新')
 }else check(action==='list','未知选题操作')
 const page=Number(d.page||1)
 check(Number.isSafeInteger(page)&&page>=1&&page<=100000,'页码无效')
 const items=await db.prepare('SELECT id,name,body,uses FROM album_topics WHERE owner=? AND product=? ORDER BY updated DESC,rowid DESC LIMIT 21 OFFSET ?').all(...args,(page-1)*20)
 return {items:items.slice(0,20),more:items.length>20}
}
