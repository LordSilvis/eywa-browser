import { invoke } from "./api";

/** show a popup in the popup layer, under an element (or a point) of the frame */
export function openPanel(panel: Record<string, unknown>, el: Element | DOMRect, w: number, h: number, align: "left" | "right" = "right") {
  const r = el instanceof DOMRect ? el : el.getBoundingClientRect();
  const x = Math.max(8, Math.min(window.innerWidth - w - 8, align === "right" ? r.right - w : r.left));
  const y = Math.min(r.bottom + 6, window.innerHeight - h - 8);
  return invoke("overlay_open", { panel, x, y, w, h });
}
export const closePanel = () => invoke("overlay_close");
