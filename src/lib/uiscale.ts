import { customOf } from "./custom";
import type { Settings } from "./api";

// how big eywa's own frame and popups are ("interface size" in settings → accessibility). auto: a bit smaller on
// small screens (a laptop at 150 % windows scaling is ~1280×720 for eywa, and the full-size frame felt cramped
// there), normal everywhere else. it's css zoom on the frame and on the popup layer, both get the same number
let z = 1;
export const uiZoom = () => z;

export function zoomFor(s?: Settings | null): number {
  const v = customOf(s).uiScale ?? "auto";
  if (v === "auto") return screen.availHeight < 760 || screen.availWidth < 1300 ? 0.9 : 1;
  const n = Number(v);
  return n >= 0.75 && n <= 1.5 ? n : 1;
}

/** the frame and the popup layer only (eywa's pages in tabs follow the page zoom like any site) */
export function applyZoom(s?: Settings | null) {
  const r = location.hash.replace(/^#\/?/, "").split(/[?/]/)[0];
  if (r !== "shell" && r !== "overlay") return;
  const n = zoomFor(s);
  if (n === z && document.documentElement.style.zoom) return;
  z = n;
  document.documentElement.style.zoom = n === 1 ? "" : String(n);
  window.dispatchEvent(new Event("resize"));
}
