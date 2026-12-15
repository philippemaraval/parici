// Some browsers expose the Clipboard API but deny a write. Keep the legacy
// path usable without scrolling the player away from the result.
export async function copyTextToClipboard(text) {
  if (!text?.trim()) return false;
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Try the selected-text fallback.
  }

  const previous = document.activeElement;
  const input = document.createElement("textarea");
  input.value = text;
  input.readOnly = true;
  input.style.cssText = "position:fixed;top:0;left:0;opacity:0;pointer-events:none";
  try {
    document.body.appendChild(input);
    input.select();
    return document.execCommand("copy") === true;
  } catch {
    return false;
  } finally {
    input.remove();
    previous?.focus?.({ preventScroll: true });
  }
}
