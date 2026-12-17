const root=document.querySelector('#root');
const anchor=document.createElement('a');
anchor.className='patchbay-pricing-link';
const pricing=new URL('./',import.meta.url);
function update(){
  const view=root?.querySelector('main.view');
  if(!view){anchor.remove();return;}
  const route=location.hash.split('?')[0];
  const id=new URLSearchParams(location.hash.split('?')[1]||'').get('e');
  const url=new URL(pricing);
  let title='Explore plans and free tiers';
  if(route==='#/rig'){
    url.searchParams.set('rig','1');
    title='Review pricing for this Rig';
  }else if(route==='#/bench'){
    url.searchParams.set('basis','input-mtok/usage');
    title='Browse sourced prices and plans';
  }else if(id){
    url.searchParams.set('id',id);
    title='View entry pricing';
  }
  if(anchor.href!==url.href) anchor.href=url;
  if(anchor.textContent!==title) anchor.textContent=title;
  if(anchor.parentElement!==view) view.prepend(anchor);
}
if(root){
  window.addEventListener('hashchange',update);
  new MutationObserver(update).observe(root,{childList:true,subtree:true});
  update();
}
