// eywa on its own chromium. the window, eywa's own pages, the commands those pages call (the same names and
// arguments the tauri version had, so the react app runs unchanged) and the parts chromium gives us for free:
// real extensions with tabs, popups and the web store, the ad blocker in the network stack, our own prompts
const { app, BrowserWindow, WebContentsView, session, protocol, ipcMain, net, shell, screen, clipboard, nativeImage, dialog, webContents } = require("electron");
const path = require("node:path");
const fs = require("node:fs");
const { pathToFileURL } = require("node:url");
const { Store } = require("./store");
const { Browser } = require("./browser");
const { DEV, pageUrl, internalPage, isOwn } = require("./urls");
const { pageInit, eqConfig } = require("./pagejs");

const ROOT = path.join(__dirname, "..");
const APP_DIR = path.join(ROOT, "app");
const PRELOAD = path.join(__dirname, "preload.js");
const PRIVATE_WINDOW = process.argv.includes("--private");

// the beta lives next to eywa (like discord's ptb / canary): its own folder, so both can run at the same time and
// never write each other's files. on its first start it takes a copy of eywa's settings, history, bookmarks and tabs.
// chromium's own profile (cookies, cache, extensions) goes in a folder of its own inside it
const DATA = path.join(app.getPath("appData"), "lol.eywa.chromium");
const OLD = path.join(app.getPath("appData"), "lol.eywa.browser");
if (!fs.existsSync(DATA) && fs.existsSync(OLD)) {
  fs.mkdirSync(DATA, { recursive: true });
  for (const f of ["settings.json", "eywa.db", "session.json", "stats.json"]) {
    try {
      fs.copyFileSync(path.join(OLD, f), path.join(DATA, f));
    } catch {
      /* not there */
    }
  }
}
app.setPath("userData", DATA);
app.setPath("sessionData", path.join(DATA, "chromium"));
app.setName("Eywa Chromium");
if (process.platform === "win32") app.setAppUserModelId("lol.eywa.chromium");

// settings → performance → gpu acceleration (read before chromium starts)
try {
  const s = JSON.parse(fs.readFileSync(path.join(DATA, "settings.json"), "utf8"));
  if (s.hw_accel === false) app.disableHardwareAcceleration();
} catch {
  /* first start */
}
app.commandLine.appendSwitch("disable-features", "SpareRendererForSitePerProcess");
// eywa://flags: what was picked there goes on chromium's command line now (it takes effect on this start)
const FLAGS = require("./flags");
const flagsAtStart = FLAGS.apply(app, DATA);

protocol.registerSchemesAsPrivileged([{ scheme: "eywa-app", privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true, codeCache: true } }]);

if (!PRIVATE_WINDOW && !app.requestSingleInstanceLock()) app.quit();

let win = null;
let store = null;
let browser = null;
let overlay = null;
let status = null;
let extensions = null;
let blocker = null;
let panel = null;
let overlayOn = false;
let overlayRect = { x: 0, y: 0, w: 10, h: 10 };
let overlayPending = 0;
let seq = 1;
const ASKS = ["extconfirm", "popupask", "external", "permission", "dialog", "auth", "adwall"];
const pending = new Map(); // id → answer function (dialogs, permissions)
let nextPending = 1;
const downloads = [];
let nextDownload = 1;

// ── sending to our own pages ──
function targets(names) {
  const out = [];
  for (const n of names) {
    if (n === "ui" && win && !win.isDestroyed()) out.push(win.webContents);
    else if (n === "overlay" && overlay) out.push(overlay.webContents);
    else if (n === "status" && status) out.push(status.webContents);
    else if (n === "tabs" && browser) {
      for (const [id, v] of browser.views) if (browser.tab(id)?.url.startsWith("eywa://")) out.push(v.webContents);
    }
  }
  return out;
}
function emit(names, ev, payload) {
  for (const wc of targets(names)) if (!wc.isDestroyed()) wc.send("eywa:event", ev, payload);
}
const emitAll = (ev, payload) => emit(["ui", "overlay", "tabs"], ev, payload);

// ── the popup layer ──
function placeOverlay(show) {
  if (!overlay) return;
  if (!overlayOn) {
    overlay.setVisible(false);
    return;
  }
  const r = overlayRect;
  overlay.setBounds({ x: Math.round(r.x), y: Math.round(r.y), width: Math.max(1, Math.round(r.w)), height: Math.max(1, Math.round(r.h)) });
  if (show) {
    raise(overlay);
    overlay.setVisible(true);
  }
}
function reveal(s) {
  if (!s || overlayPending !== s) return;
  overlayPending = 0;
  if (overlayOn) placeOverlay(true);
}
function closeOverlayNow() {
  if (!overlayOn) return;
  overlayOn = false;
  const was = panel;
  panel = null;
  overlayPending = 0;
  // a question closed without an answer: no
  if (was && ASKS.includes(was.kind)) {
    const id = was.dialog?.id ?? was.permission?.id;
    if (id != null) pending.get(id)?.(false, null);
  }
  emitAll("overlay-closed", was?.kind ?? "");
  setTimeout(() => !overlayOn && placeOverlay(false), 45);
}
function closeOverlay() {
  if (overlayOn && panel && ASKS.includes(panel.kind)) return;
  closeOverlayNow();
}
function openOverlay(p, x, y, w, h) {
  const ask = ASKS.includes(p.kind);
  if (!ask && overlayOn && panel && ASKS.includes(panel.kind)) return;
  const keep = p.kind === "suggest" && panel?.kind === "suggest" && overlayOn;
  p.__seq = keep ? panel.__seq : seq++;
  panel = p;
  const wasOn = overlayOn;
  overlayOn = true;
  overlayRect = { x, y, w, h: keep && Math.abs(overlayRect.x - x) < 0.5 && Math.abs(overlayRect.y - y) < 0.5 ? overlayRect.h : h };
  if (keep) {
    placeOverlay(false);
    emit(["overlay"], "panel", p);
  } else {
    overlayPending = p.__seq;
    if (wasOn) overlay.setVisible(false);
    placeOverlay(false);
    emit(["overlay"], "panel", p);
    const s = p.__seq;
    setTimeout(() => reveal(s), 140);
  }
  const quiet = ["suggest", "tabcard", "toast", "tip", "sitenote", "winnote", "pwfill", "pkfill"].includes(p.kind);
  if (!quiet) overlay.webContents.focus();
}

/** a view to the top of the window (later children draw above earlier ones) */
function raise(v) {
  if (!win || !v) return;
  win.contentView.addChildView(v);
}
function raiseLayers() {
  if (status?.getVisible()) raise(status);
  if (overlayOn) raise(overlay);
}

// ── the commands our pages call ──
const C = {};
const tabOrActive = (id) => (id != null ? id : browser.active);
const view = (id) => browser.view(tabOrActive(id));

C.state = () => browser.snapshot();
C.whoami = (_a, e) => {
  const id = browser.idOf(e.sender);
  return id != null ? browser.tab(id) : null;
};
C.layout = ({ x, y, w, h, radius }) => {
  browser.bounds = { x, y, w, h };
  browser.radius = Math.min(24, Math.max(0, radius ?? 10));
  browser.layout();
};
C.tab_new = ({ url, background, private: priv }) => {
  const id = browser.open(url ? require("./urls").resolveInput(url, store, !!priv) : "eywa://newtab", !background, { private: priv || PRIVATE_WINDOW });
  closeOverlay();
  return id;
};
C.tab_close = ({ id }) => browser.close(tabOrActive(id));
C.tab_activate = ({ id }) => {
  closeOverlay();
  browser.activate(id);
};
C.tab_cycle = ({ step, index }) => {
  const n = browser.tabs.length;
  if (!n) return;
  const cur = Math.max(0, browser.tabs.findIndex((t) => t.id === browser.active));
  const i = index != null ? (index < 0 ? n - 1 : Math.min(index, n - 1)) : step != null ? (((cur + step) % n) + n) % n : cur;
  browser.activate(browser.tabs[i].id);
};
C.tab_reopen = () => browser.reopen();
C.tabs_closed = () => browser.closed.slice().reverse().map(([url, title, at]) => ({ url, title, at }));
C.tab_close_others = ({ id }) => browser.tabs.filter((t) => t.id !== id && !t.pinned && t.workspace === browser.tab(id)?.workspace).map((t) => t.id).forEach((t) => browser.close(t));
C.tab_close_right = ({ id }) => {
  const i = browser.tabs.findIndex((t) => t.id === id);
  const ws = browser.tab(id)?.workspace;
  browser.tabs.slice(i + 1).filter((t) => t.workspace === ws && !t.pinned).map((t) => t.id).forEach((t) => browser.close(t));
};
C.tab_duplicate = ({ id }) => {
  const t = browser.tab(id);
  if (t) return browser.open(t.url, true, { after: id, private: t.private });
};
C.tab_pin = ({ id }) => {
  const i = browser.tabs.findIndex((t) => t.id === id);
  if (i < 0) return;
  const t = browser.tabs[i];
  t.pinned = !t.pinned;
  // pinned tabs sit together at the front
  browser.tabs.splice(i, 1);
  const lastPinned = browser.tabs.reduce((n, x, k) => (x.pinned ? k + 1 : n), 0);
  browser.tabs.splice(t.pinned ? lastPinned : lastPinned, 0, t);
  browser.changed();
};
C.tab_mute = ({ id, muted }) => {
  view(id)?.webContents.setAudioMuted(!!muted);
  browser.update(tabOrActive(id), (t) => (t.muted = !!muted));
};
C.tab_move = ({ id, target }) => {
  const i = browser.tabs.findIndex((t) => t.id === id);
  const j = browser.tabs.findIndex((t) => t.id === target);
  if (i < 0 || j < 0 || i === j) return;
  const [t] = browser.tabs.splice(i, 1);
  browser.tabs.splice(Math.min(j, browser.tabs.length), 0, t);
  browser.changed();
};
C.tab_memory = async ({ id }) => {
  const wc = view(id)?.webContents;
  if (!wc) return null;
  const pid = wc.getOSProcessId();
  const m = app.getAppMetrics().find((x) => x.pid === pid);
  return m ? m.memory.workingSetSize * 1024 : null;
};
// the performance popup (chrome's performance bubble): this tab's memory and cpu, what the memory saver freed
C.perf_info = ({ id }) => {
  const tid = id ?? browser.active;
  const wc = view(tid)?.webContents;
  const metrics = app.getAppMetrics();
  const m = wc ? metrics.find((x) => x.pid === wc.getOSProcessId()) : null;
  const asleep = browser.tabs.filter((t) => t.asleep);
  const t = browser.tab(tid);
  let host = "";
  try {
    host = new URL(t?.url ?? "").hostname.replace(/^www\./, "");
  } catch {
    /* not a site */
  }
  return {
    memory: m ? m.memory.workingSetSize * 1024 : null,
    cpu: m ? Math.round(m.cpu.percentCPUUsage * 10) / 10 : null,
    asleep: asleep.length,
    freed: asleep.reduce((a, x) => a + (x.freed ?? 0), 0),
    total: metrics.reduce((a, x) => a + (x.memory?.workingSetSize ?? 0) * 1024, 0),
    host,
    keep: !!host && (store.settings.keep_active ?? []).includes(host),
    saver: !!store.settings.memory_saver,
  };
};
// put every other tab to sleep now (chrome: "deactivate inactive tabs")
C.sleep_others = () => {
  let n = 0;
  for (const t of browser.tabs) {
    if (t.id === browser.active || t.asleep || t.audible || (browser.split && browser.split.includes(t.id))) continue;
    browser.sleep(t.id);
    n++;
  }
  return n;
};
C.go = ({ id, input }) => {
  closeOverlay();
  browser.go(id ?? null, input);
};
C.nav = ({ id, action }) => {
  const t = browser.tab(tabOrActive(id));
  const wc = view(id)?.webContents;
  if (!wc || !t) return;
  const h = wc.navigationHistory;
  switch (action) {
    case "back":
      return h.canGoBack() && h.goBack();
    case "forward":
      return h.canGoForward() && h.goForward();
    case "reload":
      return wc.reload();
    case "hard-reload":
      return wc.reloadIgnoringCache();
    case "stop":
      return wc.stop();
    case "home":
      return browser.go(t.id, "eywa://newtab");
    case "print":
      return wc.print({});
    case "devtools":
      return browser.toggleDevtools(t.id);
    case "focus":
      return wc.focus();
  }
};
C.zoom = ({ id, step }) => {
  const t = browser.tab(tabOrActive(id));
  const wc = view(id)?.webContents;
  if (!wc || !t) return 1;
  const steps = [0.25, 0.33, 0.5, 0.67, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3, 4, 5];
  let z = t.zoom;
  if (step === 0) z = 1;
  else {
    const i = steps.findIndex((s) => s >= z - 0.001);
    z = steps[Math.min(steps.length - 1, Math.max(0, i + (step > 0 ? 1 : -1)))];
  }
  wc.setZoomFactor(z);
  browser.update(t.id, (x) => (x.zoom = z));
  return z;
};
C.find = ({ text, backwards }) => {
  const wc = view(null)?.webContents;
  if (!wc) return;
  if (!text) return wc.stopFindInPage("clearSelection");
  wc.findInPage(text, { forward: !backwards, findNext: true });
};
C.page_key = ({ id, key, ui }) => {
  const wc = ui ? win.webContents : view(id)?.webContents;
  if (!wc) return;
  const map = { copy: "copy", cut: "cut", paste: "paste", "paste-plain": "pasteAndMatchStyle", all: "selectAll", undo: "undo", redo: "redo" };
  if (key === "emoji") return app.showEmojiPanel?.();
  if (map[key]) wc[map[key]]();
};
C.reader = ({ id }) => {
  const wc = view(id)?.webContents;
  if (!wc) return;
  const dir = path.join(ROOT, "assets");
  const js = ["Readability.js", "reader.js"].map((f) => fs.readFileSync(path.join(dir, f), "utf8")).join("\n");
  return wc.executeJavaScript(js).catch(() => {});
};
C.screenshot = async ({ id }) => {
  const wc = view(id)?.webContents;
  if (!wc) return;
  const img = await wc.capturePage();
  const file = browser.uniquePath(`Screenshot ${new Date().toISOString().slice(0, 19).replace(/[T:]/g, "-")}.png`);
  fs.writeFileSync(file, img.toPNG());
  clipboard.writeImage(img);
  addDownload({ url: "", name: path.basename(file), path: file, state: "done", total: fs.statSync(file).size });
  return file;
};
C.save_url = ({ url }) => {
  const wc = view(null)?.webContents ?? win.webContents;
  wc.downloadURL(url);
};
C.copy_image = async ({ src }) => {
  const wc = view(null)?.webContents;
  if (src.startsWith("data:image/")) return clipboard.writeImage(nativeImage.createFromDataURL(src));
  const r = await net.fetch(src, { session: browser.ses });
  if (!r.ok) throw new Error("That picture couldn't be loaded");
  const img = nativeImage.createFromBuffer(Buffer.from(await r.arrayBuffer()));
  if (img.isEmpty()) throw new Error("That picture format can't be copied");
  clipboard.writeImage(img);
  void wc;
};
C.clean_link = ({ url }) => {
  try {
    const u = new URL(url);
    for (const k of [...u.searchParams.keys()]) if (/^(utm_|fbclid|gclid|dclid|msclkid|mc_|igshid|si$|ref_src|_hs|yclid|twclid)/i.test(k)) u.searchParams.delete(k);
    return u.toString();
  } catch {
    return url;
  }
};

// split view + workspaces + groups
C.tab_split = ({ other }) => {
  const a = browser.active;
  if (a == null) return;
  let o = other != null && other !== a ? other : browser.open("eywa://newtab", false);
  browser.split = [a, o];
  browser.active = o;
  browser.layout();
  browser.changed();
};
C.tab_unsplit = () => {
  browser.split = null;
  browser.layout();
  browser.changed();
};
C.workspace_switch = ({ id }) => {
  browser.workspace = id;
  const t = browser.tabs.find((x) => x.workspace === id);
  if (t) browser.activate(t.id);
  else browser.open("eywa://newtab", true, { workspace: id });
  browser.changed();
};
C.tab_workspace = ({ id, workspace }) => {
  browser.update(id, (t) => (t.workspace = workspace));
  if (browser.active === id) {
    const next = browser.tabs.find((x) => x.workspace === browser.workspace && x.id !== id);
    if (next) browser.activate(next.id);
    else browser.open("eywa://newtab", true);
  }
};
C.workspace_merge = ({ from, into }) => {
  for (const t of browser.tabs) if (t.workspace === from) t.workspace = into;
  if (browser.workspace === from) browser.workspace = into;
  browser.changed();
};
C.group_new = ({ tabs }) => browser.newGroup(tabs ?? []);
C.group_set = ({ id, name, color, collapsed }) => {
  const g = browser.groups.find((x) => x.id === id);
  if (!g) return;
  if (name != null) g.name = String(name).slice(0, 40);
  if (color != null) g.color = color;
  if (collapsed != null) g.collapsed = !!collapsed;
  browser.changed();
};
C.tab_group = ({ id, group }) => browser.update(id, (t) => (t.group = group ?? null));
C.group_ungroup = ({ id }) => {
  for (const t of browser.tabs) if (t.group === id) t.group = null;
  browser.changed();
};
C.group_close = ({ id }) => browser.tabs.filter((t) => t.group === id).map((t) => t.id).forEach((t) => browser.close(t));
C.group_tab_new = ({ id }) => {
  const last = [...browser.tabs].reverse().find((t) => t.group === id);
  return browser.open("eywa://newtab", true, { group: id, after: last?.id });
};

// the popup layer
C.overlay_open = ({ panel: p, x, y, w, h }) => openOverlay(p ?? {}, x, y, w, h);
C.overlay_fit = ({ h }) => {
  if (!overlayOn) return;
  const winH = win.getContentBounds().height;
  const fit = Math.min(Math.max(60, h), Math.max(120, winH - overlayRect.y - 8));
  if (Math.abs(fit - overlayRect.h) < 1 || (fit < overlayRect.h && panel?.kind === "suggest")) return;
  overlayRect.h = fit;
  placeOverlay(false);
};
C.overlay_ready = ({ seq: s }) => reveal(s);
C.overlay_panel = () => panel;
C.overlay_close = (_a, e) => (overlay && e.sender === overlay.webContents ? closeOverlayNow() : closeOverlay());
C.overlay_msg = ({ msg }) => emitAll("overlay-msg", msg);

// settings
C.settings_get = () => store.settings;
C.settings_set = ({ settings }) => {
  const old = store.settings;
  store.settings = { ...old, ...settings };
  store.saveSettings();
  if (JSON.stringify(old.languages) !== JSON.stringify(store.settings.languages)) spellLanguages();
  if (old.shields !== store.settings.shields || JSON.stringify(old.shields_off) !== JSON.stringify(store.settings.shields_off)) applyShields();
  // other lists switched on or off (cookie banners, aggressive, social, annoyances): the engine for that combination
  const lists = (x) => [x.block_cookie_banners, x.shields_level, x.block_social, x.block_annoyances].join("|");
  if (lists(old) !== lists(store.settings)) startShields();
  emitAll("settings", store.settings);
};
C.settings_reset = () => {
  const { DEFAULTS } = require("./store");
  store.settings = { ...DEFAULTS, welcomed: true };
  store.saveSettings();
  emitAll("settings", store.settings);
};
C.theme_sync = ({ page, fg, accent }) => {
  themeColors = { page, fg, accent };
  if (/^#[0-9a-f]{6}$/i.test(page)) win.setBackgroundColor(page);
};
let themeColors = { page: "#0d0f14", fg: "236 238 242", accent: "#a5c8ff" };
C.app_info = () => ({ channel: "beta", version: app.getVersion(), downloadsDir: browser.downloadsDir, os: process.platform === "win32" ? "windows" : process.platform === "darwin" ? "macos" : process.platform, portable: false, everyone: false, downloads: browser.downloadsDir, privateWindow: PRIVATE_WINDOW, engine: "chromium", chromium: process.versions.chrome });
C.stats = () => ({ blocked: store.stats.blocked, since: store.stats.since, bytes: store.stats.blocked * 48000, seconds: Math.floor(store.stats.blocked / 20) });
C.gpu_status = () => {
  const f = app.getGPUFeatureStatus?.() ?? {};
  const on = store.settings.hw_accel !== false && !String(f.gpu_compositing ?? "").startsWith("disabled");
  return { state: on ? "on" : "off", want: store.settings.hw_accel !== false, os: process.platform };
};
C.window_action = ({ action }) => {
  switch (action) {
    case "minimize":
      win.minimize();
      break;
    case "maximize":
      win.isMaximized() ? win.unmaximize() : win.maximize();
      break;
    case "fullscreen":
      win.setFullScreen(!win.isFullScreen());
      break;
    case "close":
      win.close();
      break;
    case "drag":
      startDrag();
      break;
  }
  return win.isMaximized();
};
C.window_private = ({ url, tor }) => {
  const { spawn } = require("node:child_process");
  const args = app.isPackaged ? ["--private"] : [ROOT, "--private"];
  if (tor) args.push("--tor");
  if (url) args.push(url);
  spawn(process.execPath, args, { detached: true, stdio: "ignore" }).unref();
};

// history, bookmarks, suggestions
C.history = ({ q, limit }) => store.history(q ?? "", limit ?? 500);
C.history_delete = ({ id }) => store.deleteHistory(id ?? null);
C.top_sites = () => store.topSites(8);
C.bookmarks = () => store.bookmarks();
C.bookmark_state = ({ url }) => store.isBookmarked(url);
C.bookmark_toggle = ({ url, title }) => {
  const on = store.toggleBookmark(url, title ?? "");
  emitAll("bookmarks", store.bookmarks());
  return on;
};
C.bookmark_edit = ({ id, title, url }) => {
  store.editBookmark(id, title, url);
  emitAll("bookmarks", store.bookmarks());
};
C.bookmark_delete = ({ id }) => {
  store.deleteBookmark(id);
  emitAll("bookmarks", store.bookmarks());
};
C.bookmarks_import_html = ({ html }) => {
  const list = [...String(html ?? "").matchAll(/<A[^>]+HREF="([^"]+)"[^>]*>([^<]*)<\/A>/gi)].map((m) => [m[1], m[2]]);
  const n = store.addBookmarks(list);
  emitAll("bookmarks", store.bookmarks());
  return n;
};
C.suggest = ({ q }) => {
  q = String(q ?? "").trim();
  if (!q) return { local: [], search: [] };
  const lower = q.toLowerCase();
  const local = [];
  for (const b of store.bookmarks()) {
    if (local.length >= 3) break;
    if (b.url.toLowerCase().includes(lower) || b.title.toLowerCase().includes(lower)) local.push({ url: b.url, title: b.title, kind: "bookmark" });
  }
  for (const h of store.historyOften(q, 8)) {
    if (local.length >= 6) break;
    if (!local.some((x) => x.url === h.url)) local.push({ url: h.url, title: h.title, kind: "history" });
  }
  const hosts = local.map((x) => hostOf(x.url)).filter(Boolean);
  const icons = store.icons(hosts);
  for (const x of local) if (icons[hostOf(x.url)]) x.icon = icons[hostOf(x.url)];
  return { local, search: [], past: store.pastSearches(q, 3) };
};
C.suggest_web = async ({ q }) => {
  if (store.settings.search_suggestions === false || !q?.trim()) return [];
  try {
    const r = await net.fetch(`https://duckduckgo.com/ac/?type=list&q=${encodeURIComponent(q)}`);
    const j = await r.json();
    return (Array.isArray(j[1]) ? j[1] : []).slice(0, 6);
  } catch {
    return [];
  }
};
C.site_icons = ({ hosts }) => store.icons(hosts ?? []);
const hostOf = (u) => {
  try {
    return new URL(u).hostname;
  } catch {
    return "";
  }
};

// downloads
function addDownload(d) {
  const item = { id: nextDownload++, at: Date.now(), ...d };
  downloads.unshift(item);
  if (downloads.length > 200) downloads.pop();
  saveDownloads();
  emitAll("downloads", downloads);
  return item;
}
function saveDownloads() {
  try {
    fs.writeFileSync(path.join(DATA, "downloads.json"), JSON.stringify(downloads.filter((d) => d.state !== "running").slice(0, 200)));
  } catch {
    /* fine */
  }
}
C.downloads = () => downloads;
// settings → downloads → location → change
C.downloads_dir_pick = async () => {
  const r = await dialog.showOpenDialog(win, { properties: ["openDirectory", "createDirectory"], defaultPath: browser.downloadsDir, title: "Where downloads go" });
  if (r.canceled || !r.filePaths[0]) return null;
  browser.downloadsDir = r.filePaths[0];
  store.settings.custom ??= {};
  store.settings.custom.downloadDir = r.filePaths[0];
  store.saveSettings();
  emitAll("settings", store.settings);
  return r.filePaths[0];
};
C.download_open = ({ path: p, reveal }) => (reveal ? shell.showItemInFolder(p) : shell.openPath(p));
C.download_remove = ({ id }) => {
  const i = downloads.findIndex((d) => d.id === id && d.state !== "running");
  if (i >= 0) downloads.splice(i, 1);
  saveDownloads();
  emitAll("downloads", downloads);
};
const running = new Map(); // download id → its chromium item (cancel)
C.download_cancel = ({ id }) => running.get(id)?.cancel();
C.downloads_clear = () => {
  for (let i = downloads.length - 1; i >= 0; i--) if (downloads[i].state !== "running") downloads.splice(i, 1);
  saveDownloads();
  emitAll("downloads", downloads);
};
C.file_icon = async ({ path: p }) => {
  try {
    return (await app.getFileIcon(p, { size: "normal" })).toDataURL();
  } catch {
    return null;
  }
};

// clearing data
C.clear_data = async (a) => {
  const ses = browser.ses;
  if (a?.cache !== false) await ses.clearCache();
  if (a?.cookies !== false) await ses.clearStorageData({ storages: ["cookies", "filesystem", "indexdb", "localstorage", "shadercache", "websql", "serviceworkers", "cachestorage"] });
  return true;
};
C.site_clear = async ({ origin }) => {
  await browser.ses.clearStorageData({ origin });
  return true;
};

// shields
function siteOf(u) {
  return hostOf(u).replace(/^www\./, "") || null;
}
C.shields_info = ({ url }) => {
  const site = siteOf(url ?? "");
  const t = browser.tab(browser.active);
  return {
    enabled: store.settings.shields,
    site,
    siteOn: site ? !store.settings.shields_off.includes(site) : true,
    filters: nativeShields ? shieldsFilters || 1 : blocker ? 1 : 0,
    updated: shieldsUpdated,
    ready: nativeShields || !!blocker,
    engine: nativeShields ? "adblock-rust (eywa-native)" : blocker ? "ghostery" : null,
    blocked: t?.blocked ?? 0,
    offSites: store.settings.shields_off,
  };
};
C.shields_site = ({ site, on }) => {
  const off = new Set(store.settings.shields_off);
  on ? off.delete(site) : off.add(site);
  store.settings.shields_off = [...off];
  store.saveSettings();
  emitAll("settings", store.settings);
  for (const t of browser.tabs) if (siteOf(t.url) === site) browser.view(t.id)?.webContents.reload();
};
C.shields_update = async () => {
  await startShields(true);
  return C.shields_info({ url: browser.tab(browser.active)?.url });
};
let shieldsUpdated = 0;
let shieldsFilters = 0;
// eywa-native (adblock-rust from eywa's rust code) when it's built, else ghostery's js blocker
const SN = require("./shields-native");
let nativeShields = false;
const siteShieldsOn = (u) => {
  const site = siteOf(u);
  return !site || !store.settings.shields_off.includes(site);
};
async function startShields(fresh = false) {
  if (SN.load()) {
    try {
      const ready = () => {
        nativeShields = true;
        applyShields();
      };
      const ok = await SN.start(
        DATA,
        store.settings,
        fresh,
        (t, count) => {
          shieldsUpdated = t;
          if (count) shieldsFilters = count;
        },
        ready,
      );
      if (ok) {
        nativeShields = true;
        applyShields();
        return;
      }
    } catch (e) {
      console.error("shields (native):", e.message);
    }
  }
  try {
    const { ElectronBlocker } = require("@ghostery/adblocker-electron");
    const cache = path.join(DATA, "shields", "ghostery-engine.bin");
    fs.mkdirSync(path.dirname(cache), { recursive: true });
    if (fresh) fs.rmSync(cache, { force: true });
    const lists = store.settings.block_cookie_banners ? "fromPrebuiltFull" : "fromPrebuiltAdsAndTracking";
    const b = await ElectronBlocker[lists]((u, o) => net.fetch(u, o), { path: cache, read: fs.promises.readFile, write: fs.promises.writeFile });
    blocker?.disableBlockingInSession(browser.ses);
    blocker = b;
    shieldsUpdated = Math.floor(Date.now() / 1000);
    blocker.on("request-blocked", (req) => {
      const id = req.tabId != null ? [...browser.views].find(([, v]) => v.webContents.id === req.tabId)?.[0] : null;
      if (id != null) browser.update(id, (t) => t.blocked++);
      store.stats.blocked++;
    });
    applyShields();
  } catch (e) {
    console.error("shields:", e.message);
  }
}
let nativeAttached = false;
function applyShields() {
  const on = store.settings.shields;
  if (nativeShields) {
    if (on && !nativeAttached) {
      nativeAttached = SN.attach(browser.ses, siteShieldsOn, (wc) => {
        const id = wc ? browser.idOf(wc) : null;
        if (id != null) browser.update(id, (t) => t.blocked++);
        store.stats.blocked++;
      });
    } else if (!on && nativeAttached) {
      SN.detach(browser.ses);
      nativeAttached = false;
    }
    return;
  }
  if (!blocker) return;
  try {
    if (on && !blocker.isBlockingEnabled(browser.ses)) blocker.enableBlockingInSession(browser.ses);
    if (!on && blocker.isBlockingEnabled(browser.ses)) blocker.disableBlockingInSession(browser.ses);
  } catch (e) {
    console.error("shields:", e.message);
  }
}

// extensions
C.ext_list = () => extList();
function extList() {
  const all = browser.ses.extensions.getAllExtensions();
  const off = new Set(store.settings.custom?.extOff ?? []);
  const list = all.map((e) => {
    const m = e.manifest;
    const action = m.action ?? m.browser_action ?? {};
    const icons = action.default_icon ?? m.icons ?? {};
    const icon = typeof icons === "string" ? icons : icons[Object.keys(icons).sort((a, b) => b - a)[0]];
    return { id: e.id, name: localized(e, m.name), version: m.version, description: localized(e, m.description ?? ""), icon: icon ? `crx://extension-icon/${e.id}/32/2` : null, enabled: true, popup: action.default_popup ?? null, options: m.options_ui?.page ?? m.options_page ?? null, ...extMore(e) };
  });
  for (const id of off) {
    const meta = store.settings.custom?.extMeta?.[id];
    if (meta) list.push({ ...meta, enabled: false });
  }
  return list;
}
/** what chromium's extensions page shows on top: permissions, sites, shortcuts, where it came from, what to inspect */
function extMore(e) {
  const m = e.manifest;
  const keys = store.settings.custom?.extKeys?.[e.id] ?? {};
  const commands = Object.entries(m.commands ?? {}).map(([name, d]) => ({
    name,
    description: name === "_execute_action" || name === "_execute_browser_action" ? "Activate the extension" : localized(e, d?.description ?? name),
    key: name in keys ? keys[name] : (d?.suggested_key?.default ?? d?.suggested_key?.windows ?? ""),
  }));
  const perms = (m.permissions ?? []).filter((p) => typeof p === "string" && !p.includes("://") && p !== "<all_urls>");
  const hosts = [...(m.host_permissions ?? []), ...(m.permissions ?? []).filter((p) => typeof p === "string" && (p.includes("://") || p === "<all_urls>")), ...(m.content_scripts ?? []).flatMap((c) => c.matches ?? [])];
  const storeDir = path.join(DATA, "Extensions");
  return {
    permissions: perms,
    hosts: [...new Set(hosts)],
    commands,
    source: e.path.startsWith(storeDir) ? "store" : "unpacked",
    path: e.path,
    worker: m.background?.service_worker ? "service worker" : m.background ? "background page" : null,
  };
}
function localized(e, s) {
  const m = /^__MSG_(.+)__$/.exec(s ?? "");
  if (!m) return s ?? "";
  try {
    const loc = e.manifest.default_locale ?? "en";
    const msgs = JSON.parse(fs.readFileSync(path.join(e.path, "_locales", loc, "messages.json"), "utf8"));
    const k = Object.keys(msgs).find((x) => x.toLowerCase() === m[1].toLowerCase());
    return k ? msgs[k].message : s;
  } catch {
    return s;
  }
}
C.ext_set = async ({ id, on }) => {
  const ses = browser.ses;
  const custom = (store.settings.custom ??= {});
  custom.extOff ??= [];
  custom.extMeta ??= {};
  const e = ses.extensions.getExtension(id);
  if (on === null) {
    // remove for good
    if (e) ses.extensions.removeExtension(id);
    custom.extOff = custom.extOff.filter((x) => x !== id);
    delete custom.extMeta[id];
    const { uninstallExtension } = require("electron-chrome-web-store");
    await uninstallExtension?.(id, { session: ses }).catch?.(() => {});
  } else if (on === false && e) {
    custom.extMeta[id] = extList().find((x) => x.id === id);
    custom.extPath ??= {};
    custom.extPath[id] = e.path;
    ses.extensions.removeExtension(id);
    if (!custom.extOff.includes(id)) custom.extOff.push(id);
  } else if (on === true && !e) {
    const p = custom.extPath?.[id];
    if (p) await ses.extensions.loadExtension(p, { allowFileAccess: false });
    custom.extOff = custom.extOff.filter((x) => x !== id);
  }
  store.saveSettings();
  const list = extList();
  emitAll("extensions", list);
  return list;
};
C.ext_install = async ({ input }) => {
  const m = /([a-p]{32})/.exec(String(input ?? ""));
  if (!m) throw new Error("That's not a Chrome Web Store link");
  const { installExtension } = require("electron-chrome-web-store");
  await installExtension(m[1], { session: browser.ses });
  const list = extList();
  const added = list.find((x) => x.id === m[1]) ?? null;
  emitAll("extensions", list);
  emitAll("ext-installed", added);
  return { installed: list, live: null, name: added?.name ?? null };
};
C.ext_open = ({ id, page, x, y }) => {
  const e = browser.ses.extensions.getExtension(id);
  if (!e) return;
  if (page === "options") {
    const o = e.manifest.options_ui?.page ?? e.manifest.options_page;
    if (o) browser.open(`chrome-extension://${id}/${o}`, true);
    return;
  }
  closeOverlayNow();
  // chromium's own extension popup (a small window under the puzzle button), like in chrome
  const api = extensions?.api?.browserAction;
  if (api?.activateClick) {
    const ws = win.getContentBounds();
    api.activateClick({ eventType: "click", extensionId: id, tabId: view(null)?.webContents.id ?? -1, anchorRect: { x: Math.round((x ?? ws.width) - 28), y: Math.round((y ?? 60) - 34), width: 28, height: 28 }, alignment: "bottom left" });
  }
};
// inspect views: devtools for the extension's background (its service worker or background page)
C.ext_inspect = async ({ id }) => {
  const e = browser.ses.extensions.getExtension(id);
  if (!e) throw new Error("Turn the extension on first");
  const bg = webContents.getAllWebContents().find((w) => w.getType() === "backgroundPage" && w.getURL().startsWith(`chrome-extension://${id}/`));
  if (bg) return bg.openDevTools({ mode: "detach" });
  // a service worker: a hidden page of the extension, then chromium's "inspect service worker" on it
  const host = new BrowserWindow({ show: false, webPreferences: { session: browser.ses } });
  await host.loadURL(`chrome-extension://${id}/manifest.json`).catch(() => {});
  host.webContents.inspectServiceWorker();
  setTimeout(() => host.isDestroyed() || host.destroy(), 4000);
};
// how big the extension's folder is
C.ext_size = ({ id }) => {
  const e = browser.ses.extensions.getExtension(id);
  const p = e?.path ?? store.settings.custom?.extPath?.[id];
  if (!p) return 0;
  let n = 0;
  const walk = (d) => {
    for (const f of fs.readdirSync(d, { withFileTypes: true })) {
      const x = path.join(d, f.name);
      if (f.isDirectory()) walk(x);
      else n += fs.statSync(x).size;
    }
  };
  try {
    walk(p);
  } catch {
    /* gone */
  }
  return n;
};
// keyboard shortcuts for extensions (chrome://extensions/shortcuts): saved per extension and command
C.ext_key_set = ({ id, name, key }) => {
  const custom = (store.settings.custom ??= {});
  custom.extKeys ??= {};
  (custom.extKeys[id] ??= {})[name] = key ?? "";
  store.saveSettings();
  const list = extList();
  emitAll("extensions", list);
  return list;
};
/** a key press → "Ctrl+Shift+Y", the way manifests write shortcuts */
function keyName(i) {
  const k = String(i.key);
  if (["Control", "Shift", "Alt", "Meta"].includes(k)) return null;
  const parts = [];
  if (i.control) parts.push("Ctrl");
  if (i.meta) parts.push(process.platform === "darwin" ? "Command" : "Ctrl");
  if (i.alt) parts.push("Alt");
  if (i.shift) parts.push("Shift");
  if (!parts.length) return null;
  const named = { ArrowUp: "Up", ArrowDown: "Down", ArrowLeft: "Left", ArrowRight: "Right", " ": "Space", ",": "Comma", ".": "Period" };
  parts.push(named[k] ?? (k.length === 1 ? k.toUpperCase() : k));
  return parts.join("+");
}
/** an extension's shortcut was pressed: open its popup, or tell it (chrome.commands.onCommand) */
function extShortcut(i) {
  if (i.type !== "keyDown") return false;
  const k = keyName(i);
  if (!k) return false;
  for (const e of extList()) {
    if (!e.enabled) continue;
    const c = e.commands.find((x) => x.key && x.key.replace("MacCtrl", "Ctrl").toLowerCase() === k.toLowerCase());
    if (!c) continue;
    if (c.name.startsWith("_execute_")) C.ext_open({ id: e.id });
    else {
      const wc = view(null)?.webContents;
      const tab = wc ? extensions?.ctx?.store?.tabDetailsCache?.get(wc.id) : undefined;
      extensions?.ctx?.router?.sendEvent(e.id, "commands.onCommand", c.name, tab);
    }
    return true;
  }
  return false;
}
C.ext_popup_close = () => extensions?.api?.browserAction?.popup?.destroy?.();
C.ext_load_local = async () => {
  const r = await dialog.showOpenDialog(win, { properties: ["openDirectory"], title: "Pick the extension's folder" });
  if (r.canceled || !r.filePaths[0]) throw new Error("cancelled");
  const e = await browser.ses.extensions.loadExtension(r.filePaths[0], { allowFileAccess: true });
  // remember it, so it's there again after a restart
  const custom = (store.settings.custom ??= {});
  custom.extUnpacked = [...new Set([...(custom.extUnpacked ?? []), r.filePaths[0]])];
  store.saveSettings();
  const list = extList();
  emitAll("extensions", list);
  return { installed: list, live: null, name: e?.name ?? null };
};
// "pack extension" (chromium's dialog: the folder, and the key from last time if there is one)
C.pick_path = async ({ kind }) => {
  const r = await dialog.showOpenDialog(win, kind === "pem" ? { properties: ["openFile"], title: "Private key file", filters: [{ name: "Private key", extensions: ["pem"] }] } : { properties: ["openDirectory"], title: "Extension root directory" });
  return r.canceled ? null : (r.filePaths[0] ?? null);
};
C.ext_pack = ({ dir, pem }) => {
  const r = require("./crx").pack(String(dir), pem ? String(pem) : null);
  return r;
};
// a .crx or .zip dropped on eywa://extensions: unpacked into the profile, loaded, back after every restart
C.ext_install_file = async ({ name, data }) => {
  const buf = Buffer.from(data ?? []);
  if (buf.length < 30 || buf.length > 200 * 1024 * 1024) throw new Error("That isn't an extension package");
  const crx = require("./crx");
  const { id } = crx.unwrap(buf);
  const safe = (id ?? String(name ?? "extension").replace(/\.(crx|zip)$/i, "")).replace(/[^a-z0-9_-]/gi, "_").slice(0, 60) || "extension";
  const dest = path.join(DATA, "Unpacked", safe);
  const manifest = crx.unpackTo(buf, dest);
  const old = browser.ses.extensions.getAllExtensions().find((x) => x.path === dest);
  if (old) browser.ses.extensions.removeExtension(old.id);
  const e = await browser.ses.extensions.loadExtension(dest, { allowFileAccess: false });
  const custom = (store.settings.custom ??= {});
  custom.extUnpacked = [...new Set([...(custom.extUnpacked ?? []), dest])];
  store.saveSettings();
  const list = extList();
  emitAll("extensions", list);
  return { installed: list, live: null, name: e?.name ?? manifest.name ?? null };
};
// "update" on the extensions page: load the unpacked ones again from their folders
C.ext_reload = async () => {
  for (const p of store.settings.custom?.extUnpacked ?? []) {
    const e = browser.ses.extensions.getAllExtensions().find((x) => x.path === p);
    if (e) browser.ses.extensions.removeExtension(e.id);
    await browser.ses.extensions.loadExtension(p, { allowFileAccess: true }).catch(() => {});
  }
  const list = extList();
  emitAll("extensions", list);
  return list;
};

// prompts answered in the popup layer
C.dialog_answer = ({ id, ok, text }) => pending.get(id)?.(ok, text);
C.permission_answer = ({ id, allow, remember, site, kind }) => {
  if (remember && site) {
    store.settings.permissions[`${site}|${kind}`] = !!allow;
    store.saveSettings();
    emitAll("settings", store.settings);
  }
  pending.get(id)?.(allow);
};
function ask(fn) {
  const id = nextPending++;
  pending.set(id, (...a) => {
    pending.delete(id);
    fn(...a);
  });
  return id;
}

// pop-ups a page opens on its own: eywa asks (your click opens them like a link)
const popups = new Map();
let nextPopup = 1;
const lastUserPopup = new Map();
function popupMessage(tab, source, m) {
  let target;
  try {
    target = new URL(m.url);
  } catch {
    return;
  }
  if (!/^https?:$/.test(target.protocol)) return;
  const site = siteOf(source);
  if (!site) return;
  let rule = store.settings.permissions[`${site}|popups`];
  if (m.user && Date.now() - (lastUserPopup.get(tab) ?? 0) > 700) {
    lastUserPopup.set(tab, Date.now());
    rule = true;
  }
  if (rule === false) return;
  if (rule === true) return browser.open(target.toString(), true, { after: tab, private: browser.tab(tab)?.private });
  const id = nextPopup++;
  for (const [k, v] of popups) if (v.tab === tab) popups.delete(k);
  popups.set(id, { tab, target: target.toString(), site });
  emit(["ui"], "page-popup", { id, tab, site, target: target.toString() });
}
C.popup_answer = ({ id, open, always }) => {
  const p = popups.get(id);
  if (!p) return;
  popups.delete(id);
  if (always) {
    store.settings.permissions[`${p.site}|popups`] = !!open;
    store.saveSettings();
    emitAll("settings", store.settings);
  }
  if (open) browser.open(p.target, true, { after: p.tab, private: browser.tab(p.tab)?.private });
};
const adwallAsked = new Set();
function adwallMessage(tab, source) {
  const site = siteOf(source);
  const s = store.settings;
  if (!site || !s.shields || s.shields_off.includes(site) || s.permissions[`${site}|adwall`] === false) return;
  if (adwallAsked.has(`${tab}|${site}`)) return;
  adwallAsked.add(`${tab}|${site}`);
  emit(["ui"], "page-adwall", { tab, site });
}
C.adwall_never = ({ site }) => {
  store.settings.permissions[`${site}|adwall`] = false;
  store.saveSettings();
  emitAll("settings", store.settings);
};

// the media hub: what plays in which tab, play / pause / seek, and the volume booster
const heard = new Set();
const boost = new Map();
C.media_list = async () => {
  const list = browser.tabs.filter((t) => heard.has(t.id) && !t.asleep && !t.private).slice(0, 8);
  const out = [];
  await Promise.all(
    list.map(async (t) => {
      const wc = browser.view(t.id)?.webContents;
      if (!wc) return;
      const r = await Promise.race([wc.executeJavaScript("window.__eywaMedia?__eywaMedia.info():''").catch(() => ""), new Promise((res) => setTimeout(() => res(""), 700))]);
      let info;
      try {
        info = JSON.parse(r);
      } catch {
        return;
      }
      out.push({ tab: t.id, host: siteOf(t.url) ?? "", tabTitle: t.title, favicon: t.favicon, muted: t.muted, audible: t.audible, boost: boost.get(t.id) ?? 1, info });
    }),
  );
  return out.sort((a, b) => list.findIndex((t) => t.id === a.tab) - list.findIndex((t) => t.id === b.tab));
};
C.media_act = ({ tab, action, value }) => {
  if (!["toggle", "seek", "to", "nexttrack", "previoustrack"].includes(action)) throw new Error("unknown action");
  const v = Number(value ?? 0);
  if (!Number.isFinite(v)) throw new Error("bad value");
  return browser.view(tab)?.webContents.executeJavaScript(`window.__eywaMedia&&__eywaMedia.act(${JSON.stringify(action)},${v})`).catch(() => {});
};
C.media_boost = ({ tab, gain }) => {
  const g = Number.isFinite(gain) ? Math.min(3, Math.max(1, gain)) : 1;
  const cfg = eqConfig(store.settings.custom);
  if (!cfg.on) cfg.bands = Array(10).fill(0);
  const base = cfg.on ? cfg.gain : 1;
  cfg.on = cfg.on || g > 1.001;
  cfg.gain = Math.min(4, base * g);
  boost.set(tab, g);
  return browser.view(tab)?.webContents.executeJavaScript(`window.__eywaEq&&__eywaEq(${JSON.stringify(cfg)})`).catch(() => {});
};
C.eq_apply = ({ cfg }) => {
  store.settings.custom ??= {};
  store.settings.custom.eq = cfg;
  const clean = eqConfig(store.settings.custom);
  store.settings.custom.eq = clean;
  store.saveSettings();
  emitAll("settings", store.settings);
  for (const [, v] of browser.views) v.webContents.executeJavaScript(`window.__eywaEq&&window.__eywaEq(${JSON.stringify(clean)})`).catch(() => {});
};

// ── chromium's own features, wired in ──

// spelling: replace the word / add it to the dictionary
C.spell_replace = ({ tab, word }) => browser.view(tab)?.webContents.replaceMisspelling(String(word));
C.spell_add = ({ word }) => browser.ses.addWordToSpellCheckerDictionary(String(word));
function spellLanguages() {
  const avail = browser.ses.availableSpellCheckerLanguages ?? [];
  const want = (store.settings.languages ?? []).concat(["en-US"]);
  const langs = [...new Set(want.map((l) => avail.find((a) => a.toLowerCase() === l.toLowerCase()) ?? avail.find((a) => a.toLowerCase().startsWith(l.toLowerCase().split("-")[0]))).filter(Boolean))].slice(0, 3);
  if (langs.length && process.platform !== "darwin") browser.ses.setSpellCheckerLanguages(langs);
}

// picture in picture: the video under the mouse (or the page's playing one) in chromium's floating window
const PIP_JS = (x, y) => `(() => { const at = ${x == null ? "null" : `document.elementFromPoint(${Number(x)}, ${Number(y)})`}; const v = (at && at.closest && at.closest("video")) || [...document.querySelectorAll("video")].find((v) => !v.paused) || document.querySelector("video"); if (!v) return false; if (document.pictureInPictureElement === v) { document.exitPictureInPicture(); return true; } v.requestPictureInPicture().catch(() => {}); return true; })()`;
C.pip = ({ tab, x, y }) => browser.view(tabOrActive(tab))?.webContents.executeJavaScript(PIP_JS(x, y), true).catch(() => false);

// tab pictures for the hover card
C.tab_thumb = ({ id }) => {
  const b = browser.thumbs.get(id);
  return b ? `data:image/jpeg;base64,${b}` : null;
};

// translate the page right in it (google's page translator), like chrome's translate bar. sites that don't allow
// outside scripts: false, and the page opens through google translate instead
C.translate_page = async ({ id, to }) => {
  const wc = browser.view(tabOrActive(id))?.webContents;
  if (!wc) return false;
  const lang = /^[a-zA-Z-]{2,8}$/.test(to ?? "") ? to : store.settings.translate_to || "en";
  const js = `(() => new Promise((done) => {
    const pick = () => { const s = document.querySelector("select.goog-te-combo"); if (!s) return false; s.value = ${JSON.stringify(lang)}; s.dispatchEvent(new Event("change")); return true; };
    if (window.google && window.google.translate) { done(pick()); return; }
    const box = document.createElement("div"); box.id = "eywa_translate"; box.style.display = "none"; document.body.appendChild(box);
    window.__eywaTrInit = () => { new google.translate.TranslateElement({ pageLanguage: "auto", autoDisplay: false }, "eywa_translate"); let n = 0; const t = setInterval(() => { if (pick() || ++n > 30) { clearInterval(t); done(n <= 30); } }, 150); };
    const sc = document.createElement("script"); sc.src = "https://translate.google.com/translate_a/element.js?cb=__eywaTrInit"; sc.onerror = () => done(false); document.head.appendChild(sc);
    setTimeout(() => done(false), 6000);
  }))()`;
  return wc.executeJavaScript(js, true).catch(() => false);
};

// chromium's task manager: memory and cpu of every tab, extension and eywa's own parts
C.task_list = () => {
  const metrics = new Map(app.getAppMetrics().map((m) => [m.pid, m]));
  const rows = [];
  const seen = new Set();
  const add = (kind, title, icon, pid, id) => {
    const m = metrics.get(pid);
    if (!m) return;
    seen.add(pid);
    rows.push({ kind, title, icon, pid, id: id ?? null, memory: m.memory.workingSetSize * 1024, cpu: Math.round(m.cpu.percentCPUUsage * 10) / 10 });
  };
  for (const t of browser.tabs) {
    const wc = browser.view(t.id)?.webContents;
    if (wc) add("tab", t.title || t.url, t.favicon, wc.getOSProcessId(), t.id);
  }
  for (const wc of require("electron").webContents.getAllWebContents()) {
    const u = wc.getURL();
    if (/^chrome-extension:\/\//.test(u) && (wc.getType() === "backgroundPage" || wc.getType() === "remote")) {
      const e = browser.ses.extensions.getExtension(new URL(u).hostname);
      add("extension", `Extension: ${e?.name ?? new URL(u).hostname}`, null, wc.getOSProcessId());
    }
  }
  for (const [pid, m] of metrics) {
    if (seen.has(pid)) continue;
    const name = m.type === "Browser" ? "Eywa (browser)" : m.type === "GPU" ? "GPU process" : m.type === "Utility" ? `Utility: ${m.serviceName ?? m.name ?? "service"}` : m.type === "Tab" ? "Eywa's own pages" : m.type;
    rows.push({ kind: m.type === "Browser" ? "browser" : "system", title: name, icon: null, pid, id: null, memory: m.memory.workingSetSize * 1024, cpu: Math.round(m.cpu.percentCPUUsage * 10) / 10 });
  }
  return rows.sort((a, b) => b.memory - a.memory);
};
C.task_end = ({ id }) => {
  const wc = browser.view(id)?.webContents;
  if (wc) wc.forcefullyCrashRenderer();
};

// notifications: the sites that may / may not show them (settings → notifications)
C.notification_sites = () =>
  Object.entries(store.settings.permissions)
    .filter(([k]) => k.endsWith("|notifications"))
    .map(([k, v]) => ({ site: k.split("|")[0], allow: !!v }));

// save the page as a pdf (chromium's print-to-pdf), into the downloads folder
C.save_pdf = async ({ id }) => {
  const t = browser.tab(tabOrActive(id));
  const wc = browser.view(tabOrActive(id))?.webContents;
  if (!wc || !t) return null;
  const data = await wc.printToPDF({ printBackground: true, preferCSSPageSize: true });
  const file = browser.uniquePath(`${(t.title || "page").replace(/[<>:"/\\|?*]/g, "_").slice(0, 80)}.pdf`);
  fs.writeFileSync(file, data);
  addDownload({ url: t.url, name: path.basename(file), path: file, state: "done", total: data.length });
  return file;
};

// a site as its own app: its own window (no tabs, no address bar) and a shortcut on the desktop / in the start menu
function openAppWindow(url) {
  if (!/^https?:\/\//.test(url)) return;
  const w = new BrowserWindow({ width: 1100, height: 760, autoHideMenuBar: true, backgroundColor: "#0d0d10", title: new URL(url).hostname, webPreferences: { session: browser.ses, sandbox: true, contextIsolation: true, preload: PRELOAD } });
  w.loadURL(url);
  w.webContents.setWindowOpenHandler((d) => {
    browser.open(d.url, true);
    win.focus();
    return { action: "deny" };
  });
}
C.app_install = async ({ id }) => {
  const t = browser.tab(tabOrActive(id));
  if (!t || !/^https?:/.test(t.url)) throw new Error("Only websites can be installed");
  const name = (t.title || new URL(t.url).hostname).replace(/[<>:"/\\|?*]/g, "").slice(0, 60) || "App";
  const args = (app.isPackaged ? [] : [ROOT]).concat([`--app=${t.url}`]);
  if (process.platform === "win32") {
    for (const dir of [app.getPath("desktop"), path.join(app.getPath("appData"), "Microsoft", "Windows", "Start Menu", "Programs")]) {
      shell.writeShortcutLink(path.join(dir, `${name}.lnk`), { target: process.execPath, args: args.map((a) => `"${a}"`).join(" "), description: `${name} (Eywa Chromium app)`, icon: process.execPath, iconIndex: 0 });
    }
  } else if (process.platform === "linux") {
    const dir = path.join(app.getPath("home"), ".local", "share", "applications");
    fs.mkdirSync(dir, { recursive: true });
    const exec = [process.env.APPIMAGE || process.execPath, ...args].map((a) => `"${a}"`).join(" ");
    fs.writeFileSync(path.join(dir, `eywa-app-${name.replace(/\s+/g, "-").toLowerCase()}.desktop`), `[Desktop Entry]\nType=Application\nName=${name}\nExec=${exec}\nIcon=eywa-chromium\nCategories=Network;\n`);
  }
  openAppWindow(t.url);
  return name;
};

// the reading list: pages saved to read later, also offline (chromium saves the whole page as one mhtml file)
const READING = path.join(DATA, "reading");
C.reading_add = async ({ id }) => {
  const t = browser.tab(tabOrActive(id));
  const wc = browser.view(tabOrActive(id))?.webContents;
  if (!t || !wc || !/^https?:/.test(t.url)) return null;
  fs.mkdirSync(READING, { recursive: true });
  const file = path.join(READING, `${Date.now()}.mhtml`);
  await wc.savePage(file, "MHTML").catch(() => {});
  const list = (store.settings.custom.readingList ??= []);
  list.unshift({ url: t.url, title: t.title, at: Date.now(), file: fs.existsSync(file) ? file : null, read: false });
  store.settings.custom.readingList = list.slice(0, 200);
  store.saveSettings();
  emitAll("settings", store.settings);
  return true;
};
C.reading_open = ({ url, offline }) => {
  const it = (store.settings.custom.readingList ?? []).find((x) => x.url === url);
  if (!it) return;
  it.read = true;
  store.saveSettings();
  emitAll("settings", store.settings);
  if (offline && it.file && fs.existsSync(it.file)) return browser.open(require("node:url").pathToFileURL(it.file).toString(), true);
  browser.open(url, true);
};
C.reading_remove = ({ url }) => {
  const list = store.settings.custom.readingList ?? [];
  const it = list.find((x) => x.url === url);
  if (it?.file) fs.rmSync(it.file, { force: true });
  store.settings.custom.readingList = list.filter((x) => x.url !== url);
  store.saveSettings();
  emitAll("settings", store.settings);
};

// eywa://gpu: what the graphics card does for chromium (like chrome://gpu)
C.gpu_info = async () => {
  const info = await app.getGPUInfo("basic").catch(() => ({}));
  return { features: app.getGPUFeatureStatus(), devices: info.gpuDevice ?? [], driver: info.auxAttributes ?? {}, chromium: process.versions.chrome, electron: process.versions.electron };
};

// eywa://flags
C.flags_get = () => FLAGS.list(DATA, flagsAtStart);
C.flags_set = ({ id, state }) => (FLAGS.set(DATA, String(id), String(state)), FLAGS.list(DATA, flagsAtStart));
C.flags_reset = () => (FLAGS.reset(DATA), FLAGS.list(DATA, flagsAtStart));
C.relaunch = () => {
  app.relaunch();
  app.quit();
};

// eywa://version (like chrome://version)
C.version_info = () => {
  const os = require("node:os");
  return {
    eywa: app.getVersion(),
    channel: "beta",
    chromium: process.versions.chrome,
    v8: process.versions.v8,
    electron: process.versions.electron,
    node: process.versions.node,
    os: `${os.type()} ${os.release()} (${os.arch()})`,
    userAgent: browser?.ses?.getUserAgent?.() ?? app.userAgentFallback,
    commandLine: process.argv.join(" "),
    executable: process.execPath,
    profile: DATA,
  };
};

// a network log for developers (like chrome://net-export): start, and stop → the file in downloads
const { netLog } = require("electron");
C.netlog_toggle = async () => {
  if (netLog.currentlyLogging) {
    await netLog.stopLogging();
    shell.showItemInFolder(netLogFile);
    return false;
  }
  netLogFile = browser.uniquePath(`eywa-netlog-${new Date().toISOString().slice(0, 19).replace(/[T:]/g, "-")}.json`);
  await netLog.startLogging(netLogFile, { captureMode: "default" });
  emitAll("overlay-msg", { type: "toast", text: "Recording the network log. Pick it again to stop." });
  return true;
};
let netLogFile = "";

// history since a time (settings → delete browsing data → time range)
C.history_delete_since = ({ since }) => {
  if (!since) return store.deleteHistory(null);
  store.db.prepare("DELETE FROM history WHERE at >= ?").run(Number(since));
};

// the rest: things the tauri version did through windows (or that come in a later step of the move)
const LATER = {
  is_default: false,
  is_pinned: false,
  make_default: null,
  update_check: null,
  update_install: null,
  tor_status: { on: false },
  sync_status: { on: false },
  account_get: null,
  pw_list: [],
  import_sources: [],
  news: [],
  open_proxy_settings: null,
  set_app_icon: null,
  translate_never: null,
  cdp_listen: null,
  cdp: null,
  webpanel_show: null,
  webpanel_hide: null,
  webpanel_layout: null,
  webpanel_page: null,
  webpanel_read: null,
  glance_open: null,
  glance_close: null,
};
for (const [k, v] of Object.entries(LATER)) if (!C[k]) C[k] = () => v;
C.glance_open = ({ url }) => browser.open(url, true, { after: browser.active });

// ── window dragging by the frame's empty space (no native title bar) ──
let dragTimer = null;
function startDrag() {
  stopDrag();
  if (win.isMaximized()) return;
  const start = screen.getCursorScreenPoint();
  const [wx, wy] = win.getPosition();
  dragTimer = setInterval(() => {
    const p = screen.getCursorScreenPoint();
    win.setPosition(wx + p.x - start.x, wy + p.y - start.y);
  }, 8);
  setTimeout(stopDrag, 30_000);
}
function stopDrag() {
  if (dragTimer) clearInterval(dragTimer);
  dragTimer = null;
}

// ── startup ──
app.whenReady().then(async () => {
  store = new Store(DATA);
  const ses = PRIVATE_WINDOW ? session.fromPartition("eywa-private") : session.fromPartition("persist:eywa");
  const privSes = session.fromPartition("eywa-private");
  for (const s of [ses, privSes, session.defaultSession]) {
    if (s.protocol.isProtocolHandled("eywa-app")) continue;
    s.protocol.handle("eywa-app", (req) => {
      const u = new URL(req.url);
      let file = path.normalize(path.join(APP_DIR, decodeURIComponent(u.pathname)));
      if (!file.startsWith(APP_DIR)) return new Response("no", { status: 403 });
      if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(APP_DIR, "index.html");
      return net.fetch(pathToFileURL(file).toString());
    });
  }
  // websites get chrome's own user agent (without "Electron" and "Eywa" in it), so they treat eywa like chrome
  const ua = ses.getUserAgent().replace(/\s(Electron|eywa-electron|Eywa)\/\S+/gi, "");
  ses.setUserAgent(ua);
  privSes.setUserAgent(ua);

  win = new BrowserWindow({
    width: 1320,
    height: 840,
    minWidth: 720,
    minHeight: 480,
    frame: false,
    show: false,
    backgroundColor: "#0a0a0e",
    title: PRIVATE_WINDOW ? "Eywa Chromium (Private)" : "Eywa Chromium",
    icon: path.join(ROOT, "build", "icon.png"),
    webPreferences: { session: ses, preload: PRELOAD, sandbox: true, contextIsolation: true },
  });
  win.once("ready-to-show", () => win.show());
  const own = store.settings.custom?.downloadDir;
  const downloadsDir = typeof own === "string" && fs.existsSync(own) ? own : app.getPath("downloads");
  browser = new Browser({ store, win, ses, privSes, preload: PRELOAD, emit, downloads: downloadsDir });
  // extension shortcuts work in the tabs and in eywa's own frame
  browser.extKey = (i) => extShortcut(i);
  win.webContents.on("before-input-event", (ev, i) => extShortcut(i) && ev.preventDefault());
  browser.onLayout = raiseLayers;
  browser.onHeard = (id) => heard.add(id);
  try {
    downloads.push(...JSON.parse(fs.readFileSync(path.join(DATA, "downloads.json"), "utf8")));
    nextDownload = downloads.reduce((m, d) => Math.max(m, d.id), 0) + 1;
  } catch {
    /* none yet */
  }

  // the popup layer and the link bubble: our pages, see-through, above the tabs
  const mk = (page) => {
    const v = new WebContentsView({ webPreferences: { session: ses, preload: PRELOAD, sandbox: true, contextIsolation: true, transparent: true } });
    v.setBackgroundColor("#00000000");
    v.setVisible(false);
    win.contentView.addChildView(v);
    v.webContents.loadURL(pageUrl(page));
    return v;
  };
  overlay = mk("overlay");
  // the layer's own corners as round as chromium's popups (8 px): no see-through pixels at the corners
  overlay.setBorderRadius?.(8);
  status = mk("status");
  browser.onStatus = (id, url) => {
    const r = browser.rectOf(id);
    if (!r || !url) return status.setVisible(false);
    const w = Math.min(Math.max(80, url.length * 6.6 + 26), Math.min(560, r.w - 12));
    status.setBounds({ x: Math.round(r.x + 4), y: Math.round(r.y + r.h - 28), width: Math.round(w), height: 24 });
    emit(["status"], "status", url);
    status.setVisible(true);
    raise(status);
    if (overlayOn) raise(overlay);
  };

  // the commands. only our own pages may call them (websites can't, they have no window.eywa either)
  ipcMain.handle("eywa:cmd", async (e, cmd, args) => {
    if (!isOwn(e.senderFrame?.url ?? "")) throw new Error("not allowed");
    const f = C[cmd];
    if (!f) {
      console.warn("eywa: not there yet:", cmd);
      return null;
    }
    return f(args ?? {}, e);
  });
  ipcMain.on("eywa:drag-end", stopDrag);
  // the scripts a website gets before its own (only tabs, not sign-in windows)
  ipcMain.on("eywa:page-init", (e) => {
    if (browser.idOf(e.sender) == null) return (e.returnValue = "");
    const url = e.senderFrame?.url ?? e.sender.getURL();
    // shields' page part (adblock-rust's hide rules and scriptlets) before the page's own scripts
    const cosm = nativeShields && store.settings.shields && siteShieldsOn(url) ? SN.pageCode(url) : "";
    e.returnValue = pageInit(store.settings) + (cosm ? `\n${cosm}` : "");
  });
  // messages from those scripts
  ipcMain.on("eywa:page-msg", (e, raw) => {
    const id = browser.idOf(e.sender);
    if (id == null) return;
    let m;
    try {
      m = JSON.parse(raw);
    } catch {
      return;
    }
    const source = e.sender.getURL();
    if (m.__eywa === "popup") popupMessage(id, source, m);
    else if (m.__eywa === "dl" && /^https?:/.test(m.url ?? "")) e.sender.downloadURL(m.url);
    else if (m.__eywa === "adwall") adwallMessage(id, source);
    else if (m.__eywa === "cosm" && nativeShields) {
      const css = SN.genericCss(m);
      if (css) e.sender.insertCSS(css, { cssOrigin: "user" }).catch(() => {});
    }
  });
  // a page's alert / confirm / prompt: eywa's popup, the page waits for the answer
  ipcMain.on("eywa:dialog", (e, d) => {
    const id = browser.idOf(e.sender);
    if (id == null) return (e.returnValue = d.kind === "confirm" ? false : null);
    if (id !== browser.active) browser.activate(id);
    const key = ask((ok, text) => (e.returnValue = d.kind === "prompt" ? (ok ? (text ?? "") : null) : !!ok));
    const r = browser.rectOf(id) ?? browser.bounds;
    const lines = Math.min(10, Math.ceil(String(d.message).length / 52) + (String(d.message).match(/\n/g)?.length ?? 0));
    const h = 124 + lines * 21 + (d.kind === "prompt" ? 52 : 0);
    openOverlay({ kind: "dialog", dialog: { id: key, tab: id, kind: d.kind, message: String(d.message).slice(0, 2000), value: d.value, site: d.site } }, r.x + r.w / 2 - 220, r.y + 10, 440, h);
  });

  // permissions: remembered answers, else eywa's question under the address bar
  const NAMES = { media: null, geolocation: "location", notifications: "notifications", midi: "midi", midiSysex: "midi", "clipboard-read": "clipboard", "clipboard-sanitized-write": "clipboard", fullscreen: "fine", pointerLock: "fine", "window-management": "windows", "idle-detection": "other", "storage-access": "fine", "top-level-storage-access": "fine", "keyboardLock": "fine", "speaker-selection": "fine", openExternal: "external", fileSystem: "files" };
  const onPermission = (wc, perm, cb, details) => {
    if (isOwn(details?.requestingUrl ?? wc?.getURL?.() ?? "")) return cb(perm === "media" || perm.startsWith("clipboard") || perm === "notifications");
    let name = NAMES[perm];
    if (perm === "media") name = (details?.mediaTypes ?? []).includes("video") ? "camera" : "microphone";
    if (name === "fine" || name === "clipboard") return cb(true);
    if (!name || name === "external" || name === "other") return cb(false);
    if (name === "notifications" && store.settings.custom?.noAskNotify) return cb(false);
    const site = siteOf(details?.requestingUrl ?? wc.getURL()) ?? "";
    const known = store.settings.permissions[`${site}|${name}`];
    if (known != null) return cb(!!known);
    const id = browser.idOf(wc);
    if (id == null) return cb(false);
    const key = ask((allow) => cb(!!allow));
    const r = browser.rectOf(id) ?? browser.bounds;
    openOverlay({ kind: "permission", permission: { id: key, tab: id, kind: name, site } }, r.x + 8, r.y + 4, 340, 236);
  };
  for (const s of [ses, privSes]) {
    s.setPermissionRequestHandler(onPermission);
    s.setPermissionCheckHandler((wc, perm, origin) => {
      if (isOwn(origin)) return true;
      const n = perm === "media" ? null : NAMES[perm];
      if (n === "fine" || n === "clipboard") return true;
      const site = siteOf(origin) ?? "";
      return store.settings.permissions[`${site}|${n ?? perm}`] === true;
    });
    // downloads into the downloads folder, with eywa's list
    s.on("will-download", (_e, item) => {
      const file = browser.uniquePath(item.getFilename());
      item.setSavePath(file);
      const d = addDownload({ url: item.getURL(), name: path.basename(file), path: file, state: "running", got: 0, total: item.getTotalBytes() || undefined });
      running.set(d.id, item);
      let last = 0;
      item.on("updated", () => {
        d.got = item.getReceivedBytes();
        d.total = item.getTotalBytes() || d.total;
        if (Date.now() - last > 250) {
          last = Date.now();
          emitAll("downloads", downloads);
        }
      });
      item.once("done", (_e2, st) => {
        running.delete(d.id);
        d.state = st === "completed" ? "done" : "failed";
        d.got = item.getReceivedBytes();
        saveDownloads();
        emitAll("downloads", downloads);
      });
      // the downloads popup under its button
      emitAll("overlay-msg", { type: "download-started", id: d.id });
    });
  }

  // real chrome extensions: tabs, popups, the web store
  try {
    const { ElectronChromeExtensions } = require("electron-chrome-extensions");
    extensions = new ElectronChromeExtensions({
      session: ses,
      createTab: async (d) => {
        const id = browser.open(d.url ?? "eywa://newtab", d.active !== false);
        return [browser.view(id).webContents, win];
      },
      selectTab: (wc) => {
        const id = browser.idOf(wc);
        if (id != null) browser.activate(id);
      },
      removeTab: (wc) => {
        const id = browser.idOf(wc);
        if (id != null) browser.close(id);
      },
      createWindow: async (d) => {
        const id = browser.open(Array.isArray(d.url) ? d.url[0] : (d.url ?? "eywa://newtab"), true);
        void id;
        return win;
      },
      assignTabDetails: (details, wc) => {
        const id = browser.idOf(wc);
        const t = id != null ? browser.tab(id) : null;
        if (t) {
          details.discarded = t.asleep;
          details.groupId = t.group ?? -1;
          details.pinned = t.pinned;
        }
      },
    });
    ElectronChromeExtensions.handleCRXProtocol(ses);
    // extensions only see normal tabs: private and tor tabs have their own session, without extensions
    browser.onTab = (id, v) => {
      if (v.webContents.session === ses) extensions.addTab(v.webContents, win);
    };
    const origActivate = browser.activate.bind(browser);
    browser.activate = (id) => {
      const prev = browser.active;
      const pt = prev != null ? browser.tab(prev) : null;
      if (pt && prev !== id && pt.audible && store.settings.custom?.autoPip !== false) {
        browser.view(prev)?.webContents.executeJavaScript(`(() => { const v = [...document.querySelectorAll("video")].find((v) => !v.paused && v.readyState > 2 && v.videoWidth > 200); if (v && !document.pictureInPictureElement) v.requestPictureInPicture().catch(() => {}); })()`, true).catch(() => {});
      }
      // back to it: the video comes home
      browser.view(id)?.webContents.executeJavaScript("document.pictureInPictureElement && document.exitPictureInPicture()", true).catch(() => {});
      origActivate(id);
      const v = browser.view(id);
      if (v && v.webContents.session === ses) extensions.selectTab(v.webContents);
    };
    // unpacked extensions from "load unpacked" come back after a restart
    for (const p of store.settings.custom?.extUnpacked ?? []) {
      if (fs.existsSync(p)) await ses.extensions.loadExtension(p, { allowFileAccess: true }).catch(() => {});
    }
    const { installChromeWebStore } = require("electron-chrome-web-store");
    await installChromeWebStore({ session: ses, extensionsPath: path.join(DATA, "Extensions"), autoUpdate: true });
  } catch (e) {
    console.error("extensions:", e.message);
  }

  win.loadURL(pageUrl("shell"));
  win.on("resize", () => {
    browser.layout();
    placeOverlay(false);
  });
  win.on("maximize", () => emitAll("maximized", true));
  win.on("unmaximize", () => emitAll("maximized", false));
  win.on("close", () => browser.saveSession());
  setInterval(() => browser.saveSession(), 5000);
  setInterval(() => browser.sleepIdle(), 60_000);
  setInterval(() => store.saveStats(), 30_000);

  // tabs from last time, or a new tab
  setTimeout(() => {
    const urls = process.argv.slice(1).filter((a) => /^https?:\/\//.test(a));
    const s = store.loadSession();
    let n = 0;
    const startPages = store.settings.custom?.startMode === "pages" ? (store.settings.custom.startPages ?? []).filter((u) => /^https?:\/\//.test(u)).slice(0, 20) : [];
    if (startPages.length && !PRIVATE_WINDOW) {
      startPages.forEach((u, i) => browser.open(u, i === 0));
      n = startPages.length;
    } else if (store.settings.restore_session && !PRIVATE_WINDOW) {
      const known = store.settings.workspaces.map((w) => w.id);
      browser.groups = s.groups ?? [];
      browser.nextGroup = browser.groups.reduce((m, g) => Math.max(m, g.id), 0) + 1;
      s.tabs.slice(0, 40).forEach((u, i) => {
        const ws = known.includes(s.workspaces?.[i]) ? s.workspaces[i] : known[0];
        browser.open(u, i === s.active, { workspace: ws, group: s.tab_groups?.[i] ?? null, asleep: i !== s.active });
        n++;
      });
      if (known.includes(s.workspace)) browser.workspace = s.workspace;
    }
    for (const u of urls) browser.open(u, true);
    const appUrl = process.argv.find((a) => a.startsWith("--app="));
    if (appUrl) {
      openAppWindow(appUrl.slice(6));
      win.minimize();
    }
    if (n === 0 && urls.length === 0) browser.open("eywa://newtab", true);
    startShields();
    spellLanguages();
    // tests only (EYWA_TEST=script.js, never set in a real install): a script drives the window
    if (process.env.EYWA_TEST && !app.isPackaged) require(process.env.EYWA_TEST)({ C, browser, win, overlay, status, emitAll, openOverlay, extensions });
  }, 250);
});

app.on("second-instance", (_e, argv) => {
  const appUrl = argv.find((a) => a.startsWith("--app="));
  if (appUrl) return openAppWindow(appUrl.slice(6));
  const urls = argv.filter((a) => /^https?:\/\//.test(a));
  for (const u of urls) browser?.open(u, true);
  if (win) {
    if (win.isMinimized()) win.restore();
    win.focus();
  }
});
app.on("window-all-closed", () => app.quit());
app.on("before-quit", () => {
  browser?.saveSession();
  store?.saveStats();
});

module.exports = { DEV, internalPage };
