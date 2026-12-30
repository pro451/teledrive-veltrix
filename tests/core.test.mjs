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
