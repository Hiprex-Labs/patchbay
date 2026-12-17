import {alternatives,appRoot,classify,convert,modes,money,units} from './model.mjs';
export function node(tag,value,cls) {
  const element=document.createElement(tag);
  if(value) element.textContent=value;
  if(cls) element.className=cls;
  return element;
}
export function link(label,href) {
  const element=node('a',label);
  element.href=href;
  return element;
}
export function entryUrl(id) {
  const url=new URL('pricing/',appRoot);
  url.searchParams.set('id',id);
  return url;
}
export function plans(entry,currency,fx) {
  if(!entry.plans.length) return node('p','No verified pricing available. Confirm costs with the publisher.');
  const list=node('ul',null,'price-offers');
  for(const plan of entry.plans){
    const original=money(plan.price,plan.currency);
    const converted=convert(plan.price,plan.currency,currency,fx);
    const sub=plan.scope==='seat'?' per seat':'';
    const rate=plan.type==='free'?'Free access':plan.type==='trial'?'Free trial':original+' / '+(units[plan.unit]||plan.unit)+sub;
    const estimate=!['free','trial'].includes(plan.type)&&plan.currency!==currency&&converted!==null?' (about '+money(converted,currency)+')':'';
    const row=node('li');
    row.append(node('strong',plan.name),document.createTextNode(' · '+rate+estimate));
    if(plan.restriction) row.append(node('p',plan.restriction));
    const evidence=node('p',null,'price-meta');
    evidence.append(link('Publisher source',plan.source),document.createTextNode(' · Checked '+plan.asOf));
    row.append(evidence);
    list.append(row);
  }
  return list;
}
export function details(entry,entries,currency,fx) {
  const content=node('div');
  if(entry.notes) content.append(node('p',entry.notes));
  if(entry.requirements) content.append(node('p',entry.requirements));
  content.append(plans(entry,currency,fx));
  if(entry.supplement?.requirements) content.append(node('p',entry.supplement.requirements));
  for(const source of entry.sources?.slice(0,3)||[]) {
    const evidence=node('p',null,'price-meta');
    evidence.append(link(source.support||'Product source',source.url));
    content.append(evidence);
  }
  if(!entry.plans.some(p=>p.type==='free')&&entry.category!=='model'){
    const picks=alternatives(entry,entries);
    if(picks.length){
      const other=node('p','Free options in this category ', 'price-meta');
      picks.forEach((p,index)=>{if(index) other.append(' · ');other.append(link(p.name,entryUrl(p.id)));});
      content.append(other);
    }
  }
  return content;
}
export function card(row,entries,currency,fx,expanded) {
  const {entry,start,top}=row;
  const article=node('article',null,'price-card');
  const title=node('h2');
  title.append(link(entry.name,entryUrl(entry.id)));
  article.append(title,node('p',[entry.category,...[...classify(entry)].map(key=>modes[key])].join(' · '),'price-meta'));
  if(entry.summary) article.append(node('p',entry.summary));
  if(start!==null) article.append(node('p','From '+money(start,currency)+(top!==start?' · Highest listed '+money(top,currency):'')+' in the selected price basis.'));
  const offer=node('details');
  offer.open=expanded;
  offer.append(node('summary',entry.plans.length?'Pricing, restrictions and sources':'Pricing and sources'),details(entry,entries,currency,fx));
  article.append(offer);
  if(entry.existing){
    article.append(link('Patchbay entry',new URL('entries/'+encodeURIComponent(entry.id)+'/',appRoot)));
  }
  return article;
}
