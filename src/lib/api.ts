// everything the pages ask the rust side for. outside tauri (plain `npm run dev` in a normal browser)
// a small fake backend answers, so the ui can be worked on without building the app
import { invoke as tauriInvoke } from "@tauri-apps/api/core";
import { listen as tauriListen, type UnlistenFn } from "@tauri-apps/api/event";
import { mock } from "./mock";

export type Tab = {
  id: number;
  /** its tab group */
  group?: number | null;
  tint?: string | null;
  vtint?: string | null;
  url: string;
  title: string;
  favicon: string | null;
  loading: boolean;
  canBack: boolean;
  canForward: boolean;
  blocked: number;
  zoom: number;
  pinned: boolean;
  audible: boolean;
  muted: boolean;
  private: boolean;
  /** goes through tor */
  tor?: boolean;
  asleep: boolean;
  /** eywa chromium: bytes the memory saver freed by putting it to sleep, and "just woke up" (for 12 s) */
  freed?: number;
  woke?: number;
  /** eywa chromium: when it was last looked at (ms) */
  seen?: number;
  workspace: number;
};
export type TabGroup = { id: number; name: string; color: string; collapsed: boolean };
export type TabState = { tabs: Tab[]; active: number | null; fullscreen: boolean; split: [number, number] | null; workspace: number; groups?: TabGroup[] };
export type Workspace = { id: number; name: string; icon: string };
export type Settings = {
  search: string;
  shields: boolean;
  shields_off: string[];
  sidebar_collapsed: boolean;
  show_bookmarks_bar: boolean;
  restore_session: boolean;
  block_trackers: boolean;
  theme: string;
  tabs: "top" | "side" | "right" | "single";
  show_stats: boolean;
  show_home: boolean;
  memory_saver: boolean;
  site_theme: "auto" | "dark" | "light";
  block_cookie_banners: boolean;
  shields_level?: "standard" | "aggressive";
  block_social?: boolean;
  block_annoyances?: boolean;
  block_fingerprinting?: boolean;
  compact: boolean;
  permissions: Record<string, boolean>;
  workspaces: Workspace[];
  panels: string[];
  show_sidebar: boolean;
  welcomed: boolean;
  clear_on_exit: boolean;
  animations: "lively" | "subtle" | "off";
  strip_tracking: boolean;
  search_suggestions?: boolean;
  search_private?: string;
  memory_level?: "moderate" | "balanced" | "maximum";
  keep_active?: string[];
  hover_card?: boolean;
  hover_memory?: boolean;
  /** chromium's energy saver: off, when unplugged, always */
  energy_saver?: "off" | "unplugged" | "always";
  /** chromium's secure dns: auto, off, or a provider */
  secure_dns?: "auto" | "off" | "cloudflare" | "quad9" | "google" | "nextdns";
  /** chromium's https-upgrades */
  https_upgrade?: boolean;
  /** turn the sound of tabs in the background down */
  mute_background?: boolean;
  save_passwords?: boolean;
  autofill?: boolean;
  app_icon?: string;
  gpc?: boolean;
  third_party_cookies?: "allow" | "private" | "block";
  focus_ring?: boolean;
  swipe_nav?: boolean;
  copy_toast?: boolean;
  hw_accel?: boolean;
  languages?: string[];
  translate?: boolean;
  translate_to?: string;
  ask_download?: boolean;
  custom: Record<string, unknown>;
  profile?: { name?: string; color?: string; picture?: string };
};
export type HistoryItem = { id: number; url: string; title: string; at: number };
export type Bookmark = { id: number; url: string; title: string; pos: number; folder?: string };
export type Download = { id: number; url: string; name: string; path: string; state: "running" | "done" | "failed" | "dangerous"; at: number; got?: number; total?: number; danger?: string; deleted?: boolean };

/** 12.3 MB */
export function bytes(n: number): string {
  if (n < 1024) return `${n} B`;
  const u = ["KB", "MB", "GB", "TB"];
  let v = n / 1024;
  let i = 0;
  while (v >= 1024 && i < u.length - 1) {
    v /= 1024;
    i++;
  }
  return `${v >= 100 ? Math.round(v) : v.toFixed(1)} ${u[i]}`;
}
export type Extension = {
  id: string;
  name: string;
  version: string;
  description: string;
  icon: string | null;
  enabled: boolean;
  popup: string | null;
  options: string | null;
  // eywa chromium knows more (chromium's extensions page shows it)
  permissions?: string[];
  hosts?: string[];
  commands?: { name: string; description: string; key: string }[];
  source?: "store" | "unpacked";
  path?: string;
  worker?: string | null;
};
export type ShieldsInfo = { enabled: boolean; site: string | null; siteOn: boolean; filters: number; updated: number; ready: boolean; blocked: number; offSites: string[] };
export type Suggestions = { local: { url: string; title: string; kind: "bookmark" | "history"; icon?: string }[]; search: string[]; past?: string[]; tabs?: { id: number; url: string; title: string; icon?: string }[] };

/** the electron version (its own chromium): the same calls go through window.eywa (see electron/main/preload.js) */
type EywaBridge = { invoke: (cmd: string, args?: Record<string, unknown>) => Promise<unknown>; on: (ev: string, cb: (p: unknown) => void) => () => void; platform: string };
const bridge: EywaBridge | undefined = typeof window !== "undefined" ? (window as unknown as { eywa?: EywaBridge }).eywa : undefined;
export const inElectron = !!bridge;
/** chromium's design: only in eywa chromium */
export function crLook() {
  return typeof document !== "undefined" && document.documentElement.dataset.engine === "chromium";
}
/** inside the real app (tauri or electron), not the preview in a normal browser */
export const inTauri = inElectron || (typeof window !== "undefined" && "__TAURI_INTERNALS__" in window);

export function invoke<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  if (bridge) return bridge.invoke(cmd, args) as Promise<T>;
  return inTauri ? tauriInvoke<T>(cmd, args) : mock<T>(cmd, args ?? {});
}

const fakeListeners = new Map<string, Set<(p: unknown) => void>>();
export function fakeEmit(ev: string, payload: unknown) {
  fakeListeners.get(ev)?.forEach((f) => f(payload));
}
// the preview only (vite dev, outside eywa): screenshots can hand a page a popup the way rust would
if (import.meta.env.DEV && !inTauri && typeof window !== "undefined") (window as unknown as { __fakeEmit: typeof fakeEmit }).__fakeEmit = fakeEmit;

/** subscribe to an event from the rust side. returns the unsubscribe function */
export function on<T>(ev: string, cb: (payload: T) => void): () => void {
  if (bridge) return bridge.on(ev, cb as (p: unknown) => void);
  if (!inTauri) {
    const set = fakeListeners.get(ev) ?? new Set();
    set.add(cb as (p: unknown) => void);
    fakeListeners.set(ev, set);
    return () => set.delete(cb as (p: unknown) => void);
  }
  let un: UnlistenFn | null = null;
  let dead = false;
  tauriListen<T>(ev, (e) => cb(e.payload)).then((u) => (dead ? u() : (un = u)));
  return () => {
    dead = true;
    un?.();
  };
}

export const SEARCH_ENGINES: { id: string; name: string; url: string }[] = [
  { id: "4how", name: "4how (answers with sources)", url: "https://eywa.lol/ask?q=" },
  { id: "google", name: "Google", url: "https://www.google.com/search?q=" },
  { id: "duckduckgo", name: "DuckDuckGo", url: "https://duckduckgo.com/?q=" },
  { id: "brave", name: "Brave Search", url: "https://search.brave.com/search?q=" },
  { id: "startpage", name: "Startpage", url: "https://www.startpage.com/do/search?q=" },
  { id: "ecosia", name: "Ecosia", url: "https://www.ecosia.org/search?q=" },
  { id: "qwant", name: "Qwant", url: "https://www.qwant.com/?q=" },
  { id: "perplexity", name: "Perplexity", url: "https://www.perplexity.ai/search?q=" },
  { id: "bing", name: "Microsoft Bing", url: "https://www.bing.com/search?q=" },
  { id: "yahoo", name: "Yahoo Search", url: "https://search.yahoo.com/search?p=" },
  { id: "mojeek", name: "Mojeek", url: "https://www.mojeek.com/search?q=" },
  { id: "yandex", name: "Yandex", url: "https://yandex.com/search/?text=" },
];

/** "https://www.youtube.com/watch?v=…" → "youtube.com" */
export function hostOf(url: string): string {
  try {
    const u = new URL(url);
    if (u.protocol === "eywa:") return "eywa";
    return u.hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

/** a site's own /favicon.ico (asked from the site itself, no third-party icon service) */
export function faviconFor(url: string): string | null {
  try {
    const u = new URL(url);
    if (u.protocol !== "https:") return null;
    return `${u.origin}/favicon.ico`;
  } catch {
    return null;
  }
}

export const PAGE_TITLES: Record<string, string> = {
  newtab: "New tab",
  history: "History",
  passwords: "Password manager",
  taskmanager: "Task manager",
  gpu: "Graphics",
  reading: "Reading list",
  version: "About version",
  urls: "Eywa URLs",
  flags: "Experiments",
  switch: "Eywa Chromium",
  "profile-picker": "Who's using Eywa?",
  bookmarks: "Bookmarks",
  downloads: "Downloads",
  settings: "Settings",
  extensions: "Extensions",
  shields: "Shields",
  welcome: "Welcome",
  tor: "Private window with Tor",
  player: "Player",
  "whats-new": "What's new",
  pdf: "PDF",
};

/** the title a tab shows in the list */
export function tabTitle(t: Tab): string {
  if (t.url.startsWith("eywa://")) return PAGE_TITLES[t.url.slice(7).replace(/\/$/, "")] ?? "Eywa";
  return t.title || hostOf(t.url) || "Loading…";
}

/** the extension store page you're on → its id (for the "Add to eywa" button) */
export function storeExtensionId(url: string): string | null {
  const m = url.match(/^https:\/\/(chromewebstore\.google\.com|chrome\.google\.com\/webstore|microsoftedge\.microsoft\.com\/addons)\/detail\/(?:[^/]+\/)?([a-p]{32})/);
  return m ? m[2] : null;
}

/** "2+3*4" → 14. only numbers and + - * / ^ % ( ), no eval */
export function calc(input: string): number | null {
  const s = input.replace(/\s+/g, "").replace(/,/g, ".").replace(/[×x]/g, "*").replace(/÷/g, "/");
  if (!/^[\d.+\-*/^%()]+$/.test(s) || !/\d/.test(s) || !/[+\-*/^%]/.test(s.replace(/^-/, ""))) return null;
  let i = 0;
  const peek = () => s[i];
  const num = (): number => {
    if (peek() === "(") {
      i++;
      const v = expr();
      if (peek() !== ")") throw 0;
      i++;
      return v;
    }
    if (peek() === "-") {
      i++;
      return -num();
    }
    const m = s.slice(i).match(/^\d+(\.\d+)?|^\.\d+/);
    if (!m) throw 0;
    i += m[0].length;
    let v = Number(m[0]);
    if (peek() === "%") {
      i++;
      v /= 100;
    }
    return v;
  };
  const pow = (): number => {
    const b = num();
    if (peek() === "^") {
      i++;
      return b ** pow();
    }
    return b;
  };
  const term = (): number => {
    let v = pow();
    while (peek() === "*" || peek() === "/") v = s[i++] === "*" ? v * pow() : v / pow();
    return v;
  };
  const expr = (): number => {
    let v = term();
    while (peek() === "+" || peek() === "-") v = s[i++] === "+" ? v + term() : v - term();
    return v;
  };
  try {
    const v = expr();
    return i === s.length && Number.isFinite(v) ? Math.round(v * 1e10) / 1e10 : null;
  } catch {
    return null;
  }
}

export function timeAgo(ms: number): string {
  const s = Math.max(0, (Date.now() - ms) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return new Date(ms).toLocaleDateString();
}
