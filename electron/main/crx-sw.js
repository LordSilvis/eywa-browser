// chrome.* apis for extension service workers (manifest v3 backgrounds).
//
// electron runs session preload scripts in web service workers, but not in the service workers of chrome extensions,
// so there the apis of electron-chrome-extensions (windows, contextMenus, notifications, commands …) and eywa's own
// (bookmarks, history, downloads …) were missing. eywa gives those workers a small shim instead: the same preload
// code, with a stand-in for ipcRenderer that talks to the main process over fetch on the eywa-crx:// scheme.
//
// only extensions installed into eywa's own data folder get the shim (web store and .crx installs); eywa never writes
// into a folder someone loaded with "load unpacked". every extension's shim carries its own random key, and a request
// on eywa-crx:// is only answered with a key, and only when chromium says the request really came from that extension
// (its initiator, which a page can't set): even an extension that makes all its files web accessible doesn't hand
// its apis to websites that way. the key says which extension is calling; the message never does.
const fs = require("fs");
const path = require("path");

const SHIM = "eywa-crx-shim.js";
const WRAP = "eywa-sw.js";

// the stand-in for require("electron") inside the worker
const prelude = (key) => `(() => {
  if (globalThis.__eywaSwBridge) return;
  const base = "eywa-crx://bridge/${key}/";
  const ls = new Map();
  const emit = (ch, args) => (ls.get(ch) || []).slice().forEach((f) => { try { f({ sender: null }, ...args); } catch (e) { console.error(e); } });
  const post = (kind, channel, args) => fetch(base + kind, { method: "POST", body: JSON.stringify({ channel, args }) }).then((r) => r.json());
  let streaming = false;
  const stream = async () => {
    if (streaming) return;
    streaming = true;
    try {
      const r = await fetch(base + "events");
      const rd = r.body.getReader();
      const dec = new TextDecoder();
      let buf = "";
      for (;;) {
        const { value, done } = await rd.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        let i;
        while ((i = buf.indexOf("\\n")) >= 0) {
          const line = buf.slice(0, i);
          buf = buf.slice(i + 1);
          if (!line) continue;
          try { const m = JSON.parse(line); emit(m.channel, m.args || []); } catch (e) { console.error(e); }
        }
      }
    } catch { /* the worker is going to sleep */ }
    streaming = false;
    setTimeout(stream, 1000);
  };
  const ipcRenderer = {
    invoke: async (channel, ...args) => {
      const r = await post("invoke", channel, args);
      if (r.error) throw new Error(r.error);
      return r.value;
    },
    send: (channel, ...args) => { post("send", channel, args).catch(() => {}); },
    on(ch, f) { if (!ls.has(ch)) ls.set(ch, []); ls.get(ch).push(f); stream(); return this; },
    addListener(ch, f) { return this.on(ch, f); },
    once(ch, f) { const g = (...a) => { this.off(ch, g); f(...a); }; return this.on(ch, g); },
    off(ch, f) { const l = ls.get(ch) || []; const i = l.indexOf(f); if (i >= 0) l.splice(i, 1); return this; },
    removeListener(ch, f) { return this.off(ch, f); },
  };
  const contextBridge = {
    exposeInMainWorld: (k, v) => { globalThis[k] = v; },
    executeInMainWorld: ({ func, args }) => func(...(args || [])),
  };
  const electron = { ipcRenderer, contextBridge, webFrame: { executeJavaScript: (code) => Promise.resolve((0, eval)(code)) } };
  globalThis.__eywaSwBridge = { require: (m) => { if (m === "electron") return electron; throw new Error("no module " + m); }, process: { type: "service-worker", contextIsolated: true, env: {} } };
  stream();
})();
`;

// a preload file, run as if it were one: its own require and process
const asPreload = (src) => `;((require, process) => {\n${src}\n})(globalThis.__eywaSwBridge.require, globalThis.__eywaSwBridge.process);\n`;

// electron-chrome-extensions' preload, with two changes: downloads.* and topSites.get reach eywa's handlers instead of
// answering nothing, and it doesn't log every call to the console
function ecePreload() {
  let src = fs.readFileSync(require.resolve("electron-chrome-extensions/preload"), "utf8");
  src = src.replace(/if \(true\) \{(\s*console\.log\((?:fnName|name)\b)/g, "if (false) {$1");
  src = src.replace(/invokeExtension2\("(downloads\.\w+)", \{ noop: true \}\)/g, 'invokeExtension2("$1")');
  src = src.replace('invokeExtension2("topSites.get", { noop: true, defaultResponse: [] })', 'invokeExtension2("topSites.get")');
  return src;
}

// puts the changed preload in place of the original for extension pages
function replaceEcePreload(ses, dir) {
  const file = path.join(dir, "ece-preload.js");
  const src = ecePreload();
  fs.mkdirSync(dir, { recursive: true });
  if (!fs.existsSync(file) || fs.readFileSync(file, "utf8") !== src) fs.writeFileSync(file, src);
  for (const p of ses.getPreloadScripts()) if (p.id === "crx-mv2-preload" || p.id === "crx-mv3-preload") ses.unregisterPreloadScript(p.id);
  ses.registerPreloadScript({ id: "crx-mv2-preload", type: "frame", filePath: file });
}

function shimSource(key) {
  const ours = fs.readFileSync(path.join(__dirname, "crx-apis.preload.js"), "utf8");
  const ece = ecePreload();
  // eywa's apis go first: electron-chrome-extensions freezes the chrome object at the end of its own
  return `// added by eywa chromium: chrome.* apis for this extension's service worker\n${prelude(key)}${asPreload(ours)}${asPreload(ece)}try { delete globalThis.__eywaSwBridge; } catch {}\n`;
}

function install({ ses, router, dirs, keyFile }) {
  const roots = dirs.map((d) => path.resolve(d) + path.sep);
  const ours = (p) => roots.some((r) => path.resolve(p).startsWith(r));
  const streams = new Map(); // extension id → controllers of open event streams
  const queue = new Map(); // extension id → events sent while its worker had no stream open
  // one key per extension, kept: the worker may run a cached copy of its shim
  let keys = {};
  try {
    keys = JSON.parse(fs.readFileSync(keyFile, "utf8")) || {};
  } catch {
    /* none yet */
  }
  const keyOf = (id) => {
    if (!/^[a-f0-9]{64}$/.test(keys[id] ?? "")) {
      keys[id] = require("crypto").randomBytes(32).toString("hex");
      fs.mkdirSync(path.dirname(keyFile), { recursive: true });
      fs.writeFileSync(keyFile, JSON.stringify(keys), { mode: 0o600 });
    }
    return keys[id];
  };
  const idOfKey = (k) => (/^[a-f0-9]{64}$/.test(k) ? Object.keys(keys).find((id) => keys[id] === k && ses.extensions.getExtension(id)) : null) || null;

  const push = (id, channel, args) => {
    const line = new TextEncoder().encode(JSON.stringify({ channel, args }) + "\n");
    const cs = streams.get(id);
    if (cs && cs.size) {
      for (const c of cs) {
        try {
          c.enqueue(line);
        } catch {
          cs.delete(c);
        }
      }
      return;
    }
    const q = queue.get(id) ?? [];
    q.push({ line, at: Date.now() });
    // a worker that never comes back doesn't pile them up
    while (q.length > 200 || (q.length && Date.now() - q[0].at > 60000)) q.shift();
    queue.set(id, q);
  };

  // electron-chrome-extensions hands events to workers through ServiceWorkerMain.send, which goes to a preload that
  // isn't there: the shim's stream gets them instead
  let patched = false;
  const patchSend = (worker) => {
    if (patched || !worker) return;
    const proto = Object.getPrototypeOf(worker);
    const orig = proto.send;
    if (typeof orig !== "function") return;
    proto.send = function (channel, ...args) {
      const m = /^chrome-extension:\/\/([a-p]{32})\//.exec(this.scope || "");
      if (m && typeof channel === "string" && channel.startsWith("crx-")) push(m[1], channel, args);
      return orig.call(this, channel, ...args);
    };
    patched = true;
  };
  ses.serviceWorkers.on("running-status-changed", ({ versionId }) => {
    if (!patched) patchSend(ses.serviceWorkers.getWorkerFromVersionID(versionId));
  });

  // chromium's word on who sent it: checked before the request goes anywhere, and stamped for the handler below
  const stamp = require("crypto").randomBytes(24).toString("hex");
  ses.webRequest.onBeforeSendHeaders({ urls: ["eywa-crx://*/*"] }, (d, cb) => {
    let key = "";
    try {
      key = new URL(d.url).pathname.split("/")[1] || "";
    } catch {
      /* not a url */
    }
    const id = idOfKey(key);
    if (!id || d.initiatorOrigin !== `chrome-extension://${id}`) return cb({ cancel: true });
    cb({ requestHeaders: { ...d.requestHeaders, "X-Eywa-Crx": stamp } });
  });
  const json = (body) => new Response(JSON.stringify(body), { headers: { "content-type": "application/json", "access-control-allow-origin": "*" } });
  const workerOf = (id) => ses.serviceWorkers.getAllRunning && Object.entries(ses.serviceWorkers.getAllRunning()).map(([vid, w]) => w.scope === `chrome-extension://${id}/` && ses.serviceWorkers.getWorkerFromVersionID(Number(vid))).find(Boolean);

  ses.protocol.handle("eywa-crx", async (req) => {
    const [, key, what] = new URL(req.url).pathname.split("/");
    const id = idOfKey(key);
    if (!id || req.headers.get("x-eywa-crx") !== stamp) return new Response("not for you", { status: 403 });
    if (what === "events") {
      let ctl;
      const body = new ReadableStream({
        start(c) {
          ctl = c;
          if (!streams.has(id)) streams.set(id, new Set());
          streams.get(id).add(c);
          for (const { line } of queue.get(id) ?? []) c.enqueue(line);
          queue.delete(id);
        },
        cancel() {
          streams.get(id)?.delete(ctl);
        },
      });
      return new Response(body, { headers: { "content-type": "application/x-ndjson", "cache-control": "no-store", "access-control-allow-origin": "*" } });
    }
    let msg;
    try {
      msg = JSON.parse(await req.text());
    } catch {
      return json({ error: "bad message" });
    }
    const { channel, args = [] } = msg || {};
    if (!Array.isArray(args)) return json({ error: "bad message" });
    const worker = workerOf(id) || null;
    const event = { type: "service-worker", session: ses, serviceWorker: worker };
    try {
      if (channel === "crx-msg") {
        // the extension id comes from the origin, never from the message
        const [, fn, ...rest] = args;
        return json({ value: await router.onExtensionMessage(event, id, fn, ...rest) });
      }
      if (channel === "crx-msg-remote") {
        const [part, fn, ...rest] = args;
        if (part !== "_self") throw new Error("only this session");
        return json({ value: await router.onExtensionMessage(event, undefined, fn, ...rest) });
      }
      if (channel === "crx-add-listener") {
        router.addListener({ type: "service-worker", extensionId: id }, id, String(args[1]));
        return json({ value: true });
      }
      if (channel === "crx-remove-listener") {
        router.removeListener({ type: "service-worker", extensionId: id }, id, String(args[1]));
        return json({ value: true });
      }
      return json({ error: `${channel} isn't available in extension workers` });
    } catch (e) {
      return json({ error: String(e?.message ?? e) });
    }
  });

  // an extension in eywa's folder gets the shim in front of its worker; it loads again once, with it
  const reloading = new Set();
  const prepare = (ext) => {
    try {
      const bg = ext.manifest?.background;
      if (!bg?.service_worker || !ours(ext.path)) return false;
      const dir = ext.path;
      const shimPath = path.join(dir, SHIM);
      const src = shimSource(keyOf(ext.id));
      if (!fs.existsSync(shimPath) || fs.readFileSync(shimPath, "utf8") !== src) fs.writeFileSync(shimPath, src);
      if (bg.service_worker === WRAP) return false;
      const orig = bg.service_worker.replace(/^\.?\//, "");
      const rel = JSON.stringify(orig.startsWith(".") ? orig : "./" + orig);
      const wrap =
        bg.type === "module"
          ? `// added by eywa chromium\nimport "./${SHIM}";\nimport ${rel};\n`
          : `// added by eywa chromium\nimportScripts("${SHIM}");\nimportScripts(${JSON.stringify(orig)});\n`;
      fs.writeFileSync(path.join(dir, WRAP), wrap);
      const mf = path.join(dir, "manifest.json");
      const raw = JSON.parse(fs.readFileSync(mf, "utf8").replace(/^\uFEFF/, ""));
      raw.background = { ...raw.background, service_worker: WRAP };
      fs.writeFileSync(mf, JSON.stringify(raw, null, 2));
      return true;
    } catch (e) {
      console.error("eywa: extension worker shim", ext?.id, e?.message ?? e);
      return false;
    }
  };
  ses.extensions.on("extension-loaded", (_e, ext) => {
    if (reloading.has(ext.id)) return;
    if (!prepare(ext)) return;
    reloading.add(ext.id);
    setImmediate(async () => {
      try {
        ses.extensions.removeExtension(ext.id);
        await ses.extensions.loadExtension(ext.path, { allowFileAccess: true });
      } catch (e) {
        console.error("eywa: reload with worker shim", ext.id, e?.message ?? e);
      }
      reloading.delete(ext.id);
    });
  });
  // the ones already loaded before this ran
  for (const ext of ses.extensions.getAllExtensions()) {
    if (prepare(ext)) {
      ses.extensions.removeExtension(ext.id);
      ses.extensions.loadExtension(ext.path, { allowFileAccess: true }).catch(() => {});
    }
  }
}

module.exports = { install, shimSource, replaceEcePreload };
