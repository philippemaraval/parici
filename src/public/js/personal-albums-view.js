import { createAlbumCardBrowser } from "./album-card-browser.js";
const escape = value => String(value ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
export function initPersonalAlbums(request, renderCard, targetButton = () => "", refreshGoal = async () => {}) {
  const root = document.getElementById("collect-personal-albums");
  if (!root) return { load: async () => {} };
  root.innerHTML = `<h2>Mes albums perso</h2><p>Rassemble les lieux que tu veux collectionner. Ces albums sont privés.</p><form id="personal-album-create" class="personal-album-create"><label>Nom de l’album <input name="name" maxlength="60" required placeholder="Mes lieux préférés"></label><button class="btn-primary" type="submit">Créer un album</button></form><p id="personal-album-status" role="status"></p><div id="personal-album-list" class="collect-album-grid"></div><section id="personal-album-view" hidden><div class="personal-album-heading"><h3 id="personal-album-title"></h3><button id="personal-album-close" class="btn-secondary" type="button">← Retour aux albums</button></div><div class="personal-album-actions"><button id="personal-album-add" class="btn-primary" type="button">Ajouter des cartes</button><button id="personal-album-delete" class="btn-tertiary" type="button">Supprimer l’album</button></div><div id="personal-album-target" class="collect-album-target-actions"></div><section id="personal-album-picker" hidden><form id="personal-album-search"><label>Rechercher <input name="search" maxlength="100" placeholder="Nom d’un lieu"></label><label>Famille <select name="family"><option value="">Toutes</option><option value="street">Rues</option><option value="district">Quartiers</option><option value="monument">Monuments</option><option value="bus">Bus</option></select></label><button class="btn-secondary" type="submit">Rechercher</button></form><div id="personal-album-options"></div><button id="personal-album-save" class="btn-primary" type="button" disabled>Ajouter les cartes sélectionnées</button><button id="personal-album-cancel" class="btn-secondary" type="button">Annuler</button></section><div id="personal-album-cards" class="collect-grid"></div><div class="collect-pagination"><button id="personal-album-prev" class="btn-secondary" type="button">Précédent</button><span id="personal-album-page"></span><button id="personal-album-next" class="btn-secondary" type="button">Suivant</button></div></section>`;
  const node = id => document.getElementById("personal-album-" + id);
  let active = null, page = 1, total = 0, picking = false, generation = 0, missing=false, queryText="", _albumsCache=[],listScroll=0;
  let cardBrowser=null,browserHost=null;
  const selection = new Set();
  const status = message => { node("status").textContent = message; };
  const action = callback => async event => { event?.preventDefault(); try { await callback(event); } catch (error) { status(error.message); } };
  async function load() {
    try {
      await refreshGoal();
      const payload = await request("/api/collect/personal-albums"); const albums=payload.albums.filter(a=>a.name.toLocaleLowerCase("fr").includes(queryText)).sort((a,b)=>a.total-b.total||a.name.localeCompare(b.name,"fr"));_albumsCache=payload.albums;
      node("list").innerHTML = albums.length ? albums.map(a => `<article class="collect-album" role="button" tabindex="0" data-personal-album="${escape(a.id)}"><div class="collect-album-open"><strong>${escape(a.name)}</strong><span>${a.owned}/${a.total} cartes possédées</span>${a.earned!==undefined?`<small>${a.earned}/${a.total} gagnées personnellement</small>`:""}<small>${a.total?(100*a.owned/a.total).toLocaleString("fr-FR",{maximumFractionDigits:1}):0} %</small><progress max="${Math.max(1,a.total)}" value="${a.owned}" aria-label="Progression de l’album"></progress></div></article>`).join("") : payload.albums.length ? '<p class="personal-album-empty">Aucun album perso dans cette recherche.</p><button type="button" class="btn-tertiary" data-clear-album-search>Effacer la recherche</button>' : '<p class="personal-album-empty">Crée ton premier album pour choisir les lieux que tu veux réunir.</p>';
      node('list').querySelector('[data-clear-album-search]')?.addEventListener('click',()=>{const input=document.querySelector('.approved-album-search');input.value='';input.dispatchEvent(new Event('input'));});
    } catch (error) { status(error.message); }
  }
  async function render() {
    const current = ++generation;
    const query = new URLSearchParams({ page: String(page) });
    if (picking) for (const [key, value] of new FormData(node("search"))) query.set(key, value);
    const payload = picking ? await request(`/api/collect/personal-albums/${active}/catalog?${query}`) : {album:{},cards:[],total:0};
    if (current !== generation) return;
    total = payload.total;
    const albums = await request("/api/collect/personal-albums");
    if (current !== generation) return;
    const album = albums.albums.find(a => String(a.id) === String(active));
    if(!album)throw new Error("Album introuvable");
    if(!picking)payload.album=album;
    node("target").innerHTML = album ? `<div class="approved-album-progress"><strong>${album.owned}/${album.total} cartes obtenues · ${album.total?(100*album.owned/album.total).toLocaleString("fr-FR",{maximumFractionDigits:1}):0} %</strong><small> · Gagnées personnellement : ${album.earned??album.owned}/${album.total}</small><progress max="${Math.max(1,album.total)}" value="${album.owned}"></progress></div><div class="approved-album-actions">${targetButton(album)}<button class="btn-secondary" type="button" id="personal-album-map">Voir les lieux sur la carte</button></div><button type="button" id="personal-album-missing" class="btn-secondary">${missing?"Voir toutes les cartes":"Voir les cartes manquantes"}</button>` : "";
    node("map")?.addEventListener("click",()=>window.dispatchEvent(new CustomEvent("collect:personal-map",{detail:{id:active,name:album.name}})));node("missing")?.addEventListener("click",()=>{if(cardBrowser&&!picking)cardBrowser.setOwnership(cardBrowser.getOwnership()==='missing'?'all':'missing');});
    node("title").textContent = payload.album.name;
    node("picker").hidden = !picking;
    node("cards").hidden = picking;
    node("view").hidden=false;root.dataset.open="true";
    if (picking) {
      if(browserHost)browserHost.hidden=true;
      node("page").closest(".collect-pagination").hidden=false;
      node("options").innerHTML = payload.cards.map(card => `<label class="personal-album-option"><input type="checkbox" value="${card.id}" ${card.selected ? "disabled checked" : selection.has(String(card.id)) ? "checked" : ""}><span><strong>${escape(card.family === "bus" ? "Ligne " + card.name : card.name)}</strong><small>${card.selected ? "Déjà dans l’album" : card.owned ? "Carte obtenue" : "À collectionner"}</small></span></label>`).join("") || "<p>Aucun lieu trouvé.</p>";
    } else {
      node("page").closest(".collect-pagination").hidden=true;
      if(!cardBrowser){
        browserHost=document.createElement('section');browserHost.id='personal-album-card-browser';node('cards').before(browserHost);
        cardBrowser=createAlbumCardBrowser({host:browserHost,grid:node('cards'),request,renderCard,quickMissing:false,onChange:filters=>{
          missing=filters.ownership==='missing';const button=node('missing');if(button){button.textContent=missing?'Voir toutes les cartes':'Voir les cartes manquantes';button.setAttribute('aria-pressed',String(missing));}
        }});
      }
      browserHost.hidden=false;
      await cardBrowser.setEndpoint(`/api/collect/personal-albums/${active}/cards/page`);
    }
    node("page").textContent = `${total} cartes · ${page}/${Math.max(1, Math.ceil(total / 50))}`;
    node("prev").disabled = page <= 1;
    node("next").disabled = page * 50 >= total;
    node("view").hidden = false;root.dataset.open="true";
  }
  window.addEventListener("collect:album-search",event=>{queryText=String(event.detail||"").toLocaleLowerCase("fr");load();});
  node("create").addEventListener("submit", action(async event => {
    const submit = event.submitter; submit.disabled = true;
    try {
      const album = await request("/api/collect/personal-albums", { method: "POST", body: JSON.stringify({ name: new FormData(event.target).get("name") }) });
      event.target.reset(); active = album.id; picking = false; page = 1; await load(); await render(); status("Album créé. Ajoute les cartes que tu veux réunir.");
    } finally { submit.disabled = false; }
  }));
  node("list").addEventListener("click", action(async event => {
    const button = event.target.closest("[data-personal-album]"); if (!button) return;
    listScroll=window.scrollY;active = button.dataset.personalAlbum; missing=false;picking = false; page = 1; selection.clear(); await render();
  }));
  node("list").addEventListener("keydown",event=>{const album=event.target.closest("[data-personal-album]");if(album&&["Enter"," "].includes(event.key)){event.preventDefault();album.click();}});
  node("close").addEventListener("click", () => { generation++; node("view").hidden = true;root.dataset.open="false";window.scrollTo(0,listScroll); });
  node("add").addEventListener("click", action(async () => { selection.clear(); picking = true; page = 1; node("save").disabled = true; await render(); }));
  node("cancel").addEventListener("click", action(async () => { picking = false; page = 1; await render(); }));
  node("search").addEventListener("submit", action(async () => { page = 1; await render(); }));
  node("options").addEventListener("change", event => { const input = event.target; if (input.checked) selection.add(input.value); else selection.delete(input.value); node("save").disabled = !selection.size || selection.size > 50; node("save").textContent = `Ajouter ${selection.size} carte${selection.size > 1 ? "s" : ""}`; if (selection.size > 50) status("Ajoute au maximum 50 cartes à la fois."); });
  node("save").addEventListener("click", action(async () => {
    node("save").disabled = true;
    try { await request(`/api/collect/personal-albums/${active}/cards`, { method: "POST", body: JSON.stringify({ cardIds: [...selection] }) }); selection.clear(); picking = false; page = 1; await load(); await render(); status("Cartes ajoutées à ton album."); } finally { node("save").disabled = !selection.size; }
  }));
  node("cards").addEventListener("click", action(async event => { const button = event.target.closest("[data-personal-remove]"); if (!button) return; await request(`/api/collect/personal-albums/${active}/cards/${button.dataset.personalRemove}`, { method: "DELETE" }); page = 1; await load(); await render(); }));
  node("delete").addEventListener("click", action(async () => { if (!confirm("Supprimer cet album perso ? Tes cartes restent dans ta collection.")) return; await request(`/api/collect/personal-albums/${active}`, { method: "DELETE" }); generation++; node("view").hidden = true; await load(); status("Album supprimé."); }));
  node("prev").addEventListener("click", action(async () => { page = Math.max(1, page - 1); await render(); }));
  node("next").addEventListener("click", action(async () => { page++; await render(); }));
  async function open(id) {
    active=id; picking=false; page=1; selection.clear();
    await render(); node("view").scrollIntoView({behavior:"smooth",block:"start"});
  }
  function mountCard(sheet, card, { publicView = false, openStandard } = {}) {
    const list = sheet.querySelector("[data-card-album-list]");
    const addButton = sheet.querySelector("[data-card-add-album]");
    if (!list || !addButton) return;
    const memberships = () => request(`/api/collect/cards/${card.id}/albums${publicView ? "?public=1" : ""}`);
    async function updateMemberships() {
      const payload = await memberships();
      if (!sheet.isConnected) return;
      list.innerHTML = payload.albums.length ? `<ul>${payload.albums.map(album => `<li><button type="button" class="collect-card-album-link" data-card-album-slug="${escape(album.slug)}" ${album.personal ? `data-card-personal-id="${escape(album.personal_id)}"` : ""}>${escape(album.name)}${album.personal ? '<small>Album perso</small>' : ""}</button></li>`).join("")}</ul>` : "<p>Cette carte n’est dans aucun album.</p>";
    }
    function albumError(error) {
      if (!sheet.isConnected) return;
      list.replaceChildren();
      const message = document.createElement("p"); message.textContent = error.message || "Les albums ne peuvent pas être chargés.";
      const retry = document.createElement("button");retry.type="button";retry.className="btn-tertiary";retry.textContent="Réessayer";
      retry.onclick=()=>updateMemberships().catch(albumError);
      list.append(message,retry);
    }
    updateMemberships().catch(albumError);
    list.addEventListener("click", async event => {
      const button=event.target.closest("[data-card-album-slug]");if(!button||button.disabled)return;
      button.disabled=true;
      try {
        if(button.dataset.cardPersonalId){
          sheet.closest("dialog")?.close();document.querySelector('[data-panel="albums"]').click();await open(button.dataset.cardPersonalId);
        } else await openStandard(button.dataset.cardAlbumSlug);
      } catch(error){albumError(error);}
      finally{if(button.isConnected)button.disabled=false;}
    });
    addButton.addEventListener("click", async () => {
      if(addButton.disabled)return;addButton.disabled=true;
      const picker=document.createElement("dialog");picker.className="collect-social-dialog collect-card-album-picker";picker.setAttribute("aria-label","Ajouter à un album perso");
      picker.innerHTML='<button type="button" class="btn-secondary" data-album-picker-close>Fermer</button><h2>Ajouter à un album perso</h2><p>Chargement de tes albums…</p>';
      document.body.append(picker);picker.showModal();
      let busy=false,albums=[],selectedIds=new Set(),creating=false,chosenId="";
      const closePicker=()=>{if(!busy)picker.close();};
      picker.addEventListener("close",()=>picker.remove());
      picker.addEventListener("cancel",event=>{if(busy)event.preventDefault();});
      picker.querySelector("[data-album-picker-close]").onclick=closePicker;
      function renderPicker(message="") {
        if(!picker.isConnected)return;
        if(!albums.length)creating=true;
        const available=albums.filter(album=>!selectedIds.has(String(album.id)));
        if(!available.some(album=>String(album.id)===String(chosenId)))chosenId=available[0]?.id||"";
        picker.innerHTML=`<button type="button" class="btn-secondary" data-album-picker-close>Fermer</button><h2>Ajouter à un album perso</h2><p class="collect-album-picker-card"></p>${!albums.length?'<p>Tu n’as pas encore d’album perso. Crée-en un pour y ajouter cette carte.</p>':""}<form>${creating?'<label>Nom de l’album<input name="name" required maxlength="60" placeholder="Mes lieux préférés" autocomplete="off"></label>':`<label>Mes albums perso<select name="album" ${available.length?"":"disabled"}>${albums.map(album=>`<option value="${escape(album.id)}" ${selectedIds.has(String(album.id))?"disabled":""} ${String(album.id)===String(chosenId)?"selected":""}>${escape(album.name)}${selectedIds.has(String(album.id))?" — déjà dans l’album":""}</option>`).join("")}</select></label>${available.length?"":'<p>Cette carte est déjà dans tous tes albums perso.</p>'}`}<button type="submit" class="btn-primary" ${!creating&&!available.length?"disabled":""}>${creating?"Créer et ajouter":"Ajouter à cet album"}</button></form>${albums.length?`<button type="button" class="btn-tertiary" data-album-picker-mode>${creating?"Choisir un album existant":"Créer un album perso"}</button>`:""}<p role="status"></p>`;
        picker.querySelector('.collect-album-picker-card').textContent=card.family==='bus'&&!/^Ligne\s/i.test(card.name)?`Ligne ${card.name}`:card.name;
        picker.querySelector('[role="status"]').textContent=message;
        picker.querySelector("[data-album-picker-close]").onclick=closePicker;
        picker.querySelector("[data-album-picker-mode]")?.addEventListener("click",()=>{creating=!creating;renderPicker();});
        picker.querySelector('select')?.addEventListener('change',event=>{chosenId=event.target.value;});
        picker.querySelector("form").addEventListener("submit",async event=>{
          event.preventDefault();if(busy)return;busy=true;
          const form=event.target,statusNode=picker.querySelector('[role="status"]');
          let created=null;
          const formData=new FormData(form);
          picker.querySelectorAll('button,input,select').forEach(control=>{control.disabled=true;});
          statusNode.textContent=creating?'Création de l’album…':'Ajout de la carte…';
          try {
            if(creating){
              created=await request('/api/collect/personal-albums',{method:'POST',body:JSON.stringify({name:String(formData.get('name')||'').trim()})});
              albums.push(created);chosenId=created.id;
            }else chosenId=formData.get('album');
            await request(`/api/collect/personal-albums/${chosenId}/cards`,{method:'POST',body:JSON.stringify({cardIds:[card.id]})});
            selectedIds.add(String(chosenId));
            addButton.textContent='Ajoutée';
            setTimeout(()=>{if(addButton.isConnected)addButton.textContent='Ajouter à un album';},2500);
            if(sheet.isConnected){
              try{await updateMemberships();}catch(error){albumError(error);}
              let confirmation=sheet.querySelector('.collect-card-album-added');
              if(!confirmation){confirmation=document.createElement('p');confirmation.className='collect-card-album-added';confirmation.setAttribute('role','status');sheet.querySelector('.collect-card-albums').append(confirmation);}
              const album=albums.find(item=>String(item.id)===String(chosenId));confirmation.textContent=`Ajoutée à « ${album?.name||'ton album perso'} ».`;
            }
            busy=false;picker.close();
            await load();
            if(String(active)===String(chosenId)&&!picking)await render();
          }catch(error){
            busy=false;
            if(created){creating=false;renderPicker(`L’album a été créé, mais la carte n’a pas pu être ajoutée. ${error.message}`);}
            else{statusNode.textContent=error.message||'L’ajout a échoué. Réessaie.';picker.querySelectorAll('button,input,select').forEach(control=>{control.disabled=false;});}
          }
        });
        picker.querySelector(creating?'input':'select')?.focus();
      }
      try {
        const [payload,contained]=await Promise.all([request('/api/collect/personal-albums'),request(`/api/collect/cards/${card.id}/albums`)]);
        albums=payload.albums.sort((a,b)=>a.name.localeCompare(b.name,'fr'));
        selectedIds=new Set(contained.albums.filter(album=>album.personal).map(album=>String(album.personal_id)));
        renderPicker();
      }catch(error){
        if(picker.isConnected){const text=document.createElement('p');text.setAttribute('role','status');text.textContent=error.message;picker.append(text);}
      }finally{addButton.disabled=false;}
    });
  }
  return { load, open, mountCard, refreshActive:()=>active&&!picking&&!node("view").hidden?cardBrowser?.refresh():Promise.resolve() };
}
