import { readFile,writeFile,rename } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';
const categories=new Set(['model','agent','app','mcp','skill','plugin','memory','orchestration','infrastructure','other']);
const idPattern=/^[a-z][a-z0-9-]*:[a-z0-9][a-z0-9/_:.-]{0,179}$/;
export function publicUrl(raw){
  if(typeof raw!=='string') return null;
  try{
    const url=new URL(raw);
    return url.protocol==='https:' && !url.username && !url.password ? url.href : null;
  }catch{return null;}
}
const text=(v,max=600)=>typeof v==='string'&&v.trim()&&v!=='Unknown'?v.trim().slice(0,max):null;
const date=v=>typeof v==='string'&&/^\d{4}-\d\d-\d\d$/.test(v)?v:null;
const units=new Set(['month','year','one-time','input-mtok','output-mtok','cached-input-mtok','audio-minute','mchars','hour','credit-fee','access']);
const planTypes=new Set(['free','trial','subscription','api','purchase']);
export const isPlan=p=>p&&typeof p.name==='string'&&p.name.length>0&&planTypes.has(p.type)&&units.has(p.unit)&&Number.isFinite(p.price)&&p.price>=0&&(p.type!=='free'||p.price===0)&&/^[A-Z]{3}$/.test(p.currency)&&['account','seat','usage'].includes(p.scope)&&publicUrl(p.source)&&date(p.asOf);

export function readResearch(document){
  if(document.length>40_000_000) throw Error('Research file exceeds the 40 MB limit');
  const records=[],edges=[],errors=[];
  let candidates=0;
  let fenced=false;
  const fence=String.fromCharCode(96).repeat(3);
  for(const [index,line] of document.split(/\r?\n/).entries()){
    if(line.trim()===fence+'jsonl') {fenced=true;continue;}
    if(fenced&&line.trim()===fence){fenced=false;continue;}
    if(!fenced||!line.trim())continue;
    try{
      const data=JSON.parse(line);
      if(!data||typeof data!=='object'||Array.isArray(data))throw Error('Expected object');
      if(Object.hasOwn(data,'from')){
        if(!idPattern.test(data.from)||!idPattern.test(data.to)||data.from===data.to||!publicUrl(data.source))throw Error('Invalid edge');
        if(!['documented','conditional','possible','unknown','tested'].includes(data.kind))throw Error('Invalid evidence kind');
        if(data.kind==='tested'&&!publicUrl(data.testEvidence))throw Error('Tested edge requires a separate evidence URL');
        edges.push({from:data.from,to:data.to,kind:data.kind,evidence:text(data.evidence),source:publicUrl(data.source),...(data.kind==='tested'?{testEvidence:publicUrl(data.testEvidence)}:{})});
        continue;
      }
      if(data.status==='registry_discovered') {candidates++;continue;}
      if(!idPattern.test(data.id)||!categories.has(data.category)||!text(data.name,180))throw Error('Invalid entry ID, category or name');
      if(data.status!=='curated'||!date(data.verified))throw Error('Missing curated status or verification date');
      const sources=(Array.isArray(data.sources)?data.sources:[]).filter(s=>publicUrl(s?.url)).slice(0,20).map(s=>({url:publicUrl(s.url),support:text(s.support,350)}));
      if(!sources.length)throw Error('Curated record has no public source');
      const plans=Array.isArray(data.plans)?data.plans.filter(isPlan).map(p=>({name:text(p.name,100),type:p.type,unit:p.unit,price:p.price,currency:p.currency,scope:p.scope,source:publicUrl(p.source),asOf:p.asOf,...(['hosted','self'].includes(p.mode)?{mode:p.mode}:{}),restriction:text(p.restriction,600)})):[];
      const quote=data.pricing;
      const priceSource=sources.find(s=>/pric|rate|bill/i.test(s.support||''));
      if(priceSource&&quote&&typeof quote==='object'&&/^[A-Z]{3}$/.test(quote.currency)){
        const map=quote.unit==='million tokens'?{input:'input-mtok',output:'output-mtok',cached_input:'cached-input-mtok'}:
          quote.unit==='minute of audio'?{input:'audio-minute'}:quote.unit==='million characters'?{input:'mchars'}:{};
        for(const [key,unit] of Object.entries(map))if(Number.isFinite(quote[key])&&quote[key]>0){
          plans.push({name:text(quote.tier,85)||'Published API rate',type:'api',price:quote[key],unit,currency:quote.currency,scope:'usage',source:priceSource.url,asOf:data.verified});
        }
      }
      records.push({id:data.id,name:text(data.name,180),category:data.category,subcategory:text(data.subcategory,90),vendor:text(data.provider,100),summary:text(data.description),license:text(data.license,120),verified:data.verified,availability:text(data.availability,350),requirements:text(data.limitations,600),links:{home:publicUrl(data.website),docs:publicUrl(data.docs),repo:publicUrl(data.repository)},sources,plans});
    }catch(error){errors.push({line:index+1,error:error.message});}
  }
  if(fenced)errors.push({error:'Unclosed JSONL block'});
  if(!records.length)errors.push({error:'No eligible curated records'});
  return {records,edges,candidates,errors};
}
export function mergeResearch(previous,incoming){
  const entries=new Map(previous.entries.map(x=>[x.id,x]));
  for(const item of incoming.records){
    const old=entries.get(item.id);
    if(!old||item.verified>=old.verified){
      const combined=old?{...old,...Object.fromEntries(Object.entries(item).filter(([,v])=>v!==null))}:item;
      if(old){
        combined.links={...old.links,...Object.fromEntries(Object.entries(item.links).filter(([,v])=>v!==null))};
        combined.sources=[...new Map([...old.sources,...item.sources].map(s=>[s.url,s])).values()];
        const key=p=>[p.name,p.unit,p.scope,p.currency].join('|');
        combined.plans=[...new Map([...old.plans,...item.plans].map(p=>[key(p),p])).values()];
      }
      entries.set(item.id,combined);
    }
  }
  const eligible=incoming.edges.filter(r=>entries.has(r.from)&&entries.has(r.to));
  const links=new Map([...previous.links,...eligible].map(e=>[[e.from,e.to,e.kind].join('|'),e]));
  return {schema:1,entries:[...entries.values()].sort((a,b)=>a.id.localeCompare(b.id)),links:[...links.values()]};
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
  const [, ,input,target]=process.argv;
  if(!input||!target)throw Error('Usage: node tools/import-research.mjs <research.md> <catalog.json>');
  const raw=await readFile(input,'utf8');
  const parsed=readResearch(raw);
  if(parsed.errors.length){console.error(JSON.stringify(parsed.errors.slice(0,15)));process.exit(1);}
  let prior={entries:[],links:[]};
  try{prior=JSON.parse(await readFile(target,'utf8'));}catch(e){if(e.code!=='ENOENT')throw e;}
  const result=mergeResearch(prior,parsed);
  const digest=createHash('sha256').update(raw).digest('hex');
  result.imports=[...new Set([...(prior.imports||[]),digest])];
  await writeFile(target+'.part',JSON.stringify(result,null,2)+'\n');
  await rename(target+'.part',target);
  console.log(JSON.stringify({entries:result.entries.length,relationships:result.links.length,registryCandidatesHeld:parsed.candidates,sha256:digest}));
}
