import { invoke, on } from "./api";
import { uiZoom } from "./uiscale";

// toggling: a second click on the button of an open popup closes it.
// the popup closes itself as soon as the frame is pressed (it loses the focus), so by the time the click
// arrives it may already be gone, or not yet. so what counts is whether it was open when the button went down
let anchor: Element | null = null;
let anchorKind = "";
let pressed: { el: Element; at: number } | null = null;
if (typeof window !== "undefined") {
  window.addEventListener(
    "pointerdown",
    (e) => {
      const t = e.target as Element | null;
      pressed = anchor && t && (anchor === t || anchor.contains(t)) ? { el: anchor, at: Date.now() } : null;
    },
    true,
  );
  on<string>("overlay-closed", (kind) => {
    if (!kind || kind === anchorKind) {
      anchor = null;
      anchorKind = "";
    }
  });
}

/** show a popup in the popup layer, under an element (or a point) of the frame.
 *  when the element's own popup is open (or was open when it got pressed) it closes instead: resolves to false */
export async function openPanel(panel: Record<string, unknown>, el: Element | DOMRect, w: number, h: number, align: "left" | "right" = "right"): Promise<boolean> {
  const kind = String(panel.kind ?? "");
  if (!(el instanceof DOMRect) && kind !== "suggest") {
    const wasOpen = (anchor === el && anchorKind === kind) || (pressed?.el === el && Date.now() - pressed.at < 2500);
    pressed = null;
    if (wasOpen) {
      anchor = null;
      anchorKind = "";
      await invoke("overlay_close");
      return false;
    }
  }
  anchor = el instanceof DOMRect ? null : el;
  anchorKind = anchor ? kind : "";
  const r = el instanceof DOMRect ? el : el.getBoundingClientRect();
  // the popup layer is zoomed like the frame (interface size): its window grows with it
  const z = uiZoom();
  w = Math.round(w * z);
  h = Math.round(h * z);
  const x = Math.max(8, Math.min(window.innerWidth - w - 8, align === "right" ? r.right - w : r.left));
  // flush: right under the element with no gap (brave's address bar list grows out of the bar)
  const y = Math.min(r.bottom + (panel.flush ? 0 : 6), window.innerHeight - h - 8);
  await invoke("overlay_open", { panel, x, y, w, h });
  return true;
}
export const closePanel = () => {
  anchor = null;
  anchorKind = "";
  return invoke("overlay_close");
};
