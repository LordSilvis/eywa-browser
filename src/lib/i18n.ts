// eywa's own language (menus, popups, settings, eywa's pages), separate from the languages websites get.
// "auto" goes by windows' language. the english text in the code is the key: a watcher swaps every text and
// tooltip that has a translation, also ones that show up later. user content (page titles, names) is left alone
import { DE, DE_PATTERNS } from "./i18n-de";

export const UI_LANGS = [
  { id: "auto", name: "Same as Windows" },
  { id: "en", name: "English" },
  { id: "de", name: "Deutsch" },
] as const;
export type UiLang = "en" | "de";

/** the language eywa shows: the setting, else your first preferred language, else windows' */
export function uiLang(pref?: string | null, langs?: string[] | null): UiLang {
  if (pref === "en" || pref === "de") return pref;
  const l = (langs?.[0] ?? navigator.languages?.[0] ?? navigator.language ?? "en").toLowerCase();
  return l.startsWith("de") ? "de" : "en";
}

let dict: Record<string, string> | null = null;
let pats: [RegExp, string][] = [];

/** one text in the current language (for code that builds strings itself) */
export function tr(s: string): string {
  if (!dict) return s;
  const k = s.trim();
  const hit = dict[k];
  if (hit !== undefined) return s.replace(k, hit);
  for (const [re, to] of pats) if (re.test(k)) return s.replace(k, k.replace(re, to));
  return s;
}

const SKIP = "script,style,textarea,input,[contenteditable],[data-no-tr],.selectable,.pdfViewer,code,kbd";
const ATTRS = ["title", "placeholder", "aria-label"];

function textNode(n: Text) {
  const v = n.nodeValue;
  if (!v || !v.trim() || /^[\d\s.,:%/+–-]+$/.test(v)) return;
  const p = n.parentElement;
  if (!p || p.closest(SKIP)) return;
  const t = tr(v);
  if (t !== v) n.nodeValue = t;
}
function element(el: Element) {
  if (el.closest(SKIP) && !(el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement)) return;
  for (const a of ATTRS) {
    const v = el.getAttribute(a);
    if (v) {
      const t = tr(v);
      if (t !== v) el.setAttribute(a, t);
    }
  }
}
function walk(root: Node) {
  if (root.nodeType === Node.TEXT_NODE) return textNode(root as Text);
  if (root.nodeType !== Node.ELEMENT_NODE) return;
  element(root as Element);
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
  for (let n = w.nextNode(); n; n = w.nextNode()) {
    if (n.nodeType === Node.TEXT_NODE) textNode(n as Text);
    else element(n as Element);
  }
}

let started = false;
/** switches the whole page over (and keeps it switched while react changes things) */
export function startTranslating(lang: UiLang) {
  if (started || lang === "en") return;
  started = true;
  dict = DE;
  pats = DE_PATTERNS;
  document.documentElement.lang = lang;
  walk(document.body);
  new MutationObserver((list) => {
    for (const m of list) {
      if (m.type === "characterData") textNode(m.target as Text);
      else if (m.type === "attributes") element(m.target as Element);
      else m.addedNodes.forEach(walk);
    }
  }).observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });
}
