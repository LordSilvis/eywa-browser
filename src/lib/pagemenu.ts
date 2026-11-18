// what our right-click menu on a page shows (the frame uses it for the size, the popup layer draws it)
export type PageTarget = { tab: number; x: number; y: number; kind: "page" | "image" | "video" | "audio" | "text"; link: string; src: string; selection: string; editable: boolean; page: string };
export type MenuItem = { id: string; label: string; keys?: string } | "sep";

export function pageMenu(t: PageTarget): MenuItem[] {
  const out: MenuItem[] = [];
  const sel = t.selection.trim();
  if (t.link) {
    out.push({ id: "link-tab", label: "Open link in new tab" }, { id: "link-glance", label: "Open link in Glance" }, { id: "link-private", label: "Open link in private tab" }, { id: "link-split", label: "Open link in split view" }, { id: "link-copy", label: "Copy link address" }, "sep");
  }
  if (t.src && (t.kind === "image" || t.kind === "video" || t.kind === "audio")) {
    const what = t.kind === "image" ? "image" : t.kind;
    out.push({ id: "src-tab", label: `Open ${what} in new tab` }, { id: "src-copy", label: `Copy ${what} address` }, "sep");
  }
  if (t.editable) {
    out.push({ id: "cut", label: "Cut", keys: "Ctrl+X" }, { id: "copy", label: "Copy", keys: "Ctrl+C" }, { id: "paste", label: "Paste", keys: "Ctrl+V" }, { id: "all", label: "Select all", keys: "Ctrl+A" }, "sep");
  } else if (sel) {
    const short = sel.length > 24 ? `${sel.slice(0, 24)}…` : sel;
    out.push({ id: "copy", label: "Copy", keys: "Ctrl+C" }, { id: "search", label: `Search for “${short}”` }, "sep");
  }
  if (!t.link && !t.src && !sel && !t.editable) {
    out.push({ id: "back", label: "Back", keys: "Alt+←" }, { id: "forward", label: "Forward", keys: "Alt+→" }, { id: "reload", label: "Reload", keys: "Ctrl+R" }, "sep", { id: "reader", label: "Reader mode" }, { id: "split", label: "Split view" }, { id: "print", label: "Print…", keys: "Ctrl+P" }, "sep");
  }
  out.push({ id: "inspect", label: "Inspect", keys: "F12" });
  return out;
}

export function menuHeight(items: MenuItem[]) {
  return 12 + items.reduce((h, i) => h + (i === "sep" ? 9 : 32), 0);
}
