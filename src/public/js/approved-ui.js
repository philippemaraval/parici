(() => {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const button = (text, action, cls = "btn-secondary") => {
    const node = document.createElement("button");
    node.type = "button";
    node.textContent = text;
    node.className = cls;
    node.addEventListener("click", action);
    return node;
  };
  document.addEventListener("click", event => {
    const toggle = event.target.closest("#profile-badges-toggle");
    if (!toggle) return;
    const expanded = toggle.getAttribute("aria-expanded") !== "true";
    toggle.setAttribute("aria-expanded", String(expanded));
    document.querySelectorAll("#profile-badges [data-extra-badge]").forEach(badge => {badge.hidden = !expanded;});
    toggle.textContent = expanded ? "Réduire la liste des badges" : `Tous mes badges · ${document.querySelectorAll("#profile-badges .unlocked").length}/${document.querySelectorAll("#profile-badges .profile-badge").length}`;
    requestAnimationFrame(() => $("profile-rewards-heading").scrollIntoView({block:"start"}));
  });
  document.addEventListener("toggle", event => {
    const node = event.target;
    if (!(node instanceof HTMLDetailsElement) || !node.open || node.closest("dialog")) return;
    requestAnimationFrame(() => {
      const header = document.querySelector(".site-shell-top") || document.querySelector(".site-header");
      if (node.getBoundingClientRect().top < (header?.getBoundingClientRect().bottom || 0) + 12)
        node.scrollIntoView({block:"start"});
    });
  }, true);
  function closeDialog(dialog) {
    if (dialog.open) dialog.close();
    document.documentElement.classList.remove("site-overlay-open");
  }
  function openMenu() {
    $("site-menu-toggle")?.click();
  }
  function activeView(view) {
    document.documentElement.dataset.mobileView = view;
    document.body.classList.toggle(
      "approved-home-resume",
      Boolean(
        window.CaminoGameBridge?.running && ["home", "profile"].includes(view),
      ),
    );
    if (view === "profile") {
      $("user-panel-details")?.setAttribute("open", "");
      window.dispatchEvent(new Event("camino:profile-open"));
    }
    document.querySelectorAll("[data-approved-view]").forEach((a) => {
      if (a.dataset.approvedView === view)
        a.setAttribute("aria-current", "page");
      else a.removeAttribute("aria-current");
    });
    window.CaminoGameBridge?.syncLayout();
    window.dispatchEvent(new Event("resize"));
  }
  document.addEventListener("click", (event) => {
    const link = event.target.closest("[data-approved-view]");
    if (link && $("sidebar") && !event.metaKey && !event.ctrlKey) {
      event.preventDefault();
      const view = link.dataset.approvedView;
      history.pushState(
        null,
        "",
        view === "home" ? "/" : "/?view=profile#profile",
      );
      activeView(view);
      const dialog = link.closest("dialog");
      if (dialog) closeDialog(dialog);
      window.scrollTo(0, 0);
    }
    const activity = event.target.closest(".mobile-mode-card");
    if (activity) {
      const url = new URL(activity.href);
      const mode = url.pathname.includes("collect")
        ? "Collect"
        : url.pathname.includes("explorer")
          ? "Explorer"
          : url.searchParams.get("view") === "daily"
            ? "Daily"
            : "Partie libre";
      localStorage.setItem("camino_last_activity", mode);
    }
  });
  window.addEventListener("popstate", () => {
    if ($("sidebar"))
      activeView(new URLSearchParams(location.search).get("view") || "home");
  });
  document.addEventListener(
    "click",
    (event) => {
      const a = event.target.closest('a[href*="view=profile"]');
      if (
        !a ||
        !a.closest(
          ".game-login-prompt,.collect-auth-gate,.daily-login-prompt,[data-auth-return]",
        )
      )
        return;
      sessionStorage.setItem(
        "camino_auth_return",
        JSON.stringify({
          url: location.pathname + location.search + location.hash,
          at: Date.now(),
        }),
      );
    },
    true,
  );
  window.addEventListener("camino:authenticated", () => {
    try {
      const value = JSON.parse(
        sessionStorage.getItem("camino_auth_return") || "null",
      );
      if (
        value &&
        Date.now() - value.at < 3600000 &&
        value.url.startsWith("/") &&
        !value.url.startsWith("//")
      ) {
        sessionStorage.removeItem("camino_auth_return");
        location.assign(value.url);
      }
    } catch {}
  });
  function gestureHelp() {
    const running =
      document.body.classList.contains("session-running") ||
      document.body.classList.contains("collect-session-active");
    if (!running || document.body.classList.contains("approved-daily-finished"))
      return;
    const daily = document.documentElement.dataset.mobileView === "daily",
      collect = Boolean($("collect-map")),
      key = daily || collect ? "camino_help_confirm" : "camino_help_direct";
    const parent = collect
      ? $("collect-game-controls")
      : document.querySelector(".target-panel");
    if (!parent || localStorage.getItem(key)) {
      document.getElementById("approved-gesture-help")?.remove();
      return;
    }
    if (!$("approved-gesture-help")) {
      const hint = document.createElement("p");
      hint.id = "approved-gesture-help";
      hint.className = "approved-gesture-help";
      hint.textContent =
        daily || collect
          ? "Choisis un lieu sur la carte, puis valide."
          : "Touche le lieu demandé sur la carte.";
      parent.append(hint);
    }
  }
  function common() {
    document.querySelectorAll('.approved-about .site-footer__utility-links a[href]').forEach(link=>{const href=link.getAttribute('href');if([...document.querySelectorAll('.site-drawer-links a,.site-privacy-link')].some(other=>other.getAttribute('href')===href))link.remove();});
    const panel = new URLSearchParams(location.search).get("panel");
    const active =
      location.pathname.includes("collect") && panel && panel !== "play"
        ? "collection"
        : document.documentElement.dataset.mobileView === "profile"
          ? "profile"
          : "home";
    document.querySelectorAll("nav.site-nav a").forEach((a) => {
      const selected =
        active === "collection"
          ? a.hasAttribute("data-collection-nav")
          : a.dataset.approvedView === active;
      if (selected) {
        if (a.getAttribute("aria-current") !== "page")
          a.setAttribute("aria-current", "page");
      } else a.removeAttribute("aria-current");
    });
    if (!$("approved-map-menu")) {
      const menu = button("Menu", openMenu, "approved-map-menu");
      menu.id = "approved-map-menu";
      document.body.append(menu);
    }
    document.querySelectorAll("dialog").forEach((dialog) => {
      if (dialog.dataset.approvedOutside) return;
      dialog.dataset.approvedOutside = "1";
      dialog.addEventListener("click", (e) => {
        if (e.target !== dialog) return;
        const r = dialog.getBoundingClientRect();
        if (
          e.clientX < r.left ||
          e.clientX > r.right ||
          e.clientY < r.top ||
          e.clientY > r.bottom
        )
          closeDialog(dialog);
      });
    });
  }
  function setup() {
    const params = document.querySelector(".panel-params");
    if (!params || params.dataset.approved) return;
    params.dataset.approved = "1";
    const details = document.createElement("details");
    details.className = "approved-setup";
    details.innerHTML =
      '<summary><strong class="approved-setup-title"></strong><span class="approved-setup-controls"><span class="approved-setup-difficulty"></span><span class="approved-modify">Modifier</span></span></summary>';
    const blocks = [...params.children].filter((e) =>
      e.classList.contains("info-block"),
    );
    params.prepend(details);
    blocks.forEach((e) => details.append(e));
    const modeLabel = $("mode-select-label");
    if (modeLabel) modeLabel.textContent = "Quels lieux ?";
    const gameLabel = $("game-mode-select-label");
    if (gameLabel) gameLabel.textContent = "Comment jouer ?";
    const configKey = "camino_free_configuration_v1";
    const restore = () => {
      try {
        const config = JSON.parse(localStorage.getItem(configKey) || "null");
        if (!config) return;
        window.CaminoGameBridge?.configure(config);
      } catch {}
    };
    if (document.body.classList.contains("app-ready")) restore();
    else window.addEventListener("camino:ready", restore, { once: true });
    function update() {
      const zone = $("mode-select"),
        mode = $("game-mode-select");
      if (!zone || !mode) return;
      const zoneName = zone.selectedOptions[0]?.textContent || "",
        modeName = mode.selectedOptions[0]?.textContent || "";
      const title = details.querySelector(".approved-setup-title");
      const district = zone.value === "arrondissement" && $("arrondissement-select")?.selectedOptions[0]?.textContent;
      const text = (district || zoneName) + " · " + modeName;
      if (title.textContent !== text) title.textContent = text;
      const difficulty =
        $("mode-select-button")?.querySelector(".difficulty-pill");
      const badge = details.querySelector(".approved-setup-difficulty");
      if (difficulty && badge.textContent !== difficulty.textContent) {
        badge.replaceChildren(difficulty.cloneNode(true));
      }
      params
        .querySelectorAll(".custom-select-list li")
        .forEach((li) =>
          li.setAttribute(
            "aria-selected",
            String(
              li.dataset.value ===
                (li.closest("#mode-select-list")
                  ? zone.value
                  : li.closest("#game-mode-select-list")
                    ? mode.value
                    : $("arrondissement-select")?.value),
            ),
          ),
        );
    }
    params.addEventListener("click", (e) => {
      if (e.target.closest(".custom-select-list li"))
        setTimeout(() => {
          update();
          localStorage.setItem(
            configKey,
            JSON.stringify({
              zone: $("mode-select").value,
              mode: $("game-mode-select").value,
              arrondissement: $("arrondissement-select").value,
            }),
          );
        }, 0);
    });
    params
      .querySelectorAll(".custom-select-list li")
      .forEach((item) => (item.tabIndex = 0));
    params.addEventListener("keydown", (event) => {
      const item = event.target.closest(".custom-select-list li");
      if (item && ["Enter", " "].includes(event.key)) {
        event.preventDefault();
        item.click();
      }
    });
    const launchError=document.createElement('p');launchError.id='approved-launch-error';launchError.setAttribute('role','status');
    $('restart-btn')?.closest('.actions-row')?.after(launchError);
    window.addEventListener('camino:launch-error',e=>{launchError.textContent=e.detail+' Tu peux réessayer.';launchError.scrollIntoView({block:'nearest'});});
    $('restart-btn')?.addEventListener('click',()=>{launchError.textContent='';});
    const sheet=document.createElement('dialog');sheet.className='collect-card-dialog approved-setup-dialog';sheet.setAttribute('aria-label','Modifier la partie');document.body.append(sheet);
    const persist=()=>{update();localStorage.setItem(configKey,JSON.stringify({zone:$('mode-select').value,mode:$('game-mode-select').value,arrondissement:$('arrondissement-select').value}));};
    sheet.addEventListener('close',()=>{persist();details.querySelector('summary').focus({preventScroll:true});});
    function drawStep(title,source,onChoose,back){
      sheet.replaceChildren();const close=button('×',()=>sheet.close(),'btn-secondary collect-detail-close approved-dialog-close');close.setAttribute('aria-label','Fermer la modification');
      const heading=document.createElement('h2');heading.textContent=title;heading.tabIndex=-1;
      const choices=document.createElement('div');choices.className='approved-setup-choices';
      sheet.append(close,heading);if(back)sheet.append(button('← Choisir le lieu',back,'btn-tertiary'));sheet.append(choices);
      source.forEach(item=>{const choice=button('',()=>onChoose(item),'btn-secondary');choice.innerHTML=item.html;choice.dataset.value=item.value;choice.setAttribute('aria-pressed',String(item.selected));choices.append(choice);});
      if(sheet.open)heading.focus({preventScroll:true});
    }
    function chooseMode(){drawStep('2 · Choisis le mode',[...$('game-mode-select-list').children].map(li=>({html:li.innerHTML,value:li.dataset.value,selected:li.dataset.value===$('game-mode-select').value,node:li})),item=>{item.node.click();persist();sheet.close();},choosePlace);}
    let setupRequest=0;
    async function chooseDistrict(){
      const ticket=++setupRequest;
      drawStep('1 · Choisis l’arrondissement',[],()=>{},choosePlace);
      const loading=document.createElement('p');loading.textContent='Chargement des arrondissements…';loading.setAttribute('role','status');sheet.append(loading);
      try {
        await window.CaminoGameBridge?.loadDistricts();
        if(ticket!==setupRequest||!sheet.open)return;
        const options=[...$('arrondissement-select').options].filter(o=>o.value);
        if(!options.length)throw new Error('Les arrondissements n’ont pas pu être chargés.');
        drawStep('1 · Choisis l’arrondissement',options.map(o=>({html:o.textContent.replace(/[&<>]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;'}[c])),value:o.value,selected:o.selected})),item=>{window.CaminoGameBridge?.configure({zone:'arrondissement',mode:$('game-mode-select').value,arrondissement:item.value});chooseMode();},choosePlace);
      }catch(error){if(ticket===setupRequest&&sheet.open){loading.textContent=error.message;sheet.append(button('Réessayer',chooseDistrict,'btn-secondary'));}}
    }
    function choosePlace(){setupRequest++;drawStep('1 · Choisis le lieu',[...$('mode-select-list').children].map(li=>({html:li.innerHTML,value:li.dataset.value,selected:li.dataset.value===$('mode-select').value,node:li})),item=>{item.node.click();if($('mode-select').value!==item.value)return;persist();if(item.value==='arrondissement')void chooseDistrict();else chooseMode();});}
    window.CaminoOpenFreeSetup=()=>{choosePlace();if(!sheet.open)sheet.showModal();};
    details.querySelector('summary').addEventListener('click',e=>{e.preventDefault();if(!$('mode-select-button')?.disabled)window.CaminoOpenFreeSetup();});
    const dailyLaunch=$('daily-mode-btn');if(dailyLaunch)dailyLaunch.textContent='Jouer au Daily';
    params.addEventListener("change", update);
    window.addEventListener("camino:configuration", update);
    update();
    const challenge = $("friends-challenge-toggle");
    if (challenge) {
      challenge.textContent = "Défier des amis";
      $("restart-btn")?.closest(".actions-row")?.after(challenge);
      challenge.classList.add("approved-challenge-secondary");
    }
  }
  let pageScrollReady = false;
  let updatePageScroll;
  function pageScroll() {
    if (pageScrollReady) {
      updatePageScroll();
      return;
    }
    pageScrollReady = true;
    let pending = false;
    const ignored = "script,style,link,template,noscript,dialog,[role=dialog],.site-header,.site-nav,.site-shell-top,.tooltip-popup";
    const controls = "img,svg,canvas,video,iframe,input,select,textarea,button,hr";
    function contentBottom(element, scrollOffset) {
      if (element.matches(ignored)) return null;
      const style = getComputedStyle(element);
      if (style.display === "none" || style.visibility === "hidden" ||
          style.position === "fixed" || style.position === "absolute") return null;
      const rect = element.getBoundingClientRect();
      if (!element.getClientRects().length && style.display !== "contents") return null;
      if (element.matches(controls) ||
          (["auto", "scroll"].includes(style.overflowY) &&
           element.scrollHeight > element.clientHeight + 1))
        return rect.bottom + scrollOffset;
      let bottom = null;
      // Measure actual content instead of viewport-sized layout wrappers.
      if ([...element.childNodes].some(node =>
        node.nodeType === Node.TEXT_NODE && node.textContent.trim()))
        bottom = rect.bottom + scrollOffset;
      for (const child of element.children) {
        const childBottom = contentBottom(child, scrollOffset);
        if (childBottom !== null) bottom = Math.max(bottom ?? 0, childBottom);
      }
      if (bottom !== null && !element.matches("#app,#sidebar,#sidebar-content,main"))
        bottom += parseFloat(style.paddingBottom) || 0;
      return bottom;
    }
    const update = () => {
      pending = false;
      const root = document.documentElement;
      const header = document.querySelector(".site-header");
      // Full-screen game maps keep their existing gesture and scroll handling.
      if (header && !header.getClientRects().length) {
        root.classList.remove("approved-page-fits");
        return;
      }
      const viewportBottom = window.visualViewport
        ? window.visualViewport.offsetTop + window.visualViewport.height
        : window.innerHeight;
      const navigation = document.querySelector("nav.site-nav");
      const navRect = navigation?.getBoundingClientRect();
      const availableBottom = navRect && navRect.top > viewportBottom / 2
        ? Math.min(viewportBottom, navRect.top) : viewportBottom;
      let bottom = 0;
      for (const child of document.body.children)
        bottom = Math.max(bottom, contentBottom(child, window.scrollY) ?? 0);
      const fits = bottom <= availableBottom - 12;
      if (fits && !root.classList.contains("approved-page-fits"))
        window.scrollTo({ top: 0, behavior: "instant" });
      root.classList.toggle("approved-page-fits", fits);
    };
    updatePageScroll = () => {
      if (pending) return;
      pending = true;
      requestAnimationFrame(update);
    };
    const observer = new ResizeObserver(updatePageScroll);
    observer.observe(document.body);
    document.querySelectorAll("#sidebar-content,main").forEach(node => observer.observe(node));
    new MutationObserver(updatePageScroll).observe(document.documentElement, {
      attributes: true, attributeFilter: ["data-mobile-view"],
    });
    new MutationObserver(updatePageScroll).observe(document.body, {
      attributes: true, subtree: true, childList: true, characterData: true,
      attributeFilter: ["class", "hidden", "open", "style"],
    });
    window.addEventListener("resize", updatePageScroll);
    window.visualViewport?.addEventListener("resize", updatePageScroll);
    document.addEventListener("load", updatePageScroll, true);
    document.fonts?.ready.then(updatePageScroll);
    updatePageScroll();
  }
  function collectInProgress() {
    try {
      const value = JSON.parse(
        localStorage.getItem("camino_collect_active") || "null",
      );
      const owner = JSON.parse(
        localStorage.getItem("camino_paris_user") || "null",
      )?.username;
      return (
        value &&
        value.owner === owner &&
        Date.now() - value.at < 1800000 &&
        localStorage.getItem("camino_last_activity") === "Collect"
      );
    } catch {
      return false;
    }
  }
  function home() {
    const node = document.querySelector(".mobile-home");
    if (!node || node.dataset.approved) return;
    node.dataset.approved = "1";
    node
      .querySelector(".mobile-mode-card--collect")
      ?.setAttribute("href", "/collect.html?play=1");
    const resume = document.createElement("section");
    resume.className = "approved-resume";
    resume.hidden = true;
    const info = document.createElement("div"),
      caption = document.createElement("small"),
      mode = document.createElement("strong");
    info.append(caption, mode);
    const action = button(
      "Reprendre",
      () => {
        if (collectInProgress()) {
          location.href = "/collect.html?play=1";
          return;
        }
        if (window.CaminoGameBridge?.running) {
          window.CaminoGameBridge.resume();
          return;
        }
        const last =
          localStorage.getItem("camino_last_activity") || "Partie libre";
        location.href = {
          Collect: "/collect.html?play=1",
          Daily: "/?view=daily",
          Explorer: "/explorer.html",
          "Partie libre": "/?view=camino",
        }[last];
      },
      "btn-primary",
    );
    resume.append(info, action);
    node.querySelector(".mobile-home__intro").after(resume);
    setInterval(() => {
      const collecting = collectInProgress();
      const running = collecting || window.CaminoGameBridge?.running,
        last = localStorage.getItem("camino_last_activity");
      resume.hidden = !running && !last;
      caption.textContent = running
        ? "Partie en cours"
        : "Ta dernière activité";
      mode.textContent = collecting
        ? "Collect"
        : running
          ? window.CaminoGameBridge.label
          : last || "";
      action.dataset.actionMode = mode.textContent;
      action.textContent = running
        ? "Reprendre"
        : "Jouer à " + (last || "Partie libre");
    }, 800);
  }
  function podium(source, expanded = false) {
    const table = source.cloneNode(true);
    table.removeAttribute("id");
    table.querySelectorAll("[id]").forEach((n) => n.removeAttribute("id"));
    const rows = [...table.querySelectorAll("tbody tr")];
    rows.forEach((row, index) => {
      if (!expanded && index > 2 && !row.classList.contains("leaderboard-current-player"))
        row.remove();
    });
    table.querySelectorAll("tbody").forEach((n) => {
      n.style.display = "";
      n.classList.remove("leaderboard-hidden-rows");
    });
    return table;
  }
  // Each preview owns its expansion state; refreshing scores keeps it open.
  function rankingPreview(title, mode, id) {
    const node = document.createElement("section");
    node.className = "approved-preview";
    node.dataset.mode = mode;
    const heading = document.createElement("h3");
    heading.textContent = title;
    const context = document.createElement("p");
    context.className = "approved-preview-context";
    const target = document.createElement("div");
    target.className = "approved-preview-table";
    target.id = id;
    let expanded = false, source = null;
    const toggle = button("Voir le classement complet", () => {
      expanded = !expanded;
      render();
      requestAnimationFrame(() => heading.scrollIntoView({block: "start"}));
    });
    toggle.setAttribute("aria-controls", id);
    function render() {
      const html = source ? podium(source, expanded).outerHTML :
        "<p>Ce classement attend ses premiers joueurs.</p>";
      if (target.innerHTML !== html) target.innerHTML = html;
      toggle.textContent = expanded ? "Réduire le classement" : "Voir le classement complet";
      toggle.setAttribute("aria-expanded", String(expanded));
      toggle.hidden = !source || source.querySelectorAll("tbody tr").length <= 3;
    }
    node.append(heading, context, target, toggle);
    node.setTable = (table, label = "") => {source = table; context.textContent = label; render();};
    node.setTable(null);
    return node;
  }
  function rankings() {
    const source = document.querySelector(
      "#sidebar-content>.leaderboard-panel",
    );
    if (!source || source.dataset.approved) return;
    source.dataset.approved = "1";
    const dialog = document.createElement("dialog");
    dialog.className = "approved-rankings-dialog";
    dialog.setAttribute("aria-label", "Classements");
    const close = button("×", () => dialog.close(), "approved-dialog-close");
    close.setAttribute("aria-label", "Fermer les classements");
    const controls = document.createElement("div");
    controls.className = "approved-ranking-controls";
    controls.innerHTML =
      '<h2>Classements</h2><label>Activité<select id="approved-ranking-activity"><option value="free">Partie libre</option><option value="daily">Daily</option><option value="collect">Collect</option></select></label><label>Période<select id="approved-ranking-period"></select></label>';
    source.querySelector('.panel-title')?.remove();
    dialog.append(close, controls, source);
    document.body.append(dialog);
    const activity = $("approved-ranking-activity"),
      period = $("approved-ranking-period");
    function periodOptions() {
      period.innerHTML =
        activity.value === "daily"
          ? '<option value="today">Aujourd’hui</option><option value="other">Autres classements Daily</option>'
          : '<option value="all">Toutes périodes</option><option value="month">Ce mois-ci</option>';
    }
    function filter() {
      if (activity.value !== 'collect')sessionStorage.setItem('camino_rankings_return',JSON.stringify({activity:activity.value,period:period.value,url:location.pathname+location.search}));
      if (activity.value === "collect") {
        location.href = "/collect.html?play=0&rankings=1";
        return;
      }
      const root = $("leaderboard");
      if (!root) return;
      if (!root.querySelector("table")) {
        [...root.children].forEach((n) => (n.hidden = false));
        return;
      }
      [...root.children].forEach((node) => {
        const free = Boolean(node.querySelector("table[data-zone]"));
        const monthly = node.dataset.period === "month";
        const today = Boolean(node.querySelector(".daily-current-leaderboard"));
        node.hidden =
          activity.value === "free"
            ? !free || (period.value === "month" ? !monthly : monthly)
            : free || (period.value === "today" ? !today : today);
      });
    }
    const show = (mode) => {
      activity.value =
        mode ||
        (document.documentElement.dataset.mobileView === "daily"
          ? "daily"
          : "free");
      periodOptions();
      filter();
      dialog.showModal();
      dialog.scrollTop = 0;
    };
    activity.onchange = () => {
      periodOptions();
      filter();
    };
    period.onchange = filter;
    if(new URLSearchParams(location.search).get('rankings')==='1'){
      let previous;try{previous=JSON.parse(sessionStorage.getItem('camino_rankings_return')||'null');}catch{}
      show(previous?.activity||(document.documentElement.dataset.mobileView==='daily'?'daily':'free'));if(previous?.period&&[...period.options].some(o=>o.value===previous.period)){period.value=previous.period;filter();}
    }
    document
      .querySelector(".mobile-home")
      ?.append(
        button(
          "Voir les classements",
          () => show("free"),
          "btn-secondary approved-home-rankings",
        ),
      );
    function preview(parent, mode) {
      if (!parent) return null;
      const node = rankingPreview("Classement de cette partie", mode, `approved-${mode}-ranking-table`);
      parent.after(node);
      return node;
    }
    const free = preview(
        $("restart-btn")?.closest(".actions-row") ||
          $("restart-btn") ||
          document.querySelector(".panel-params"),
        "free",
      ),
      daily = preview($("daily-result-panel"), "daily");
    const dailyOthers = [
      ["weekly-daily-leaderboard", "Classement hebdomadaire"],
      ["daily-podium-leaderboard", "Podiums"],
      ["daily-average-leaderboard", "Moyenne d’essais"],
    ].map(([selector, title]) => {
      const node = rankingPreview(title, "daily", `approved-${selector}`);
      node.dataset.ranking = selector;
      return node;
    });
    daily?.after(...dailyOthers);
    if (free && $("friends-challenge-toggle"))
      free.before($("friends-challenge-toggle"));
    function update() {
      filter();
      for (const [node, mode] of [
        [free, "free"],
        [daily, "daily"],
      ]) {
        if (!node) continue;
        const table =
          mode === "daily"
            ? source.querySelector(".daily-current-leaderboard")
            : [...source.querySelectorAll("table[data-zone]")].find(
                (t) =>
                  t.dataset.period === "all" &&
                  t.dataset.zone === $("mode-select")?.value &&
                  t.dataset.game === $("game-mode-select")?.value &&
                  (!t.dataset.arrondissement ||
                    t.dataset.arrondissement ===
                      $("arrondissement-select")?.selectedOptions[0]?.textContent),
              );
        const context =
          mode === "daily"
            ? "Daily · Aujourd’hui"
            : (document.querySelector(".approved-setup-title")?.textContent ||
                "Partie libre") + " · Toutes périodes";
        node.setTable(table, context);
      }
      dailyOthers.forEach(node => node.setTable(source.querySelector(`.${node.dataset.ranking}`)));
    }
    if(!period.options.length)periodOptions();
    new MutationObserver(() => requestAnimationFrame(update)).observe(source, {
      subtree: true,
      childList: true,
      characterData: true,
    });
    update();
    document
      .querySelector(".panel-params")
      ?.addEventListener("click", () => setTimeout(update, 0));
    window.addEventListener("camino:configuration", update);
  }
  function collectRankings() {
    const source = $("collect-leaderboard");
    if (!source || source.dataset.approved) return;
    source.dataset.approved = "1";
    const dialog = document.createElement("dialog");
    dialog.className = "approved-rankings-dialog";
    dialog.setAttribute("aria-label", "Classements Collect");
    const close=button("×",()=>dialog.close(),"approved-dialog-close");close.setAttribute('aria-label','Fermer les classements Collect');
    const other=button('← Autres classements',()=>{let previous;try{previous=JSON.parse(sessionStorage.getItem('camino_rankings_return')||'null');}catch{}const url=new URL(previous?.url||'/',location.origin);url.searchParams.set('rankings','1');location.href=url.pathname+url.search;},'btn-tertiary approved-other-rankings');
    dialog.append(close,other,source);
    document.body.append(dialog);
    const select = $("collect-ranking-type"),
      weekly = source.querySelector(".collect-weekly-challenge"),
      tabs = document.createElement("nav");
    tabs.className = "approved-ranking-tabs";
    tabs.setAttribute("aria-label", "Classements Collect");
    source.querySelector("h2").after(tabs);
    let selected = "collection";
    const albumLabel = select.closest("label");
    const original = [...source.children].filter(
      (n) => n !== tabs && n !== weekly && n.tagName !== "H2",
    );
    function activate(value) {
      selected = value;
      tabs
        .querySelectorAll("button")
        .forEach((b) =>
          b.setAttribute("aria-pressed", String(b.dataset.ranking === value)),
        );
      weekly.hidden = value !== "weekly";
      original.forEach((n) => (n.hidden = value === "weekly"));
      albumLabel.hidden = value !== "albums";
      for (const node of albumLabel.childNodes)
        if (node.nodeType === 3) node.textContent = "Album ";
      for (const option of select.options)
        if (["collection", "performance"].includes(option.value))
          option.hidden = value === "albums";
      if (value !== "weekly") {
        select.value =
          value === "albums"
            ? [...select.options].find((o) => o.dataset.albumOption)?.value ||
              "collection"
            : value;
        select.dispatchEvent(new Event("change"));
      }
    }
    for (const [value, label] of [
      ["collection", "Collection"],
      ["performance", "Performance"],
      ["albums", "Albums"],
      ["weekly", "Défi de la semaine"],
    ]) {
      const b = button(label, () => activate(value));
      b.dataset.ranking = value;
      tabs.append(b);
    }
    activate("collection");
    const preview = rankingPreview("Classement Collect", "collect", "approved-collect-ranking-table");
    preview.classList.add("approved-collect-ranking-preview");
    $("collect-play")?.append(preview);
    window.addEventListener('collect:ranking-preview', event => {
      const fragment = document.createElement('div');
      fragment.innerHTML = event.detail;
      preview.setTable(fragment.querySelector('table'));
    });
    function update() {
      if (selected !== "collection" && selected !== "albums") return;
      if (selected === "albums" && select.value === "collection") {
        const first = [...select.options].find((o) => o.dataset.albumOption);
        if (first) {
          select.value = first.value;
          select.dispatchEvent(new Event("change"));
        }
      }
      if (selected !== "collection") return;
      preview.setTable($("collect-ranking")?.querySelector("table"));
    }
    new MutationObserver(() => requestAnimationFrame(update)).observe(source, {
      subtree: true,
      childList: true,
    });
    update();
    if (new URLSearchParams(location.search).get("rankings") === "1")
      dialog.showModal();
  }
  function collection() {
    if (!$("collect-collection")) return;
    const params = new URLSearchParams(location.search);
    const selected = params.get("panel") || "play";
    document.body.classList.toggle("approved-collection", selected !== "play");
    document.body.classList.toggle(
      "approved-collect-playing",
      selected === "play",
    );
    const panel = $("collect-collection");
    if (panel.dataset.approved) return;
    panel.dataset.approved = "1";
    const heading = document.createElement("div");
    heading.className = "approved-collection-heading";
    heading.innerHTML = "<h2>Collection</h2>";
    heading.append($("collect-progress"));
    document.querySelector(".collect-shell").prepend(heading);
    heading.id = "approved-collection-heading";
    const nav = $("collect-internal-navigation");
    nav.hidden = false;
    nav.querySelector("[data-panel=collection]").textContent = "Cartes";
    nav.querySelector("[data-panel=albums]").textContent = "Albums";
    const social = nav.querySelector("[data-panel=community]");
    if (social) social.textContent = "Échanges";
    const search = $("collect-search"),
      sort = $("collect-sort"),
      searchRow = search.closest(".collect-profile-search");
    searchRow.classList.add("approved-collection-search");
    const inputLabel = search.closest("label");
    for (const child of [...inputLabel.childNodes])
      if (child.nodeType === 3) {
        const span = document.createElement("span");
        span.className = "approved-search-label";
        span.textContent = child.textContent;
        child.replaceWith(span);
      }
    search.placeholder = "Nom ou n°";
    const filters = document.createElement("dialog");
    filters.className = "approved-filter-dialog";
    filters.setAttribute("aria-label", "Filtres");
    filters.append(button("×", () => filters.close()));
    const firstFilters = $("collect-filter-family").closest(
      ".collect-profile-search",
    );
    filters.append(firstFilters);
    document.body.append(filters);
    const rarity = $("collect-filter-rarity");
    panel.insertBefore(rarity, $("collect-grid"));
    rarity
      .querySelectorAll("input")
      .forEach((input) => (input.type = "checkbox"));
    searchRow.insertBefore(
      button("Filtres", () => filters.showModal()),
      sort.closest("label"),
    );
    const sortLabel = sort.closest("label");
    [...sortLabel.childNodes]
      .filter((n) => n !== sort)
      .forEach((n) => n.remove());
    sortLabel.classList.add("approved-sort");
    const visual = document.createElement("span");
    visual.textContent = "Tri⌄";
    visual.setAttribute("aria-hidden", "true");
    sortLabel.prepend(visual);
    sort.setAttribute("aria-label", "Trier les cartes");
    const updateSort=()=>{const text=sort.selectedOptions[0]?.textContent||'';sort.title='Tri : '+text;sort.setAttribute('aria-label','Trier les cartes : '+text);sortLabel.dataset.sortLabel=text;};
    sort.addEventListener('change',updateSort);updateSort();
    sort.value = "recent";updateSort();
    rarity.addEventListener(
      "change",
      (e) => {
        const all = rarity.querySelector('input[value=""]');
        if (e.target === all) {
          rarity
            .querySelectorAll('input:not([value=""])')
            .forEach((n) => (n.checked = false));
          all.checked = true;
        } else {
          all.checked = ![
            ...rarity.querySelectorAll('input:not([value=""])'),
          ].some((n) => n.checked);
        }
      },
      true,
    );
    panel.insertBefore(searchRow, rarity);
    const strip=document.createElement('div');strip.className='approved-rarity-strip';rarity.before(strip);strip.append(rarity);
    const more=button('›',()=>rarity.scrollBy({left:Math.max(120,rarity.clientWidth*.7),behavior:'smooth'}),'approved-rarity-more');more.setAttribute('aria-label','Voir les raretés suivantes');strip.append(more);
    const updateMore=()=>{more.hidden=rarity.scrollWidth-rarity.clientWidth-rarity.scrollLeft<3;};
    rarity.addEventListener('scroll',updateMore,{passive:true});new ResizeObserver(updateMore).observe(rarity);window.addEventListener('resize',updateMore);requestAnimationFrame(updateMore);
    const albumPanel = $("collect-albums");
    const searchAlbums = document.createElement("input");
    searchAlbums.className = "approved-album-search";
    searchAlbums.type = "search";
    searchAlbums.placeholder = "Rechercher un album";
    searchAlbums.setAttribute("aria-label", "Rechercher un album");
    const personalLink=button('Mes albums perso',()=>{const target=$('collect-personal-albums');target.tabIndex=-1;target.scrollIntoView({block:'start'});target.focus({preventScroll:true});},'btn-tertiary approved-personal-albums-link');
    albumPanel.prepend(searchAlbums,personalLink);
    searchAlbums.addEventListener("input", () =>
      window.dispatchEvent(
        new CustomEvent("collect:album-search", { detail: searchAlbums.value }),
      ),
    );
    document.querySelectorAll("[data-panel]").forEach((b) =>
      b.addEventListener("click", () => {
        const selected = b.dataset.panel;
        document.body.classList.toggle(
          "approved-collection",
          selected !== "play",
        );
        document.body.classList.toggle(
          "approved-collect-playing",
          selected === "play",
        );
        heading.hidden = selected === "play";
      }),
    );
    heading.hidden = selected === "play";
  }
  function init() {
    common();
    setup();
    home();
    pageScroll();
    rankings();
    collection();
    collectRankings();
    gestureHelp();
  }
  let scheduled = false;
  const schedule = () => {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(() => {
      scheduled = false;
      init();
    });
  };
  if (document.readyState === "loading")
    document.addEventListener("DOMContentLoaded", () => {
      init();
      new MutationObserver(schedule).observe(document.body, {
        childList: true,
        subtree: true,
      });
    });
  else {
    init();
    new MutationObserver(schedule).observe(document.body, {
      childList: true,
      subtree: true,
    });
  }
  function openMapReview(map, requestMapInvalidateSize) {
    if (!map) return;
    let dialog = document.getElementById("approved-map-review");
    if (dialog?.open) return;
    if (!dialog) {
      dialog = document.createElement("dialog");
      dialog.id = "approved-map-review";
      dialog.className = "approved-map-review";
      dialog.setAttribute("aria-label", "Revoir un lieu sur la carte");
      const close = document.createElement("button");
      close.type = "button";
      close.className = "btn-secondary";
      close.textContent = "Fermer la carte";
      close.onclick = () => dialog.close();
      dialog.append(close);
      document.body.append(dialog);
    }
    const node = document.getElementById("map"),
      parent = node.parentNode,
      next = node.nextSibling;
    dialog.append(node);
    dialog.onclose = () => {
      parent.insertBefore(node, next?.parentNode === parent ? next : null);
      requestMapInvalidateSize();
    };
    dialog.showModal();
    map.invalidateSize();
  }

  function decorateFreeResult(summary) {
    summary.hidden = false;
    const intro = document.querySelector(".mobile-mode-intro--camino");
    intro?.after(summary);
    summary.classList.add("approved-free-result");
    const actions = document.createElement("div");
    actions.className = "approved-free-result-actions";
    const replay = document.createElement("button");
    replay.type = "button";
    replay.className = "btn-primary";
    replay.textContent = "Rejouer";
    replay.onclick = () => {
      document.getElementById("restart-btn").click();
    };
    const modify = document.createElement("button");
    modify.type = "button";
    modify.className = "btn-secondary";
    modify.textContent = "Modifier la partie";
    modify.onclick = () => {
      document.body.classList.add("approved-edit-completed");
      const setup = document.querySelector(".approved-setup");
      window.CaminoOpenFreeSetup?.();
    };
    actions.append(replay, modify);
    summary.querySelector(".summary-global")?.after(actions);
    const share = document.getElementById("session-share-slot");
    if (share) actions.after(share);
    requestAnimationFrame(() => summary.scrollIntoView({ block: "start" }));
  }

  async function shareSessionImage(text) {
    try {
      const lines = String(text).split("\n");
      const canvas = document.createElement("canvas");
      canvas.width = 900;
      canvas.height = Math.max(900, 180 + lines.length * 54);
      const context = canvas.getContext("2d");
      context.fillStyle = "#fffcf7";
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.fillStyle = "#12297a";
      context.textAlign = "center";
      context.font = "800 48px sans-serif";
      context.fillText("Parici · Partie libre", 450, 90);
      context.font = "28px sans-serif";
      lines.forEach((line, index) =>
        context.fillText(line, 450, 170 + index * 54, 800),
      );
      const blob = await new Promise((resolve) =>
        canvas.toBlob(resolve, "image/png"),
      );
      if (!blob) return false;
      const file = new File([blob], "parici-resultat.png", {
        type: "image/png",
      });
      if (navigator.canShare?.({ files: [file] }))
        await navigator.share({ files: [file], title: "Parici" });
      else {
        const url = URL.createObjectURL(blob),
          link = document.createElement("a");
        link.href = url;
        link.download = file.name;
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 30000);
      }
      return true;
    } catch (error) {
      return error.name === "AbortError" ? null : false;
    }
  }

  function renderFreeStatus(active, mode, errors = 0, maxErrors = 3, remaining) {
    let status = $("approved-free-status");
    const visible = active && ["marathon", "chrono"].includes(mode);
    if (!visible) { if (status) status.hidden = true; return; }
    const title = $("target-panel-title");
    if (!title) return;
    if (!status || status.parentElement !== title) {
      status?.remove();
      status = document.createElement("span");
      status.id = "approved-free-status";
      status.className = "target-item-counter approved-free-status";
      title.append(status);
    }
    status.hidden = false;
    status.dataset.mode = mode;
    if (mode === "marathon") {
      const count = Math.min(maxErrors, Math.max(0, errors));
      if (status.dataset.errors === String(count)) return;
      status.dataset.errors = String(count);
      status.setAttribute("role", "img");
      status.setAttribute("aria-label", `${count} erreur${count === 1 ? "" : "s"} sur ${maxErrors}`);
      status.innerHTML = Array.from({length:maxErrors}, (_, index) => `<svg viewBox="0 0 16 16" aria-hidden="true" class="${index < count ? "is-error" : ""}"><path d="M4 4l8 8M12 4l-8 8"/></svg>`).join("");
    } else {
      status.removeAttribute("role");
      delete status.dataset.errors;
      const seconds = Math.max(0, Math.ceil(Number(remaining) || 0));
      const text = `${String(Math.floor(seconds / 60)).padStart(2,"0")}:${String(seconds % 60).padStart(2,"0")}`;
      if (status.textContent !== text) status.textContent = text;
      status.setAttribute("aria-label", `Temps restant : ${text}`);
      status.classList.toggle("is-urgent", seconds <= 10);
    }
  }

  window.CaminoResultUI = {
    renderFreeStatus,
    openMapReview,
    decorateFreeResult,
    shareSessionImage,
    copyIcon:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><rect x="8" y="3" width="12" height="16" rx="2"/><path d="M4 7v14h12"/></svg> Copier le texte',
    imageIcon:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="M3 7h5l2-3h4l2 3h5v14H3Z"/><circle cx="12" cy="13" r="4"/></svg> Partager l’image',
  };
})();
if (document.getElementById("approved-explorer-qr")) {
  const url = new URL(
    "/explorer.html",
    window.CaminoRuntimeConfig?.previewMobileOrigin || location.href,
  );
  const local = ["localhost", "127.0.0.1"].includes(url.hostname);
  const link = document.getElementById("approved-explorer-link");
  if (local) {
    document.getElementById("approved-explorer-qr").hidden = true;
    link.textContent =
      "Ouvre cette page avec l’adresse réseau de cet ordinateur pour la retrouver sur ton téléphone.";
  } else {
    link.href = url.href;
    link.textContent = url.href;
    const script = document.createElement("script");
    script.src = "/src/public/js/qr-code.js";
    script.onload = async () => {
      document.getElementById("approved-explorer-qr").src =
        await window.CaminoQR.toDataURL(url.href, { width: 180, margin: 2 });
    };
    document.head.append(script);
  }
}
