import { copyTextToClipboard } from "../../clipboard.js";
import { shareStreetName } from "../../share-street-name.js";
const copyIcon =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><rect x="8" y="3" width="12" height="16" rx="2"/><path d="M4 7v14h12"/></svg>';
const imageIcon =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M3 7h5l2-3h4l2 3h5v14H3Z"/><circle cx="12" cy="13" r="4"/></svg>';
export function mountResultShare(after, result) {
  document.getElementById("approved-result-share")?.remove();
  const root = document.createElement("div");
  root.id = "approved-result-share";
  root.innerHTML =
    '<div class="approved-share daily-share-buttons"><button type="button" class="btn-secondary daily-share-btn" data-copy-result>' +
    copyIcon +
    ' Copier le texte</button><button type="button" class="btn-secondary daily-share-btn" data-image-result>' +
    imageIcon +
    ' Partager l’image</button></div><p class="sr-only" role="status"></p>';
  after.after(root);
  const card = result.card;
  const title = (card?.family === "street"
    ? shareStreetName(card.name, card.displayStreetName, card.quartier)
    : card?.name) || "Lieu retrouvé";
  const text = [
    "Parici · Collect",
    title,
    result.correct ? "Bien trouvé !" : "Lieu à revoir",
    result.rewardGranted
      ? Number(result.ownedCount) > 1
        ? "Exemplaire supplémentaire"
        : "Nouvelle carte"
      : result.fragments?.earned
        ? "Fragment gagné"
        : "",
    location.origin + "/collect.html",
  ]
    .filter(Boolean)
    .join("\n");
  root.querySelector("[data-copy-result]").onclick = async () => {
    const copied = await copyTextToClipboard(text);
    const status = root.querySelector("[role=status]");
    status.classList.remove("sr-only");
    status.textContent = copied ? "Texte copié" : "Copie indisponible dans ce navigateur.";
  };
  root.querySelector("[data-image-result]").onclick = async (event) => {
    const button = event.currentTarget;
    button.disabled = true;
    try {
      const canvas = document.createElement("canvas");
      canvas.width = 900;
      canvas.height = 1100;
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "#fffcf7";
      ctx.fillRect(0, 0, 900, 1100);
      ctx.fillStyle = "#12297a";
      ctx.textAlign = "center";
      ctx.font = "800 55px sans-serif";
      ctx.fillText("Parici · Collect", 450, 100);
      const imageURL = result.card?.imageReference;
      if (imageURL) {
        try {
          const image = new Image();
          image.crossOrigin = "anonymous";
          image.src = imageURL;
          await image.decode();
          const scale = Math.min(760 / image.width, 620 / image.height);
          ctx.drawImage(
            image,
            (900 - image.width * scale) / 2,
            160,
            image.width * scale,
            image.height * scale,
          );
        } catch {}
      }
      ctx.font = "800 34px sans-serif";
      ctx.fillText(title, 450, 850, 800);
      ctx.font = "26px sans-serif";
      ctx.fillText(
        result.correct ? "Bien trouvé !" : "Lieu à revoir",
        450,
        910,
      );
      ctx.font = "20px sans-serif";
      ctx.fillText("Paris en cartes", 450, 1030);
      const blob = await new Promise((resolve) =>
        canvas.toBlob(resolve, "image/png"),
      );
      if (!blob) throw Error("Image indisponible");
      const file = new File([blob], "parici-collect.png", {
        type: "image/png",
      });
      if (navigator.canShare?.({ files: [file] }))
        await navigator.share({ files: [file], title: "Parici · Collect" });
      else {
        const url = URL.createObjectURL(blob),
          a = document.createElement("a");
        a.href = url;
        a.download = file.name;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 30000);
      }
    } catch (error) {
      if (error.name !== "AbortError") {
        root.querySelector("[role=status]").classList.remove("sr-only");
        root.querySelector("[role=status]").textContent =
          "Le partage de l’image est indisponible.";
      }
    } finally {
      button.disabled = false;
    }
  };
}
