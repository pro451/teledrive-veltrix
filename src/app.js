import {TelegramClient,Api} from 'teleproto';
import {StringSession} from 'teleproto/sessions';
import {CustomFile} from 'teleproto/client/uploads';
import {formatBytes,splitPlan,safeName,encodeMeta,parseMeta,groupFiles,foldersOf,PART_SIZE} from './core.js';
const $=s=>document.querySelector(s);let client=null,groups=[],folder='/',extraFolders=JSON.parse(localStorage.getItem('tdv_folders')||'[]');
const store={get k(){return JSON.parse(localStorage.getItem('tdv_cfg')||'{}')},set k(v){localStorage.setItem('tdv_cfg',JSON.stringify(v))}};
function log(m){$('#status').textContent=m;console.log(m)}
function show(id){document.querySelectorAll('.screen').forEach(e=>e.classList.add('hidden'));$(id).classList.remove('hidden')}
async function promptUI(label,type='text'){return new Promise(res=>{const box=$('#prompt');box.classList.remove('hidden');$('#promptLabel').textContent=label;const inp=$('#promptInput');inp.type=type;inp.value='';inp.focus();$('#promptOk').onclick=()=>{box.classList.add('hidden');res(inp.value)}})}
async function connect(){
 const apiId=parseInt($('#apiId').value),apiHash=$('#apiHash').value.trim(),phone=$('#phone').value.trim();
 if(!apiId||!apiHash)return log('Enter api_id and api_hash from my.telegram.org');
 store.k={apiId,apiHash,phone,session:store.k.session||'',target:store.k.target||'me'};
 client=new TelegramClient(new StringSession(store.k.session),apiId,apiHash,{connectionRetries:5});
 log('Connecting to Telegram…');
 await client.start({phoneNumber:async()=>phone||await promptUI('Phone number (+974…)','tel'),password:async()=>await promptUI('Two-step verification password','password'),phoneCode:async()=>await promptUI('Code Telegram sent you','text'),onError:e=>log('Login error: '+e.message)});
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
 const list=groups.filter(g=>(g.folder===folder||q)&&g.name.toLowerCase().includes(q));
 $('#files').innerHTML=list.length?list.map((g,i)=>`<article class="file"><div class="ico">${g.enc?'🔐':'📄'}</div><div class="grow"><b>${escapeHtml(g.name)}</b><small>${formatBytes(g.size)} · ${g.parts.length} part${g.parts.length>1?'s':''} · ${new Date(g.date).toLocaleDateString()}</small></div><button data-dl="${g.key}">Download</button><button class="danger" data-del="${g.key}">Delete</button></article>`).join(''):'<p class="empty">No files here yet. Smash Upload.</p>';
 document.querySelectorAll('[data-dl]').forEach(b=>b.onclick=()=>download(groups.find(g=>g.key===b.dataset.dl)));
 document.querySelectorAll('[data-del]').forEach(b=>b.onclick=()=>del(groups.find(g=>g.key===b.dataset.del)));
}
const escapeHtml=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
async function deriveKey(password,salt){const base=await crypto.subtle.importKey('raw',new TextEncoder().encode(password),'PBKDF2',false,['deriveKey']);return crypto.subtle.deriveKey({name:'PBKDF2',salt,iterations:210000,hash:'SHA-256'},base,{name:'AES-GCM',length:256},false,['encrypt','decrypt'])}
async function encryptBlob(blob,password){const salt=crypto.getRandomValues(new Uint8Array(16)),iv=crypto.getRandomValues(new Uint8Array(12));const key=await deriveKey(password,salt);const ct=await crypto.subtle.encrypt({name:'AES-GCM',iv},key,await blob.arrayBuffer());return new Blob([salt,iv,ct])}
async function decryptBlob(blob,password){const buf=await blob.arrayBuffer();const salt=new Uint8Array(buf.slice(0,16)),iv=new Uint8Array(buf.slice(16,28));const key=await deriveKey(password,salt);const pt=await crypto.subtle.decrypt({name:'AES-GCM',iv},key,buf.slice(28));return new Blob([pt])}
async function upload(files){
 for(const file of files){
  let blob=file,name=safeName(file.name),enc=$('#encrypt').checked;
  if(enc){const pw=await promptUI('Encryption password (forget = lost forever)','password');if(!pw)continue;log('Encrypting '+name+'…');blob=await encryptBlob(file,pw);name+='.tdv'}
  const plan=splitPlan(blob.size);const id=Date.now().toString(36)+Math.random().toString(36).slice(2,8);
  for(const part of plan){
   const slice=blob.slice(part.start,part.end);
   const partName=plan.length>1?`${name}.part${String(part.index+1).padStart(3,'0')}`:name;
   log(`Uploading ${name} part ${part.index+1}/${plan.length} (${formatBytes(part.size)})…`);
   const buf=Buffer.from(await slice.arrayBuffer());
   const custom=new CustomFile(partName,part.size,'',buf);
   await client.sendFile(entity(),{file:custom,caption:encodeMeta({id,name:file.name,folder,size:file.size,part:part.index,parts:plan.length,enc}),forceDocument:true,progressCallback:p=>{$('#progress').value=p*100;log(`Uploading ${name} ${Math.round(p*100)}%`)}});
  }
 }
 $('#progress').value=0;await refresh();
}
async function download(g){
 if(!g)return;const chunks=[];
 for(const [i,p] of g.parts.entries()){log(`Downloading ${g.name} part ${i+1}/${g.parts.length}…`);const data=await client.downloadMedia(p.msg,{progressCallback:(done,total)=>{$('#progress').value=Number(done)/Number(total)*100}});chunks.push(data)}
 let blob=new Blob(chunks);
 if(g.enc){const pw=await promptUI('Encryption password','password');try{blob=await decryptBlob(blob,pw)}catch{return log('Wrong password — cannot decrypt')}}
 const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=safeName(g.name);a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000);$('#progress').value=0;log('Downloaded '+g.name);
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
 if(c.session&&c.apiId)log('Saved session found — tap Connect to resume.');
}
document.addEventListener('DOMContentLoaded',init);
