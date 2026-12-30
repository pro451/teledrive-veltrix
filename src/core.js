export const PART_SIZE=1900*1024*1024;
/* Telegram Bot API hard limits: sendDocument uploads max 50 MB, getFile
   downloads max 20 MB. Bot parts are 49 MiB to stay safely under 50 MB. */
export const BOT_PART_SIZE=49*1024*1024;
export const BOT_UPLOAD_LIMIT=50*1024*1024;
export const BOT_DOWNLOAD_LIMIT=20*1024*1024;
export function formatBytes(n){if(!Number.isFinite(n)||n<0)return'—';const u=['B','KB','MB','GB','TB'];let i=0;while(n>=1024&&i<u.length-1){n/=1024;i++}return `${n.toFixed(n>=100||i===0?0:1)} ${u[i]}`}
export function splitPlan(size,partSize=PART_SIZE){if(size<=0)return[{index:0,start:0,end:0,size:0}];const out=[];for(let s=0,i=0;s<size;s+=partSize,i++)out.push({index:i,start:s,end:Math.min(size,s+partSize),size:Math.min(partSize,size-s)});return out}
export function safeName(name){return String(name||'file').replace(/[\\/:*?"<>|]/g,'_').slice(0,180)||'file'}
export function encodeMeta(m){return 'TDV1:'+btoa(unescape(encodeURIComponent(JSON.stringify(m))))}
export function parseMeta(text){try{if(!text||!text.startsWith('TDV1:'))return null;return JSON.parse(decodeURIComponent(escape(atob(text.slice(5).trim()))))}catch{return null}}
export function groupFiles(items){const groups=new Map();for(const it of items){const key=it.meta?.id||('msg-'+it.id);if(!groups.has(key))groups.set(key,{key,name:it.meta?.name||it.name,folder:it.meta?.folder||'/',size:it.meta?.size??it.size,enc:!!it.meta?.enc,parts:[],date:it.date});groups.get(key).parts.push(it)}for(const g of groups.values())g.parts.sort((a,b)=>(a.meta?.part||0)-(b.meta?.part||0));return[...groups.values()].sort((a,b)=>b.date-a.date)}
export function foldersOf(groups,extra=[]){const s=new Set(['/',...extra]);for(const g of groups)s.add(g.folder||'/');return[...s].sort()}
/* ---- Bot mode helpers (pure, tested) ---- */
export function validBotToken(t){return /^\d{5,}:[A-Za-z0-9_-]{30,}$/.test(String(t||'').trim())}
export function botPartPlan(size){return splitPlan(size,BOT_PART_SIZE)}
export function botDownloadable(partSize){return partSize<=BOT_DOWNLOAD_LIMIT}
/* Pick the most recent chat that talked to the bot (private /start, group or
   channel post) from a getUpdates result array. Returns {chatId,title,type} or null. */
export function extractChatId(updates){
  if(!Array.isArray(updates))return null;
  let best=null;
  for(const u of updates){
    const msg=u.message||u.channel_post||u.edited_message||u.my_chat_member||u.chat_member;
    const chat=msg?.chat;if(!chat||chat.id==null)continue;
    const date=msg.date||u.update_id||0;
    if(!best||date>=best.date)best={chatId:chat.id,title:chat.title||chat.username||chat.first_name||String(chat.id),type:chat.type||'private',date};
  }
  return best?{chatId:best.chatId,title:best.title,type:best.type}:null;
}
/* Documents visible in getUpdates (files user sent/forwarded to the bot) →
   index items, so they can be re-imported if the local index is lost. */
export function botDocsFromUpdates(updates){
  const out=[];if(!Array.isArray(updates))return out;
  for(const u of updates){
    const msg=u.message||u.channel_post;const doc=msg?.document;if(!doc?.file_id)continue;
    out.push({id:msg.message_id,fileId:doc.file_id,name:doc.file_name||'file',size:doc.file_size||0,date:(msg.date||0)*1000,meta:parseMeta(msg.caption||''),chatId:msg.chat?.id});
  }
  return out;
}
