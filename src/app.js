import {TelegramClient,Api} from 'teleproto';
import {StringSession} from 'teleproto/sessions';
import {CustomFile} from 'teleproto/client/uploads';
import {formatBytes,splitPlan,safeName,encodeMeta,parseMeta,groupFiles,foldersOf,PART_SIZE,BOT_PART_SIZE,BOT_DOWNLOAD_LIMIT,validBotToken,botPartPlan,botDownloadable,extractChatId,botDocsFromUpdates} from './core.js';
const $=s=>document.querySelector(s);let client=null,groups=[],folder='/',navMode='drive',extraFolders=JSON.parse(localStorage.getItem('tdv_folders')||'[]');
let mode=localStorage.getItem('tdv_mode')||'otp'; // 'otp' (user account) | 'bot' (BotFather bot)
const botStore={get k(){try{return JSON.parse(localStorage.getItem('tdv_bot')||'{}')}catch{return{}}},set k(v){localStorage.setItem('tdv_bot',JSON.stringify(v))}};
const botIndex={get all(){try{return JSON.parse(localStorage.getItem('tdv_bot_files')||'[]')}catch{return[]}},save(v){localStorage.setItem('tdv_bot_files',JSON.stringify(v))}};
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
 mode='otp';localStorage.setItem('tdv_mode','otp');applyModeUI();
 log('Signed in. Loading drive…');show('#drive');await loadTargets();await refresh();
}
/* ---- Bot mode: plain Bot API over HTTPS, token only on this device.
   Upload sendDocument max 50MB → 49MiB parts sequential. Download getFile
   max 20MB → bigger parts must be saved manually from the bot chat.
   Bots cannot list chat history, so TeleVault keeps a local index of
   file_ids (tdv_bot_files); files forwarded to the bot are re-imported
   from getUpdates. ---- */
async function botApi(method,params={}){
 const token=($('#botToken').value.trim()||botStore.k.token||'');
 if(!validBotToken(token))throw new Error('Paste a valid bot token from @BotFather first');
 const r=await fetch(`https://api.telegram.org/bot${token}/${method}`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(params)});
 const j=await r.json().catch(()=>({}));
 if(!j.ok)throw new Error(j.description||('Bot API error '+r.status));
 return j.result;
}
async function botCheck(){
 const me=await botApi('getMe');
 botStore.k={...botStore.k,token:$('#botToken').value.trim(),username:me.username,botName:me.first_name};
 const link=$('#botOpen');link.href='https://t.me/'+me.username;link.textContent=`2 · Open @${me.username} → press Start, send “hi”`;link.classList.remove('hidden');
 $('#botInfo').textContent=`Bot found: ${me.first_name} (@${me.username}). Now open it, press Start, then Detect.`;
 log('Bot OK: @'+me.username);return me;
}
async function botDetect(){
 if(!botStore.k.username)await botCheck();
 log('Asking Telegram who talked to your bot (getUpdates)…');
 const updates=await botApi('getUpdates',{timeout:0,allowed_updates:['message','channel_post','my_chat_member']});
 const found=extractChatId(updates);
 if(!found){$('#botInfo').textContent='No chat found yet. Open your bot, press Start, send “hi”, then tap Detect again. (If a webhook is set on the bot, getUpdates stays empty.)';log('No chat yet — press Start in your bot first');return null}
 $('#botChatId').value=found.chatId;
 botStore.k={...botStore.k,chatId:found.chatId,chatTitle:found.title};
 $('#botInfo').textContent=`Chat detected: ${found.title} (${found.type}, chat_id ${found.chatId}). Files will be sent there.`;
 log('chat_id detected: '+found.chatId);return found;
}
async function botConnect(){
 const token=$('#botToken').value.trim();
 if(!validBotToken(token))return log('Paste your bot token from @BotFather (/newbot)');
 if(!botStore.k.username||botStore.k.token!==token)await botCheck();
 let chatId=$('#botChatId').value.trim();
 if(!chatId){const f=await botDetect();chatId=f?String(f.chatId):''}
 if(!chatId)return log('Detect your chat first: open bot → Start → “hi” → Detect');
 botStore.k={token,username:botStore.k.username,botName:botStore.k.botName,chatId,chatTitle:botStore.k.chatTitle||''};
 mode='bot';localStorage.setItem('tdv_mode','bot');
 applyModeUI();log(`Bot drive connected: @${botStore.k.username} → chat ${chatId}`);show('#drive');await refresh();
}
function botSendPart(slice,partName,caption,onBytes){
 return new Promise((resolve,reject)=>{
  const {token,chatId}=botStore.k;
  const fd=new FormData();fd.append('chat_id',String(chatId));fd.append('caption',caption);
  fd.append('document',new File([slice],partName,{type:'application/octet-stream'}));
  const xhr=new XMLHttpRequest();
  xhr.open('POST',`https://api.telegram.org/bot${token}/sendDocument`);
  xhr.upload.onprogress=e=>{if(e.lengthComputable)onBytes(Math.min(slice.size,e.loaded))};
  xhr.onload=()=>{let j={};try{j=JSON.parse(xhr.responseText)}catch{}
    if(j.ok&&j.result?.document)return resolve(j.result);
    const retry=j.parameters?.retry_after;
    reject(Object.assign(new Error(j.description||('sendDocument failed '+xhr.status)),{retryAfter:retry}))};
  xhr.onerror=()=>reject(new Error('Network error sending to bot'));
  xhr.send(fd);
 });
}
async function botSendPartRetry(slice,partName,caption,onBytes){
 let err;
 for(let attempt=0;attempt<4;attempt++){
  try{return await botSendPart(slice,partName,caption,onBytes)}
  catch(e){err=e;const wait=e.retryAfter?e.retryAfter*1000:2000*(attempt+1);
    log(`Bot upload hiccup (${e.message}) — retry in ${Math.round(wait/1000)}s…`);
    await new Promise(r=>setTimeout(r,wait));await waitWhilePaused()}
 }
 throw err;
}
function applyModeUI(){
 $('#modeOtp').classList.toggle('on',mode==='otp');$('#modeBot').classList.toggle('on',mode==='bot');
 $('#otpPanel').classList.toggle('hidden',mode!=='otp');$('#botPanel').classList.toggle('hidden',mode!=='bot');
 const bot=mode==='bot';
 $('#target').classList.toggle('hidden',bot);$('#createChannel').classList.toggle('hidden',bot);
 $('#dropTitle').textContent=bot?'Drop files here — sent to your bot':'Drop files here — even 12 GB';
 $('#dropText').textContent=bot
  ?'Bot API limit 50 MB/part: files split into 49 MB parts, sent one at a time to your bot chat. Parts over 20 MB cannot download back through the bot — save those from the Telegram chat. Keep originals until upload finishes.'
  :'Big files split into 1.9 GB parts, uploaded one at a time in a queue. Interrupted? Re-add the same file and finished parts are skipped. Keep originals until upload finishes.';
 document.querySelector('.avatar').textContent=bot?'🤖':'T';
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
 if(mode==='bot'){
   // Bots can't read chat history: local index + re-import docs sent to bot.
   let items=botIndex.all.filter(it=>String(it.chatId)===String(botStore.k.chatId));
   try{const updates=await botApi('getUpdates',{timeout:0,allowed_updates:['message','channel_post']});
     const known=new Set(items.map(i=>i.id));
     for(const d of botDocsFromUpdates(updates))if(String(d.chatId)===String(botStore.k.chatId)&&!known.has(d.id)){items.push(d);known.add(d.id)}
     botIndex.save([...botIndex.all.filter(it=>String(it.chatId)!==String(botStore.k.chatId)),...items]);
   }catch(e){/* index alone still works offline */}
   groups=groupFiles(items);render();
   log(`${groups.length} files in bot drive · ${formatBytes(groups.reduce((s,g)=>s+(g.size||0),0))} · index on this device`);
   return;
 }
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
 document.querySelectorAll('[data-dl]').forEach(b=>b.onclick=()=>download(groups.find(g=>g.key===b.dataset.dl)).catch(e=>log('Download error: '+e.message)));
 loadThumbs();
 document.querySelectorAll('[data-del]').forEach(b=>b.onclick=()=>del(groups.find(g=>g.key===b.dataset.del)));
}
const iconFor=n=>/\.(png|jpe?g|gif|webp|svg)$/i.test(n)?'🖼️':/\.(mp4|mov|mkv|webm)$/i.test(n)?'🎬':/\.(mp3|wav|ogg)$/i.test(n)?'🎵':/\.pdf$/i.test(n)?'📕':/\.(zip|rar|7z)$/i.test(n)?'🗜️':/\.(apk)$/i.test(n)?'🤖':'📄';
const thumbCache=new Map();
function loadThumbs(){
 if(mode==='bot'||!client)return; // Bot API thumbs not fetched; icons only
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
const jobKey=f=>`${mode}|${f.name}|${f.size}|${f.lastModified||0}|${folder}|${mode==='bot'?botStore.k.chatId:$('#target').value}`;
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
 const plan=mode==='bot'?botPartPlan(blob.size):splitPlan(blob.size);job.parts=plan.length;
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
   log(`Uploading ${name} — part ${part.index+1}/${plan.length} (${formatBytes(part.size)})${mode==='bot'?' to your bot':''}`);
   const meta={id:rec.id,name:file.name,folder,size:file.size,part:part.index,parts:plan.length,enc};
   const onBytes=sentInPart=>{job.sent=doneBytes+plan.slice(0,part.index).filter(p=>!rec.done.includes(p.index)).reduce((a,p)=>a+p.size,0)+sentInPart;
       job.pct=Math.round(job.sent/blob.size*100);$('#progress').value=job.pct;
       sessionSent=job.sent-doneBytes;const el=(Date.now()-t0)/1000;
       if(sessionSent>CHUNK&&el>2){const rate=sessionSent/el;job.eta=`${formatBytes(rate)}/s · ~${Math.ceil((blob.size-job.sent)/rate/60)} min left`}
       renderQueue()};
   if(mode==='bot'){
     const msg=await botSendPartRetry(blob.slice(part.start,part.end),partName,encodeMeta(meta),onBytes);
     const idx=botIndex.all.filter(it=>!(it.meta?.id===rec.id&&it.meta?.part===part.index));
     idx.push({id:msg.message_id,fileId:msg.document.file_id,name:partName,size:msg.document.file_size||part.size,date:(msg.date||Date.now()/1000)*1000,meta,chatId:botStore.k.chatId});
     botIndex.save(idx);
   }else{
     await sendPartStreaming(blob.slice(part.start,part.end),partName,encodeMeta(meta),onBytes);
   }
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
   queue.push({file,state:'queued',pct:0,sent:0,part:0,parts:(mode==='bot'?botPartPlan(file.size):splitPlan(file.size)).length,note:resumable?'resume found':''});
 }
 renderQueue();processQueue();
}
async function download(g){
 if(!g)return;
 if(mode==='bot'){
   const big=g.parts.filter(p=>!botDownloadable(p.size||0));
   if(big.length)return log(`Bot API download limit is 20 MB/part — ${big.length}/${g.parts.length} part(s) of ${g.name} are bigger. Open your bot chat in Telegram and save the parts there, or re-upload via Phone + OTP mode for in-app download.`);
   const chunks=[];
   for(const [i,p] of g.parts.entries()){
     log(`Downloading ${g.name} part ${i+1}/${g.parts.length} via bot…`);
     const f=await botApi('getFile',{file_id:p.fileId});
     const r=await fetch(`https://api.telegram.org/file/bot${botStore.k.token}/${f.file_path}`);
     if(!r.ok)throw new Error('Bot file download failed '+r.status);
     chunks.push(await r.arrayBuffer());
     $('#progress').value=Math.round((i+1)/g.parts.length*100);
   }
   let blob=new Blob(chunks);
   if(g.enc){const pw=await promptUI('Encryption password','password');try{blob=await decryptBlob(blob,pw)}catch{return log('Wrong password — cannot decrypt')}}
   const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=safeName(g.name);window.__tdvName=safeName(g.name);a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000);$('#progress').value=0;log('Downloaded '+g.name);return;
 }
 const chunks=[];
 for(const [i,p] of g.parts.entries()){log(`Downloading ${g.name} part ${i+1}/${g.parts.length}…`);const data=await client.downloadMedia(p.msg,{progressCallback:(done,total)=>{$('#progress').value=Number(done)/Number(total)*100}});chunks.push(data)}
 let blob=new Blob(chunks);
 if(g.enc){const pw=await promptUI('Encryption password','password');try{blob=await decryptBlob(blob,pw)}catch{return log('Wrong password — cannot decrypt')}}
 const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=safeName(g.name);window.__tdvName=safeName(g.name);a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000);$('#progress').value=0;log('Downloaded '+g.name);
}
async function del(g){
 if(!g||!confirm('Delete '+g.name+' from Telegram?'))return;
 if(mode==='bot'){
   for(const p of g.parts){try{await botApi('deleteMessage',{chat_id:botStore.k.chatId,message_id:p.id})}catch(e){/* already gone / too old: index cleanup below still applies */}}
   botIndex.save(botIndex.all.filter(it=>it.meta?.id!==g.key&&!g.parts.some(p=>p.id===it.id)));
   await refresh();return;
 }
 await client.deleteMessages(entity(),g.parts.map(p=>p.id),{revoke:true});await refresh();
}
function init(){
 const c=store.k;$('#apiId').value=c.apiId||'';$('#apiHash').value=c.apiHash||'';$('#phone').value=c.phone||'';
 const b=botStore.k;$('#botToken').value=b.token||'';$('#botChatId').value=b.chatId||'';
 if(b.username){const link=$('#botOpen');link.href='https://t.me/'+b.username;link.textContent=`2 · Open @${b.username} → press Start, send “hi”`;link.classList.remove('hidden');
   $('#botInfo').textContent=`Saved bot: @${b.username}${b.chatId?' · chat_id '+b.chatId:''}. Tap Connect bot drive to resume.`}
 applyModeUI();
 $('#modeOtp').onclick=()=>{mode='otp';localStorage.setItem('tdv_mode','otp');applyModeUI()};
 $('#modeBot').onclick=()=>{mode='bot';localStorage.setItem('tdv_mode','bot');applyModeUI()};
 $('#botCheck').onclick=()=>botCheck().catch(e=>log('Bot check error: '+e.message));
 $('#botDetect').onclick=()=>botDetect().catch(e=>log('Detect error: '+e.message));
 $('#botConnect').onclick=()=>botConnect().catch(e=>log('Bot connect error: '+e.message));
 $('#connect').onclick=()=>connect().catch(e=>log('Error: '+e.message));
 $('#refresh').onclick=()=>refresh().catch(e=>log(e.message));
 $('#search').oninput=render;
 $('#target').onchange=()=>{store.k={...store.k,target:$('#target').value};refresh()};
 $('#createChannel').onclick=()=>createChannel().catch(e=>log(e.message));
 $('#newFolder').onclick=async()=>{const n=await promptUI('Folder name','text');if(!n)return;const f='/'+n.replace(/^\/+/,'');extraFolders.push(f);localStorage.setItem('tdv_folders',JSON.stringify(extraFolders));folder=f;render()};
 $('#uploadBtn').onclick=()=>$('#fileInput').click();
 $('#fileInput').onchange=e=>upload([...e.target.files]);
 const dz=$('#drop');dz.ondragover=e=>{e.preventDefault();dz.classList.add('on')};dz.ondragleave=()=>dz.classList.remove('on');dz.ondrop=e=>{e.preventDefault();dz.classList.remove('on');upload([...e.dataTransfer.files])};
 $('#logout').onclick=()=>{localStorage.removeItem('tdv_cfg');localStorage.removeItem('tdv_bot');localStorage.removeItem('tdv_mode');location.reload()};
 $('#qPause').onclick=()=>{qPaused=!qPaused;renderQueue();log(qPaused?'Queue paused (finishes current chunk/part).':'Queue resumed.')};
 $('#newBtn').onclick=()=>{if(client||(mode==='bot'&&botStore.k.chatId&&!$('#drive').classList.contains('hidden')))$('#fileInput').click();else if(mode==='bot')$('#botToken').focus();else $('#apiId').focus()};
 document.querySelectorAll('.nav').forEach(b=>b.onclick=()=>{document.querySelectorAll('.nav').forEach(x=>x.classList.remove('on'));b.classList.add('on');navMode=b.dataset.nav;$('#crumbTitle').textContent=navMode==='recent'?'Recent':navMode==='shared'?'Private channels':'My Drive';if(navMode==='shared'&&mode==='bot')log('Bot mode sends to your bot chat. For private channels use Phone + OTP mode.');else if(navMode==='shared'&&client){$('#target').focus();log('Pick a private channel above, or create one.')}render()});
 const setView=v=>{$('#files').className=v;$('#viewGrid').classList.toggle('on',v==='grid');$('#viewList').classList.toggle('on',v==='list');localStorage.setItem('tdv_view',v)};
 $('#viewGrid').onclick=()=>setView('grid');$('#viewList').onclick=()=>setView('list');setView(localStorage.getItem('tdv_view')||'grid');
 if(mode==='bot'&&b.token)log('Saved bot found — tap Connect bot drive to resume.');
 else if(c.session&&c.apiId)log('Saved session found — tap Connect to resume.');
}
document.addEventListener('DOMContentLoaded',init);
