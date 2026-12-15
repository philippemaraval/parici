const escape=value=>String(value??"").replace(/[&<>"']/g,char=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[char]));
let browserId=0;
export function createAlbumCardBrowser({host,grid,request,renderCard,endpoint,onChange=()=>{},quickMissing=true}) {
  const id=++browserId;
  const defaults=()=>({family:"",ownership:"all",rarities:[],search:"",sort:"recent",district:"",arrondissement:"",page:1});
  let state=defaults(),generation=0,destroyed=false,timer=null;
  const options=(key,fallback="")=>document.getElementById(key)?.innerHTML||fallback;
  host.classList.add('album-card-browser');
  host.innerHTML=`<div class="collect-profile-search approved-collection-search album-card-search"><label><span class="sr-only">Rechercher dans l’album</span><input type="search" maxlength="100" placeholder="Nom ou n°" data-album-search></label><button type="button" class="btn-secondary" data-album-filters>Filtres</button><label class="approved-sort"><span aria-hidden="true">Tri⌄</span><select data-album-sort aria-label="Trier les cartes de l’album">${options('collect-sort')}</select></label></div><div data-album-rarities></div><div class="approved-album-toolbar"><span data-album-count aria-live="polite">Chargement…</span>${quickMissing?'<button type="button" class="btn-secondary" data-album-missing aria-pressed="false">Voir les cartes manquantes</button>':""}</div><p class="album-card-error" role="status" hidden></p><button type="button" class="btn-secondary" data-album-retry hidden>Réessayer</button><div data-album-grid-slot></div><div class="collect-pagination album-card-pagination"><button type="button" class="btn-secondary" data-album-prev>Précédent</button><span data-album-page></span><button type="button" class="btn-secondary" data-album-next>Suivant</button></div>`;
  grid=grid||document.createElement('div');grid.classList.add('collect-grid','approved-album-cards');
  host.querySelector('[data-album-grid-slot]').replaceWith(grid);
  const rarity=document.getElementById('collect-filter-rarity').cloneNode(true);
  rarity.removeAttribute('id');rarity.classList.add('album-card-rarity');
  rarity.querySelectorAll('[id]').forEach(node=>node.removeAttribute('id'));
  rarity.querySelectorAll('input').forEach(input=>{input.type='checkbox';input.name='album-rarity-'+id;input.checked=!input.value;});
  host.querySelector('[data-album-rarities]').replaceWith(rarity);
  const filters=document.createElement('dialog');filters.className='approved-filter-dialog album-card-filter-dialog';filters.setAttribute('aria-label','Filtres de l’album');
  filters.innerHTML=`<button type="button" class="btn-secondary" data-album-filter-close aria-label="Fermer les filtres">×</button><h3>Filtres</h3><div class="collect-profile-search"><label>Famille<select data-album-family>${options('collect-filter-family')}</select></label><label>Cartes<select data-album-ownership>${options('collect-filter-owned')}</select></label><label data-album-district-label hidden>Quartier<select data-album-district>${options('collect-filter-district')}</select></label><label data-album-arrondissement-label hidden>Arrondissement<select data-album-arrondissement>${options('collect-filter-arrondissement')}</select></label></div><button type="button" class="btn-tertiary" data-album-reset>Réinitialiser les filtres</button>`;
  filters.querySelectorAll('[data-album-ownership] option').forEach(option=>{if(!option.value)option.value='all';});
  document.body.append(filters);
  const find=selector=>host.querySelector(selector)||filters.querySelector(selector);
  const notify=()=>{
    const count=Number(Boolean(state.family))+Number(state.ownership!=='all')+state.rarities.length;
    find('[data-album-filters]').textContent=count?`Filtres (${count})`:'Filtres';
    const missing=find('[data-album-missing]');if(missing){missing.textContent=state.ownership==='missing'?'Voir toutes les cartes':'Voir les cartes manquantes';missing.setAttribute('aria-pressed',String(state.ownership==='missing'));}
    onChange({...state,rarities:[...state.rarities]});
  };
  function sync() {
    find('[data-album-search]').value=state.search;find('[data-album-sort]').value=state.sort;
    for(const key of ['family','ownership','district','arrondissement'])find(`[data-album-${key}]`).value=state[key];
    find('[data-album-district-label]').hidden=state.family!=='street-district';find('[data-album-arrondissement-label]').hidden=state.family!=='street-arrondissement';
    rarity.querySelectorAll('input').forEach(input=>{input.checked=input.value?state.rarities.includes(Number(input.value)):!state.rarities.length;});notify();
  }
  async function refresh() {
    if(destroyed||!endpoint)return;
    const current=++generation;
    find('[data-album-count]').textContent='Chargement…';grid.setAttribute('aria-busy','true');
    find('.album-card-error').hidden=true;find('[data-album-retry]').hidden=true;
    const query=new URLSearchParams({family:state.family,ownership:state.ownership,search:state.search,sort:state.sort,district:state.district,arrondissement:state.arrondissement,page:String(state.page),rarity:state.rarities.join(',')});
    try {
      const payload=await request(endpoint+'?'+query);
      if(destroyed||current!==generation)return;
      state.page=payload.page;grid.innerHTML=payload.cards.map(card=>renderCard(card)).join('')||'<p>Aucune carte dans cette sélection.</p>';
      const pages=Math.max(1,Math.ceil(payload.total/payload.pageSize));
      find('[data-album-count]').textContent=`${Number(payload.total).toLocaleString('fr-FR')} carte${payload.total===1?'':'s'}`;
      find('[data-album-page]').textContent=`${state.page} / ${pages}`;
      find('[data-album-prev]').disabled=state.page<=1;find('[data-album-next]').disabled=state.page>=pages;
      notify();
    } catch(error) {
      if(destroyed||current!==generation)return;
      find('.album-card-error').textContent=error.message||'Les cartes ne peuvent pas être chargées.';
      find('.album-card-error').hidden=false;find('[data-album-retry]').hidden=false;find('[data-album-count]').textContent='Chargement interrompu';
    } finally{if(!destroyed&&current===generation)grid.removeAttribute('aria-busy');}
  }
  function change(patch){clearTimeout(timer);state={...state,...patch,page:1};sync();return refresh();}
  find('[data-album-filters]').onclick=()=>{for(const key of ['district','arrondissement']){const source=document.getElementById('collect-filter-'+key);if(source){const target=find(`[data-album-${key}]`);target.innerHTML=source.innerHTML;target.value=state[key];}}filters.showModal();};find('[data-album-filter-close]').onclick=()=>filters.close();
  filters.addEventListener('click',event=>{if(event.target!==filters)return;const rect=filters.getBoundingClientRect();if(event.clientX<rect.left||event.clientX>rect.right||event.clientY<rect.top||event.clientY>rect.bottom)filters.close();});
  for(const key of ['family','ownership','district','arrondissement'])find(`[data-album-${key}]`).addEventListener('change',event=>change({[key]:event.target.value,...(key==='family'?{district:'',arrondissement:''}:{})}));
  find('[data-album-search]').addEventListener('input',event=>{state.search=event.target.value;state.page=1;generation++;clearTimeout(timer);timer=setTimeout(refresh,180);});
  find('[data-album-sort]').addEventListener('change',event=>change({sort:event.target.value}));
  rarity.addEventListener('change',event=>{if(!event.target.matches('input'))return;const values=event.target.value?[...rarity.querySelectorAll('input:checked')].map(input=>Number(input.value)).filter(Boolean):[];change({rarities:values});});
  find('[data-album-missing]')?.addEventListener('click',()=>change({ownership:state.ownership==='missing'?'all':'missing'}));
  find('[data-album-reset]').onclick=()=>{state=defaults();sync();refresh();};find('[data-album-retry]').onclick=refresh;
  const changePage=async delta=>{state.page+=delta;await refresh();if(!destroyed)host.scrollIntoView({block:'start',behavior:'smooth'});};
  find('[data-album-prev]').onclick=()=>changePage(-1);find('[data-album-next]').onclick=()=>changePage(1);
  sync();
  return {refresh,setOwnership:value=>change({ownership:value}),getOwnership:()=>state.ownership,
    setEndpoint(value){if(endpoint!==value){endpoint=value;state=defaults();sync();}return refresh();},
    destroy(){destroyed=true;generation++;clearTimeout(timer);filters.close();filters.remove();}};
}
