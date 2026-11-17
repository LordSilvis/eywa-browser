// everything the pages ask the rust side for. outside tauri (plain `npm run dev` in a normal browser)
// a small fake backend answers, so the ui can be worked on without building the app
import { invoke as tauriInvoke } from "@tauri-apps/api/core";
import { listen as tauriListen, type UnlistenFn } from "@tauri-apps/api/event";
import { mock } from "./mock";

export type Tab = {
  id: number;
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
};
export type TabState = { tabs: Tab[]; active: number | null; fullscreen: boolean };
export type Settings = {
  search: string;
  shields: boolean;
  shields_off: string[];
  sidebar_collapsed: boolean;
  show_bookmarks_bar: boolean;
  restore_session: boolean;
  block_trackers: boolean;
  theme: string;
  tabs: "top" | "side";
  show_stats: boolean;
  show_home: boolean;
};
export type HistoryItem = { id: number; url: string; title: string; at: number };
export type Bookmark = { id: number; url: string; title: string; pos: number };
export type Download = { id: number; url: string; name: string; path: string; state: "running" | "done" | "failed"; at: number };
export type Extension = { id: string; name: string; version: string; description: string; icon: string | null; enabled: boolean };
export type ShieldsInfo = { enabled: boolean; site: string | null; siteOn: boolean; filters: number; updated: number; ready: boolean; blocked: number; offSites: string[] };
export type Suggestions = { local: { url: string; title: string; kind: "bookmark" | "history" }[]; search: string[] };

export const inTauri = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

export function invoke<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  return inTauri ? tauriInvoke<T>(cmd, args) : mock<T>(cmd, args ?? {});
}

const fakeListeners = new Map<string, Set<(p: unknown) => void>>();
export function fakeEmit(ev: string, payload: unknown) {
  fakeListeners.get(ev)?.forEach((f) => f(payload));
}

/** subscribe to an event from the rust side. returns the unsubscribe function */
export function on<T>(ev: string, cb: (payload: T) => void): () => void {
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
  { id: "google", name: "Google", url: "https://www.google.com/search?q=" },
  { id: "eywa", name: "eywa search", url: "https://eywa.lol/search?q=" },
  { id: "duckduckgo", name: "DuckDuckGo", url: "https://duckduckgo.com/?q=" },
  { id: "brave", name: "Brave Search", url: "https://search.brave.com/search?q=" },
  { id: "bing", name: "Bing", url: "https://www.bing.com/search?q=" },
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
  bookmarks: "Bookmarks",
  downloads: "Downloads",
  settings: "Settings",
  extensions: "Extensions",
  shields: "Shields",
};

/** the title a tab shows in the list */
export function tabTitle(t: Tab): string {
  if (t.url.startsWith("eywa://")) return PAGE_TITLES[t.url.slice(7).replace(/\/$/, "")] ?? "eywa";
  return t.title || hostOf(t.url) || "Loading…";
}

export function timeAgo(ms: number): string {
  const s = Math.max(0, (Date.now() - ms) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return new Date(ms).toLocaleDateString();
}
