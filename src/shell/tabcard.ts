// hovering a tab for a moment shows a card with its title, site and memory (brave / chrome style).
// it lives in the popup layer so it can reach over the page
import { on, type Tab } from "@/lib/api";
import { closePanel, openPanel } from "@/lib/panel";

let timer: number | undefined;
let showing = false;
/** another popup (a menu …) is open: no card then */
let busy = false;
on<{ kind?: string } | null>("panel", (p) => {
  busy = !!p && p.kind !== "tabcard" && p.kind !== "groupcard" && p.kind !== "toast" && p.kind !== "tip";
  if (p?.kind !== "tabcard" && p?.kind !== "groupcard") showing = false;
});
on("overlay-closed", () => {
  busy = false;
  showing = false;
});

export function cardEnter(e: React.MouseEvent, t: Tab, side: "below" | "right" = "below", memory = true) {
  const el = e.currentTarget as HTMLElement;
  window.clearTimeout(timer);
  // moving from one tab to the next while a card is up: swap it right away
  timer = window.setTimeout(
    () => {
      if (busy || document.querySelector("[data-tabstrip] .dragging, [data-tablist] .dragging")) return;
      const r = el.getBoundingClientRect();
      const rect = side === "right" ? new DOMRect(r.right + 6, r.top + 6, 0, 0) : r;
      showing = true;
      openPanel({ kind: "tabcard", tab: t }, rect, 280, memory ? 112 : 76, "left");
    },
    showing ? 60 : 650,
  );
}

export function cardLeave() {
  window.clearTimeout(timer);
  if (!showing) return;
  // a short grace so going to the next tab doesn't flicker
  timer = window.setTimeout(() => {
    if (showing) {
      showing = false;
      closePanel();
    }
  }, 120);
}

/** a click on the tab: the card goes */
export function cardHide() {
  window.clearTimeout(timer);
  if (showing) {
    showing = false;
    closePanel();
  }
}

/** chromium's hover card on a folded tab group: its name and the tabs in it */
export function groupEnter(e: React.MouseEvent, g: { id: number; name: string; color: string }, tabs: { id: number; title: string; url: string }[]) {
  const el = e.currentTarget as HTMLElement;
  window.clearTimeout(timer);
  timer = window.setTimeout(
    () => {
      if (busy) return;
      showing = true;
      openPanel({ kind: "groupcard", group: g, tabs: tabs.slice(0, 8) }, el.getBoundingClientRect(), 280, 52 + Math.min(8, tabs.length) * 36, "left");
    },
    showing ? 60 : 500,
  );
}
