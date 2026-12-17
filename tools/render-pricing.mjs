import {readFile,writeFile} from 'node:fs/promises';
import {catalog,money,units} from '../pricing/model.mjs';
const read=async pathname=>JSON.parse(await readFile(pathname,'utf8'));
const [base,research,pricing]=await Promise.all(['data/dataset.json','data/research-catalog.json','data/pricing.json'].map(read));
const entries=catalog(base,research,pricing);
const escape=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[char]);
const marker='<!-- patchbay-pricing -->';
for(const e of entries.filter(entry=>entry.existing)){
  const file='entries/'+e.id+'/index.html';
  const content=await readFile(file,'utf8');
  const rows=e.plans.map(p=>{
    const cost=p.type==='free'?'Free access':money(p.price,p.currency)+' / '+(units[p.unit]||p.unit)+(p.scope==='seat'?' per seat':'');
    return '<li><strong>'+escape(p.name)+'</strong> · '+escape(cost)+(p.restriction?'. '+escape(p.restriction):'')+' · <a href="'+escape(p.source)+'">Publisher source</a> (checked '+escape(p.asOf)+')</li>';
  }).join('');
  const section=marker+'<section aria-labelledby="verified-pricing"><h2 id="verified-pricing">Verified pricing</h2>'+
    (e.notes?'<p>'+escape(e.notes)+'</p>':'')+(rows?'<ul>'+rows+'</ul>':'<p>No verified structured plans available.</p>')+
    '<p><a href="../../pricing/?id='+encodeURIComponent(e.id)+'">Browse pricing and free alternatives</a></p></section>'+marker;
  if(!content.includes('</main>')) throw Error('Missing main in '+file);
  const updated=content.includes(marker)?content.replace(/<!-- patchbay-pricing -->[\s\S]*?<!-- patchbay-pricing -->/,()=>section):content.replace('</main>',()=>section+'</main>');
  if(content!==updated) await writeFile(file,updated);
}
