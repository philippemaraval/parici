(() => {
  "use strict";
  // The static build and the unbundled pages use the same four controls.
  const navigation =
    '<a href="/" data-approved-view="home">Jouer</a><a href="/collect.html?panel=collection" data-collection-nav>Collection</a><a href="/?view=profile#profile" data-approved-view="profile">Profil</a><button id="site-menu-toggle" class="site-menu-toggle" type="button" aria-label="Ouvrir le menu" aria-expanded="false" aria-controls="site-menu-drawer">…</button>';
  if (typeof document === "undefined") {
    module.exports = navigation;
    return;
  }
  const nav = document.querySelector("nav.site-nav");
  if (nav && !nav.querySelector("[data-collection-nav]")) {
    nav.innerHTML = navigation;
  }
  import("/src/public/js/site-menu.js")
    .then(({ initSiteMenu }) => {
      initSiteMenu();
      const layout = document.querySelector(".site-drawer-layout");
      const footer = document.querySelector(".site-footer");
      if (layout && footer) {
        const about = document.createElement("section");
        about.className = "approved-about";
        about.innerHTML =
          "<h3>À propos de Parici</h3><p>" +
          (document.querySelector(".site-header__version")?.textContent || "") +
          "</p>";
        about.append(footer);
        layout.querySelector(".site-sister-link")?.before(about);
        const share = document.createElement("button");
        share.className = "btn-secondary";
        share.textContent = "Partager Parici";
        share.onclick = async () => {
          const data = { title: "Parici", url: location.origin + "/" };
          try {
            if (navigator.share) await navigator.share(data);
            else {
              await navigator.clipboard.writeText(data.url);
              share.textContent = "Lien copié";
            }
          } catch {}
        };
        about.append(share);
      }
      const modal = document.getElementById("site-menu-drawer");
      if (modal) {
        const back = document.createElement("div");
        back.className = "approved-game-menu";
        back.innerHTML =
          '<button type="button" class="btn-primary" data-approved-resume>Reprendre</button><a href="/" data-approved-view="home">Retour à Jouer</a>';
        modal.querySelector(".site-drawer-links")?.before(back);
        back.querySelector("button").onclick = () => {
          modal.close();
          document.documentElement.classList.remove("site-overlay-open");
          window.CaminoGameBridge?.resume();
        };
      }
    })
    .catch(console.error);
})();
