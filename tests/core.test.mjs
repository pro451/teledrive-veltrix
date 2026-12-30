import test from 'node:test';import assert from 'node:assert';
import {formatBytes,splitPlan,safeName,encodeMeta,parseMeta,groupFiles,foldersOf,PART_SIZE} from '../src/core.js';
test('format',()=>{assert.equal(formatBytes(0),'0 B');assert.equal(formatBytes(1536),'1.5 KB')});
test('split >2GB',()=>{const p=splitPlan(5*1024**3,1900*1024*1024);assert.equal(p.length,3);assert.equal(p.reduce((s,x)=>s+x.size,0),5*1024**3)});
test('split small',()=>assert.equal(splitPlan(10).length,1));
test('meta roundtrip unicode',()=>{const m={id:'x',name:'résumé 📄.pdf',folder:'/Docs',part:1};assert.deepEqual(parseMeta(encodeMeta(m)),m)});
test('meta junk',()=>assert.equal(parseMeta('hello'),null));
test('safeName',()=>assert.equal(safeName('a/b:c?.txt'),'a_b_c_.txt'));
test('group parts',()=>{const g=groupFiles([{id:2,name:'f.part002',size:5,date:2,meta:{id:'a',name:'f',part:1,size:10,folder:'/X'}},{id:1,name:'f.part001',size:5,date:1,meta:{id:'a',name:'f',part:0,size:10,folder:'/X'}}]);assert.equal(g.length,1);assert.equal(g[0].parts[0].id,1);assert.deepEqual(foldersOf(g),['/','/X'])});
test('12GB splits into sequential 1.9GB parts',()=>{
  const plan=splitPlan(12*1024*1024*1024);
  assert.equal(plan.length,7);
  assert.ok(plan.slice(0,-1).every(p=>p.size===PART_SIZE));
  assert.equal(plan.reduce((a,p)=>a+p.size,0),12*1024*1024*1024);
  assert.ok(plan.every((p,i)=>i===0||p.start===plan[i-1].end));
});
import {BOT_PART_SIZE,BOT_DOWNLOAD_LIMIT,validBotToken,botPartPlan,botDownloadable,extractChatId,botDocsFromUpdates} from '../src/core.js';
test('bot token validation',()=>{
  // Fake shape only, built at runtime so no token-like literal sits in source
  // (a literal here trips GitHub secret scanning as a Telegram Bot Token).
  const fakeToken=['1'.repeat(9),'A'.repeat(35)].join(String.fromCharCode(58));
  assert.equal(validBotToken(fakeToken),true);
  assert.equal(validBotToken('not-a-token'),false);
  assert.equal(validBotToken(''),false);
  assert.equal(validBotToken('123:short'),false);
});
test('bot split 49MB sequential under 50MB Bot API limit',()=>{
  const plan=botPartPlan(120*1024*1024);
  assert.equal(plan.length,3);
  assert.ok(plan.every(p=>p.size<=BOT_PART_SIZE&&p.size<50*1024*1024));
  assert.equal(plan.reduce((a,p)=>a+p.size,0),120*1024*1024);
  assert.ok(plan.every((p,i)=>i===0||p.start===plan[i-1].end));
  assert.equal(botPartPlan(12*1024**3).length,Math.ceil(12*1024**3/BOT_PART_SIZE));
});
test('bot download 20MB getFile limit honest',()=>{
  assert.equal(botDownloadable(19*1024*1024),true);
  assert.equal(botDownloadable(BOT_DOWNLOAD_LIMIT),true);
  assert.equal(botDownloadable(49*1024*1024),false);
});
test('extractChatId picks latest chat from getUpdates',()=>{
  const updates=[
    {update_id:1,message:{date:100,chat:{id:111,type:'private',first_name:'Old'}}},
    {update_id:2,message:{date:200,chat:{id:222,type:'private',username:'hanshik'}}},
    {update_id:3,my_chat_member:{date:150,chat:{id:-100999,type:'channel',title:'Chan'}}},
  ];
  assert.deepEqual(extractChatId(updates),{chatId:222,title:'hanshik',type:'private'});
  assert.equal(extractChatId([]),null);
  assert.equal(extractChatId(null),null);
});
test('botDocsFromUpdates imports documents with meta',()=>{
  const meta=encodeMeta({id:'g1',name:'a.zip',folder:'/',size:10,part:0,parts:1});
  const docs=botDocsFromUpdates([
    {update_id:1,message:{message_id:5,date:1000,chat:{id:222},caption:meta,document:{file_id:'F1',file_name:'a.zip',file_size:10}}},
    {update_id:2,message:{message_id:6,date:1001,chat:{id:222},text:'hi'}},
  ]);
  assert.equal(docs.length,1);
  assert.equal(docs[0].fileId,'F1');assert.equal(docs[0].meta.name,'a.zip');assert.equal(docs[0].chatId,222);
});
