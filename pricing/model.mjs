export const modes = {
  complete:'Completely free', oss:'Free and open source', hosted:'Free hosted', self:'Free self-hosted',
  freemium:'Freemium', trial:'Free trial', subscription:'Paid subscription', api:'Pay-as-you-go API',
  purchase:'One-time purchase', unknown:'Unknown pricing'
};
export const units = {
  month:'month', year:'year', 'one-time':'purchase', 'input-mtok':'1M input tokens',
  'output-mtok':'1M output tokens', 'cached-input-mtok':'1M cached input tokens',
  'audio-minute':'audio minute', mchars:'1M characters', hour:'hour', access:'free access'
};
export const bases = [
  ['month/account','Per account'], ['month/seat','Per seat'],
  ['one-time/account','One-time purchase'], ['input-mtok/usage','Input tokens'], ['output-mtok/usage','Output tokens'],
  ['cached-input-mtok/usage','Cached input tokens'], ['hour/usage','Compute hour'],
  ['audio-minute/usage','Audio minute'], ['mchars/usage','Characters']
];
const aliases = {
  'agent:aider':'agent-aider',
  'agent:amp':'agent-amp',
  'agent:claude-code':'agent-claude-code',
  'agent:cline':'agent-cline',
  'agent:codex':'agent-codex-cli',
  'agent:continue':'agent-continue',
  'agent:gemini-cli':'agent-gemini-cli',
  'agent:github-copilot':'agent-github-copilot',
  'agent:kilo':'agent-kilo-code',
  'agent:opencode':'agent-opencode',
  'agent:roo-code':'agent-roo-code',
  'agent:windsurf':'agent-windsurf',
  'infra:langgraph':'tool-langgraph',
  'infra:litellm':'tool-litellm',
  'infra:llama-cpp':'tool-llama-cpp',
  'infra:ollama':'tool-ollama',
  'infra:openrouter':'tool-openrouter',
  'infra:vllm':'tool-vllm',
  'mcp:chrome-devtools':'mcp-chrome-devtools',
  'mcp:cloudflare':'mcp-cloudflare',
  'mcp:figma':'mcp-figma',
  'mcp:github':'mcp-github',
  'mcp:notion':'mcp-notion',
  'mcp:playwright':'mcp-playwright',
  'mcp:vercel':'mcp-vercel',
  'orchestration:langgraph':'tool-langgraph',
  'skill:impeccable':'skill-impeccable',
  'skill:vercel-agent-skills':'skill-vercel-agent-skills'
};
const repoKey = url => url?.replace(/\/$/,'').replace(/\.git$/,'').toLowerCase();
export function classify(entry) {
  const kinds = new Set(entry.plans.map(p=>p.type).filter(type=>type!=='free'));
  const free = entry.plans.filter(p=>p.type==='free');
  free.forEach(p=>{if(p.mode) kinds.add(p.mode);});
  if(entry.oss && free.length) kinds.add('oss');
  if(entry.completeFree && free.length) kinds.add('complete');
  if(free.length && entry.plans.some(p=>p.price>0)) kinds.add('freemium');
  if(!entry.plans.length) kinds.add('unknown');
  return kinds;
}
export function catalog(base,research,pricing) {
  const result = new Map(base.entries.map(e=>[e.id,{...e,existing:true,plans:[]}]));
  const repositories = new Map(base.entries.filter(e=>e.links?.repo).map(e=>[repoKey(e.links.repo),e.id]));
  for(const entry of research.entries) {
    const id=aliases[entry.id] || repositories.get(repoKey(entry.links?.repo)) || entry.id;
    const prev=result.get(id);
    result.set(id,prev?{...prev,supplement:entry,plans:[...prev.plans,...entry.plans]}:entry);
  }
  for(const [id,item] of Object.entries(pricing.entries)){
    if(item.name&&item.category&&!result.has(id)) result.set(id,{id,...item});
  }
  return [...result.values()].map(item=>{
    const verified=pricing.entries[item.id]||{};
    const plans=[...new Map([...item.plans,...(verified.plans||[])].map(p=>[[p.name,p.unit,p.scope,p.currency].join('|'),p])).values()];
    return {...item,...verified,plans};
  });
}
export function convert(price,from,to,fx) {
  if(from===to) return price;
  return fx.rates[from] && fx.rates[to] ? price/fx.rates[from]*fx.rates[to] : null;
}
export function quotes(item,options,fx) {
  const [basis,scope]=options.basis.split('/');
  const unit=basis==='month'&&options.billing==='annual'?'year':basis;
  return item.plans.filter(p=>p.unit===unit&&p.scope===scope&&p.type!=='trial')
    .map(p=>convert(p.price,p.currency,options.currency,fx)).filter(Number.isFinite);
}
export function discover(entries, options, fx) {
  const words=(options.search||'').trim().toLowerCase().split(/\s+/).filter(Boolean);
  const ranged=options.min!==null||options.max!==null;
  const rows=[];
  for(const entry of entries) {
    if(options.mode&&!classify(entry).has(options.mode)) continue;
    const name=entry.name.toLowerCase();
    const searchable=[name,entry.vendor,entry.category,entry.summary,...(entry.tags||[])].join(' ').toLowerCase();
    if(words.some(word=>!searchable.includes(word))) continue;
    const values=quotes(entry,options,fx);
    const start=values.length?Math.min(...values):null;
    const top=values.length?Math.max(...values):null;
    const comparable=options.sort==='highest-plan'?top:start;
    if(ranged&&!values.some(v=>(options.min===null||v>=options.min)&&(options.max===null||v<=options.max))) continue;
    const score=words.reduce((rank,word)=>rank+(name===word?8:name.startsWith(word)?4:name.includes(word)?2:0),0);
    rows.push({entry,start,top,comparable,score});
  }
  return rows.sort((a,b)=>{
    if(options.sort!=='relevance'){
      if(a.comparable===null||b.comparable===null){
        if(a.comparable!==b.comparable) return a.comparable===null?1:-1;
      }else if(a.comparable!==b.comparable) return options.sort==='cheapest'?a.comparable-b.comparable:b.comparable-a.comparable;
    }
    return b.score-a.score||a.entry.name.localeCompare(b.entry.name);
  });
}
export function alternatives(entry,entries) {
  const picks=(entry.alternatives||[]).map(id=>entries.find(e=>e.id===id)).filter(Boolean);
  if(picks.length) return picks;
  return entries.filter(e=>e.id!==entry.id&&e.category===entry.category&&e.plans.some(p=>p.type==='free'))
    .sort((a,b)=>a.name.localeCompare(b.name)).slice(0,4);
}
export function money(value,currency) {
  return new Intl.NumberFormat(undefined,{style:'currency',currency,maximumFractionDigits:value>0&&value<1?5:2}).format(value);
}
export const appRoot=new URL('../',import.meta.url);
export async function loadCatalog(fetcher=fetch) {
  const files=['data/dataset.json','data/research-catalog.json','data/pricing.json'];
  const [base,research,pricing]=await Promise.all(files.map(async file=>{
    const response=await fetcher(new URL(file,appRoot));
    if(!response.ok) throw Error('Catalog request failed');
    return response.json();
  }));
  return {entries:catalog(base,research,pricing),fx:pricing.fx};
}
