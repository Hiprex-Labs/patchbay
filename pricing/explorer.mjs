import {bases,discover,loadCatalog,modes,money,quotes} from './model.mjs';
import {card,entryUrl,link,node} from './render.mjs';

const form=document.querySelector('#price-filters');
const results=document.querySelector('#price-results');
const status=document.querySelector('#price-status');
const more=document.querySelector('#price-more');
const params=new URLSearchParams(location.search);
const focusId=params.get('id');
const fields=form.elements;
let limit=24;
for(const [value,label] of Object.entries(modes)) fields.mode.add(new Option(label,value));
for(const [value,label] of bases) fields.basis.add(new Option(label,value));
if(bases.some(([value])=>value===params.get('basis'))) fields.basis.value=params.get('basis');
const options=()=>({
  ...Object.fromEntries(new FormData(form)),
  billing:fields.billing.value,
  min: Number.isFinite(fields.min.valueAsNumber)?fields.min.valueAsNumber:null,
  max: Number.isFinite(fields.max.valueAsNumber)?fields.max.valueAsNumber:null
});
function selectedRig(){
  try{
    const rig=JSON.parse(localStorage.getItem('patchbay.rig'));
    return [...new Set([rig?.model,rig?.agent,...(Array.isArray(rig?.extras)?rig.extras:[])].filter(x=>typeof x==='string'))];
  }catch{return [];}
}
function renderRig(entries,fx,settings){
  const element=document.querySelector('#price-rig');
  const list=element.querySelector('ul');
  element.hidden=false;
  const items=selectedRig();
  if(!items.length){list.replaceChildren(node('li','No tools in this browser’s saved Rig.'));return;}
  list.replaceChildren(...items.map(id=>{
    const item=entries.find(e=>e.id===id);
    const line=node('li');
    if(!item){line.textContent=id+' · Pricing unavailable';return line;}
    const prices=quotes(item,settings,fx);
    line.append(link(item.name,entryUrl(id)),' · ',prices.length?'From '+money(Math.min(...prices),settings.currency)+' in the selected basis':item.plans.length?'See individual billing options':'Pricing unknown');
    return line;
  }));
}
try{
  const {entries,fx}=await loadCatalog();
  const focus=entries.find(e=>e.id===focusId);
  if(focus){
    document.title=focus.name+' pricing · Patchbay';
    document.querySelector('h1').textContent=focus.name+' pricing';
  }
  const note=document.querySelector('#fx-note');
  note.append('Conversions are estimates using reference rates from '+fx.asOf+' · ',link('European Central Bank',fx.source));
  function render(){
    const settings=options();
    const isSubscription=settings.basis.startsWith('month/');
    fields.billing.disabled=!isSubscription;
    fields.billing.parentElement.hidden=!isSubscription;
    if(params.get('rig')==='1') renderRig(entries,fx,settings);
    if(settings.min!==null&&settings.max!==null&&settings.min>settings.max){
      status.textContent='Minimum must be less than or equal to maximum.';
      results.replaceChildren();
      more.hidden=true;
      return;
    }
    const rows=discover(focus?[focus]:entries,settings,fx);
    status.replaceChildren(rows.length?rows.length+' '+(rows.length===1?'tool':'tools'):'No tools match these filters.');
    if(focus){status.append(' · ',link('Browse all pricing','./'));}
    if(focusId&&!focus) status.prepend('Entry not found. ');
    results.replaceChildren(...rows.slice(0,limit).map(row=>card(row,entries,settings.currency,fx,Boolean(focus))));
    more.hidden=rows.length<=limit;
  }
  let timer;
  form.addEventListener('input',event=>{
    clearTimeout(timer);
    limit=24;
    if(event.target instanceof HTMLSelectElement) render();
    else timer=setTimeout(render,80);
  });
  form.addEventListener('submit',event=>event.preventDefault());
  more.addEventListener('click',()=>{
    const firstNew=limit;
    limit+=24;
    render();
    results.children[firstNew]?.querySelector('a')?.focus();
  });
  render();
}catch{
  status.replaceChildren('Pricing is temporarily unavailable. ',link('Try again',location.href));
}
