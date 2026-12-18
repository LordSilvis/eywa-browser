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
const { pageInit, eqConfig, PW_JS } = require("./pagejs");
const { Vault, csvLogins, importFromEywa } = require("./passwords");

const ROOT = path.join(__dirname, "..");
const APP_DIR = path.join(ROOT, "app");
const PRELOAD = path.join(__dirname, "preload.js");
const PRIVATE_WINDOW = process.argv.includes("--private");
// a private window with tor (brave's "new private window with tor"): every page in it goes through tor
const TOR_WINDOW = PRIVATE_WINDOW && process.argv.includes("--tor");
const torMod = require("./tor");
let torNext = null;

// the beta lives next to eywa (like discord's ptb / canary): its own folder, so both can run at the same time and
// never write each other's files. on its first start it takes a copy of eywa's settings, history, bookmarks and tabs.
// chromium's own profile (cookies, cache, extensions) goes in a folder of its own inside it
// profiles, like chrome's: each one is its own folder (settings, history, passwords, cookies, extensions) and its own
// process with its own window. the first one is the main folder; more live in Profiles/<id>
const BASE = path.join(app.getPath("appData"), "lol.eywa.chromium");
const PROFILE = (() => {
  const a = process.argv.find((x) => x.startsWith("--profile="));
  const id = a ? a.slice(10) : "";
  return /^[a-z0-9]{1,16}$/.test(id) && id !== "default" ? id : "";
})();
const DATA = PROFILE ? path.join(BASE, "Profiles", PROFILE) : BASE;
const OLD = path.join(app.getPath("appData"), "lol.eywa.browser");
if (!PROFILE && !fs.existsSync(DATA) && fs.existsSync(OLD)) {
  fs.mkdirSync(DATA, { recursive: true });
  for (const f of ["settings.json", "eywa.db", "session.json", "stats.json"]) {
    try {
      fs.copyFileSync(path.join(OLD, f), path.join(DATA, f));
    } catch {
      /* not there */
    }
  }
}
fs.mkdirSync(DATA, { recursive: true });
app.setPath("userData", DATA);
app.setPath("sessionData", path.join(DATA, "chromium"));
app.setName("Eywa Chromium");
// another profile gets its own taskbar button
if (process.platform === "win32") app.setAppUserModelId(PROFILE ? `lol.eywa.chromium.${PROFILE}` : "lol.eywa.chromium");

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

protocol.registerSchemesAsPrivileged([
  { scheme: "eywa-app", privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true, codeCache: true } },
  // the line extension service workers use to reach chrome.* apis (main/crx-sw.js)
  { scheme: "eywa-crx", privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true, allowServiceWorkers: true } },
]);

if (!PRIVATE_WINDOW && !app.requestSingleInstanceLock()) app.quit();

let win = null;
let store = null;
let browser = null;
let overlay = null;
let status = null;
let extensions = null;
let crxApi = null; // chrome apis eywa adds (bookmarks, history, downloads, sidePanel …), main/crx-apis.js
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
  const quiet = ["suggest", "tabcard", "toast", "tip", "sitenote", "winnote", "pwfill", "pkfill", "tabswitch", "groupcard"].includes(p.kind);
  if (!quiet) overlay.webContents.focus();
}

/** a view to the top of the window (later children draw above earlier ones) */
function raise(v) {
  if (!win || !v) return;
  win.contentView.addChildView(v);
}
function raiseLayers() {
  webpanel?.raise();
  if (status?.getVisible()) raise(status);
  if (overlayOn) raise(overlay);
}
// the sidebar's web panel (4how, sites, extension side panels); its commands are further down, with the others
let webpanel = null;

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
  const id = browser.open(url ? require("./urls").resolveInput(url, store, !!priv) : TOR_WINDOW ? "eywa://tor" : "eywa://newtab", !background, { private: priv || PRIVATE_WINDOW });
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
C.tab_reopen = ({ index } = {}) => browser.reopen(index == null ? undefined : Number(index));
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
// chromium's high memory usage note: the tab you're on uses a lot (checked every 20 seconds, cheap: one metrics call)
const HIGH_MEM = 1.2 * 1024 ** 3;
let highMem = null;
setInterval(() => {
  if (!browser || browser.active == null) return;
  const wc = view(browser.active)?.webContents;
  if (!wc || wc.isDestroyed()) return;
  const m = app.getAppMetrics().find((x) => x.pid === wc.getOSProcessId());
  const bytes = m ? m.memory.workingSetSize * 1024 : 0;
  const now = bytes > HIGH_MEM ? { id: browser.active, bytes } : null;
  if (JSON.stringify(now?.id) !== JSON.stringify(highMem?.id)) emit(["ui"], "high-memory", now);
  highMem = now;
}, 20_000).unref?.();
// "about this page": the domain's registration from the public rdap registry (asked only when you open it), and
// your own first visit from history
C.site_about = async ({ url }) => {
  const host = new URL(String(url)).hostname.replace(/^www\./, "");
  const parts = host.split(".");
  // the registrable part, roughly: two labels, three for co.uk-style endings
  const domain = parts.slice(/^(co|com|org|net|gov|ac|edu)$/.test(parts[parts.length - 2] ?? "") && parts.length > 2 ? -3 : -2).join(".");
  const h = store.db.prepare("SELECT MIN(at) AS first, COUNT(*) AS n FROM history WHERE url LIKE ? OR url LIKE ?").get(`%://${host}/%`, `%://www.${host}/%`);
  const out = { domain, registered: null, registrar: null, country: null, firstVisit: h?.first ?? null, visits: h?.n ?? 0 };
  if (TOR_WINDOW || !/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(domain)) return out;
  try {
    const r = await net.fetch(`https://rdap.org/domain/${encodeURIComponent(domain)}`, { headers: { accept: "application/rdap+json" } });
    if (r.ok) {
      const j = await r.json();
      const reg = (j.events ?? []).find((e) => e.eventAction === "registration");
      if (reg?.eventDate) out.registered = Date.parse(reg.eventDate) || null;
      const ent = (j.entities ?? []).find((e) => (e.roles ?? []).includes("registrar"));
      const fn = ent?.vcardArray?.[1]?.find((x) => x[0] === "fn");
      if (fn) out.registrar = String(fn[3]).slice(0, 80);
      const adr = ent?.vcardArray?.[1]?.find((x) => x[0] === "adr");
      const c = adr?.[3]?.at?.(-1);
      if (typeof c === "string" && c) out.country = c.slice(0, 40);
    } else out.error = r.status === 404 ? "This kind of domain isn't in the public registry" : `The registry answered ${r.status}`;
  } catch {
    out.error = "The registry isn't reachable right now";
  }
  return out;
};
// lens with 4how (chromium's "search with google lens", the area way): a still of the page to draw a box on; the box
// is copied as a picture and its text goes to 4how
let lensShot = null;
C.lens_start = async () => {
  const wc = view(browser.active)?.webContents;
  if (!wc) return null;
  const img = await wc.capturePage();
  lensShot = { img, tab: browser.active };
  return img.resize({ width: Math.min(1600, img.getSize().width), quality: "good" }).toDataURL();
};
C.lens_area = async ({ x, y, w, h }) => {
  if (!lensShot) return null;
  const { img, tab } = lensShot;
  lensShot = null;
  const wc = view(tab)?.webContents;
  const z = wc?.getZoomFactor?.() ?? 1;
  const size = img.getSize();
  const r = browser.rectOf(tab);
  const sx = size.width / (r?.w || size.width);
  const crop = { x: Math.round(x * sx), y: Math.round(y * sx), width: Math.max(1, Math.round(w * sx)), height: Math.max(1, Math.round(h * sx)) };
  try {
    clipboard.writeImage(img.crop(crop));
  } catch {}
  const code = `(() => {
  const box = { l: ${x / z}, t: ${y / z}, r: ${(x + w) / z}, b: ${(y + h) / z} };
  const out = [];
  const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  let n;
  while ((n = walk.nextNode()) && out.join(" ").length < 3000) {
    if (!n.textContent.trim()) continue;
    range.selectNodeContents(n);
    const q = range.getBoundingClientRect();
    if (q.right > box.l && q.left < box.r && q.bottom > box.t && q.top < box.b) out.push(n.textContent.trim());
  }
  const imgs = [...document.images].filter((i) => { const q = i.getBoundingClientRect(); return q.right > box.l && q.left < box.r && q.bottom > box.t && q.top < box.b && q.width > 40; }).map((i) => i.currentSrc || i.src).filter((u) => /^https?:/.test(u)).slice(0, 2);
  return { text: out.join(" ").replace(/\\s+/g, " ").slice(0, 3000), imgs, page: location.href };
})()`;
  const got = wc ? await wc.executeJavaScriptInIsolatedWorld(1997, [{ code }]).catch(() => null) : null;
  const text = got?.text?.trim();
  const q = text ? `About this part of ${got.page}:\n"${text.slice(0, 1500)}"${got.imgs?.length ? `\nPictures in it: ${got.imgs.join(" ")}` : ""}\nExplain it and find more about it.` : got?.imgs?.length ? `What's in this picture, and where is it from? ${got.imgs[0]}` : null;
  if (q) emitAll("overlay-msg", { type: "ask", q });
  return { copied: true, asked: !!q };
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
/** reading mode in the side panel (chromium's): the page's article as plain blocks of text, read in a world of its
 * own so the page can't change what comes back. only text leaves the page, never its html */
C.reader_extract = async ({ id }) => {
  const t = browser.tab(tabOrActive(id));
  const wc = view(tabOrActive(id))?.webContents;
  if (!t || !wc || !/^https?:/.test(t.url)) return null;
  const lib = fs.readFileSync(path.join(ROOT, "assets", "Readability.js"), "utf8");
  const code = `${lib}
(() => {
  const a = new Readability(document.cloneNode(true), { charThreshold: 300 }).parse();
  if (!a) return null;
  const box = document.createElement("div");
  box.innerHTML = a.content;
  const out = [];
  const walk = (n) => {
    for (const c of n.children) {
      const tag = c.tagName.toLowerCase();
      const text = c.textContent.replace(/\\s+/g, " ").trim();
      if (/^h[1-6]$/.test(tag)) { if (text) out.push(["h", text]); }
      else if (tag === "p" || tag === "blockquote" || tag === "pre") { if (text) out.push([tag === "p" ? "p" : "q", text]); }
      else if (tag === "ul" || tag === "ol") { for (const li of c.querySelectorAll(":scope > li")) { const x = li.textContent.replace(/\\s+/g, " ").trim(); if (x) out.push(["li", x]); } }
      else if (tag === "img" || tag === "figure" || tag === "picture") {}
      else walk(c);
      if (out.length > 600) return;
    }
  };
  walk(box);
  return { title: String(a.title || document.title).slice(0, 300), byline: String(a.byline || "").slice(0, 200), site: location.hostname, blocks: out.slice(0, 600).map(([k, v]) => [k, v.slice(0, 4000)]) };
})()`;
  return wc.executeJavaScriptInIsolatedWorld(1999, [{ code }]).catch(() => null);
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
// the sharing hub's screenshot: a still to draw on (shot_start), then copied or saved (shot_save)
C.shot_start = async () => {
  const wc = view(browser.active)?.webContents;
  if (!wc) return null;
  const img = await wc.capturePage();
  return img.toDataURL();
};
C.shot_save = ({ data, copy }) => {
  if (!/^data:image\/png;base64,/.test(String(data))) throw new Error("not a picture");
  const img = nativeImage.createFromDataURL(String(data));
  if (copy) return clipboard.writeImage(img);
  const file = browser.uniquePath(`Screenshot ${new Date().toISOString().slice(0, 19).replace(/[T:]/g, "-")}.png`);
  fs.writeFileSync(file, img.toPNG());
  addDownload({ url: "", name: path.basename(file), path: file, state: "done", total: fs.statSync(file).size });
  return file;
};
C.save_url = ({ url }) => {
  const wc = view(null)?.webContents ?? win.webContents;
  wc.downloadURL(url);
};
// a qr code in a picture on the page (right-click → "read qr code"): the picture is read here, its link shown
C.qr_read = async ({ src }) => {
  let img;
  if (String(src).startsWith("data:image/")) img = nativeImage.createFromDataURL(src);
  else {
    const r = await net.fetch(String(src), { session: browser.ses });
    if (!r.ok) throw new Error("That picture couldn't be loaded");
    img = nativeImage.createFromBuffer(Buffer.from(await r.arrayBuffer()));
  }
  if (img.isEmpty()) throw new Error("That isn't a picture Eywa can read");
  let { width, height } = img.getSize();
  if (width > 1600) {
    img = img.resize({ width: 1600 });
    ({ width, height } = img.getSize());
  }
  // bgra → rgba for the decoder
  const bgra = img.toBitmap();
  const rgba = new Uint8ClampedArray(bgra.length);
  for (let i = 0; i < bgra.length; i += 4) {
    rgba[i] = bgra[i + 2];
    rgba[i + 1] = bgra[i + 1];
    rgba[i + 2] = bgra[i];
    rgba[i + 3] = bgra[i + 3];
  }
  const code = require("jsqr")(rgba, width, height);
  return code ? String(code.data).slice(0, 2000) : null;
};
// "translate this paragraph": the text of the block under the mouse
C.para_text = async ({ tab, x, y }) => {
  const wc = view(tabOrActive(tab))?.webContents;
  if (!wc) return null;
  const code = `(() => { const e = document.elementFromPoint(${Number(x) || 0}, ${Number(y) || 0}); const b = e && e.closest("p,li,blockquote,h1,h2,h3,h4,td,dd,figcaption,article,section,div"); return b ? b.innerText.trim().slice(0, 4000) : null; })()`;
  return wc.executeJavaScriptInIsolatedWorld(1993, [{ code }]).catch(() => null);
};
// "read aloud from here": the selection and the text after it, in the system's voice, inside the page
C.read_aloud = async ({ tab }) => {
  const wc = view(tabOrActive(tab))?.webContents;
  if (!wc) return;
  const code = `(() => {
  if (speechSynthesis.speaking) { speechSynthesis.cancel(); return "stopped"; }
  const sel = getSelection();
  let node = sel.rangeCount ? sel.getRangeAt(0).startContainer : document.body;
  let el = node.nodeType === 1 ? node : node.parentElement;
  const blocks = [];
  const first = sel.toString().trim();
  if (first) blocks.push(first);
  let b = el.closest("p,li,h1,h2,h3,h4,blockquote,td,div") ?? el;
  const all = [...document.querySelectorAll("p,li,h1,h2,h3,h4,blockquote")];
  let i = all.indexOf(b);
  for (let j = i + 1; j < all.length && blocks.length < 60; j++) { const t = all[j].innerText.trim(); if (t) blocks.push(t); }
  if (!blocks.length) blocks.push(document.body.innerText.slice(0, 3000));
  const lang = document.documentElement.lang || navigator.language;
  for (const t of blocks) { const u = new SpeechSynthesisUtterance(t.slice(0, 1500)); u.lang = lang; speechSynthesis.speak(u); }
  return "reading";
})()`;
  return wc.executeJavaScriptInIsolatedWorld(1994, [{ code }]).catch(() => null);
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
  if (old.energy_saver !== store.settings.energy_saver) applyEnergy();
  if (old.secure_dns !== store.settings.secure_dns) applyDns();
  if (old.mute_background && !store.settings.mute_background) {
    for (const tid of autoMuted) browser.view(tid)?.webContents.setAudioMuted(false);
    autoMuted.clear();
  }
  // a synced setting changed here: the next sync round takes it to the other pcs
  if (syncer && SYNC_KEYS.some((k) => JSON.stringify(old[k]) !== JSON.stringify(store.settings[k]))) syncer.touchedSettings();
  emitAll("settings", store.settings);
};
/** chromium's "use secure dns": dns over https with a provider you pick (automatic = your own provider's, if it can) */
const DOH = { cloudflare: "https://chrome.cloudflare-dns.com/dns-query", quad9: "https://dns.quad9.net/dns-query", google: "https://dns.google/dns-query{?dns}", nextdns: "https://chromium.dns.nextdns.io" };
function applyDns() {
  const m = store?.settings?.secure_dns ?? "auto";
  try {
    if (m === "off") app.configureHostResolver({ secureDnsMode: "off" });
    else if (DOH[m]) app.configureHostResolver({ secureDnsMode: "secure", secureDnsServers: [DOH[m]] });
    else app.configureHostResolver({ secureDnsMode: "automatic" });
  } catch (e) {
    console.error("eywa: secure dns", e?.message ?? e);
  }
}
/** chromium's energy saver: while it's on, tabs draw at most 30 frames a second and the ones in the background
 * at 1 (video keeps playing). "unplugged" follows the power cable */
let energyOn = false;
function applyEnergy() {
  if (!store) return;
  const { powerMonitor } = require("electron");
  const m = store.settings.energy_saver ?? "off";
  const on = m === "always" || (m === "unplugged" && powerMonitor.isOnBatteryPower());
  if (on === energyOn && !applyEnergy.first) return;
  applyEnergy.first = false;
  energyOn = on;
  for (const wc of webContents.getAllWebContents()) {
    try {
      if (!wc.isDestroyed() && wc.getType() !== "backgroundPage") wc.setFrameRate(on ? 30 : 60);
    } catch {}
  }
  emitAll("energy", on);
}
applyEnergy.first = true;
app.whenReady().then(() => {
  const { powerMonitor } = require("electron");
  powerMonitor.on("on-battery", applyEnergy);
  powerMonitor.on("on-ac", applyEnergy);
  app.on("web-contents-created", (_e, wc) => wc.once("did-start-loading", () => energyOn && !wc.isDestroyed() && wc.setFrameRate(30)));
  applyEnergy();
});
C.energy_state = () => energyOn;
let syncer = null;
const SYNC_KEYS = ["search", "shields", "shields_off", "show_bookmarks_bar", "theme", "tabs", "show_stats", "show_home", "memory_saver", "energy_saver", "site_theme", "block_cookie_banners", "compact", "workspaces", "panels", "show_sidebar", "animations", "strip_tracking", "ask_download", "custom", "profile"];
const syncCmd = (name) => (a) => {
  if (!syncer) throw new Error("sync isn't ready");
  return syncer.commands[name](a ?? {});
};
for (const n of ["sync_status", "sync_new_code", "sync_code", "sync_now", "sync_start", "sync_stop", "sync_devices", "sync_send_tab"]) C[n] = syncCmd(n);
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
C.app_info = () => ({ channel: "beta", version: app.getVersion(), downloadsDir: browser.downloadsDir, os: process.platform === "win32" ? "windows" : process.platform === "darwin" ? "macos" : process.platform, portable: false, everyone: false, downloads: browser.downloadsDir, privateWindow: PRIVATE_WINDOW, torWindow: TOR_WINDOW, engine: "chromium", chromium: process.versions.chrome });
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
C.tor_status = () => (TOR_WINDOW ? torMod.status() : { running: false, progress: 0, ready: false, error: null });
C.tor_take_next = () => {
  const u = torNext;
  torNext = null;
  return u;
};
C.tab_new_tor = ({ url } = {}) => (TOR_WINDOW ? C.tab_new({ url: url || "eywa://tor" }) : C.window_private({ tor: true, url: /^https?:\/\//.test(String(url ?? "")) ? url : undefined }));
// tor's "new identity": new circuits, the tabs start over
C.tor_new_identity = async () => {
  if (!TOR_WINDOW) return;
  await browser.ses.closeAllConnections?.();
  await browser.ses.clearStorageData();
  await torMod.restart({ dataDir: path.join(BASE, "tor-data"), ses: browser.ses, emit: (st) => emitAll("tor", st) });
  for (const t of [...browser.tabs]) C.tab_close({ id: t.id });
  browser.open("eywa://tor", true);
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
  if (on) syncer?.addedBookmark(url);
  else syncer?.removedBookmark(url);
  emitAll("bookmarks", store.bookmarks());
  crxApi?.bookmarkToggled(url, on);
  return on;
};
C.bookmark_edit = ({ id, title, url }) => {
  store.editBookmark(id, title, url);
  emitAll("bookmarks", store.bookmarks());
};
C.bookmark_delete = ({ id }) => {
  const b = store.bookmarks().find((x) => x.id === id);
  store.deleteBookmark(id);
  if (b) syncer?.removedBookmark(b.url);
  emitAll("bookmarks", store.bookmarks());
};
const bmChanged = () => {
  emitAll("bookmarks", store.bookmarks());
  emitAll("bookmark-folders", store.folders());
};
C.bookmark_folders = () => store.folders();
C.bookmark_folder_new = ({ name, ids }) => {
  const id = store.folderNew(name);
  const f = store.folders().find((x) => x.id === id);
  for (const b of ids ?? []) store.moveBookmark(Number(b), f.name);
  bmChanged();
  return f;
};
C.bookmark_folder_rename = ({ id, name }) => {
  store.folderRename(Number(id), name);
  bmChanged();
};
C.bookmark_folder_delete = ({ id }) => {
  store.folderDelete(Number(id));
  bmChanged();
};
C.bookmark_move = ({ id, folder }) => {
  store.moveBookmark(Number(id), folder ?? "");
  bmChanged();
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
  // open tabs that match (chromium's "switch to this tab"), not the one you're on
  const tabs = browser.tabs
    .filter((t) => t.id !== browser.active && /^https?:/.test(t.url) && (t.url.toLowerCase().includes(lower) || (t.title ?? "").toLowerCase().includes(lower)))
    .filter((t, i, all) => all.findIndex((x) => x.url === t.url) === i)
    .slice(0, 2)
    .map((t) => ({ id: t.id, url: t.url, title: t.title, icon: icons[hostOf(t.url)] ?? store.icons([hostOf(t.url)])[hostOf(t.url)] }));
  return { local, search: [], past: store.pastSearches(q, 3), tabs };
};
C.suggest_web = async ({ q }) => {
  // a tor window asks nobody: the request would leave the pc past tor, with what you typed
  if (TOR_WINDOW || store.settings.search_suggestions === false || !q?.trim()) return [];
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
  // an unconfirmed dangerous file doesn't stay on the disk when it leaves the list
  if (i >= 0 && downloads[i].temp) fs.rmSync(downloads[i].temp, { force: true });
  if (i >= 0) downloads.splice(i, 1);
  saveDownloads();
  emitAll("downloads", downloads);
};
const running = new Map(); // download id → its chromium item (cancel)
C.download_cancel = ({ id }) => running.get(id)?.cancel();
// chromium's dangerous downloads: risky kinds of files, and programs that came over plain http
const RISKY = new Set(["bat", "cmd", "com", "cpl", "hta", "jar", "js", "jse", "lnk", "msc", "pif", "ps1", "psm1", "reg", "scr", "vb", "vbe", "vbs", "ws", "wsf", "wsh", "inf", "application", "appref-ms", "gadget", "msh", "scf", "url", "xll", "xbap"]);
const PROGRAMS = new Set(["exe", "msi", "msix", "msixbundle", "appx", "appxbundle", "dll", "sys", "iso", "img", "vhd", "vhdx", "apk", "appimage", "deb", "rpm", "sh", "run", "dmg", "pkg"]);
function dangerOf(name, url, referrer) {
  const ext = (name.split(".").pop() || "").toLowerCase();
  if (RISKY.has(ext)) return "This type of file can harm your device";
  const plain = /^http:/i.test(url) || /^http:/i.test(referrer);
  if (PROGRAMS.has(ext) && plain) return "This file was sent over an unsafe connection and can harm your device";
  return null;
}
const settled = (d) => {
  saveDownloads();
  emitAll("downloads", downloads);
  crxApi?.downloadChanged(d);
};
// "keep": the file gets its real name
C.download_keep = ({ id }) => {
  const d = downloads.find((x) => x.id === Number(id));
  if (!d || d.state !== "dangerous" || !d.temp) return;
  const to = fs.existsSync(d.path) ? browser.uniquePath(path.basename(d.path)) : d.path;
  fs.renameSync(d.temp, to);
  Object.assign(d, { path: to, name: path.basename(to), state: "done" });
  delete d.temp;
  delete d.danger;
  settled(d);
};
// chromium's "deep scan", done here on the pc: the file's sha-256 and what it really is. a program dressed up as
// something else (a pdf.exe, an "image" that starts like a windows program), scripts and programs packed in a zip
C.download_scan = async ({ id }) => {
  const d = downloads.find((x) => x.id === Number(id));
  const file = d?.temp ?? d?.path;
  if (!d || !file || !fs.existsSync(file)) throw new Error("The file is gone.");
  const buf = await fs.promises.readFile(file);
  const sha256 = require("node:crypto").createHash("sha256").update(buf).digest("hex");
  const name = String(d.name || path.basename(file)).toLowerCase();
  const found = [];
  const EXEC = /\.(exe|scr|com|pif|bat|cmd|vbs|vbe|js|jse|wsf|wsh|ps1|msi|msp|hta|lnk|jar|dll|cpl|reg|appimage|sh|apk)$/;
  if (/\.(pdf|docx?|xlsx?|jpe?g|png|gif|mp4|mp3|txt|zip)\.[a-z0-9]+$/.test(name) && EXEC.test(name)) found.push("Its name hides that it's a program (two endings)");
  if (buf[0] === 0x4d && buf[1] === 0x5a && !/\.(exe|dll|scr|com|msi|sys|cpl)$/.test(name)) found.push("It's a Windows program, though its name says otherwise");
  if (/[\u202e\u202d]/.test(String(d.name))) found.push("Its name uses a hidden character that flips how it reads");
  if (buf[0] === 0x50 && buf[1] === 0x4b) {
    // a zip: the names in it, from the local file headers
    const inside = [];
    for (let i = 0; i < buf.length - 30 && inside.length < 500; i++) {
      if (buf[i] === 0x50 && buf[i + 1] === 0x4b && buf[i + 2] === 3 && buf[i + 3] === 4) {
        const n = buf.readUInt16LE(i + 26);
        inside.push(buf.slice(i + 30, i + 30 + n).toString("utf8").toLowerCase());
        i += 29 + n;
      }
    }
    const progs = inside.filter((x) => EXEC.test(x));
    if (progs.length) found.push(`It contains ${progs.length === 1 ? "a program" : `${progs.length} programs`}: ${progs.slice(0, 3).map((x) => x.split("/").pop()).join(", ")}`);
  }
  if (EXEC.test(name) && !found.length) found.push("It's a program: it can change anything on your PC if you run it");
  return { sha256, size: buf.length, found, safe: !found.length };
};
// "delete": gone from the disk
C.download_discard = ({ id }) => {
  const d = downloads.find((x) => x.id === Number(id));
  if (!d || d.state !== "dangerous") return;
  if (d.temp) fs.rmSync(d.temp, { force: true });
  Object.assign(d, { state: "failed", deleted: true });
  delete d.temp;
  settled(d);
};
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
  // chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }): the button opens the side panel
  if (page !== "options" && crxApi?.actionOpensPanel(e)) return;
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
// ctrl+tab with pictures (like edge and opera): hold ctrl, tab moves through your tabs by when you last used them,
// letting go of ctrl opens the picked one. esc stops
let tabSw = null;
function tabSwitch(i) {
  if (tabSw && i.type === "keyUp" && (i.key === "Control" || i.key === "Meta")) {
    const id = tabSw.list[tabSw.i];
    tabSw = null;
    closeOverlay();
    if (id != null) browser.activate(id);
    return true;
  }
  if (i.type !== "keyDown") return false;
  if (tabSw && i.key === "Escape") {
    tabSw = null;
    closeOverlay();
    return true;
  }
  if (!(i.control && i.key === "Tab") || store.settings.custom?.ctrlTabPreview === false) return false;
  if (!tabSw) {
    const ws = browser.tab(browser.active)?.workspace;
    const list = browser.tabs
      .filter((t) => t.workspace === ws || t.pinned)
      .sort((a, b) => (a.id === browser.active ? -1 : b.id === browser.active ? 1 : (b.seen ?? 0) - (a.seen ?? 0)))
      .slice(0, 12);
    if (list.length < 2) return false;
    if (browser.active != null) browser.snap(browser.active);
    tabSw = { list: list.map((t) => t.id), i: i.shift ? list.length - 1 : 1 };
    const tabs = list.map((t) => ({ id: t.id, title: t.title || t.url, url: t.url, thumb: browser.thumbs.get(t.id) ? `data:image/jpeg;base64,${browser.thumbs.get(t.id)}` : null }));
    const [ww, wh] = win.getContentSize();
    const cols = Math.min(tabs.length, 6);
    const w = Math.min(ww - 40, cols * 196 + 24);
    const h = Math.min(wh - 40, Math.ceil(tabs.length / 6) * 166 + 24);
    openOverlay({ kind: "tabswitch", tabs, sel: tabSw.i }, Math.round((ww - w) / 2), Math.round((wh - h) / 2), w, h);
  } else {
    tabSw.i = (tabSw.i + (i.shift ? -1 : 1) + tabSw.list.length) % tabSw.list.length;
    emit(["overlay"], "tabswitch-sel", tabSw.i);
  }
  return true;
}
// chromium's "recently closed" windows: the tabs eywa had open when it was last closed (also with "open the new tab
// page" at start, where they don't come back by themselves)
const LASTWIN = path.join(DATA, "last-window.json");
C.last_window = () => {
  if (store.settings.restore_session) return null;
  try {
    const j = JSON.parse(fs.readFileSync(LASTWIN, "utf8"));
    return Array.isArray(j.tabs) && j.tabs.length && !j.reopened ? { count: j.tabs.length, at: j.at } : null;
  } catch {
    return null;
  }
};
C.last_window_open = () => {
  const j = JSON.parse(fs.readFileSync(LASTWIN, "utf8"));
  for (const u of (j.tabs ?? []).filter((u) => /^https?:\/\//.test(u)).slice(0, 40)) browser.open(u, false);
  fs.writeFileSync(LASTWIN, JSON.stringify({ ...j, reopened: true }));
};
app.on("before-quit", () => {
  if (PRIVATE_WINDOW || !browser) return;
  const tabs = browser.tabs.filter((t) => !t.private && /^https?:/.test(t.url)).map((t) => t.url);
  if (tabs.length) fs.writeFileSync(LASTWIN, JSON.stringify({ tabs, at: Date.now() }));
});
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
/** an installed site in its own window, like chromium's app windows: a slim title bar of ours (the app's icon and
 * name, back, reload, ⋮ with "open in eywa chromium") over the page, the system's own window buttons on the right */
const appWins = new Map();
function openAppWindow(url) {
  if (!/^https?:\/\//.test(url)) return;
  const BAR = 38;
  const w = new BrowserWindow({
    width: 1100,
    height: 760,
    autoHideMenuBar: true,
    backgroundColor: "#1f2020",
    title: new URL(url).hostname,
    icon: path.join(ROOT, "build", "icon.png"),
    titleBarStyle: "hidden",
    titleBarOverlay: { color: "#1f2020", symbolColor: "#e3e3e3", height: BAR },
    webPreferences: { session: browser.ses, sandbox: true, contextIsolation: true, preload: PRELOAD },
  });
  w.loadURL("eywa-app://app/index.html#/appbar");
  const page = new WebContentsView({ webPreferences: { session: browser.ses, sandbox: true, contextIsolation: true } });
  page.setBackgroundColor("#ffffff");
  w.contentView.addChildView(page);
  const fit = () => {
    const [cw, ch] = w.getContentSize();
    page.setBounds({ x: 0, y: BAR, width: cw, height: Math.max(0, ch - BAR) });
  };
  fit();
  w.on("resize", fit);
  const pw = page.webContents;
  const tell = () => !w.isDestroyed() && w.webContents.send("eywa:event", "appbar", { url: pw.getURL(), title: pw.getTitle(), canBack: pw.navigationHistory.canGoBack(), icon: appWins.get(w.webContents.id)?.icon ?? null });
  appWins.set(w.webContents.id, { page, icon: null });
  pw.on("page-title-updated", (_e, t) => (w.setTitle(t), tell()));
  pw.on("did-navigate", tell);
  pw.on("did-navigate-in-page", tell);
  pw.on("page-favicon-updated", (_e, icons) => {
    const it = appWins.get(w.webContents.id);
    if (it && /^https:/.test(icons[0] ?? "")) it.icon = icons[0];
    tell();
  });
  w.webContents.on("did-finish-load", tell);
  pw.setWindowOpenHandler((d) => {
    browser.open(d.url, true);
    win.focus();
    return { action: "deny" };
  });
  w.on("closed", () => {
    appWins.delete(w.webContents.id);
    try {
      pw.close();
    } catch {}
  });
  pw.loadURL(url);
}
C.appbar_state = (_a, e) => {
  const it = appWins.get(e?.sender?.id);
  if (!it) return null;
  const pw = it.page.webContents;
  return { url: pw.getURL(), title: pw.getTitle(), canBack: pw.navigationHistory.canGoBack(), icon: it.icon };
};
C.appbar_action = ({ action }, e) => {
  const it = appWins.get(e?.sender?.id);
  if (!it) return;
  const pw = it.page.webContents;
  if (action === "back") pw.navigationHistory.goBack();
  else if (action === "reload") pw.reload();
  else if (action === "copy") clipboard.writeText(pw.getURL());
  else if (action === "open") {
    browser.open(pw.getURL(), true);
    win.show();
    win.focus();
  }
};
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
// chromium's reading list keeps how far you got: every 15 seconds the page you're reading tells its scroll position
setInterval(async () => {
  if (!browser || browser.active == null) return;
  const t = browser.tab(browser.active);
  const list = store?.settings?.custom?.readingList;
  const it = t && list?.find((x) => x.url === t.url);
  if (!it) return;
  const wc = view(browser.active)?.webContents;
  const f = await wc?.executeJavaScriptInIsolatedWorld(1996, [{ code: "Math.max(0, Math.min(1, scrollY / Math.max(1, document.documentElement.scrollHeight - innerHeight)))" }]).catch(() => null);
  if (typeof f !== "number" || Math.abs((it.progress ?? 0) - f) < 0.05) return;
  it.progress = Math.round(f * 100) / 100;
  if (f > 0.92) it.read = true;
  store.saveSettings();
  emitAll("settings", store.settings);
}, 15_000).unref?.();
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

// the sidebar's web panel (4how, sites, extension side panels)
C.webpanel_show = (a) => webpanel?.show(a);
C.webpanel_layout = (a) => webpanel?.layout(a);
C.webpanel_hide = () => webpanel?.hide();
C.webpanel_page = (a) => webpanel?.page(a);
C.webpanel_read = () => {
  const t = browser.tab(browser.active);
  if (!t || t.private) return;
  return webpanel?.read(view(browser.active)?.webContents);
};

// eywa://switch: eywa and eywa chromium share one small file (like discord's stable and ptb): where each is
// installed and which one opens. eywa (the tauri one) hands over to eywa chromium on start when "use" says so
const SWITCH = path.join(app.getPath("appData"), "lol.eywa.switch.json");
const switchRead = () => {
  try {
    const v = JSON.parse(fs.readFileSync(SWITCH, "utf8"));
    return v && typeof v === "object" && !Array.isArray(v) ? v : {};
  } catch {
    return {};
  }
};
const switchWrite = (v) => {
  try {
    fs.mkdirSync(path.dirname(SWITCH), { recursive: true });
    fs.writeFileSync(SWITCH + ".tmp", JSON.stringify(v, null, 2));
    fs.renameSync(SWITCH + ".tmp", SWITCH);
    return true;
  } catch {
    return false;
  }
};
// only eywa itself is ever started from that file: its file name says so and it exists
const classicExe = () => {
  const p = switchRead().classicExe;
  if (typeof p !== "string" || !path.isAbsolute(p)) return null;
  const n = path.basename(p).toLowerCase();
  if (!n.includes("eywa") || n.includes("chromium") || !(n.endsWith(".exe") || n.endsWith(".appimage") || n === "eywa" || n === "eywa-browser")) return null;
  try {
    return fs.statSync(p).isFile() ? p : null;
  } catch {
    return null;
  }
};
function switchNote() {
  if (!app.isPackaged) return;
  const v = switchRead();
  const exe = process.env.APPIMAGE || process.execPath;
  if (v.chromiumExe === exe && v.chromiumVersion === app.getVersion()) return;
  switchWrite({ ...v, chromiumExe: exe, chromiumVersion: app.getVersion() });
}
C.switch_state = () => ({ engine: "chromium", use: switchRead().use === "chromium" ? "chromium" : "classic", chromium: true, classic: !!classicExe(), chromiumVersion: app.getVersion() });
C.switch_set = ({ to }) => switchWrite({ ...switchRead(), use: to === "chromium" ? "chromium" : "classic" });
// back to eywa: it opens (with --classic, so it doesn't hand over again) and this one closes
C.switch_launch = () => {
  const exe = classicExe();
  if (!exe) throw new Error("Eywa isn't installed on this PC");
  require("child_process").spawn(exe, ["--classic"], { detached: true, stdio: "ignore" }).unref();
  if (switchRead().use !== "chromium") setTimeout(() => app.quit(), 600);
  return true;
};

// updates (main/updater.js)
let updates = null;
C.update_check = ({ fresh } = {}) => updates?.check(!!fresh) ?? null;
C.update_install = () => updates?.install();

// ── passwords (main/passwords.js) ──
let vault = null;
const pwAsk = new Map(); // "save password?" waiting: id → { site, url, user, pass }, only in memory
let pwNext = 1;
// a message from a page's password script. where it came from is chromium's word (the tab's url), not the page's
function pwMessage(tab, source, m) {
  if (PRIVATE_WINDOW || browser.tab(tab)?.private || store.settings.save_passwords === false || !vault?.ready()) return;
  if (!(source.startsWith("https://") || source.startsWith("http://localhost") || source.startsWith("http://127.0.0.1"))) return;
  const site = siteOf(source);
  if (!site) return;
  if (m.t === "save") {
    const user = String(m.user ?? "").trim().slice(0, 200);
    const pass = String(m.pass ?? "").slice(0, 500);
    if (!pass || vault.isNever(site)) return;
    const update = vault.check(site, user, pass);
    if (update === null) return;
    const id = pwNext++;
    pwAsk.set(id, { site, url: source, user, pass });
    // an unanswered question doesn't keep the password around forever
    setTimeout(() => pwAsk.delete(id), 10 * 60_000);
    emitAll("pw-ask", { id, tab, site, user, update });
  } else if (m.t === "focus") {
    const items = vault.forSite(site).slice(0, 8);
    if (items.length) emitAll("pw-suggest", { tab, site, x: Number(m.x) || 0, y: Number(m.y) || 0, w: Number(m.w) || 0, items });
  } else if (m.t === "blur" || m.t === "typing") emitAll("pw-blur", { tab });
}
const needVault = () => {
  if (!vault) throw new Error("passwords aren't ready");
  return vault;
};
C.pw_answer = ({ id, save, never, user }) => {
  const a = pwAsk.get(Number(id));
  pwAsk.delete(Number(id));
  if (!a) return;
  if (never) needVault().never(a.site);
  else if (save) needVault().saveLogin(a.site, a.url, typeof user === "string" ? user.trim() : a.user, a.pass);
};
// a saved login into the tab, only into the site it belongs to
C.pw_fill = async ({ tab, id }) => {
  const l = needVault().take(id);
  const t = browser.tab(Number(tab));
  if (!t || siteOf(t.url) !== l.site) throw new Error("that login belongs to another site");
  await view(Number(tab))?.webContents.executeJavaScript(`window.__eywaPwFill&&window.__eywaPwFill(${JSON.stringify(l.user)},${JSON.stringify(l.pass)})`);
};
C.pw_list = () => (vault ? { ...vault.list(), ready: vault.ready() } : { logins: [], never: [], ready: false });
C.pw_reveal = ({ id }) => needVault().reveal(id);
C.pw_edit = ({ id, user, password }) => needVault().edit(id, String(user ?? "").trim(), password || null);
C.pw_delete = ({ id }) => needVault().delete(id);
/** chromium's password checkup: is a saved password in a known leak? only the first 5 characters of its sha-1 leave
 * the pc (have i been pwned's k-anonymity range api), the full password and the hash never do */
C.pw_breach = async () => {
  const v = needVault();
  const { logins } = v.list();
  const byPrefix = new Map();
  const leaked = [];
  const seen = new Map();
  for (const l of logins) {
    const pass = v.reveal(l.id);
    if (!pass) continue;
    const h = require("node:crypto").createHash("sha1").update(pass).digest("hex").toUpperCase();
    const reused = seen.get(pass);
    seen.set(pass, (reused ?? 0) + 1);
    const pre = h.slice(0, 5);
    if (!byPrefix.has(pre)) byPrefix.set(pre, []);
    byPrefix.get(pre).push({ l, rest: h.slice(5) });
  }
  for (const [pre, list] of byPrefix) {
    const r = await net.fetch(`https://api.pwnedpasswords.com/range/${pre}`, { headers: { "Add-Padding": "true" } });
    if (!r.ok) throw new Error("the leak check isn't reachable right now");
    const hits = new Map((await r.text()).split("\n").map((x) => x.trim().split(":")).filter((x) => x[1] && x[1] !== "0").map(([k, n]) => [k, Number(n)]));
    for (const { l, rest } of list) if (hits.has(rest)) leaked.push({ id: l.id, site: l.site, user: l.user, count: hits.get(rest) });
  }
  const reused = [...seen.values()].filter((n) => n > 1).reduce((a, n) => a + n, 0);
  return { checked: logins.length, leaked, reused, at: Date.now() };
};
// chromium's "suggest strong password": 18 characters from the pc's own random source, filled into the password
// fields of the form you're in (the new one and its repeat); saving then goes the usual way when you sign up
C.pw_generate_fill = async ({ tab }) => {
  const wc = view(tabOrActive(tab))?.webContents;
  if (!wc) return;
  const ABC = "abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789-_.!?";
  const bytes = require("node:crypto").randomBytes(64);
  let pw = "";
  for (const b of bytes) if (b < 248 && pw.length < 18) pw += ABC[b % ABC.length];
  const code = `(() => {
  const pw = ${JSON.stringify(pw)};
  const a = document.activeElement;
  const scope = a?.form ?? document;
  const fields = [...scope.querySelectorAll("input[type=password]")].filter((f) => !f.disabled && f.offsetParent);
  const targets = fields.filter((f) => f === a || /new|confirm|repeat|again|wieder/i.test((f.autocomplete || "") + f.name + f.id)) ;
  for (const f of targets.length ? targets : [a].filter(Boolean)) {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(f, pw);
    f.dispatchEvent(new Event("input", { bubbles: true }));
    f.dispatchEvent(new Event("change", { bubbles: true }));
  }
  return true;
})()`;
  await wc.executeJavaScriptInIsolatedWorld(1995, [{ code }]).catch(() => {});
  return true;
};
C.pw_unnever = ({ site }) => needVault().unnever(String(site));
C.pw_add = ({ url, user, password }) => {
  const full = String(url).includes("://") ? String(url) : `https://${String(url).trim()}`;
  const site = /^https?:/.test(full) ? siteOf(full) : null;
  if (!site) throw new Error("That isn't a web address.");
  if (!password) throw new Error("The password is empty.");
  needVault().saveLogin(site, full, String(user ?? "").trim(), String(password));
};
C.pw_import_csv = ({ text }) => {
  if (String(text).length > 20_000_000) throw new Error("That file is too big.");
  let added = 0;
  let skipped = 0;
  for (const [url, user, pass] of csvLogins(text)) {
    const full = url.includes("://") ? url : `https://${url}`;
    const site = /^https?:/.test(full) ? siteOf(full) : null;
    try {
      if (!site) throw 0;
      needVault().saveLogin(site, full, user.trim(), pass, true);
      added++;
    } catch {
      skipped++;
    }
  }
  if (added) needVault().save();
  if (!added && !skipped) throw new Error("That doesn't look like a password export (it needs url and password columns).");
  return { added, skipped };
};

// ── profiles ──
const PROFILES = path.join(BASE, "profiles.json");
const PCOLORS = ["#20b8cd", "#8ab4f8", "#c58af9", "#f28b82", "#fdd663", "#81c995", "#ff8bcb", "#fcad70"];
const profilesRead = () => {
  let list = [];
  try {
    list = JSON.parse(fs.readFileSync(PROFILES, "utf8"));
  } catch {
    /* only the first one so far */
  }
  list = (Array.isArray(list) ? list : []).filter((p) => p && /^[a-z0-9]{1,16}$/.test(p.id));
  if (!list.some((p) => p.id === "default")) list.unshift({ id: "default", name: "Person 1", color: PCOLORS[0] });
  return list.map((p) => ({ id: p.id, name: String(p.name ?? "").slice(0, 40) || "Person", color: PCOLORS.includes(p.color) ? p.color : PCOLORS[0] }));
};
const profilesWrite = (list) => {
  fs.writeFileSync(PROFILES + ".tmp", JSON.stringify(list, null, 2));
  fs.renameSync(PROFILES + ".tmp", PROFILES);
  emitAll("profiles", { current: PROFILE || "default", list });
};
const profileLaunch = (id) => {
  const exe = process.env.APPIMAGE || process.execPath;
  const args = [...(app.isPackaged ? [] : [app.getAppPath()]), `--profile=${id}`];
  require("child_process").spawn(exe, args, { detached: true, stdio: "ignore" }).unref();
};
C.profiles_list = () => ({ current: PROFILE || "default", list: profilesRead(), colors: PCOLORS });
C.profile_new = ({ name, color }) => {
  const list = profilesRead();
  if (list.length >= 20) throw new Error("That's a lot of profiles. Remove one first.");
  let id;
  do id = require("crypto").randomBytes(4).toString("hex");
  while (list.some((p) => p.id === id));
  list.push({ id, name: String(name ?? "").trim().slice(0, 40) || `Person ${list.length + 1}`, color: PCOLORS.includes(color) ? color : PCOLORS[list.length % PCOLORS.length] });
  profilesWrite(list);
  profileLaunch(id);
  return id;
};
C.profile_edit = ({ id, name, color }) => {
  const list = profilesRead();
  const p = list.find((x) => x.id === String(id));
  if (!p) throw new Error("That profile is gone.");
  if (name != null) p.name = String(name).trim().slice(0, 40) || p.name;
  if (color != null && PCOLORS.includes(color)) p.color = color;
  profilesWrite(list);
};
// another profile opens in its own window (or comes to the front if it's open already)
C.profile_open = ({ id }) => {
  if (!profilesRead().some((p) => p.id === String(id))) throw new Error("That profile is gone.");
  if ((PROFILE || "default") === String(id)) return win?.focus();
  profileLaunch(String(id));
};
// gone with everything in it. not the first profile, not the one that's open here
C.profile_delete = ({ id }) => {
  const pid = String(id);
  if (pid === "default" || pid === PROFILE || !/^[a-z0-9]{1,16}$/.test(pid)) throw new Error("This profile can't be removed from here.");
  profilesWrite(profilesRead().filter((p) => p.id !== pid));
  fs.rm(path.join(BASE, "Profiles", pid), { recursive: true, force: true }, () => {});
};

// chromium's profile picker at start ("show on startup" is on by itself once there's a second profile)
const PICKER = path.join(BASE, "profile-picker.json");
const pickerShow = () => {
  try {
    return JSON.parse(fs.readFileSync(PICKER, "utf8")).show !== false;
  } catch {
    return true;
  }
};
const pickerWanted = () => profilesRead().length > 1 && pickerShow();
let pickerDone = null;
let pickerWin = null;
// the picker's own small window: at start (before eywa's window, resolves with the pick) or from "manage profiles"
function pickerWindow(ses) {
  const w = new BrowserWindow({ width: 820, height: 620, minWidth: 600, minHeight: 480, frame: false, show: false, resizable: true, maximizable: false, fullscreenable: false, backgroundColor: "#1f2020", title: "Eywa Chromium", icon: path.join(ROOT, "build", "icon.png"), webPreferences: { session: ses, preload: PRELOAD, sandbox: true, contextIsolation: true } });
  w.setMenuBarVisibility(false);
  w.once("ready-to-show", () => w.show());
  w.loadURL("eywa-app://app/index.html#/profile-picker");
  pickerWin = w;
  w.on("closed", () => pickerWin === w && (pickerWin = null));
  return w;
}
function showPicker(ses) {
  return new Promise((done) => {
    const w = pickerWindow(ses);
    let picked = null;
    pickerDone = (id) => {
      picked = id;
      w.close();
    };
    // the main window isn't there yet: the picker's few commands only, until it closes
    const ALLOWED = new Set(["profiles_list", "profile_new", "picker_pick", "picker_get", "picker_set", "picker_close", "picker_min", "picker_guest", "settings_get"]);
    ipcMain.handle("eywa:cmd", async (e, cmd, args) => {
      if (!isOwn(e.senderFrame?.url ?? "") || !ALLOWED.has(cmd)) throw new Error("not allowed");
      return C[cmd](args ?? {}, e);
    });
    w.on("closed", () => {
      ipcMain.removeHandler("eywa:cmd");
      pickerDone = null;
      setImmediate(() => done(picked));
    });
  });
}
C.picker_open = () => {
  if (pickerWin && !pickerWin.isDestroyed()) return pickerWin.focus();
  pickerWindow(browser.ses);
};
C.picker_pick = ({ id }) => {
  const pid = String(id);
  if (!profilesRead().some((p) => p.id === pid)) throw new Error("That profile is gone.");
  if (pickerDone) return pickerDone(pid);
  C.profile_open({ id: pid });
  pickerWin?.close();
};
C.picker_get = (_a, e) => ({ show: pickerShow(), inPicker: !!pickerWin && e?.sender === pickerWin.webContents, current: pickerDone ? null : PROFILE || "default" });
C.picker_set = ({ show }) => fs.writeFileSync(PICKER, JSON.stringify({ show: !!show }));
C.picker_close = () => (pickerDone ? pickerDone(null) : pickerWin?.close());
C.picker_min = () => pickerWin?.minimize();
// guest mode from the picker: a private window that keeps nothing
C.picker_guest = () => {
  const exe = process.env.APPIMAGE || process.execPath;
  require("child_process").spawn(exe, [...(app.isPackaged ? [] : [app.getAppPath()]), "--private"], { detached: true, stdio: "ignore" }).unref();
  if (pickerDone) pickerDone(null);
  else pickerWin?.close();
};

// chromium's "addresses and more": addresses kept on this pc (not synced), filled into a form from the right-click
// menu. the fill runs in a world of its own: the page sees the values typed in, never the list
const ADDR = path.join(DATA, "addresses.json");
const addrRead = () => {
  try {
    const l = JSON.parse(fs.readFileSync(ADDR, "utf8"));
    return Array.isArray(l) ? l : [];
  } catch {
    return [];
  }
};
const ADDR_KEYS = ["name", "org", "street", "city", "zip", "state", "country", "phone", "email"];
C.addr_list = () => addrRead();
const addrMenu = () => (PRIVATE_WINDOW ? [] : addrRead().slice(0, 5).map((a) => ({ id: a.id, label: [a.name, a.street, a.city].filter(Boolean).join(", ").slice(0, 60) || "Address" })));
C.addr_save = ({ addr }) => {
  const clean = { id: Number(addr?.id) || Date.now() };
  for (const k of ADDR_KEYS) clean[k] = String(addr?.[k] ?? "").slice(0, 200);
  const l = addrRead().filter((a) => a.id !== clean.id);
  l.push(clean);
  fs.writeFileSync(ADDR, JSON.stringify(l.slice(-50), null, 2));
  return clean.id;
};
C.addr_delete = ({ id }) => fs.writeFileSync(ADDR, JSON.stringify(addrRead().filter((a) => a.id !== Number(id)), null, 2));
C.addr_fill = async ({ tab, id }) => {
  const a = addrRead().find((x) => x.id === Number(id));
  const wc = view(tabOrActive(tab))?.webContents;
  if (!a || !wc || browser.tab(tabOrActive(tab))?.private) return;
  const code = `(() => {
  const a = ${JSON.stringify(a)};
  const f = document.activeElement?.form ?? document;
  const [first, ...rest] = a.name.trim().split(/\\s+/);
  const pick = (el) => {
    const ac = (el.getAttribute("autocomplete") || "").toLowerCase();
    const k = (ac + " " + el.name + " " + el.id + " " + (el.placeholder || "") + " " + (el.labels?.[0]?.textContent || "")).toLowerCase();
    if (/given-name|first|vorname/.test(k)) return first;
    if (/family-name|last|surname|nachname/.test(k)) return rest.join(" ");
    if (/organization|company|firma/.test(k)) return a.org;
    if (/email|e-mail/.test(k)) return a.email;
    if (/tel|phone|telefon/.test(k)) return a.phone;
    if (/postal|zip|plz/.test(k)) return a.zip;
    if (/address-level2|city|town|stadt|ort/.test(k)) return a.city;
    if (/address-level1|state|region|province|bundesland/.test(k)) return a.state;
    if (/country|land/.test(k)) return a.country;
    if (/street|address-line1|address|strasse|straße/.test(k)) return a.street;
    if (/name/.test(k)) return a.name;
    return null;
  };
  let n = 0;
  for (const el of f.querySelectorAll("input:not([type=hidden]):not([type=password]):not([disabled]), select, textarea")) {
    const v = pick(el);
    if (!v || el.value) continue;
    const proto = el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    if (el instanceof HTMLSelectElement) {
      const o = [...el.options].find((o) => o.text.toLowerCase().includes(v.toLowerCase()) || o.value.toLowerCase() === v.toLowerCase());
      if (!o) continue;
      Object.getOwnPropertyDescriptor(proto, "value").set.call(el, o.value);
    } else Object.getOwnPropertyDescriptor(proto, "value").set.call(el, v);
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
    n++;
  }
  return n;
})()`;
  return wc.executeJavaScriptInIsolatedWorld(1998, [{ code }]).catch(() => 0);
};

// a click on an extension's item in the right-click menu
const extMenuClicks = new Map();
C.ext_menu_click = ({ key }) => {
  const f = extMenuClicks.get(String(key));
  extMenuClicks.clear();
  f?.();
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
  tor_status: { on: false },
  account_get: null,
  import_sources: [],
  news: [],
  open_proxy_settings: null,
  set_app_icon: null,
  translate_never: null,
  cdp_listen: null,
  cdp: null,
};
for (const [k, v] of Object.entries(LATER)) if (!C[k]) C[k] = () => v;
// glance (comet's and arc's link preview): the link in a floating card over the page, "open as tab" or esc
let glance = null;
const autoMuted = new Set();
C.glance_open = ({ url }) => {
  if (!/^https?:\/\//.test(String(url))) return;
  C.glance_close({});
  const r = browser.rectOf(browser.active) ?? browser.bounds;
  const pad = Math.round(Math.min(r.w, r.h) * 0.06);
  const card = { x: r.x + pad, y: r.y + pad + 40, width: Math.max(320, r.w - pad * 2), height: Math.max(240, r.h - pad * 2 - 40) };
  const v = new WebContentsView({ webPreferences: { session: browser.ses, sandbox: true, contextIsolation: true } });
  v.setBackgroundColor("#1f2020");
  v.setBorderRadius?.(12);
  win.contentView.addChildView(v);
  v.setBounds(card);
  const wc = v.webContents;
  wc.setWindowOpenHandler((d) => {
    if (/^https?:/.test(d.url)) setImmediate(() => browser.open(d.url, true, { after: browser.active }));
    return { action: "deny" };
  });
  wc.on("before-input-event", (e, i) => {
    if (i.type === "keyDown" && i.key === "Escape") {
      e.preventDefault();
      C.glance_close({});
    }
  });
  wc.on("did-navigate", (_e, u) => emit(["ui"], "glance", { url: u, x: card.x, y: card.y - 40, w: card.width }));
  wc.loadURL(url).catch(() => {});
  glance = v;
  raiseLayers();
  emit(["ui"], "glance", { url, x: card.x, y: card.y - 40, w: card.width });
};
C.glance_close = ({ asTab } = {}) => {
  if (!glance) return;
  const v = glance;
  glance = null;
  const url = v.webContents.getURL();
  try {
    win.contentView.removeChildView(v);
    v.webContents.close();
  } catch {}
  if (asTab && /^https?:/.test(url)) browser.open(url, true, { after: browser.active });
  emitAll("glance-closed");
};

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
  if (!PRIVATE_WINDOW) switchNote();
  vault = new Vault(DATA);
  // eywa (on edge's webview) moves here: its passwords come along once (the main profile only)
  if (!PROFILE && !PRIVATE_WINDOW)
    try {
      const n = importFromEywa(vault, OLD, DATA, SN.load());
      if (n) console.log(`eywa: took over ${n} passwords from eywa`);
    } catch (e) {
      console.error("eywa: passwords from eywa", e?.message ?? e);
    }
  if (!PRIVATE_WINDOW) updates = require("./updater").install({ emitAll: (...a) => emitAll(...a) });
  store = new Store(DATA);
  setImmediate(applyEnergy);
  if (!TOR_WINDOW) applyDns();
  const ses = TOR_WINDOW ? session.fromPartition("eywa-tor") : PRIVATE_WINDOW ? session.fromPartition("eywa-private") : session.fromPartition("persist:eywa");
  const privSes = TOR_WINDOW ? ses : session.fromPartition("eywa-private");
  if (TOR_WINDOW) {
    // the proxy is set before any page exists; webrtc can't go around it either
    await torMod.start({ dataDir: path.join(BASE, "tor-data"), ses, emit: (st) => emitAll("tor", st) });
    app.on("web-contents-created", (_e, wc) => wc.setWebRTCIPHandlingPolicy("disable_non_proxied_udp"));
    app.on("before-quit", () => torMod.stop());
  }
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

  // chromium's profile picker: with more than one profile, "who's using eywa?" comes first (it can be turned off)
  if (!PROFILE && !PRIVATE_WINDOW && !process.env.EYWA_TEST && pickerWanted()) {
    const pick = await showPicker(ses);
    picking.done = true;
    if (pick === null) return app.quit();
    if (pick !== "default") {
      profileLaunch(pick);
      return app.quit();
    }
  }
  win = new BrowserWindow({
    width: 1320,
    height: 840,
    minWidth: 720,
    minHeight: 480,
    frame: false,
    show: false,
    backgroundColor: "#0a0a0e",
    title: TOR_WINDOW ? "Eywa Chromium (Private with Tor)" : PRIVATE_WINDOW ? "Eywa Chromium (Private)" : "Eywa Chromium",
    icon: path.join(ROOT, "build", "icon.png"),
    webPreferences: { session: ses, preload: PRELOAD, sandbox: true, contextIsolation: true },
  });
  win.once("ready-to-show", () => win.show());
  const own = store.settings.custom?.downloadDir;
  const downloadsDir = typeof own === "string" && fs.existsSync(own) ? own : app.getPath("downloads");
  browser = new Browser({ store, win, ses, privSes, preload: PRELOAD, emit, downloads: downloadsDir });
  browser.addrMenu = addrMenu;
  browser.tabSwitch = tabSwitch;
  win.webContents.on("before-input-event", (e, i) => tabSwitch(i) && e.preventDefault());
  if (!PRIVATE_WINDOW) syncer = require("./sync").install({ store, dir: DATA, emitAll: (...a) => emitAll(...a), browser });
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
  const { WebPanel } = require("./webpanel");
  webpanel = new WebPanel({ win, ses, onRaise: () => raiseLayers() });
  webpanel.onOpen = (u) => browser.open(u, true);
  overlay = mk("overlay");
  overlay.webContents.on("before-input-event", (e, i) => tabSwitch(i) && e.preventDefault());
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
    // the password script: saves sign-ins and offers saved ones (never in private tabs or private windows)
    const pw = !PRIVATE_WINDOW && !browser.tab(browser.idOf(e.sender))?.private && store.settings.save_passwords !== false && vault?.ready() ? `\n${PW_JS}` : "";
    e.returnValue = pageInit(store.settings) + pw + (cosm ? `\n${cosm}` : "");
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
    else if (m.__eywa === "pw" && e.senderFrame === e.sender.mainFrame) pwMessage(id, source, m);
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
      // an extension's chrome.downloads.download may ask for a file name (only a name, never a folder)
      const file = browser.uniquePath(crxApi?.wantedName(item.getURL()) || item.getFilename());
      // a file that can harm the pc waits under another name until you say "keep", like chromium's warning
      const danger = dangerOf(path.basename(file), item.getURL(), item.getReferrer?.() ?? "");
      const temp = danger ? `${file}.unconfirmed` : null;
      item.setSavePath(temp ?? file);
      const d = addDownload({ url: item.getURL(), name: path.basename(file), path: file, state: "running", got: 0, total: item.getTotalBytes() || undefined, ...(danger ? { danger, temp } : {}) });
      running.set(d.id, item);
      crxApi?.downloadStarted(d, item);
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
        d.state = st === "completed" ? (d.danger ? "dangerous" : "done") : "failed";
        if (d.state === "failed" && d.temp) fs.rm(d.temp, { force: true }, () => {});
        d.got = item.getReceivedBytes();
        crxApi?.downloadChanged(d);
        saveDownloads();
        emitAll("downloads", downloads);
      });
      // the downloads popup under its button
      emitAll("overlay-msg", { type: "download-started", id: d.id });
    });
  }

  // real chrome extensions: tabs, popups, the web store (never in a tor window)
  if (!TOR_WINDOW) try {
    const { ElectronChromeExtensions } = require("electron-chrome-extensions");
    // eywa's extra chrome apis go on first: the next preload freezes the chrome object
    for (const type of ["frame", "service-worker"]) ses.registerPreloadScript({ id: `eywa-crx-${type}`, type, filePath: path.join(__dirname, "crx-apis.preload.js") });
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
    require("./crx-sw").replaceEcePreload(ses, path.join(DATA, "crx"));
    // extensions only see normal tabs: private and tor tabs have their own session, without extensions
    browser.onTab = (id, v) => {
      if (v.webContents.session === ses) extensions.addTab(v.webContents, win);
    };
    crxApi = require("./crx-apis").install({ router: extensions.ctx.router, store, browser, downloads: () => downloads, running, emitAll, win, ses });
    browser.onVisit = (url, title) => crxApi?.visited(url, title);
    // a site's icon, kept by host as a small data url (the same table eywa uses): at most once a day per site
    const iconAt = new Map();
    browser.onFavicon = async (pageUrl, fav, s) => {
      let host = "";
      try {
        const u = new URL(pageUrl);
        if (!/^https?:$/.test(u.protocol)) return;
        host = u.hostname;
      } catch {
        return;
      }
      if (Date.now() - (iconAt.get(host + fav) ?? 0) < 86_400_000) return;
      iconAt.set(host + fav, Date.now());
      try {
        let data = fav;
        if (!fav.startsWith("data:image")) {
          const r = await s.fetch(fav, { signal: AbortSignal.timeout(6000) });
          const type = (r.headers.get("content-type") || "").split(";")[0].trim();
          if (!r.ok || !/^image\//.test(type)) return;
          const buf = Buffer.from(await r.arrayBuffer());
          if (!buf.length || buf.length > 100_000) return;
          data = `data:${type};base64,${buf.toString("base64")}`;
        }
        store.setIcon(host, data);
        emitAll("site-icon", { host, data });
      } catch {
        /* no icon then */
      }
    };
    // chrome.contextMenus: the items go into eywa's own right-click menu, clicks come back through ext_menu_click
    browser.extMenu = (wc, params) => {
      extMenuClicks.clear();
      const out = [];
      const walk = (items, depth) => {
        for (const it of items) {
          if (out.length >= 40) return;
          if (it.type === "separator") {
            out.push({ sep: true });
            continue;
          }
          const key = `m${extMenuClicks.size + 1}`;
          if (typeof it.click === "function") extMenuClicks.set(key, it.click);
          let icon = null;
          try {
            icon = it.icon && !it.icon.isEmpty() ? it.icon.resize({ width: 16, height: 16 }).toDataURL() : null;
          } catch {
            /* no icon */
          }
          const sub = it.submenu?.items ?? [];
          out.push({ key, label: String(it.label || "").slice(0, 80), icon, depth, off: it.enabled === false || sub.length > 0, checked: it.type === "checkbox" || it.type === "radio" ? !!it.checked : undefined });
          if (sub.length) walk(sub, depth + 1);
        }
      };
      try {
        walk(extensions.getContextMenuItems(wc, params), 0);
      } catch {
        /* none */
      }
      return out;
    };
    require("./crx-sw").install({ ses, router: extensions.ctx.router, dirs: [DATA], keyFile: path.join(DATA, "crx", "keys.json") });
    const origActivate = browser.activate.bind(browser);
    browser.activate = (id) => {
      const prev = browser.active;
      const pt = prev != null ? browser.tab(prev) : null;
      if (pt && prev !== id && pt.audible && store.settings.custom?.autoPip !== false) {
        browser.view(prev)?.webContents.executeJavaScript(`(() => { const v = [...document.querySelectorAll("video")].find((v) => !v.paused && v.readyState > 2 && v.videoWidth > 200); if (v && !document.pictureInPictureElement) v.requestPictureInPicture().catch(() => {}); })()`, true).catch(() => {});
      }
      // back to it: the video comes home
      browser.view(id)?.webContents.executeJavaScript("document.pictureInPictureElement && document.exitPictureInPicture()", true).catch(() => {});
      if (glance) C.glance_close({});
      // "mute tabs in the background": the others go quiet, this one gets its sound back (only what eywa muted)
      if (store.settings.mute_background) {
        for (const [tid, v] of browser.views) {
          const wc2 = v.webContents;
          if (tid === id) {
            if (autoMuted.has(tid)) (wc2.setAudioMuted(false), autoMuted.delete(tid));
          } else if (!wc2.isAudioMuted()) (wc2.setAudioMuted(true), autoMuted.add(tid));
        }
      }
      origActivate(id);
      raiseLayers();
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
        const tid = browser.open(u, i === s.active, { workspace: ws, group: s.tab_groups?.[i] ?? null, asleep: i !== s.active });
        const seen = Number(s.seen?.[i]);
        if (seen && i !== s.active && browser.tab(tid)) browser.tab(tid).seen = seen;
        n++;
      });
      if (known.includes(s.workspace)) browser.workspace = s.workspace;
    }
    if (TOR_WINDOW) {
      // a link opened "in a private window with tor" waits on the tor page until tor is connected
      torNext = urls[0] ?? null;
      browser.open("eywa://tor", true);
      n = 1;
    } else for (const u of urls) browser.open(u, true);
    const appUrl = process.argv.find((a) => a.startsWith("--app="));
    if (appUrl) {
      openAppWindow(appUrl.slice(6));
      win.minimize();
    }
    if (n === 0 && urls.length === 0) browser.open("eywa://newtab", true);
    startShields();
    spellLanguages();
    // tests only (EYWA_TEST=script.js, never set in a real install): a script drives the window
    if (process.env.EYWA_TEST && !app.isPackaged) require(process.env.EYWA_TEST)({ C, browser, win, overlay, status, emitAll, openOverlay, extensions, openApp: openAppWindow });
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
app.on("window-all-closed", () => {
  // the profile picker closing opens the main window right after
  if (!win && !picking.done) return;
  app.quit();
});
const picking = { done: false };
app.on("before-quit", () => {
  browser?.saveSession();
  store?.saveStats();
});

module.exports = { DEV, internalPage };
