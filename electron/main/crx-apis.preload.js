// puts the chrome.* apis eywa chromium adds (main/crx-apis.js) on the chrome object of extension pages and service
// workers. runs before electron-chrome-extensions' preload (that one freezes chrome afterwards). an api only
// appears when the extension's manifest asks for its permission, like in chrome
const { contextBridge, ipcRenderer } = require("electron");

if (process.type === "service-worker" || (typeof location !== "undefined" && location.href.startsWith("chrome-extension://"))) {
  const bridge = {
    invoke: (extensionId, fn, args) => ipcRenderer.invoke("crx-msg", extensionId, fn, ...args),
    listen: (extensionId, name, cb) => {
      ipcRenderer.send("crx-add-listener", extensionId, name);
      ipcRenderer.on(`crx-${name}`, (_e, ...a) => cb(a));
    },
  };
  function main() {
    const b = globalThis.__eywaCrx;
    try {
      delete globalThis.__eywaCrx;
    } catch {
      /* fine */
    }
    const chrome = globalThis.chrome;
    if (!b || !chrome || !chrome.runtime || !chrome.runtime.id) return;
    const id = chrome.runtime.id;
    let manifest = {};
    try {
      manifest = chrome.runtime.getManifest() || {};
    } catch {
      /* no manifest here */
    }
    const perms = new Set([...(manifest.permissions || []), ...(manifest.optional_permissions || [])].filter((p) => typeof p === "string"));
    // promise or callback, like chrome's own apis
    const call = (fn) => (...args) => {
      const cb = typeof args[args.length - 1] === "function" ? args.pop() : null;
      const p = b.invoke(id, fn, args);
      if (!cb) return p;
      p.then(
        (r) => cb(r),
        (e) => {
          try {
            Object.defineProperty(chrome.runtime, "lastError", { value: { message: String(e && e.message ? e.message : e).replace(/^Error invoking remote method[^:]*:\s*(Error:\s*)?/, "") }, configurable: true });
          } catch {
            /* fine */
          }
          cb(undefined);
          try {
            delete chrome.runtime.lastError;
          } catch {
            /* fine */
          }
        },
      );
    };
    class Ev {
      constructor(n) {
        this.n = n;
        this.l = [];
        this.on = false;
      }
      addListener(f) {
        this.l.push(f);
        if (this.on) return;
        this.on = true;
        b.listen(id, this.n, (a) => this.l.forEach((x) => {
          try {
            x(...a);
          } catch (e) {
            console.error(e);
          }
        }));
      }
      removeListener(f) {
        this.l = this.l.filter((x) => x !== f);
      }
      hasListener(f) {
        return this.l.includes(f);
      }
      hasListeners() {
        return this.l.length > 0;
      }
    }
    // electron has empty stand-ins for some of these (downloads, topSites …) that answer nothing: eywa's replace them
    const def = (name, need, api) => {
      if (need && !perms.has(need)) return;
      try {
        Object.defineProperty(chrome, name, { value: api, enumerable: true, configurable: true });
      } catch {
        /* chrome already frozen */
      }
    };
    def("bookmarks", "bookmarks", {
      getTree: call("bookmarks.getTree"), getSubTree: call("bookmarks.getSubTree"), get: call("bookmarks.get"), getChildren: call("bookmarks.getChildren"), getRecent: call("bookmarks.getRecent"),
      search: call("bookmarks.search"), create: call("bookmarks.create"), update: call("bookmarks.update"), remove: call("bookmarks.remove"), removeTree: call("bookmarks.removeTree"), move: call("bookmarks.move"),
      onCreated: new Ev("bookmarks.onCreated"), onRemoved: new Ev("bookmarks.onRemoved"), onChanged: new Ev("bookmarks.onChanged"), onMoved: new Ev("bookmarks.onMoved"),
      onChildrenReordered: new Ev("bookmarks.onChildrenReordered"), onImportBegan: new Ev("bookmarks.onImportBegan"), onImportEnded: new Ev("bookmarks.onImportEnded"),
    });
    def("history", "history", {
      search: call("history.search"), getVisits: call("history.getVisits"), addUrl: call("history.addUrl"), deleteUrl: call("history.deleteUrl"), deleteRange: call("history.deleteRange"), deleteAll: call("history.deleteAll"),
      onVisited: new Ev("history.onVisited"), onVisitRemoved: new Ev("history.onVisitRemoved"),
    });
    def("downloads", "downloads", {
      download: call("downloads.download"), search: call("downloads.search"), pause: call("downloads.pause"), resume: call("downloads.resume"), cancel: call("downloads.cancel"), erase: call("downloads.erase"),
      open: call("downloads.open"), show: call("downloads.show"), showDefaultFolder: call("downloads.showDefaultFolder"), setShelfEnabled: call("downloads.setShelfEnabled"), setUiOptions: call("downloads.setUiOptions"), getFileIcon: call("downloads.getFileIcon"),
      onCreated: new Ev("downloads.onCreated"), onChanged: new Ev("downloads.onChanged"), onErased: new Ev("downloads.onErased"), onDeterminingFilename: new Ev("downloads.onDeterminingFilename"),
    });
    def("topSites", "topSites", { get: call("topSites.get") });
    def("search", "search", { query: call("search.query") });
    def("sidePanel", "sidePanel", {
      setOptions: call("sidePanel.setOptions"), getOptions: call("sidePanel.getOptions"), setPanelBehavior: call("sidePanel.setPanelBehavior"), getPanelBehavior: call("sidePanel.getPanelBehavior"), open: call("sidePanel.open"),
      onOpened: new Ev("sidePanel.onOpened"),
    });
    def("identity", "identity", {
      getRedirectURL: (p) => `https://${id}.chromiumapp.org/${String(p || "").replace(/^\//, "")}`,
      launchWebAuthFlow: call("identity.launchWebAuthFlow"), getAuthToken: call("identity.getAuthToken"), getProfileUserInfo: call("identity.getProfileUserInfo"),
      removeCachedAuthToken: (_d, cb) => (cb ? cb() : Promise.resolve()), clearAllCachedAuthTokens: (cb) => (cb ? cb() : Promise.resolve()),
      onSignInChanged: new Ev("identity.onSignInChanged"),
    });
  }
  try {
    contextBridge.exposeInMainWorld("__eywaCrx", bridge);
    contextBridge.executeInMainWorld({ func: main });
  } catch (e) {
    console.error("eywa crx apis:", e);
  }
}
