export const PART_SIZE=1900*1024*1024;
export function formatBytes(n){if(!Number.isFinite(n)||n<0)return'—';const u=['B','KB','MB','GB','TB'];let i=0;while(n>=1024&&i<u.length-1){n/=1024;i++}return `${n.toFixed(n>=100||i===0?0:1)} ${u[i]}`}
export function splitPlan(size,partSize=PART_SIZE){if(size<=0)return[{index:0,start:0,end:0,size:0}];const out=[];for(let s=0,i=0;s<size;s+=partSize,i++)out.push({index:i,start:s,end:Math.min(size,s+partSize),size:Math.min(partSize,size-s)});return out}
export function safeName(name){return String(name||'file').replace(/[\\/:*?"<>|]/g,'_').slice(0,180)||'file'}
export function encodeMeta(m){return 'TDV1:'+btoa(unescape(encodeURIComponent(JSON.stringify(m))))}
export function parseMeta(text){try{if(!text||!text.startsWith('TDV1:'))return null;return JSON.parse(decodeURIComponent(escape(atob(text.slice(5).trim()))))}catch{return null}}
export function groupFiles(items){const groups=new Map();for(const it of items){const key=it.meta?.id||('msg-'+it.id);if(!groups.has(key))groups.set(key,{key,name:it.meta?.name||it.name,folder:it.meta?.folder||'/',size:it.meta?.size??it.size,enc:!!it.meta?.enc,parts:[],date:it.date});groups.get(key).parts.push(it)}for(const g of groups.values())g.parts.sort((a,b)=>(a.meta?.part||0)-(b.meta?.part||0));return[...groups.values()].sort((a,b)=>b.date-a.date)}
export function foldersOf(groups,extra=[]){const s=new Set(['/',...extra]);for(const g of groups)s.add(g.folder||'/');return[...s].sort()}
