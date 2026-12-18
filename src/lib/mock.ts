// a pretend backend for working on the ui in a normal browser (npm run dev, no tauri).
// the real thing is src-tauri/src/lib.rs
import type { Bookmark, Extension, HistoryItem, Settings, Tab } from "./api";
import { fakeEmit } from "./api";
import ICONS from "./mock-icons.json";
import { STYLES } from "./custom";
/** dev preview only: the sites' icons, so screenshots show them like the real browser does */
const mockIcon = (host: string): string | undefined => (ICONS as Record<string, string>)[host.replace(/^www\./, "")] ?? (host.startsWith("eywa") ? "/eywa.png" : undefined);

const now = Date.now();
// dev preview: ?theme=overworld&tabs=side
function qs(k: string) {
  return new URLSearchParams(location.search).get(k);
}
const settings: Settings = { search: "google", shields: true, shields_off: [], sidebar_collapsed: false, show_bookmarks_bar: true, restore_session: true, block_trackers: true, theme: qs("theme") ?? "comet", tabs: (qs("tabs") as Settings["tabs"]) ?? "top", show_stats: qs("stats") !== "0", show_home: false, memory_saver: true, site_theme: "auto", block_cookie_banners: true, compact: qs("compact") === "1", permissions: { "youtube.com|camera": false }, workspaces: [{ id: 1, name: "Home", icon: "house" }, { id: 2, name: "School", icon: "book" }, { id: 3, name: "Games", icon: "game" }], panels: ["https://discord.com/app", "https://open.spotify.com"], show_sidebar: true, welcomed: qs("welcomed") !== "0", clear_on_exit: false, animations: "lively", strip_tracking: true, search_suggestions: true, gpc: true, third_party_cookies: "private", focus_ring: false, swipe_nav: true, copy_toast: true, hw_accel: true, languages: ["de-DE", "de", "en"], translate: true, translate_to: "de", custom: {} };
// screenshots of a browser style: ?style=brave (its frame, the colours come from ?theme=)
{
  const st = STYLES.find((x) => x.id === qs("style"));
  if (st) {
    settings.custom = { ...st.set, accent: null, style: st.id };
    if (st.layout && !qs("tabs")) settings.tabs = st.layout;
  }
}
const mk = (id: number, url: string, title: string, extra: Partial<Tab> = {}): Tab => ({ id, url, title, favicon: (() => { try { return mockIcon(new URL(url).hostname) ?? null; } catch { return null; } })(), loading: false, canBack: id % 2 === 0, canForward: false, blocked: 0, zoom: 1, pinned: false, audible: false, muted: false, private: false, asleep: false, workspace: 1, ...extra });
const tabs: Tab[] = [
  mk(1, "https://eywa.lol/", "eywa.lol", { pinned: true }),
  mk(2, "https://www.youtube.com/watch?v=x", "lofi beats to code to - YouTube", { blocked: 37, audible: true }),
  mk(3, "https://github.com/", "GitHub", { blocked: 4 }),
  mk(5, "https://www.reddit.com/", "reddit", { asleep: true }),
  mk(6, "https://classroom.google.com/", "Classroom", { workspace: 2 }),
  mk(4, `eywa://${qs("page") ?? "newtab"}`, "", { private: qs("private") === "1" }),
];
// dev preview of a private window: every tab private
if (qs("pw") === "1") tabs.forEach((t) => (t.private = true));
let active = Number(qs("active") ?? 4);
let next = 7;
const history: HistoryItem[] = [
  { id: 1, url: "https://eywa.lol/", title: "eywa.lol", at: now - 60_000 },
  { id: 2, url: "https://www.youtube.com/", title: "YouTube", at: now - 3_600_000 },
  { id: 3, url: "https://github.com/", title: "GitHub", at: now - 7_200_000 },
  { id: 4, url: "https://discord.com/app", title: "Discord", at: now - 86_400_000 },
  { id: 5, url: "https://www.reddit.com/", title: "reddit", at: now - 90_000_000 },
  { id: 6, url: "https://open.spotify.com/", title: "Spotify", at: now - 100_000_000 },
];
const bookmarks: Bookmark[] = [
  { id: 1, url: "https://eywa.lol/", title: "Eywa", pos: 1 },
  { id: 2, url: "https://github.com/", title: "GitHub", pos: 2 },
  { id: 3, url: "https://www.youtube.com/", title: "YouTube", pos: 3 },
  { id: 4, url: "https://www.reddit.com/", title: "reddit", pos: 4 },
  { id: 5, url: "https://open.spotify.com/", title: "Spotify", pos: 5 },
  { id: 6, url: "https://discord.com/app", title: "Discord", pos: 6 },
  { id: 7, url: "https://www.wikipedia.org/", title: "Wikipedia, the free encyclopedia", pos: 7 },
  { id: 8, url: "https://news.ycombinator.com/", title: "Hacker News", pos: 8 },
];
const extensions: Extension[] = [{ id: "ddkjiahejlhfcafbddmgiahcphecmpfh", name: "Example extension", version: "1.0.0", description: "an installed extension shows up like this", icon: null, enabled: true, popup: "popup.html", options: null }];

let split: [number, number] | null = qs("split") ? [2, 3] : null;
let workspace = 1;
let groups: { id: number; name: string; color: string; collapsed: boolean }[] = qs("grp") === "1" ? [{ id: 1, name: "Chill", color: "teal", collapsed: false }, { id: 2, name: "", color: "violet", collapsed: false }] : [];
if (qs("grp") === "1") {
  tabs[1].group = 1;
  tabs[2].group = 1;
  tabs[3].group = 2;
}
let nextGroup = 3;
const snap = () => {
  groups = groups.filter((g) => tabs.some((t) => t.group === g.id));
  return { tabs: tabs.map((t) => ({ ...t })), active, fullscreen: false, split, workspace, groups: groups.map((g) => ({ ...g })) };
};
const push = () => fakeEmit("tabs", snap());

export async function mock<T>(cmd: string, a: Record<string, unknown>): Promise<T> {
  const r = ((): unknown => {
    switch (cmd) {
      case "state":
        return snap();
      case "nav":
        if (a.action === "devtools") setTimeout(() => fakeEmit("devtools-toggle", { tab: a.id }), 0);
        return null;
      case "cdp_listen":
        return null;
      case "cdp":
        return fakeCdp(String(a.method), (a.params ?? {}) as Record<string, unknown>);
      case "group_new": {
        const g = { id: nextGroup++, name: "", color: ["teal", "blue", "violet", "pink", "orange"][groups.length % 5], collapsed: false };
        groups.push(g);
        for (const id of a.tabs as number[]) {
          const t = tabs.find((x) => x.id === id);
          if (t) t.group = g.id;
        }
        push();
        return g.id;
      }
      case "group_set": {
        const g = groups.find((x) => x.id === a.id);
        if (g) {
          if (a.name != null) g.name = a.name as string;
          if (a.color != null) g.color = a.color as string;
          if (a.collapsed != null) g.collapsed = a.collapsed as boolean;
        }
        push();
        return null;
      }
      case "tab_group": {
        const t = tabs.find((x) => x.id === a.id);
        if (t) t.group = (a.group as number) ?? null;
        push();
        return null;
      }
      case "group_ungroup":
        tabs.forEach((t) => t.group === a.id && (t.group = null));
        push();
        return null;
      case "group_close":
        for (let i = tabs.length - 1; i >= 0; i--) if (tabs[i].group === a.id) tabs.splice(i, 1);
        if (!tabs.some((t) => t.id === active)) active = tabs[tabs.length - 1]?.id ?? 0;
        push();
        return null;
      case "group_tab_new": {
        const t = mk(next++, "eywa://newtab", "", {});
        t.group = a.id as number;
        tabs.push(t);
        active = t.id;
        push();
        return t.id;
      }
      case "tab_new": {
        const t = mk(next++, (a.url as string) || "eywa://newtab", "", { private: !!a.private });
        tabs.push(t);
        if (!a.background) active = t.id;
        push();
        return t.id;
      }
      case "tab_close": {
        const id = (a.id as number) ?? active;
        const i = tabs.findIndex((t) => t.id === id);
        if (i >= 0) tabs.splice(i, 1);
        if (active === id) active = (tabs[i] ?? tabs[i - 1])?.id ?? 0;
        push();
        return null;
      }
      case "tab_activate":
        active = a.id as number;
        push();
        return null;
      case "tab_pin": {
        const t = tabs.find((x) => x.id === a.id);
        if (t) t.pinned = !t.pinned;
        push();
        return null;
      }
      case "tab_mute": {
        const t = tabs.find((x) => x.id === a.id);
        if (t) t.muted = a.muted as boolean;
        push();
        return null;
      }
      case "news":
        return Array.from({ length: 8 }, (_, i) => ({ title: ["A new comet is visible this week", "Rust 2.0 plans announced", "Why browsers keep getting faster", "The best night sky photos of the year", "How ad blockers work", "A quiet week for space launches", "Tabs, explained", "New hiking trails open"][i], link: `https://example.com/story-${i}`, image: null, source: "Example News", at: null }));
      case "sync_status":
        return qs("acct") === "1" ? { on: true, account: true, last: Date.now() - 60000, error: null, busy: false } : { on: false, last: 0, error: null, busy: false };
      case "account_get":
      case "account_refresh":
        return qs("acct") === "1" ? { kind: "eywa", name: "Nova", email: "nova@example.com", username: "nova", avatar: null } : null;
      case "pw_list":
        return { logins: [{ id: 1, site: "discord.com", url: "https://discord.com/login", user: "you@example.com", created: now, used: now }, { id: 2, site: "github.com", url: "https://github.com/login", user: "eywa-fan", created: now, used: now }, { id: 3, site: "roblox.com", url: "https://www.roblox.com/login", user: "builder_42", created: now, used: now }], never: ["bank.example"] };
      case "pw_reveal":
        return "hunter2-comet";
      case "account_link":
        return "K7QM3XPA";
      case "account_link_cancel":
      case "account_logout":
        return null;
      case "account_login":
        return { ticket: "t" };
      case "account_signup":
      case "account_login_2fa":
        throw "That code isn't right.";
      case "account_2fa":
        return { qr: "data:image/svg+xml;utf8," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10" fill="#fff"/><path d="M1 1h3v3H1zM6 1h3v3H6zM1 6h3v3H1zM5 5h1v1H5zM7 6h2v1H7zM6 8h1v1H6z" fill="#0b1215"/></svg>'), secret: "JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP" };
      case "sync_new_code":
        return "orbit maple quiet harbor velvet canyon ribbon lunar timber pepper shadow comet garden flame silver echo";
      case "sync_code":
        return "orbit maple quiet harbor velvet canyon ribbon lunar timber pepper shadow comet garden flame silver echo";
      case "sync_start":
        return { on: true, last: Date.now(), error: null, busy: false };
      case "sync_now":
      case "sync_stop":
        return null;
      case "tor_take_next":
        return null;
      case "save_url":
        return null;
      case "is_pinned":
        return qs("shot") === "1";
      case "is_default":
        return qs("shot") === "1";
      case "tor_status":
        return { running: true, progress: 45, ready: false, error: null };
      case "tab_new_tor":
        return 9;
      case "tabs_closed":
        return [{ url: "https://github.com/", title: "GitHub" }, { url: "https://www.youtube.com/", title: "YouTube" }];
      case "site_clear":
        return null;
      case "clean_link":
        return String(a.url).replace(/[?&](utm_[^&]+|fbclid=[^&]+|si=[^&]+)/g, "");
      case "screenshot":
        return "C:/Users/you/Downloads/eywa-screenshot.png";
      case "tab_move": {
        const i = tabs.findIndex((t) => t.id === a.id);
        const j = tabs.findIndex((t) => t.id === a.target);
        if (i < 0 || j < 0 || i === j) return null;
        const [t] = tabs.splice(i, 1);
        tabs.splice(j, 0, t);
        push();
        return null;
      }
      case "go": {
        const t = tabs.find((x) => x.id === active);
        if (t) {
          const s = String(a.input);
          t.url = s.includes("://") ? s : s.includes(".") && !s.includes(" ") ? `https://${s}` : `https://eywa.lol/ask?q=${encodeURIComponent(s)}`;
          t.title = "";
        }
        push();
        return null;
      }
      case "settings_get":
        return qs("ui") ? { ...settings, custom: { ...(settings.custom as object), uiLang: qs("ui") } } : { ...settings };
      case "set_app_icon":
        settings.app_icon = String(a.id);
        fakeEmit("settings", { ...settings });
        return null;
      case "settings_set":
        Object.assign(settings, a.settings);
        fakeEmit("settings", { ...settings });
        return null;
      case "site_icons":
        return Object.fromEntries((a.hosts as string[]).map((h) => [h, mockIcon(h)]).filter(([, v]) => v));
      case "suggest": {
        const q = String(a.q).toLowerCase();
        return {
          local: history.filter((h) => h.url.includes(q) || h.title.toLowerCase().includes(q)).slice(0, 4).map((h) => ({ url: h.url, title: h.title, kind: bookmarks.some((b) => b.url === h.url) ? "bookmark" : "history", icon: mockIcon(new URL(h.url).hostname) })),
          search: q ? [`${q}`, `${q} meaning`, `${q} download`, `${q} reddit`].slice(1) : [],
          past: q ? [`${q} copilot`, `${q} desktop`].slice(0, 2) : [],
        };
      }
      case "shields_info":
        return { enabled: settings.shields, site: a.url ? new URL(String(a.url)).hostname.replace(/^www\./, "") : null, siteOn: true, filters: 148213, updated: now - 3_600_000, ready: true, blocked: tabs.find((t) => t.id === active)?.blocked ?? 0, offSites: settings.shields_off };
      case "shields_update":
        return { filters: 148213, updated: Date.now() / 1000 };
      case "history":
        return history.filter((h) => !a.q || h.url.includes(String(a.q)) || h.title.toLowerCase().includes(String(a.q).toLowerCase()));
      case "top_sites":
        return history;
      case "bookmarks":
        return bookmarks;
      case "bookmark_state":
        return bookmarks.some((b) => b.url === a.url);
      case "bookmark_toggle": {
        const i = bookmarks.findIndex((b) => b.url === a.url);
        if (i >= 0) bookmarks.splice(i, 1);
        else bookmarks.push({ id: Date.now(), url: String(a.url), title: String(a.title), pos: 99 });
        fakeEmit("bookmarks", bookmarks);
        return i < 0;
      }
      case "downloads":
        return [
          { id: 1, url: "https://example.com/setup.exe", name: "setup.exe", path: "C:\\Users\\you\\Downloads\\setup.exe", state: "done", at: now - 300_000 },
          { id: 2, url: "https://example.com/video.mp4", name: "video.mp4", path: "C:\\Users\\you\\Downloads\\video.mp4", state: "running", at: now - 10_000, got: 31_400_000, total: 84_200_000 },
        ];
      case "tab_split":
        split = [active, (a.other as number) ?? tabs[0].id];
        push();
        return null;
      case "tab_unsplit":
        split = null;
        push();
        return null;
      case "workspace_switch":
        workspace = a.id as number;
        push();
        return null;
      case "ext_list":
        return extensions;
      case "stats":
        return qs("stats") === "0" ? { blocked: 0, since: now, bytes: 0, seconds: 0 } : { blocked: 18342, since: now - 20 * 86_400_000, bytes: 18342 * 48000, seconds: 917 };
      case "whoami":
        return tabs.find((t) => t.id === active) ?? null;
      case "import_sources":
        return [
          { id: "chrome:Default", browser: "Google Chrome", profile: "Person 1", bookmarks: true, history: true, extensions: 4 },
          { id: "edge:Default", browser: "Microsoft Edge", profile: "Profile 1", bookmarks: true, history: true, extensions: 0 },
          { id: "firefox:x.default-release", browser: "Firefox", profile: "default-release", bookmarks: true, history: true, extensions: 0 },
          { id: "comet:Default", browser: "Comet", profile: "Default", bookmarks: true, history: true, extensions: 2 },
          { id: "opera:Default", browser: "Opera GX", profile: "Default", bookmarks: true, history: true, extensions: 1 },
          { id: "zen:abc.Default", browser: "Zen", profile: "Default", bookmarks: true, history: true, extensions: 0 },
        ];
      case "pw_import_csv":
        return { added: 37, skipped: 2 };
      case "import_run":
        return { bookmarks: 42, history: 1830, extensions: 3 };
      case "update_check":
        return new URLSearchParams(location.search).has("update") ? { version: "0.10.40", ready: true, notes: "- Update button shows up right away\n- A note when the update is ready\n- Failed downloads try again\n- Checks every hour now" } : null;
      case "app_info":
        return { version: "0.10.39", os: "windows" };
      case "overlay_panel":
        return null;
      case "media_list":
        return [
          { tab: 2, host: "youtube.com", tabTitle: "lofi beats to code to", favicon: null, muted: false, audible: true, boost: 1, info: { title: "lofi hip hop radio - beats to relax/study to", artist: "Lofi Girl", art: "", playing: true, t: 1834, d: 0, next: false, prev: false, video: true } },
          { tab: 5, host: "soundcloud.com", tabTitle: "Kavkaz (Slowed)", favicon: null, muted: false, audible: false, boost: 1.6, info: { title: "Kavkaz (Slowed)", artist: "MC UN POCO ALTO", art: "", playing: false, t: 61, d: 187, next: true, prev: true, video: false } },
        ];
      case "media_act":
      case "gpu_status":
        return { state: "on", want: true, os: "windows" };
      case "media_boost":
        return null;
      case "overlay_open":
        fakeEmit("panel", { ...(a.panel as object), __rect: { x: a.x, y: a.y, w: a.w, h: a.h } });
        return null;
      case "overlay_close":
        fakeEmit("overlay-closed", null);
        return null;
      case "overlay_msg":
        fakeEmit("overlay-msg", a.msg);
        return null;
      case "window_action":
        return false;
      default:
        return null;
    }
  })();
  return r as T;
}

/** a tiny page for eywa's devtools outside the app */
let fakeNode = 1;
const el = (name: string, attrs: string[] = [], children: unknown[] = []) => ({ nodeId: fakeNode++, nodeType: 1, nodeName: name.toUpperCase(), localName: name, attributes: attrs, children });
const txt = (t: string) => ({ nodeId: fakeNode++, nodeType: 3, nodeName: "#text", nodeValue: t });
function fakeCdp(method: string, p: Record<string, unknown>): unknown {
  switch (method) {
    case "DOM.getDocument":
      fakeNode = 1;
      return {
        root: {
          nodeId: fakeNode++,
          nodeType: 9,
          nodeName: "#document",
          children: [
            { nodeId: fakeNode++, nodeType: 10, nodeName: "html" },
            el("html", ["lang", "en"], [
              el("head", [], [el("meta", ["charset", "utf-8"]), el("title", [], [txt("GitHub · Build and ship software")]), el("link", ["rel", "stylesheet", "href", "/assets/app.css"])]),
              el("body", ["class", "logged-out env-production"], [
                el("header", ["class", "header", "role", "banner"], [el("nav", ["aria-label", "Global"], [el("a", ["href", "/", "class", "logo"], [txt("Home")]), el("a", ["href", "/features"], [txt("Features")])])]),
                el("main", ["id", "main"], [el("h1", ["class", "hero-title"], [txt("Build and ship software on a single platform")]), el("p", ["class", "lead"], [txt("Join the world's most widely adopted developer platform.")]), el("div", ["class", "cta"], [el("input", ["type", "email", "placeholder", "Email address"]), el("button", ["class", "btn btn-primary"], [txt("Sign up")])])]),
                el("footer", ["class", "footer"], [txt("© 2026")]),
                el("script", ["src", "/assets/app.js"]),
              ]),
            ]),
          ],
        },
      };
    case "CSS.getComputedStyleForNode":
      return { computedStyle: [["display", "block"], ["position", "relative"], ["width", "640px"], ["height", "52px"], ["margin-top", "0px"], ["padding-top", "8px"], ["color", "rgb(240, 246, 252)"], ["background-color", "rgba(0, 0, 0, 0)"], ["font-family", "Inter, sans-serif"], ["font-size", "44px"], ["font-weight", "700"], ["line-height", "52px"]].map(([name, value]) => ({ name, value })) };
    case "DOM.getBoxModel":
      return { model: { width: 640, height: 52 } };
    case "Runtime.evaluate": {
      const e = String(p.expression ?? "");
      if (e.includes("localStorage")) return { result: { type: "string", value: JSON.stringify([["theme", "dark"], ["visited", "true"]]) } };
      if (e.includes("sessionStorage")) return { result: { type: "string", value: "[]" } };
      try {
        const v = Function(`"use strict";return (${e})`)();
        return { result: { type: typeof v, value: v, description: String(v) } };
      } catch (err) {
        return { result: { type: "undefined" }, exceptionDetails: { text: "Uncaught", exception: { type: "object", description: String(err) } } };
      }
    }
    case "Network.getCookies":
      return { cookies: [{ name: "_gh_sess", value: "c2Vzc2lvbi1hYmM", domain: "github.com", path: "/", expires: -1, httpOnly: true, secure: true, size: 24 }, { name: "logged_in", value: "no", domain: ".github.com", path: "/", expires: 1830000000, httpOnly: true, secure: true, size: 11 }] };
    default:
      return {};
  }
}
