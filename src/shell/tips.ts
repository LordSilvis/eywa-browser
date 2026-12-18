// comet-style tooltips for the frame's buttons: a small dark bubble under the button instead of windows' grey
// box. like the tab card it lives in the popup layer, so it can reach over the page, and never takes the focus.
// every title="" in the frame becomes one: the title moves to data-tip on the first hover so windows' own box
// never shows. "Text\nAlt+V" shows the shortcut on a second line
import { on } from "@/lib/api";
import { closePanel, openPanel } from "@/lib/panel";

let timer: number | undefined;
let showing = false;
let busy = false;
let cur: Element | null = null;
on<{ kind?: string } | null>("panel", (p) => {
  busy = !!p && p.kind !== "tip" && p.kind !== "toast";
  if (p?.kind !== "tip") showing = false;
});
on("overlay-closed", () => {
  busy = false;
  showing = false;
});

let measure: CanvasRenderingContext2D | null = null;
function textW(t: string) {
  if (!measure) measure = document.createElement("canvas").getContext("2d");
  if (!measure) return t.length * 7;
  measure.font = "500 12.5px Inter, system-ui, sans-serif";
  return Math.max(...t.split("\n").map((l) => measure!.measureText(l).width));
}

function hide() {
  window.clearTimeout(timer);
  cur = null;
  if (showing) {
    showing = false;
    closePanel();
  }
}

export function installTips() {
  const take = (el: Element) => {
    const t = el.getAttribute("title");
    if (t) {
      el.setAttribute("data-tip", t);
      if (!el.getAttribute("aria-label")) el.setAttribute("aria-label", t.split("\n")[0]);
      el.removeAttribute("title");
    }
  };
  window.addEventListener(
    "pointerover",
    (e) => {
      const el = (e.target as Element | null)?.closest?.("[title],[data-tip]");
      if (!el || el.closest("input,textarea,[data-notip]")) return;
      take(el);
      if (el === cur) return;
      cur = el;
      window.clearTimeout(timer);
      // moving along a row of buttons while one is up: the next comes right away
      timer = window.setTimeout(
        () => {
          if (busy || cur !== el || !el.isConnected) return;
          const text = el.getAttribute("data-tip") ?? "";
          if (!text) return;
          const r = el.getBoundingClientRect();
          const w = Math.min(360, Math.ceil(textW(text)) + 26);
          const h = text.includes("\n") ? 48 : 30;
          showing = true;
          openPanel({ kind: "tip", text }, new DOMRect(r.left + r.width / 2 - w / 2, r.top, 0, r.height), w, h, "left");
        },
        showing ? 40 : 520,
      );
    },
    true,
  );
  window.addEventListener(
    "pointerout",
    (e) => {
      const to = (e.relatedTarget as Element | null)?.closest?.("[title],[data-tip]");
      if (to === cur) return;
      window.clearTimeout(timer);
      cur = null;
      // a short grace so moving to the next button doesn't flicker
      timer = window.setTimeout(() => {
        if (showing && !cur) {
          showing = false;
          closePanel();
        }
      }, 140);
    },
    true,
  );
  window.addEventListener("pointerdown", hide, true);
  window.addEventListener("wheel", hide, { passive: true, capture: true });
  window.addEventListener("blur", hide);
}
