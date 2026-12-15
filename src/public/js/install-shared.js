import { initInstallPrompt } from "../../install-prompt.js";
export function initSharedInstall() {
  if (document.getElementById("install-sticky-btn")) return;
  const holder = document.createElement("div");
  holder.innerHTML =
    '  <button id="install-sticky-btn" class="install-sticky-btn hidden" type="button">\n    Installer Parici\n  </button>\n\n  <div id="install-ios-sheet" class="install-ios-sheet hidden" aria-hidden="true">\n    <div id="install-ios-backdrop" class="install-ios-backdrop"></div>\n    <section class="install-ios-panel" role="dialog" aria-modal="true" aria-labelledby="install-ios-title">\n      <h2 id="install-ios-title" class="install-ios-title">Ajouter Parici à l’écran d’accueil</h2>\n      <ol class="install-ios-steps">\n        <li>Touche <strong>Partager</strong> dans Safari.</li>\n        <li>Choisis <strong>Sur l’écran d’accueil</strong>.</li>\n        <li>Valide avec <strong>Ajouter</strong>.</li>\n      </ol>\n      <button id="install-ios-close" class="btn-secondary install-ios-close-btn" type="button">\n        Fermer\n      </button>\n    </section>\n  </div>\n\n';
  while (holder.firstChild) document.body.append(holder.firstChild);
  const banner = document.createElement("div");
  banner.id = "install-banner";
  banner.hidden = true;
  document.body.append(banner);
  initInstallPrompt();
}
