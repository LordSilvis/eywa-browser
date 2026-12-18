// what our right-click menu on a page shows (the frame uses it for the size, the popup layer draws it)
export type PageTarget = { ui?: boolean; tab: number; x: number; y: number; kind: "page" | "image" | "video" | "audio" | "text"; link: string; src: string; selection: string; editable: boolean; page: string; translate?: string | null; misspelled?: string; suggestions?: string[]; px?: number; py?: number; canBack?: boolean; canForward?: boolean; chromium?: boolean; ext?: ExtMenuItem[]; addr?: { id: number; label: string }[]; pwfield?: boolean };
/** an item an extension added to the right-click menu (chrome.contextMenus) */
export type ExtMenuItem = { key?: string; label?: string; icon?: string | null; depth?: number; off?: boolean; checked?: boolean; sep?: boolean };
export type MenuItem = { id: string; label: string; keys?: string; off?: boolean; icon?: string | null; depth?: number; checked?: boolean } | "sep";

export function pageMenu(t: PageTarget): MenuItem[] {
  const out: MenuItem[] = [];
  const sel = t.selection.trim();
  // chromium's spell checker: its suggestions first, like chrome
  if (t.editable && t.misspelled) {
    for (const w of t.suggestions ?? []) out.push({ id: `spell:${w}`, label: w });
    if (!(t.suggestions ?? []).length) out.push({ id: "spell-none", label: "No spelling suggestions" });
    out.push({ id: "spell-add", label: "Add to dictionary" }, "sep");
  }
  if (t.link) {
    // chrome's order (open, save / copy), eywa's extras after
    out.push(
      { id: "link-tab", label: "Open link in new tab" },
      { id: "link-private-window", label: "Open link in private window" },
      { id: "link-private", label: "Open link in private tab" },
      { id: "link-tor", label: "Open link in private window with Tor" },
      { id: "link-glance", label: "Open link in Glance" },
      { id: "link-split", label: "Open link in split view" },
      "sep",
      { id: "link-save", label: "Save link as…" },
      { id: "link-copy", label: "Copy link address" },
      { id: "link-qr", label: "Create QR code for this link" },
      "sep",
      { id: "ask-link", label: "Summarize link with 4how" },
      "sep",
    );
  }
  if (t.src && (t.kind === "image" || t.kind === "video" || t.kind === "audio")) {
    const what = t.kind === "image" ? "image" : t.kind;
    const web = /^https?:/.test(t.src);
    if (web) out.push({ id: "src-tab", label: `Open ${what} in new tab` });
    out.push({ id: "src-save", label: `Save ${what} as…` });
    if (t.kind === "image") out.push({ id: "img-copy", label: "Copy image" });
    if (web) out.push({ id: "src-copy", label: `Copy ${what} address` });
    if (t.kind === "image" && web) out.push({ id: "img-lens", label: "Search image with Google Lens" });
    if (t.kind === "image" && web) out.push({ id: "ask-img", label: "Ask 4how about this image" });
    if (t.kind === "image" && t.chromium) out.push({ id: "qr-read", label: "Read QR code in image" });
    if (t.kind === "video") out.push({ id: "pip", label: "Picture in picture" });
    out.push("sep");
  }
  if (t.editable) {
    out.push(
      { id: "emoji", label: "Emoji", keys: "Win+." },
      "sep",
      { id: "undo", label: "Undo", keys: "Ctrl+Z" },
      { id: "redo", label: "Redo", keys: "Ctrl+Y" },
      "sep",
      { id: "cut", label: "Cut", keys: "Ctrl+X" },
      { id: "copy", label: "Copy", keys: "Ctrl+C" },
      { id: "paste", label: "Paste", keys: "Ctrl+V" },
      { id: "paste-plain", label: "Paste as plain text", keys: "Ctrl+Shift+V" },
      { id: "all", label: "Select all", keys: "Ctrl+A" },
    );
    if (t.ui) return out;
    // chromium's autofill: a saved address into this form
    if (t.pwfield && t.chromium) out.push("sep", { id: "pw-generate", label: "Suggest strong password" });
    if (t.addr?.length) out.push("sep", ...t.addr.map((a) => ({ id: `addr:${a.id}`, label: `Fill in address: ${a.label}` })));
    out.push("sep");
  } else if (sel) {
    const short = sel.length > 24 ? `${sel.slice(0, 24)}…` : sel;
    out.push({ id: "copy", label: "Copy", keys: "Ctrl+C" });
    // chromium's "copy link to highlight" and "translate selection"
    if (/^https?:/.test(t.page)) out.push({ id: "copy-highlight", label: "Copy link to highlight" });
    out.push({ id: "search", label: `Search for “${short}”` });
    if (t.chromium) out.push({ id: "read-aloud", label: "Read aloud from here" });
    if (t.translate) out.push({ id: "translate-sel", label: `Translate selection to ${langName(t.translate)}` });
    out.push({ id: "ask-sel", label: "Ask 4how about this" }, { id: "ask-explain", label: "Explain with 4how" }, "sep");
  }
  if (!t.link && !t.src && !sel && !t.editable) {
    // chromium's page menu: back / forward / reload, save / print, qr / translate, then eywa's: 4how, reader, split.
    // eywa chromium: like chromium's (back / forward greyed out when they go nowhere, view page source)
    out.push(
      { id: "back", label: "Back", keys: "Alt+Left arrow", off: t.canBack === false },
      { id: "forward", label: "Forward", keys: "Alt+Right arrow", off: t.canForward === false },
      { id: "reload", label: "Reload", keys: "Ctrl+R" },
      "sep",
      { id: "page-save", label: "Save as…", keys: "Ctrl+S" },
      { id: "print", label: "Print…", keys: "Ctrl+P" },
      ...(t.chromium ? [] : [{ id: "shot", label: "Screenshot", keys: "Ctrl+Shift+S" }]),
      { id: "page-qr", label: "Create QR code for this page" },
      ...(t.translate && /^https?:/.test(t.page) ? [{ id: "translate", label: `Translate to ${langName(t.translate)}` }] : []),
      ...(t.translate && t.chromium && /^https?:/.test(t.page) ? [{ id: "translate-para", label: "Translate this paragraph" }] : []),
      "sep",
      { id: "ask-page", label: "Summarize page with 4how" },
      { id: "reader", label: "Reader mode" },
      { id: "split", label: "Split view" },
      "sep",
    );
    if (t.chromium && /^https?:/.test(t.page)) out.push({ id: "view-source", label: "View page source", keys: "Ctrl+U" });
  }
  // extensions' items, right above inspect, like chrome
  const ext = (t.ext ?? []).filter((e) => e.sep || e.key);
  if (ext.length) {
    if (out.length && out[out.length - 1] !== "sep") out.push("sep");
    for (const e of ext) {
      if (e.sep) {
        if (out[out.length - 1] !== "sep") out.push("sep");
      } else out.push({ id: `ext:${e.key}`, label: e.label || "", off: e.off, icon: e.icon, depth: e.depth, checked: e.checked });
    }
    if (out[out.length - 1] !== "sep") out.push("sep");
  }
  out.push({ id: "inspect", label: "Inspect", keys: t.chromium ? "" : "F12" });
  return out;
}

export function menuHeight(items: MenuItem[]) {
  // eywa chromium draws chromium's taller rows (chromium.css)
  const cr = typeof document !== "undefined" && document.documentElement.dataset.engine === "chromium";
  return (cr ? 18 : 12) + items.reduce((h, i) => h + (i === "sep" ? (cr ? 17 : 9) : cr ? 36 : 32), 0);
}

/** languages websites can be asked for / pages translated into (code, name in english, name in itself) */
export const LANGUAGES: [string, string, string][] = [
  ["en", "English", "English"],
  ["en-US", "English (United States)", "English (US)"],
  ["en-GB", "English (United Kingdom)", "English (UK)"],
  ["de", "German", "Deutsch"],
  ["de-DE", "German (Germany)", "Deutsch (Deutschland)"],
  ["de-AT", "German (Austria)", "Deutsch (Österreich)"],
  ["de-CH", "German (Switzerland)", "Deutsch (Schweiz)"],
  ["fr", "French", "Français"],
  ["es", "Spanish", "Español"],
  ["it", "Italian", "Italiano"],
  ["pt", "Portuguese", "Português"],
  ["pt-BR", "Portuguese (Brazil)", "Português (Brasil)"],
  ["nl", "Dutch", "Nederlands"],
  ["pl", "Polish", "Polski"],
  ["cs", "Czech", "Čeština"],
  ["sv", "Swedish", "Svenska"],
  ["da", "Danish", "Dansk"],
  ["no", "Norwegian", "Norsk"],
  ["fi", "Finnish", "Suomi"],
  ["tr", "Turkish", "Türkçe"],
  ["el", "Greek", "Ελληνικά"],
  ["ru", "Russian", "Русский"],
  ["uk", "Ukrainian", "Українська"],
  ["ar", "Arabic", "العربية"],
  ["he", "Hebrew", "עברית"],
  ["hi", "Hindi", "हिन्दी"],
  ["ja", "Japanese", "日本語"],
  ["ko", "Korean", "한국어"],
  ["zh-CN", "Chinese (Simplified)", "中文（简体）"],
  ["zh-TW", "Chinese (Traditional)", "中文（繁體）"],
  ["vi", "Vietnamese", "Tiếng Việt"],
  ["id", "Indonesian", "Bahasa Indonesia"],
  ["th", "Thai", "ไทย"],
];
export const langName = (code: string) => LANGUAGES.find((l) => l[0] === code)?.[1] ?? code;
/** the page through google translate */
export const translateUrl = (page: string, to: string) => `https://translate.google.com/translate?sl=auto&tl=${encodeURIComponent(to)}&u=${encodeURIComponent(page)}`;

/** chromium's link to a highlight: the page with #:~:text= (a long selection as its start and its end) */
export function highlightUrl(page: string, selection: string): string {
  const words = selection.replace(/\s+/g, " ").trim().split(" ");
  const enc = (x: string) => encodeURIComponent(x).replace(/-/g, "%2D").replace(/,/g, "%2C");
  const frag = words.length > 10 ? `${enc(words.slice(0, 5).join(" "))},${enc(words.slice(-5).join(" "))}` : enc(words.join(" "));
  return `${page.split("#")[0]}#:~:text=${frag}`;
}
