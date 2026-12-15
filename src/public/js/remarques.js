"use strict";

const remarksForm = document.getElementById("remarks-form");
const remarksMessage = document.getElementById("message");

remarksMessage.addEventListener("input", () => remarksMessage.setCustomValidity(""));
remarksForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const message = remarksMessage.value.trim();
  if (!message) {
    remarksMessage.setCustomValidity("Écris ta remarque avant de préparer le mail.");
    remarksMessage.reportValidity();
    return;
  }
  const subject = encodeURIComponent("Parici — Remarque ou recommandation");
  window.location.href = `mailto:camino.sunmedia@gmail.com?subject=${subject}&body=${encodeURIComponent(message)}`;
});

// Only local game destinations are accepted for the return link.
const returnCandidate = new URLSearchParams(location.search).get("from") || sessionStorage.getItem("camino_remarks_return") || document.referrer;
try {
  const target = new URL(returnCandidate || "/", location.origin);
  const allowed = ["/", "/index.html", "/collect.html", "/explorer.html"];
  if (target.origin === location.origin && allowed.includes(target.pathname)) {
    const back = document.querySelector(".back-link");
    back.href = target.pathname + target.search + target.hash;
    const label = target.pathname.includes("collect") ? "Collect" : target.pathname.includes("explorer") ? "Explorer" : target.searchParams.get("view") === "daily" ? "Daily" : target.searchParams.get("view") === "profile" ? "mon profil" : "Jouer";
    back.textContent = "← Retour à " + label;
  }
} catch { /* Keep the regular Parici link if the saved destination is unusable. */ }
