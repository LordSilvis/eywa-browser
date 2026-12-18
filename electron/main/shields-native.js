// shields with eywa-native: brave's adblock-rust from eywa's rust code (electron/native), the same lists as eywa.
// every request of the tabs is checked here (~1–2 µs each); the engine is built off the main thread and cached.
// without the addon (not built on this machine) index.js falls back to ghostery's js blocker
const fs = require("node:fs");
const path = require("node:path");
const { net } = require("electron");

let N = null;
/** the addon, or null. in the installed app it sits unpacked next to app.asar */
function load() {
  if (N) return N;
  const p = path.join(__dirname, "..", "native", "eywa-native.node").replace(`app.asar${path.sep}`, `app.asar.unpacked${path.sep}`);
  try {
    if (fs.existsSync(p)) N = require(p);
  } catch (e) {
    console.error("eywa-native:", e.message);
  }
  return N;
}

// electron's request types → adblock-rust's
const KIND = { mainFrame: "document", subFrame: "sub_frame", stylesheet: "stylesheet", script: "script", image: "image", font: "font", object: "object", xhr: "xmlhttprequest", ping: "ping", cspReport: "csp_report", media: "media", webSocket: "websocket" };

const DAY = 86_400_000;
const comboOf = (s) => [s.block_cookie_banners && "c", s.shields_level === "aggressive" && "a", s.block_social && "s", s.block_annoyances && "n"].filter(Boolean).join("") || "base";

/** start (or refresh) the engine: the cache first (fast), the lists again when older than a day or `fresh` */
async function start(dir, settings, fresh, onInfo, onReady) {
  const n = load();
  if (!n) return false;
  const sd = path.join(dir, "shields");
  fs.mkdirSync(sd, { recursive: true });
  const combo = comboOf(settings);
  const cache = path.join(sd, `native-${combo}.dat`);
  const resFile = path.join(sd, "resources.json");
  const res = fs.existsSync(resFile) ? fs.readFileSync(resFile, "utf8") : null;
  let age = Infinity;
  let interim = false;
  // this combination's cache; else the last engine (other lists switched) blocks until the new one is built
  const other = fs.readdirSync(sd).filter((f) => f.startsWith("native-") && f.endsWith(".dat")).map((f) => path.join(sd, f));
  for (const f of fresh ? [] : fs.existsSync(cache) ? [cache] : other) {
    const ok = await n.loadEngine(fs.readFileSync(f), res).catch(() => false);
    if (!ok) continue;
    if (f === cache) age = Date.now() - fs.statSync(f).mtimeMs;
    else interim = true;
    onInfo?.(Math.floor(fs.statSync(f).mtimeMs / 1000));
    onReady?.();
    break;
  }
  if (age < DAY) return true;
  // download every list at once; a failed one is skipped, the cached engine stays if all fail
  const lists = n.filterLists(!!settings.block_cookie_banners, settings.shields_level === "aggressive", !!settings.block_social, !!settings.block_annoyances);
  const get = (u) => net.fetch(u).then((r) => (r.ok ? r.text() : null)).catch(() => null);
  const [texts, resources] = await Promise.all([Promise.all(lists.map((l) => get(l.url))), get(n.resourcesUrl())]);
  const got = texts.filter(Boolean);
  if (!got.length) return age !== Infinity || interim;
  const bytes = await n.buildEngine([...got, n.eywaRules()], resources ?? res);
  if (resources) fs.writeFileSync(resFile, resources);
  for (const f of other) fs.rmSync(f, { force: true });
  fs.writeFileSync(cache, bytes);
  onReady?.();
  onInfo?.(Math.floor(Date.now() / 1000), got.reduce((a, t) => a + t.split("\n").length, 0));
  return true;
}

/** check the tabs' requests in this session. isOn(pageUrl) says whether shields are on there, onBlocked(webContents) counts */
function attach(ses, isOn, onBlocked) {
  const n = load();
  if (!n) return false;
  ses.webRequest.onBeforeRequest({ urls: ["http://*/*", "https://*/*", "ws://*/*", "wss://*/*"] }, (d, cb) => {
    if (d.resourceType === "mainFrame") return cb({});
    const page = d.frame?.top?.url || d.webContents?.getURL?.() || d.referrer || "";
    if (!page.startsWith("http") || !isOn(page)) return cb({});
    const r = n.check(d.url, page, KIND[d.resourceType] ?? "other");
    if (r == null) return cb({});
    onBlocked?.(d.webContents);
    cb(r ? { redirectURL: r } : { cancel: true });
  });
  return true;
}
function detach(ses) {
  ses.webRequest.onBeforeRequest(null);
}

/** what a page gets at document start: css for its own hide rules + its scriptlets, and a step that sends the page's
 *  class / id names after load (for the generic rules, answered with insertCSS) */
function pageCode(url) {
  const n = load();
  if (!n || !/^https?:/.test(url)) return "";
  const c = n.cosmetic(url);
  if (!c) return "";
  let js = "";
  if (c.hide.length) {
    const css = `${c.hide.join(",\n")}{display:none!important}`;
    // at document start there's no <html> yet: the style goes in the moment it exists
    js += `try{(()=>{const s=document.createElement("style");s.textContent=${JSON.stringify(css)};const put=()=>{const r=document.head||document.documentElement;if(!r)return false;r.appendChild(s);return true};if(!put()){const o=new MutationObserver(()=>{if(put())o.disconnect()});o.observe(document,{childList:true,subtree:true})}})()}catch(e){};`;
  }
  if (c.script) js += `try{(function(){${c.script}})()}catch(e){};`;
  if (!c.generichide) {
    js += `addEventListener("DOMContentLoaded",()=>{try{const cl=new Set(),ids=new Set();for(const e of document.querySelectorAll("[class],[id]")){if(e.id)ids.add(e.id);for(const x of e.classList)cl.add(x);if(cl.size>4000)break}window.__eywaW&&__eywaW.postMessage(JSON.stringify({__eywa:"cosm",classes:[...cl],ids:[...ids],ex:${JSON.stringify(c.exceptions)}}))}catch(e){}},{once:true});`;
  }
  return js;
}
/** the generic hide rules for the names a page sent */
function genericCss(m) {
  const n = load();
  if (!n) return "";
  const sel = n.hiddenSelectors((m.classes ?? []).slice(0, 4000).map(String), (m.ids ?? []).slice(0, 4000).map(String), (m.ex ?? []).map(String));
  return sel.length ? `${sel.join(",\n")}{display:none!important}` : "";
}

module.exports = { load, start, attach, detach, pageCode, genericCss };
