import {check} from './auth.mjs'
import {permit} from '../permissions.mjs'
import {publicationSources} from '../studio-service.mjs'

export function anchorAdmin(s){
 return s?.role==='admin'&&!s.reset
}

export function anchorPage(html,enabled){
 return enabled?html:html.replace(/<!--anchor-admin-->[\s\S]*?<!--\/anchor-admin-->/g,'')
}

export async function onePublish({s,d,db,v,bridge,verify,download}){
 permit(anchorAdmin(s))
 check(bridge,'挂锚点发布尚未连接',503)
 const subject=v.mac('videogrow:publish:'+s.id)
 const {action,code,cursor,page,taskId,campaignId,creatorConnectionId,anchorId,requestId,caption,duration,scheduleAt}=d
 check(['bind','unbind','status','projects','accounts','prepare','join','submit','history','cancel','sync'].includes(action),'操作无效')
 const sync=action==='sync'
 if(sync&&!await db.first("SELECT 1 FROM jobs WHERE owner=? AND account='tkai' AND json_extract(entry,'$.status')=0 LIMIT 1",s.id))return {changed:false}
 const payload={action:sync?'history':action,code,cursor,page,taskId,campaignId,creatorConnectionId,anchorId,requestId,caption,duration,scheduleAt}
 let video
 if(action==='submit'){
   check(typeof caption==='string'&&caption.length<=2200&&Number.isFinite(duration)&&duration>=3&&duration<=600,'请检查时长和文案')
   check(typeof requestId==='string'&&/^[a-f0-9-]{36}$/.test(requestId)&&Number.isSafeInteger(scheduleAt)&&scheduleAt>=0,'任务或时间无效')
   const sources=await publicationSources(db,s,{kind:'movie',sources:d.sources,video:d.video})
   check(sources?.length===1,'请在生成结果选择视频')
   video=await download(sources[0])
   check(video.size>0&&video.size<=95*1024*1024,'视频需要有明确大小且不能超过 95 MB')
   payload.size=video.size
   await db.run('INSERT OR IGNORE INTO jobs VALUES(?,?,?,?)',s.id,'tkai',requestId,JSON.stringify({sources,status:0}))
   const old=await db.first("SELECT entry FROM jobs WHERE owner=? AND account='tkai' AND id=?",s.id,requestId)
   check(JSON.stringify(JSON.parse(old.entry).sources)===JSON.stringify(sources),'素材已变化，请重新选择')
 }
 await verify()
 const result=await bridge.execute(subject,payload,video?.stream)
 check(!result.error,result.error)
 if(action==='history'||sync){
   const published=result.tasks.filter(t=>t.status==='published')
   const updates=published.length?await db.batch(published.map(t=>db.sql("UPDATE jobs SET entry=json_set(entry,'$.status',3) WHERE owner=? AND account='tkai' AND id=? AND json_extract(entry,'$.status')<>3",s.id,t.requestId))):[]
   if(sync)return {changed:updates.some(r=>r?.meta?.changes>0)}
 }
 return result
}
