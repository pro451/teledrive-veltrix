import {TelegramClient,Api} from 'teleproto';
import {StringSession} from 'teleproto/sessions';
import {CustomFile} from 'teleproto/client/uploads';
import {formatBytes,splitPlan,safeName,encodeMeta,parseMeta,groupFiles,foldersOf,PART_SIZE} from './core.js';
const $=s=>document.querySelector(s);let client=null,groups=[],folder='/',navMode='drive',extraFolders=JSON.parse(localStorage.getItem('tdv_folders')||'[]');
const store={get k(){return JSON.parse(localStorage.getItem('tdv_cfg')||'{}')},set k(v){localStorage.setItem('tdv_cfg',JSON.stringify(v))}};
function log(m){$('#status').textContent=m;console.log(m)}
function show(id){document.querySelectorAll('.screen').forEach(e=>e.classList.add('hidden'));$(id).classList.remove('hidden')}
async function promptUI(label,type='text',otp=false){return new Promise(res=>{const box=$('#prompt');box.classList.remove('hidden');$('#promptLabel').textContent=label;
 const inp=$('#promptInput'),boxes=[...document.querySelectorAll('#otpBoxes input')];
 $('#otpBoxes').classList.toggle('hidden',!otp);inp.classList.toggle('hidden',otp);
 $('#promptHint').textContent=otp?'Telegram sent this code to your Telegram app / SMS. It expires soon — never share it.':'';
 $('#promptOk').textContent=otp?'Verify code →':'OK';
 if(otp){boxes.forEach(b=>b.value='');boxes[0].focus();
  boxes.forEach((b,i)=>{b.oninput=()=>{b.value=b.value.replace(/\D/g,'').slice(-1);if(b.value&&i<4)boxes[i+1].focus();if(boxes.every(x=>x.value))done()};
   b.onkeydown=e=>{if(e.key==='Backspace'&&!b.value&&i>0)boxes[i-1].focus()};
   b.onpaste=e=>{e.preventDefault();const t=(e.clipboardData.getData('text')||'').replace(/\D/g,'').slice(0,5);t.split('').forEach((c,j)=>boxes[j].value=c);if(t.length===5)done()}})}
 else{inp.type=type;inp.value='';inp.focus()}
 let finished=false;function done(){if(finished)return;finished=true;box.classList.add('hidden');res(otp?boxes.map(b=>b.value).join(''):inp.value)}
 $('#promptOk').onclick=done;inp.onkeydown=e=>{if(e.key==='Enter')done()}})}
async function connect(){
 const apiId=parseInt($('#apiId').value),apiHash=$('#apiHash').value.trim(),phone=$('#phone').value.trim();
 if(!apiId||!apiHash)return log('Enter api_id and api_hash from my.telegram.org');
 store.k={apiId,apiHash,phone,session:store.k.session||'',target:store.k.target||'me'};
 client=new TelegramClient(new StringSession(store.k.session),apiId,apiHash,{connectionRetries:5});
 log('Connecting to Telegram…');
 await client.start({phoneNumber:async()=>phone||await promptUI('Phone number (+974…)','tel'),password:async()=>await promptUI('Two-step verification password','password'),phoneCode:async()=>await promptUI('Enter the OTP code','text',true),onError:e=>log('Login error: '+e.message)});
 store.k={...store.k,session:client.session.save()};
 log('Signed in. Loading drive…');show('#drive');await loadTargets();await refresh();
}
async function loadTargets(){
 const sel=$('#target');sel.innerHTML='<option value="me">Saved Messages</option>';
 try{const dialogs=await client.getDialogs({limit:100});for(const d of dialogs){if(d.isChannel){const o=document.createElement('option');o.value=String(d.id);o.textContent='Channel: '+d.title;sel.appendChild(o)}}}catch(e){}
 sel.value=store.k.target||'me';if(!sel.value)sel.value='me';
}
function entity(){return $('#target').value==='me'?'me':BigInt($('#target').value)}
async function createChannel(){
 const name=await promptUI('Private channel name','text')||'TeleVault Drive';
 log('Creating private channel…');
 const res=await client.invoke(new Api.channels.CreateChannel({title:name,about:'TeleVault by Veltrix Solutions — private file drive',megagroup:false}));
 const chat=res.chats?.[0];log('Channel created: '+name);await loadTargets();if(chat)$('#target').value=String(chat.id);store.k={...store.k,target:$('#target').value};await refresh();
}
async function refresh(){
 if(!client)return;log('Listing files…');const items=[];
 for await(const msg of client.iterMessages(entity(),{limit:500})){
   const doc=msg.media?.document;if(!doc)continue;
   let name='file';for(const a of doc.attributes||[]){if(a.fileName)name=a.fileName}
   items.push({id:msg.id,name,size:Number(doc.size||0),date:msg.date*1000,meta:parseMeta(msg.message||''),msg});
 }
 groups=groupFiles(items);render();log(`${groups.length} files · ${formatBytes(groups.reduce((s,g)=>s+(g.size||0),0))}`);
}
function render(){
 const q=$('#search').value.toLowerCase();
 $('#folders').innerHTML=foldersOf(groups,extraFolders).map(f=>`<button class="folder ${f===folder?'on':''}" data-f="${f}">${f==='/'?'🏠 Home':f}</button>`).join('');
 document.querySelectorAll('.folder').forEach(b=>b.onclick=()=>{folder=b.dataset.f;render()});
 let list=groups.filter(g=>(g.folder===folder||q)&&g.name.toLowerCase().includes(q));
 if(navMode==='recent')list=[...list].sort((a,b)=>b.date-a.date);
 $('#countText').textContent=list.length+' item'+(list.length===1?'':'s');
 $('#storageText').textContent=formatBytes(groups.reduce((s,g)=>s+(g.size||0),0))+' in this drive';
 $('#meterFill').style.width=Math.min(100,4+groups.length)+'%';
 $('#crumbPath').textContent=folder;
 $('#files').innerHTML=list.length?list.map((g,i)=>`<article class="file"><div class="thumb" data-thumb="${g.key}">${g.enc?'🔐':iconFor(g.name)}</div><div class="grow"><b>${escapeHtml(g.name)}</b><small>${formatBytes(g.size)} · ${g.parts.length} part${g.parts.length>1?'s':''} · ${new Date(g.date).toLocaleDateString()}</small></div><button data-dl="${g.key}">Download</button><button class="danger" data-del="${g.key}">Delete</button></article>`).join(''):'<p class="empty">No files here yet. Smash Upload.</p>';
 document.querySelectorAll('[data-dl]').forEach(b=>b.onclick=()=>download(groups.find(g=>g.key===b.dataset.dl)));
 loadThumbs();
 document.querySelectorAll('[data-del]').forEach(b=>b.onclick=()=>del(groups.find(g=>g.key===b.dataset.del)));
}
const iconFor=n=>/\.(png|jpe?g|gif|webp|svg)$/i.test(n)?'🖼️':/\.(mp4|mov|mkv|webm)$/i.test(n)?'🎬':/\.(mp3|wav|ogg)$/i.test(n)?'🎵':/\.pdf$/i.test(n)?'📕':/\.(zip|rar|7z)$/i.test(n)?'🗜️':/\.(apk)$/i.test(n)?'🤖':'📄';
const thumbCache=new Map();
function loadThumbs(){
 const els=document.querySelectorAll('[data-thumb]');
 const io=new IntersectionObserver(async entries=>{
  for(const e of entries){if(!e.isIntersecting)continue;io.unobserve(e.target);
   const g=groups.find(x=>x.key===e.target.dataset.thumb);if(!g||g.enc)continue;
   if(!/\.(png|jpe?g|gif|webp|mp4|mov|mkv|webm|pdf)$/i.test(g.name))continue;
   try{
     if(!thumbCache.has(g.key)){
       const data=await client.downloadMedia(g.parts[0].msg,{thumb:0});
       if(!data)continue;
       thumbCache.set(g.key,URL.createObjectURL(new Blob([data],{type:'image/jpeg'})));
     }
     e.target.innerHTML=`<img alt="" src="${thumbCache.get(g.key)}">`;
   }catch(err){/* keep icon */}
  }},{rootMargin:'200px'});
 els.forEach(el=>io.observe(el));
}
const escapeHtml=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
async function deriveKey(password,salt){const base=await crypto.subtle.importKey('raw',new TextEncoder().encode(password),'PBKDF2',false,['deriveKey']);return crypto.subtle.deriveKey({name:'PBKDF2',salt,iterations:210000,hash:'SHA-256'},base,{name:'AES-GCM',length:256},false,['encrypt','decrypt'])}
async function encryptBlob(blob,password){const salt=crypto.getRandomValues(new Uint8Array(16)),iv=crypto.getRandomValues(new Uint8Array(12));const key=await deriveKey(password,salt);const ct=await crypto.subtle.encrypt({name:'AES-GCM',iv},key,await blob.arrayBuffer());return new Blob([salt,iv,ct])}
async function decryptBlob(blob,password){const buf=await blob.arrayBuffer();const salt=new Uint8Array(buf.slice(0,16)),iv=new Uint8Array(buf.slice(16,28));const key=await deriveKey(password,salt);const pt=await crypto.subtle.decrypt({name:'AES-GCM',iv},key,buf.slice(28));return new Blob([pt])}
/* ---- Upload queue: sequential, 1.9GB parts, streamed 512KB chunks (low RAM),
   resume via localStorage job record, dedupe by name+size+folder ---- */
const CHUNK=512*1024;let queue=[],qRunning=false,qPaused=false;
const jobsStore={get all(){try{return JSON.parse(localStorage.getItem('tdv_jobs')||'{}')}catch{return{}}},
 save(v){localStorage.setItem('tdv_jobs',JSON.stringify(v))}};
const jobKey=f=>`${f.name}|${f.size}|${f.lastModified||0}|${folder}|${$('#target').value}`;
function renderQueue(){
 $('#queue').classList.toggle('hidden',!queue.length);
 $('#qInfo').textContent=queue.length?`${queue.filter(j=>j.state==='done').length}/${queue.length} done · one at a time`:'';
 $('#qPause').textContent=qPaused?'Resume':'Pause';
 $('#qItems').innerHTML=queue.map(j=>`<div class="qitem"><div class="row"><b>${escapeHtml(j.file.name)}</b><small>${j.state}${j.note?' · '+escapeHtml(j.note):''}</small></div><div class="qbar"><i style="width:${j.pct||0}%"></i></div><small>${formatBytes(j.sent||0)} / ${formatBytes(j.file.size)}${j.parts>1?` · part ${Math.min(j.part+1,j.parts)}/${j.parts}`:''}${j.eta?' · '+j.eta:''}</small></div>`).join('');
}
async function waitWhilePaused(){while(qPaused)await new Promise(r=>setTimeout(r,400))}
async function sendPartStreaming(slice,partName,caption,onBytes){
 if(slice.size<=10*1024*1024){ // small: buffered path is fine
   const buf=Buffer.from(await slice.arrayBuffer());
   await client.sendFile(entity(),{file:new CustomFile(partName,slice.size,'',buf),caption,forceDocument:true,progressCallback:p=>onBytes(p*slice.size)});
   return;
 }
 const fileId=BigInt(Math.floor(Math.random()*Number.MAX_SAFE_INTEGER));
 const total=Math.ceil(slice.size/CHUNK);let sent=0;
 for(let i=0;i<total;i++){
   await waitWhilePaused();
   const chunk=slice.slice(i*CHUNK,Math.min(slice.size,(i+1)*CHUNK));
   const bytes=Buffer.from(await chunk.arrayBuffer());
   let ok=false,err;
   for(let attempt=0;attempt<4&&!ok;attempt++){
     try{await client.invoke(new Api.upload.SaveBigFilePart({fileId,filePart:i,fileTotalParts:total,bytes}));ok=true}
     catch(e){err=e;await new Promise(r=>setTimeout(r,1500*(attempt+1)))}
   }
   if(!ok)throw err||new Error('chunk upload failed');
   sent+=chunk.size;onBytes(sent);
 }
 await client.sendFile(entity(),{file:new Api.InputFileBig({id:fileId,parts:total,name:partName}),caption,forceDocument:true});
}
async function runJob(job){
 const file=job.file;job.state='uploading';renderQueue();
 let blob=file,name=safeName(file.name),enc=$('#encrypt').checked;
 if(enc){const pw=await promptUI('Encryption password (forget = lost forever)','password');if(!pw){job.state='skipped';return}
   log('Encrypting '+name+'…');blob=await encryptBlob(file,pw);name+='.tdv'}
 const plan=splitPlan(blob.size);job.parts=plan.length;
 const key=jobKey(file),all=jobsStore.all;
 let rec=(!enc&&all[key])||{id:Date.now().toString(36)+Math.random().toString(36).slice(2,8),done:[]};
 if(rec.done.length)job.note=`resuming — ${rec.done.length}/${plan.length} parts already in Telegram, skipped`;
 const doneBytes=plan.filter(p=>rec.done.includes(p.index)).reduce((a,p)=>a+p.size,0);
 job.sent=doneBytes;const t0=Date.now();let sessionSent=0;
 for(const part of plan){
   job.part=part.index;
   if(rec.done.includes(part.index)){renderQueue();continue}
   await waitWhilePaused();
   const partName=plan.length>1?`${name}.part${String(part.index+1).padStart(3,'0')}`:name;
   log(`Uploading ${name} — part ${part.index+1}/${plan.length} (${formatBytes(part.size)})`);
   await sendPartStreaming(blob.slice(part.start,part.end),partName,
     encodeMeta({id:rec.id,name:file.name,folder,size:file.size,part:part.index,parts:plan.length,enc}),
     sentInPart=>{job.sent=doneBytes+plan.slice(0,part.index).filter(p=>!rec.done.includes(p.index)).reduce((a,p)=>a+p.size,0)+sentInPart;
       job.pct=Math.round(job.sent/blob.size*100);$('#progress').value=job.pct;
       sessionSent=job.sent-doneBytes;const el=(Date.now()-t0)/1000;
       if(sessionSent>CHUNK&&el>2){const rate=sessionSent/el;job.eta=`${formatBytes(rate)}/s · ~${Math.ceil((blob.size-job.sent)/rate/60)} min left`}
       renderQueue()});
   rec.done.push(part.index);
   if(!enc){const a=jobsStore.all;a[key]=rec;jobsStore.save(a)}
   job.pct=Math.round((doneBytes+plan.slice(0,part.index+1).filter(p=>!rec.done.slice(0,-1).includes(p.index)).reduce((a,p)=>a+p.size,0))/blob.size*100);
   renderQueue();
 }
 if(!enc){const a=jobsStore.all;delete a[key];jobsStore.save(a)}
 job.state='done';job.pct=100;job.sent=file.size;job.eta='';renderQueue();
}
async function processQueue(){
 if(qRunning)return;qRunning=true;
 while(queue.some(j=>j.state==='queued')){
   const job=queue.find(j=>j.state==='queued');
   try{await runJob(job)}catch(e){job.state='failed';job.note=e.message+' — re-add same file to resume';log('Upload failed: '+e.message);renderQueue()}
 }
 qRunning=false;$('#progress').value=0;await refresh().catch(()=>{});
 log('Queue finished.');
}
function upload(files){
 for(const file of files){
   if(queue.some(j=>jobKey(j.file)===jobKey(file)&&j.state!=='done'&&j.state!=='failed')){log('Already in queue: '+file.name);continue}
   const dupe=groups.find(g=>g.name===file.name&&g.size===file.size&&g.folder===folder&&g.parts.length>=(g.parts[0]?.meta?.parts||1));
   const resumable=!!jobsStore.all[jobKey(file)];
   if(dupe&&!resumable){log('Duplicate skipped (already in drive): '+file.name);continue}
   queue.push({file,state:'queued',pct:0,sent:0,part:0,parts:splitPlan(file.size).length,note:resumable?'resume found':''});
 }
 renderQueue();processQueue();
}
async function download(g){
 if(!g)return;const chunks=[];
 for(const [i,p] of g.parts.entries()){log(`Downloading ${g.name} part ${i+1}/${g.parts.length}…`);const data=await client.downloadMedia(p.msg,{progressCallback:(done,total)=>{$('#progress').value=Number(done)/Number(total)*100}});chunks.push(data)}
 let blob=new Blob(chunks);
 if(g.enc){const pw=await promptUI('Encryption password','password');try{blob=await decryptBlob(blob,pw)}catch{return log('Wrong password — cannot decrypt')}}
 const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=safeName(g.name);window.__tdvName=safeName(g.name);a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000);$('#progress').value=0;log('Downloaded '+g.name);
}
async function del(g){if(!g||!confirm('Delete '+g.name+' from Telegram?'))return;await client.deleteMessages(entity(),g.parts.map(p=>p.id),{revoke:true});await refresh()}
function init(){
 const c=store.k;$('#apiId').value=c.apiId||'';$('#apiHash').value=c.apiHash||'';$('#phone').value=c.phone||'';
 $('#connect').onclick=()=>connect().catch(e=>log('Error: '+e.message));
 $('#refresh').onclick=()=>refresh().catch(e=>log(e.message));
 $('#search').oninput=render;
 $('#target').onchange=()=>{store.k={...store.k,target:$('#target').value};refresh()};
 $('#createChannel').onclick=()=>createChannel().catch(e=>log(e.message));
 $('#newFolder').onclick=async()=>{const n=await promptUI('Folder name','text');if(!n)return;const f='/'+n.replace(/^\/+/,'');extraFolders.push(f);localStorage.setItem('tdv_folders',JSON.stringify(extraFolders));folder=f;render()};
 $('#uploadBtn').onclick=()=>$('#fileInput').click();
 $('#fileInput').onchange=e=>upload([...e.target.files]).catch(err=>log('Upload error: '+err.message));
 const dz=$('#drop');dz.ondragover=e=>{e.preventDefault();dz.classList.add('on')};dz.ondragleave=()=>dz.classList.remove('on');dz.ondrop=e=>{e.preventDefault();dz.classList.remove('on');upload([...e.dataTransfer.files]).catch(err=>log(err.message))};
 $('#logout').onclick=()=>{localStorage.removeItem('tdv_cfg');location.reload()};
 $('#qPause').onclick=()=>{qPaused=!qPaused;renderQueue();log(qPaused?'Queue paused (finishes current 512KB chunk).':'Queue resumed.')};
 $('#newBtn').onclick=()=>{if(client)$('#fileInput').click();else $('#apiId').focus()};
 document.querySelectorAll('.nav').forEach(b=>b.onclick=()=>{document.querySelectorAll('.nav').forEach(x=>x.classList.remove('on'));b.classList.add('on');navMode=b.dataset.nav;$('#crumbTitle').textContent=navMode==='recent'?'Recent':navMode==='shared'?'Private channels':'My Drive';if(navMode==='shared'&&client){$('#target').focus();log('Pick a private channel above, or create one.')}render()});
 const setView=v=>{$('#files').className=v;$('#viewGrid').classList.toggle('on',v==='grid');$('#viewList').classList.toggle('on',v==='list');localStorage.setItem('tdv_view',v)};
 $('#viewGrid').onclick=()=>setView('grid');$('#viewList').onclick=()=>setView('list');setView(localStorage.getItem('tdv_view')||'grid');
 if(c.session&&c.apiId)log('Saved session found — tap Connect to resume.');
}
document.addEventListener('DOMContentLoaded',init);
