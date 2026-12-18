// chrome extension apis that electron and electron-chrome-extensions don't have, done here on eywa's own data:
// bookmarks, history, downloads, topSites, search, sidePanel, identity (web sign-in). each needs the same
// permission in the extension's manifest as in chrome. the page side is crx-apis.preload.js
const { BrowserWindow, shell } = require("electron");
const path = require("node:path");

const OFF = 1000; // bookmark ids: "0" root, "1" bookmarks bar, "2" other bookmarks, eywa's bookmark n → n + 1000

function install({ router, store, browser, downloads, running, emitAll, win, ses, onBookmarks }) {
  const h = (name, fn, permission) => router.handle(name, fn, permission ? { permission } : undefined);

  // "the current window" for a service worker (or before any window had focus) is eywa's window, like in chrome
  for (const n of ["windows.getCurrent", "windows.getLastFocused"]) {
    const old = router.handlers?.get(n);
    if (!old) continue;
    const cb = old.callback;
    old.callback = async (event, ...a) => (await cb(event, ...a)) ?? (await router.handlers.get("windows.get")?.callback(event, win.id)) ?? null;
  }
  const broadcast = (name, ...args) => {
    try {
      router.broadcastEvent(name, ...args);
    } catch {
      /* nobody listens */
    }
  };

  // ── bookmarks ── ids: "0" root, "1" bookmarks bar, "2" other bookmarks, eywa's bookmark n → n + 1000,
  // eywa's folder n (on the bar, one level) → n + 900000
  const FOFF = 900000;
  const nodes = () => {
    const list = store.bookmarks();
    const folders = store.folders();
    const fid = new Map(folders.map((f) => [f.name, String(f.id + FOFF)]));
    const kids = (pid, items) => items.map((b, i) => ({ id: String(b.id + OFF), parentId: pid, index: i, title: b.title || b.url, url: b.url, dateAdded: 0, syncing: false }));
    const fnodes = folders.map((f, i) => {
      const id = String(f.id + FOFF);
      return { id, parentId: "1", index: i, title: f.name, dateAdded: 0, syncing: false, children: kids(id, list.filter((b) => b.folder === f.name)) };
    });
    const onBar = list.filter((b) => !b.folder || !fid.has(b.folder));
    const barKids = [...fnodes, ...kids("1", onBar).map((n, i) => ({ ...n, index: fnodes.length + i }))];
    const bar = { id: "1", parentId: "0", index: 0, title: "Bookmarks bar", dateAdded: 0, folderType: "bookmarks-bar", syncing: false, children: barKids };
    const other = { id: "2", parentId: "0", index: 1, title: "Other bookmarks", dateAdded: 0, folderType: "other", syncing: false, children: [] };
    const root = { id: "0", title: "", dateAdded: 0, syncing: false, children: [bar, other] };
    const all = new Map();
    const walk = (n) => {
      all.set(n.id, n);
      (n.children ?? []).forEach(walk);
    };
    walk(root);
    return { root, bar, all };
  };
  const tree = () => [nodes().root];
  const bar = () => nodes().bar;
  const byId = (id) => nodes().all.get(String(id)) ?? null;
  const find = (id) => {
    const n = byId(id);
    return n && n.url ? n : null;
  };
  const flat = (n) => {
    const { children, ...x } = n;
    return x;
  };
  const folderName = (pid) => {
    const id = Number(pid) - FOFF;
    return store.folders().find((f) => f.id === id)?.name ?? null;
  };
  const changed = () => {
    emitAll("bookmarks", store.bookmarks());
    emitAll("bookmark-folders", store.folders());
    onBookmarks?.();
  };
  const allMarks = () => [...nodes().all.values()].filter((n) => n.url);
  h("bookmarks.getTree", () => tree(), "bookmarks");
  h("bookmarks.getSubTree", (_e, id) => [byId(String(id))].filter(Boolean), "bookmarks");
  h("bookmarks.get", (_e, ids) => {
    const out = [].concat(ids).map((x) => byId(String(x)));
    if (out.some((x) => !x)) throw new Error("Can't find bookmark for id.");
    return out.map(flat);
  }, "bookmarks");
  h("bookmarks.getChildren", (_e, id) => (byId(String(id))?.children ?? []).map(flat), "bookmarks");
  h("bookmarks.getRecent", (_e, n) => allMarks().sort((a, b) => Number(b.id) - Number(a.id)).slice(0, Math.max(1, Number(n) || 10)), "bookmarks");
  h("bookmarks.search", (_e, q) => {
    const all = allMarks();
    if (typeof q === "string") {
      const words = q.toLowerCase().split(/\s+/).filter(Boolean);
      return all.filter((b) => words.every((w) => `${b.title} ${b.url}`.toLowerCase().includes(w)));
    }
    return all.filter((b) => (!q?.url || b.url === q.url) && (!q?.title || b.title === q.title) && (!q?.query || `${b.title} ${b.url}`.toLowerCase().includes(String(q.query).toLowerCase())));
  }, "bookmarks");
  h("bookmarks.create", (_e, d) => {
    const into = d?.parentId && Number(d.parentId) >= FOFF ? folderName(d.parentId) : "";
    if (into === null) throw new Error("Can't find parent bookmark for id.");
    if (!d?.url) {
      // a folder (only on the bar: eywa's folders are one level)
      if (d?.parentId && !["1", "2"].includes(String(d.parentId))) throw new Error("Folders inside folders aren't supported in Eywa Chromium yet.");
      const id = store.folderNew(String(d?.title ?? "New folder"));
      changed();
      const n = flat(byId(String(id + FOFF)));
      broadcast("bookmarks.onCreated", n.id, n);
      return n;
    }
    if (!/^(https?|ftp|file):/i.test(d.url)) throw new Error("Invalid URL.");
    if (!store.isBookmarked(d.url)) store.toggleBookmark(d.url, String(d.title ?? ""));
    const made = store.bookmarks().find((b) => b.url === d.url);
    if (into) store.moveBookmark(made.id, into);
    changed();
    const n = find(String(made.id + OFF));
    broadcast("bookmarks.onCreated", n.id, n);
    return n;
  }, "bookmarks");
  h("bookmarks.update", (_e, id, d) => {
    const n = byId(String(id));
    if (!n || ["0", "1", "2"].includes(n.id)) throw new Error("Can't find bookmark for id.");
    if (!n.url) store.folderRename(Number(id) - FOFF, d?.title ?? n.title);
    else store.editBookmark(Number(id) - OFF, d?.title ?? n.title, d?.url ?? n.url);
    const after = byId(String(id));
    changed();
    broadcast("bookmarks.onChanged", after.id, { title: after.title, url: after.url });
    return flat(after);
  }, "bookmarks");
  const remove = (_e, id) => {
    const n = byId(String(id));
    if (!n || ["0", "1", "2"].includes(n.id)) throw new Error("Can't find bookmark for id.");
    if (n.url) store.deleteBookmark(Number(id) - OFF);
    else store.folderDelete(Number(id) - FOFF);
    changed();
    broadcast("bookmarks.onRemoved", n.id, { parentId: n.parentId, index: n.index, node: flat(n) });
  };
  h("bookmarks.remove", remove, "bookmarks");
  h("bookmarks.removeTree", (_e, id) => {
    // a folder with everything in it
    const n = byId(String(id));
    if (n && !n.url) for (const c of n.children ?? []) store.deleteBookmark(Number(c.id) - OFF);
    return remove(_e, id);
  }, "bookmarks");
  h("bookmarks.move", (_e, id, d) => {
    const n = find(String(id));
    if (!n) throw new Error("Can't find bookmark for id.");
    if (d?.parentId != null) {
      const to = Number(d.parentId) >= FOFF ? folderName(d.parentId) : ["1", "2"].includes(String(d.parentId)) ? "" : null;
      if (to === null) throw new Error("Can't find parent bookmark for id.");
      const before = n;
      store.moveBookmark(Number(id) - OFF, to);
      changed();
      const after = find(String(id));
      broadcast("bookmarks.onMoved", after.id, { parentId: after.parentId, index: after.index, oldParentId: before.parentId, oldIndex: before.index });
      return after;
    }
    return n;
  }, "bookmarks");

  // ── history ──
  const db = store.db;
  const hItem = (r) => ({ id: String(r.id), url: r.url, title: r.title, lastVisitTime: r.at, visitCount: r.c ?? 1, typedCount: 0 });
  h("history.search", (_e, q) => {
    const start = Number(q?.startTime ?? Date.now() - 86_400_000);
    const end = Number(q?.endTime ?? Date.now() + 1);
    const max = Math.min(Number(q?.maxResults ?? 100) || 100, 5000);
    const t = `%${String(q?.text ?? "")}%`;
    return db
      .prepare("SELECT MAX(id) id, url, MAX(title) title, MAX(at) at, COUNT(*) c FROM history WHERE (url LIKE ? OR title LIKE ?) AND at >= ? AND at < ? GROUP BY url ORDER BY at DESC LIMIT ?")
      .all(t, t, start, end, max)
      .map(hItem);
  }, "history");
  h("history.getVisits", (_e, d) => db.prepare("SELECT id, at FROM history WHERE url = ? ORDER BY at").all(String(d?.url ?? "")).map((r) => ({ id: String(r.id), visitId: String(r.id), visitTime: r.at, referringVisitId: "0", transition: "link", isLocal: true })), "history");
  h("history.addUrl", (_e, d) => {
    if (!/^https?:/i.test(d?.url ?? "")) throw new Error("Invalid URL.");
    store.visit(d.url, String(d.title ?? ""));
  }, "history");
  h("history.deleteUrl", (_e, d) => {
    db.prepare("DELETE FROM history WHERE url = ?").run(String(d?.url ?? ""));
    broadcast("history.onVisitRemoved", { allHistory: false, urls: [String(d?.url ?? "")] });
  }, "history");
  h("history.deleteRange", (_e, d) => {
    db.prepare("DELETE FROM history WHERE at >= ? AND at < ?").run(Number(d?.startTime ?? 0), Number(d?.endTime ?? 0));
    broadcast("history.onVisitRemoved", { allHistory: false, urls: [] });
  }, "history");
  h("history.deleteAll", () => {
    store.deleteHistory(null);
    broadcast("history.onVisitRemoved", { allHistory: true, urls: [] });
  }, "history");

  // ── downloads ──
  const STATE = { running: "in_progress", done: "complete", failed: "interrupted", dangerous: "in_progress" };
  const dItem = (d) => ({
    id: d.id,
    url: d.url,
    finalUrl: d.url,
    referrer: "",
    filename: d.path,
    incognito: false,
    danger: d.danger ? (d.state === "dangerous" ? "file" : "accepted") : "safe",
    mime: "",
    startTime: new Date(d.at).toISOString(),
    state: STATE[d.state] ?? "interrupted",
    paused: !!running.get(d.id)?.isPaused?.(),
    canResume: !!running.get(d.id)?.canResume?.(),
    bytesReceived: d.got ?? 0,
    totalBytes: d.total ?? -1,
    fileSize: d.state === "done" ? (d.total ?? d.got ?? -1) : -1,
    exists: d.state === "done",
  });
  const wanted = []; // downloads asked for by extensions, waiting for chromium to start them
  h("downloads.download", (_e, o) => {
    const url = String(o?.url ?? "");
    if (!/^(https?|data|blob):/i.test(url)) throw new Error("Invalid URL.");
    return new Promise((resolve) => {
      wanted.push({ url, filename: o?.filename ? path.basename(String(o.filename)) : null, resolve, at: Date.now() });
      ses.downloadURL(url);
      setTimeout(() => resolve(undefined), 15000);
    });
  }, "downloads");
  h("downloads.search", (_e, q = {}) => {
    let list = downloads().map(dItem);
    if (q.id != null) list = list.filter((d) => d.id === q.id);
    if (q.url) list = list.filter((d) => d.url === q.url);
    if (q.state) list = list.filter((d) => d.state === q.state);
    if (q.query) list = list.filter((d) => [].concat(q.query).every((w) => `${d.url} ${d.filename}`.toLowerCase().includes(String(w).toLowerCase())));
    return list.slice(0, q.limit ?? 1000);
  }, "downloads");
  h("downloads.pause", (_e, id) => running.get(id)?.pause(), "downloads");
  h("downloads.resume", (_e, id) => running.get(id)?.resume(), "downloads");
  h("downloads.cancel", (_e, id) => running.get(id)?.cancel(), "downloads");
  h("downloads.erase", (_e, q = {}) => {
    const list = downloads();
    const gone = list.filter((d) => d.state !== "running" && (q.id == null || d.id === q.id) && (!q.url || d.url === q.url)).map((d) => d.id);
    for (const id of gone) list.splice(list.findIndex((d) => d.id === id), 1);
    emitAll("downloads", list);
    for (const id of gone) broadcast("downloads.onErased", id);
    return gone;
  }, "downloads");
  h("downloads.open", (_e, id) => {
    const d = downloads().find((x) => x.id === id && x.state === "done");
    if (d) shell.openPath(d.path);
  }, "downloads.open");
  h("downloads.show", (_e, id) => {
    const d = downloads().find((x) => x.id === id);
    if (d) shell.showItemInFolder(d.path);
    return !!d;
  }, "downloads");
  h("downloads.showDefaultFolder", () => shell.openPath(browser.downloadsDir), "downloads");
  h("downloads.setShelfEnabled", () => {}, "downloads");
  h("downloads.setUiOptions", () => {}, "downloads");
  h("downloads.getFileIcon", () => undefined, "downloads");

  // ── topSites, search ──
  h("topSites.get", () => store.topSites(10).map((t) => ({ url: t.url, title: t.title })), "topSites");
  h("search.query", (_e, q) => {
    const url = store.searchUrl(String(q?.text ?? ""));
    if (q?.disposition === "CURRENT_TAB" && browser.active != null) browser.view(browser.active)?.webContents.loadURL(url);
    else browser.open(url, true);
  }, "search");

  // ── sidePanel: the extension's page in eywa's sidebar ──
  const panel = new Map(); // extension id → { path, enabled, onAction }
  const panelOf = (e) => {
    const p = panel.get(e.id) ?? {};
    return { path: p.path ?? e.manifest?.side_panel?.default_path ?? null, enabled: p.enabled !== false, onAction: !!p.onAction };
  };
  h("sidePanel.setOptions", (e, o) => panel.set(e.extension.id, { ...panel.get(e.extension.id), ...(o?.path ? { path: String(o.path).replace(/^\//, "") } : {}), ...(o?.enabled != null ? { enabled: !!o.enabled } : {}) }), "sidePanel");
  h("sidePanel.getOptions", (e) => ({ path: panelOf(e.extension).path ?? undefined, enabled: panelOf(e.extension).enabled }), "sidePanel");
  h("sidePanel.setPanelBehavior", (e, b) => panel.set(e.extension.id, { ...panel.get(e.extension.id), onAction: !!b?.openPanelOnActionClick }), "sidePanel");
  h("sidePanel.getPanelBehavior", (e) => ({ openPanelOnActionClick: panelOf(e.extension).onAction }), "sidePanel");
  const openPanel = (ext) => {
    const p = panelOf(ext);
    if (!p.path || !p.enabled) return false;
    emitAll("webpanel-open", { url: `chrome-extension://${ext.id}/${p.path}`, name: ext.name });
    return true;
  };
  h("sidePanel.open", (e) => {
    if (!openPanel(e.extension)) throw new Error("No active side panel for this extension.");
  }, "sidePanel");

  // ── identity: sign-in with a website (oauth) in a small window; google account sign-in isn't possible ──
  h("identity.launchWebAuthFlow", (e, o) => {
    const start = String(o?.url ?? "");
    if (!/^https:\/\//i.test(start)) throw new Error("Authorization page could not be loaded.");
    const back = `https://${e.extension.id}.chromiumapp.org/`;
    return new Promise((resolve, reject) => {
      const w = new BrowserWindow({ parent: win, modal: false, width: 520, height: 680, show: !!o?.interactive, autoHideMenuBar: true, title: e.extension.name, webPreferences: { session: ses, sandbox: true, contextIsolation: true } });
      let done = false;
      const finish = (url) => {
        if (done) return;
        done = true;
        resolve(url);
        setImmediate(() => !w.isDestroyed() && w.destroy());
      };
      const watch = (ev, url) => {
        if (url.startsWith(back)) {
          ev?.preventDefault?.();
          finish(url);
        }
      };
      w.webContents.on("will-redirect", (ev, url) => watch(ev, url));
      w.webContents.on("will-navigate", (ev, url) => watch(ev, url));
      w.webContents.on("did-fail-load", (_ev, _c, _d, url) => watch(null, url));
      w.on("closed", () => !done && ((done = true), reject(new Error("The user did not approve access."))));
      if (!o?.interactive) setTimeout(() => !done && ((done = true), reject(new Error("User interaction required.")), w.destroy()), 10000);
      w.loadURL(start).catch(() => {});
    });
  }, "identity");
  h("identity.getAuthToken", () => {
    throw new Error("Google account sign-in isn't available in Eywa Chromium.");
  }, "identity");
  h("identity.getProfileUserInfo", () => ({ email: "", id: "" }), "identity");

  return {
    /** a download chromium started: hand it to the extension that asked, tell listeners */
    downloadStarted(d, item) {
      const i = wanted.findIndex((w) => w.url === d.url && Date.now() - w.at < 15000);
      if (i >= 0) {
        const w = wanted.splice(i, 1)[0];
        w.resolve(d.id);
      }
      broadcast("downloads.onCreated", dItem(d));
    },
    /** the filename an extension asked for (only a name, never a path) */
    wantedName(url) {
      return wanted.find((w) => w.url === url)?.filename ?? null;
    },
    downloadChanged(d) {
      broadcast("downloads.onChanged", { id: d.id, state: { current: STATE[d.state] ?? "interrupted" } });
    },
    visited(url, title) {
      broadcast("history.onVisited", { id: "0", url, title, lastVisitTime: Date.now(), visitCount: 1, typedCount: 0 });
    },
    bookmarkToggled(url, on) {
      const b = store.bookmarks().find((x) => x.url === url);
      const n = on && b ? find(String(b.id + OFF)) : null;
      if (n) broadcast("bookmarks.onCreated", n.id, n);
    },
    /** the toolbar button: the side panel instead of the popup, when the extension asked for that */
    actionOpensPanel(ext) {
      return panelOf(ext).onAction && openPanel(ext);
    },
  };
}

module.exports = { install };
