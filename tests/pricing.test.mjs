import assert from 'node:assert/strict';
import test from 'node:test';
import {readFile} from 'node:fs/promises';
import {catalog,discover,classify,quotes} from '../pricing/model.mjs';
import {mergeResearch,readResearch} from '../tools/import-research.mjs';
const read=async pathname=>JSON.parse(await readFile(new URL('../'+pathname,import.meta.url)));
const [base,research,p]=await Promise.all(['data/dataset.json','data/research-catalog.json','data/pricing.json'].map(read));
const entries=catalog(base,research,p);
const settings={search:'',mode:'',currency:'USD',billing:'monthly',basis:'month/account',sort:'cheapest',min:null,max:null};
test('catalog retains every existing ID and excludes discovery-only items',()=>{
  assert(base.entries.every(e=>entries.some(x=>x.id===e.id)));
  assert.equal(research.entries.length,244);
});
test('unknowns remain unpriced and appear after comparable offers',()=>{
  const results=discover(entries,settings,p.fx);
  assert(results[0].start>0);
  assert.equal(results.at(-1).start,null);
  assert(discover(entries,{...settings,mode:'unknown'},p.fx).every(r=>!r.entry.plans.length));
});
test('annual, monthly, per-seat, token direction and range remain distinct',()=>{
  const codex=entries.find(x=>x.id==='agent-codex-cli');
  assert.deepEqual(quotes(codex,{...settings,billing:'annual'},p.fx),[]);
  assert.deepEqual(quotes(codex,{...settings,billing:'annual',basis:'month/seat'},p.fx),[240]);
  assert.deepEqual(quotes(codex,{...settings,basis:'output-mtok/usage'},p.fx),[]);
  assert(!discover(entries,{...settings,min:0,max:0},p.fx).length);
  assert(classify(codex).has('freemium'));
});
test('sort direction and currency conversion on the selected basis',()=>{
  const options={...settings,sort:'highest-plan',currency:'EUR'};
  const rows=discover(entries,options,p.fx).filter(row=>row.top!==null);
  assert(rows[0].top>rows.at(-1).top);
  assert.equal(rows[0].top,200/1.0704);
});
test('incremental imports preserve prior records and reject bad test evidence',()=>{
  const f=String.fromCharCode(96).repeat(3);
  const old=research.entries[0];
  const sample={id:'app:new',name:'New tool',status:'curated',category:'app',verified:'2026-12-17',sources:[{url:'https://example.com'}]};
  const parsed=readResearch(f+'jsonl\n'+JSON.stringify(sample)+'\n'+f);
  assert.deepEqual(parsed.errors,[]);
  assert(mergeResearch(research,parsed).entries.some(x=>x.id===old.id));
  const edge={from:old.id,to:sample.id,kind:'tested',source:'https://example.com'};
  assert(readResearch(f+'jsonl\n'+JSON.stringify(edge)+'\n'+f).errors.some(x=>x.error.includes('evidence')));
});
