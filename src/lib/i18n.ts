// eywa's own language (menus, popups, settings, eywa's pages), separate from the languages websites get.
// "auto" goes by windows' language. the english text in the code is the key: a watcher swaps every text and
// tooltip that has a translation, also ones that show up later. user content (page titles, names) is left alone
import { DE, DE_PATTERNS } from "./i18n-de";
import { PATTERNS } from "./i18n/patterns";

// the other languages load only when they're picked
const DICTS: Record<string, () => Promise<{ default: Record<string, string> }>> = {
  es: () => import("./i18n/es.json"),
  fr: () => import("./i18n/fr.json"),
  it: () => import("./i18n/it.json"),
  pt: () => import("./i18n/pt.json"),
  pl: () => import("./i18n/pl.json"),
  tr: () => import("./i18n/tr.json"),
};

export const UI_LANGS = [
  { id: "auto", name: "Same as Windows" },
  { id: "en", name: "English" },
  { id: "de", name: "Deutsch" },
  { id: "es", name: "Español" },
  { id: "fr", name: "Français" },
  { id: "it", name: "Italiano" },
  { id: "pt", name: "Português" },
  { id: "pl", name: "Polski" },
  { id: "tr", name: "Türkçe" },
] as const;
export type UiLang = "en" | "de" | "es" | "fr" | "it" | "pt" | "pl" | "tr";
const KNOWN: UiLang[] = ["en", "de", "es", "fr", "it", "pt", "pl", "tr"];

/** the language eywa shows: the setting, else the first of your preferred languages eywa speaks, else windows' */
export function uiLang(pref?: string | null, langs?: string[] | null): UiLang {
  if (pref && (KNOWN as string[]).includes(pref)) return pref as UiLang;
  const list = [...(langs ?? []), ...(navigator.languages ?? []), navigator.language ?? "en"];
  for (const l of list) {
    const two = (l ?? "").toLowerCase().slice(0, 2) as UiLang;
    if (KNOWN.includes(two)) return two;
  }
  return "en";
}

/** the name of a ui language in its own language */
export function uiLangName(id: string) {
  return UI_LANGS.find((l) => l.id === id)?.name ?? "English";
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
  document.documentElement.lang = lang;
  if (lang === "de") {
    dict = DE;
    pats = DE_PATTERNS;
    watch();
    return;
  }
  const load = DICTS[lang];
  if (!load) return;
  load()
    .then((m) => {
      dict = m.default;
      pats = PATTERNS[lang] ?? [];
      watch();
    })
    .catch(() => {});
}

function watch() {
  walk(document.body);
  new MutationObserver((list) => {
    for (const m of list) {
      if (m.type === "characterData") textNode(m.target as Text);
      else if (m.type === "attributes") element(m.target as Element);
      else m.addedNodes.forEach(walk);
    }
  }).observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });
}
