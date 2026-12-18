// the tabs: each one is a WebContentsView (its own chromium page) placed over the frame where the ui says the
// content goes. the frame (ui), the popup layer (overlay) and the link bubble (status) are our own react pages
const { WebContentsView } = require("electron");
const path = require("node:path");
const fs = require("node:fs");
const { pageUrl, internalPage, resolveInput } = require("./urls");

const GROUP_COLORS = ["teal", "blue", "violet", "pink", "red", "orange", "yellow", "green", "grey"];

/** a key press → the name of eywa's action (the same list the frame has, see Shell.tsx) */
function shortcut(i) {
  const c = i.control || i.meta;
  const s = i.shift;
  const a = i.alt;
  const k = String(i.key).toLowerCase();
  if (c && !s && !a && k === "t") return "new-tab";
  if (c && s && !a && k === "n") return "new-private";
  if (!c && s && a && k === "n") return "new-tor";
  if (!c && s && a && k === "p") return "new-group";
  if (c && s && !a && k === "a") return "tab-search";
  if (c && s && !a && k === "p") return "palette";
  if (c && s && !a && k === "t") return "reopen-tab";
  if (c && !s && !a && (k === "w" || k === "f4")) return "close-tab";
  if (!c && !s && a && k === "f4") return "close-window";
  if ((c && !s && !a && k === "l") || (!c && !s && a && k === "d")) return "focus-address";
  if ((c && s && k === "r") || (c && k === "f5")) return "hard-reload";
  if ((c && !s && !a && k === "r") || (!c && !s && !a && k === "f5")) return "reload";
  if (c && !s && !a && k === "d") return "bookmark";
  if (c && s && !a && k === "s") return "screenshot";
  if (c && !s && !a && k === "h") return "history";
  if (c && !s && !a && k === "j") return "downloads";
  if (c && !s && !a && k === "f") return "find";
  if (c && !s && !a && k === "p") return "print";
  if (c && !s && !a && k === "u") return "view-source";
  if (c && k === "tab") return s ? "prev-tab" : "next-tab";
  if (c && !s && k === "pagedown") return "next-tab";
  if (c && !s && k === "pageup") return "prev-tab";
  if (c && !s && !a && /^[1-8]$/.test(k)) return `tab-${k}`;
  if (c && !s && !a && k === "9") return "tab-last";
  if (c && !a && (k === "+" || k === "=")) return "zoom-in";
  if (c && !a && k === "-") return "zoom-out";
  if (c && !s && !a && k === "0") return "zoom-reset";
  if (!c && a && k === "arrowleft") return "back";
  if (!c && a && k === "arrowright") return "forward";
  if (k === "f11") return "fullscreen";
  if (s && !c && !a && k === "escape") return "task-manager";
  if (k === "f12" || (c && s && k === "i")) return "devtools";
  if (c && !s && !a && k === "b") return "toggle-sidebar";
  return null;
}

/** chromium's network error page in comet's look: the sad cup, what happened, the error code */
function errorPage(url, code) {
  const esc = (x) => String(x).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  let host = url;
  try {
    host = new URL(url).hostname;
  } catch {
    /* as it is */
  }
  const text =
    code === "ERR_NAME_NOT_RESOLVED"
      ? `The server IP address of <b>${esc(host)}</b> could not be found.`
      : code === "ERR_INTERNET_DISCONNECTED"
        ? "You're not connected to the internet."
        : code === "ERR_CONNECTION_REFUSED"
          ? `<b>${esc(host)}</b> refused to connect.`
          : code === "ERR_CONNECTION_TIMED_OUT"
            ? `<b>${esc(host)}</b> took too long to respond.`
            : `The webpage at <b>${esc(url)}</b> might be temporarily down or it may have moved permanently to a new web address.`;
  const html = `<!--eywa-error--><!doctype html><html><head><meta charset="utf-8"><meta name="color-scheme" content="dark"><title>${esc(host)}</title><style>
body{margin:0;min-height:100vh;background:#1f2020;color:#e3e3e3;font:13px/1.55 "Segoe UI",system-ui,sans-serif;display:flex;justify-content:center;align-items:flex-start}
.card{margin-top:12vh;width:min(560px,90vw);background:#282929;border-radius:12px;padding:26px 28px}
svg{display:block;margin-bottom:14px}h1{font-size:18px;font-weight:600;margin:0 0 8px}p{margin:0 0 10px;color:#c7c7c7}
.code{font-size:12px;color:#9aa0a0}button{margin-top:10px;height:34px;padding:0 18px;border:0;border-radius:999px;background:#2dd4bf;color:#062e2c;font:600 13px system-ui;cursor:pointer}
</style></head><body><div class="card">
<svg width="44" height="44" viewBox="0 0 48 48" fill="none" stroke="#e3e3e3" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18h24v15a9 9 0 0 1-9 9h-6a9 9 0 0 1-9-9z"/><path d="M33 22h3a5 5 0 0 1 0 10h-3"/><path d="M16 28l3 3m0-3-3 3M24 28l3 3m0-3-3 3"/><path d="M20 37c2-1.5 4-1.5 6 0"/><path d="M14 6v5M11.5 8.5h5M27 4v3M25.5 5.5h3"/></svg>
<h1>This site can't be reached</h1><p>${text}</p><p class="code">${esc(code)}</p><button onclick="location.href=${esc(JSON.stringify(url))}">Reload</button></div></body></html>`;
  return `data:text/html;charset=utf-8,${encodeURIComponent(html)}`;
}

class Browser {
  constructor({ store, win, ses, privSes, preload, emit, downloads }) {
    this.store = store;
    this.win = win;
    this.ses = ses;
    this.privSes = privSes;
    this.preload = preload;
    this.emitTo = emit;
    this.downloadsDir = downloads;
    this.tabs = [];
    this.views = new Map();
    this.active = null;
    this.split = null;
    this.workspace = store.settings.workspaces[0]?.id ?? 1;
    this.groups = [];
    this.nextId = 1;
    this.nextGroup = 1;
    this.bounds = { x: 0, y: 80, w: 800, h: 600 };
    this.radius = 10;
    this.fullscreen = false;
    this.closed = [];
    this.lastSeen = new Map();
    this.upgraded = new Map();
    this.httpOk = new Set();
    this.lastSent = "";
    this.sendTimer = null;
    this.sessionDirty = false;
    this.onTab = null; // (id, view) → called for every new tab (extensions, shields)
    this.onLayout = null;
    this.onStatus = null;
    this.devtools = new Map(); // tab → its chrome devtools (a view docked right of the page)
    this.devtoolsW = 560;
    this.thumbs = new Map();
    this.failed = new Map();
  }

  // ── what the ui draws ──
  snapshot() {
    const used = new Set(this.tabs.map((t) => t.group).filter((g) => g != null));
    this.groups = this.groups.filter((g) => used.has(g.id));
    return { tabs: this.tabs, active: this.active, fullscreen: this.fullscreen, split: this.split, workspace: this.workspace, groups: this.groups };
  }
  /** a burst of changes (a page loading) goes out together, ~45 ms later; an unchanged list isn't sent */
  changed() {
    this.sessionDirty = true;
    if (this.sendTimer) return;
    this.sendTimer = setTimeout(() => {
      this.sendTimer = null;
      const snap = this.snapshot();
      const text = JSON.stringify(snap);
      if (text === this.lastSent) return;
      this.lastSent = text;
      this.emitTo(["ui", "overlay"], "tabs", snap);
    }, 16);
  }
  saveSession() {
    if (!this.sessionDirty) return;
    this.sessionDirty = false;
    // tor pages only make sense in a tor window: they never come back in a normal one
    const kept = this.tabs.filter((t) => !t.private && !t.url.startsWith("eywa://tor"));
    this.store.saveSession({
      tabs: kept.map((t) => t.url),
      active: Math.max(0, kept.findIndex((t) => t.id === this.active)),
      workspaces: kept.map((t) => t.workspace),
      workspace: this.workspace,
      tab_groups: kept.map((t) => t.group ?? null),
      // when each tab was last looked at (chromium's tab declutter)
      seen: kept.map((t) => t.seen ?? null),
      groups: this.groups,
    });
  }
  tab(id) {
    return this.tabs.find((t) => t.id === id);
  }
  view(id) {
    return this.views.get(id);
  }
  update(id, f) {
    const t = this.tab(id);
    if (t) {
      f(t);
      this.changed();
    }
  }
  idOf(wc) {
    for (const [id, v] of this.views) if (v.webContents === wc) return id;
    return null;
  }

  // ── opening ──
  open(target, activate = true, opts = {}) {
    const priv = !!opts.private || !!opts.tor;
    const id = this.nextId++;
    const t = {
      id,
      url: target,
      title: "",
      favicon: null,
      loading: true,
      canBack: false,
      canForward: false,
      blocked: 0,
      zoom: 1,
      pinned: false,
      audible: false,
      muted: false,
      private: priv,
      asleep: false,
      tor: !!opts.tor,
      workspace: opts.workspace ?? this.workspace,
      tint: null,
      vtint: null,
      group: opts.group ?? null,
    };
    // a tab opened from another one goes right after it, like chrome
    const after = opts.after != null ? this.tabs.findIndex((x) => x.id === opts.after) : -1;
    if (after >= 0) this.tabs.splice(after + 1, 0, t);
    else this.tabs.push(t);
    // tabs from last time that aren't the open one wait without a page until you click them (fast start, little memory)
    if (opts.asleep && !activate) {
      t.asleep = true;
      t.loading = false;
      t.title = opts.title ?? "";
    } else {
      this.makeView(id, t);
      this.load(id, target);
    }
    if (activate || this.active == null) this.active = id;
    this.layout();
    if (activate) this.view(id)?.webContents.focus();
    this.changed();
    return id;
  }
  /** the page itself (again after a tab slept) */
  makeView(id, t) {
    const view = new WebContentsView({
      webPreferences: {
        session: t.private ? this.privSes : this.ses,
        preload: this.preload,
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
        spellcheck: true,
        backgroundThrottling: true,
        // chromium's own pdf viewer
        plugins: true,
      },
    });
    view.setBackgroundColor("#0d0d10");
    view.setVisible(false);
    this.views.set(id, view);
    this.win.contentView.addChildView(view);
    this.hook(id, view);
    this.onTab?.(id, view, t);
    return view;
  }
  /** a small picture of a tab (the hover card shows it), taken while it's still on screen */
  snap(id) {
    const v = this.view(id);
    if (!v || !v.getVisible()) return;
    v.webContents
      .capturePage()
      .then((img) => {
        if (!img.isEmpty()) this.thumbs.set(id, img.resize({ width: 320, quality: "good" }).toJPEG(72).toString("base64"));
      })
      .catch(() => {});
  }
  /** memory saver: a tab you haven't looked at in a while lets go of its page (it comes back when you open it) */
  sleep(id) {
    const t = this.tab(id);
    const v = this.views.get(id);
    if (!t || !v || t.asleep || id === this.active || (this.split && this.split.includes(id))) return;
    // how much it frees (chromium's memory saver says it on the tab card and in the address bar)
    try {
      const pid = v.webContents.getOSProcessId();
      const m = require("electron").app.getAppMetrics().find((x) => x.pid === pid);
      if (m?.memory?.workingSetSize) t.freed = m.memory.workingSetSize * 1024;
    } catch {
      /* not measurable */
    }
    t.asleep = true;
    this.views.delete(id);
    this.win.contentView.removeChildView(v);
    v.webContents.close();
    this.changed();
  }
  sleepIdle() {
    const s = this.store.settings;
    if (!s.memory_saver) return;
    const mins = { moderate: 60, balanced: 10, maximum: 5 }[s.memory_level ?? "balanced"] ?? 10;
    const keep = new Set(s.keep_active ?? []);
    const now = Date.now();
    for (const t of this.tabs) {
      if (t.asleep || t.audible || t.id === this.active || !/^https?:/.test(t.url)) continue;
      let host = "";
      try {
        host = new URL(t.url).hostname.replace(/^www\./, "");
      } catch {
        /* not a site */
      }
      if ([...keep].some((k) => host === k || host.endsWith(`.${k}`))) continue;
      const seen = this.lastSeen.get(t.id) ?? now;
      if (!this.lastSeen.has(t.id)) this.lastSeen.set(t.id, now);
      if (now - seen > mins * 60_000) this.sleep(t.id);
    }
  }
  load(id, target) {
    const v = this.view(id);
    if (!v) return;
    const page = target.startsWith("eywa://") ? target.slice(7) : null;
    v.webContents.loadURL(page != null ? pageUrl(page || "newtab") : this.upgrade(target)).catch(() => {});
  }
  /** chromium's https-upgrades: an http:// address is tried over https first; if that doesn't answer, the http one
   * loads (and that site is remembered). never for local addresses */
  upgrade(url) {
    if (this.store.settings.https_upgrade === false || !/^http:\/\//i.test(url)) return url;
    try {
      const u = new URL(url);
      const h = u.hostname;
      if (this.httpOk.has(h) || !h.includes(".") || /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|\[)/.test(h) || /\.(local|lan|test|internal|home|localhost|onion)$/.test(h) || /^\d+\.\d+\.\d+\.\d+$/.test(h) || u.port) return url;
      u.protocol = "https:";
      this.upgraded.set(u.toString(), url);
      return u.toString();
    } catch {
      return url;
    }
  }
  /** the address bar: a site, a search, or one of our pages */
  go(id, input) {
    const t = id != null ? this.tab(id) : this.tab(this.active);
    const url = resolveInput(input, this.store, !!t?.private);
    if (!t) return this.open(url, true);
    t.url = url;
    t.loading = true;
    if (!this.views.has(t.id)) {
      t.asleep = false;
      this.makeView(t.id, t);
    }
    this.load(t.id, url);
    this.changed();
    return t.id;
  }

  hook(id, view) {
    const wc = view.webContents;
    const me = this;
    const urlNow = () => {
      const u = wc.getURL();
      if (u.startsWith("data:text/html;charset=utf-8,%3C!--eywa-error")) return this.failed.get(id) ?? u;
      const page = internalPage(u);
      return page != null ? `eywa://${page}` : u;
    };
    const nav = () =>
      this.update(id, (t) => {
        t.url = urlNow() || t.url;
        t.canBack = wc.navigationHistory.canGoBack();
        t.canForward = wc.navigationHistory.canGoForward();
      });
    wc.on("did-start-loading", () => this.update(id, (t) => (t.loading = true)));
    wc.on("did-stop-loading", () => {
      this.update(id, (t) => (t.loading = false));
      const t = this.tab(id);
      if (t && !t.private && /^https?:/.test(t.url)) {
        this.store.visit(t.url, t.title);
        this.onVisit?.(t.url, t.title);
      }
    });
    wc.on("did-navigate", (_e, url) => {
      this.update(id, (t) => {
        t.blocked = 0;
        t.favicon = null;
        t.tint = null;
      });
      nav();
      void url;
    });
    wc.on("did-navigate-in-page", (_e, _url, main) => main && nav());
    wc.on("page-title-updated", (_e, title) => {
      this.update(id, (t) => (t.title = title));
      const t = this.tab(id);
      if (t && !t.private && /^https?:/.test(t.url)) this.store.setTitle(t.url, title);
    });
    wc.on("page-favicon-updated", (_e, favs) => {
      const f = favs.find((x) => /^(https?:|data:image)/.test(x));
      if (f) this.update(id, (t) => (t.favicon = f));
      // kept for the bookmarks bar, shortcuts and suggestions (not for private tabs)
      if (f && !this.tab(id)?.private) this.onFavicon?.(wc.getURL(), f, wc.session);
    });
    wc.on("audio-state-changed", (e) => {
      if (e.audible) this.onHeard?.(id);
      this.update(id, (t) => (t.audible = !!e.audible));
    });
    wc.on("enter-html-full-screen", () => this.setFullscreen(true));
    wc.on("leave-html-full-screen", () => this.setFullscreen(false));
    wc.on("render-process-gone", (_e, d) => {
      if (d.reason === "clean-exit") return;
      const t = this.tab(id);
      if (!t || !/^https?:/.test(t.url)) return;
      // eywa's page instead of an empty tab (reload brings the site back)
      const esc = (x) => String(x).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
      const html = `<!doctype html><meta charset="utf-8"><title>${esc(t.title || t.url)}</title><body style="margin:0;display:grid;place-items:center;height:100vh;background:#0d0f14;color:#eceef2;font:14px system-ui"><div style="text-align:center;max-width:420px"><p style="font-size:20px;font-weight:600;margin:0 0 8px">This page crashed</p><p style="opacity:.65;margin:0 0 18px">Something inside <b>${esc(new URL(t.url).hostname)}</b> went wrong. Your other tabs are fine.</p><a href="${esc(t.url)}" style="display:inline-block;padding:9px 18px;border-radius:999px;background:#2dd4bf;color:#04211f;text-decoration:none;font-weight:600">Reload</a></div>`;
      wc.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`).catch(() => {});
    });
    wc.on("will-navigate", (e, url) => {
      const up = this.upgrade(url);
      if (up !== url) {
        e.preventDefault();
        wc.loadURL(up).catch(() => {});
      }
    });
    wc.on("did-fail-load", (_e, code, desc, url, main) => {
      // -3 = stopped / replaced by another page: no error page
      if (!main || code === -3 || !/^https?:/.test(url)) return;
      // an https upgrade that didn't work: back to the http address, and that site stays http
      const plain = this.upgraded.get(url);
      if (plain) {
        this.upgraded.delete(url);
        try {
          this.httpOk.add(new URL(plain).hostname);
        } catch {}
        return void wc.loadURL(plain).catch(() => {});
      }
      // chromium's "this site can't be reached", the way comet draws it: a card with the address and the error code
      this.failed.set(id, url);
      wc.loadURL(errorPage(url, desc)).catch(() => {});
    });
    // links that open a new window: a tab right after this one (sized pop-ups like sign-in windows: their own window)
    wc.setWindowOpenHandler((d) => {
      const popup = d.features && /width=|height=/.test(d.features) && d.disposition === "new-window";
      if (popup) {
        return { action: "allow", overrideBrowserWindowOptions: { width: 520, height: 680, autoHideMenuBar: true, backgroundColor: "#0d0d10", webPreferences: { session: me.tab(id)?.private ? me.privSes : me.ses, sandbox: true, contextIsolation: true } } };
      }
      if (/^chrome-extension:/.test(d.url)) {
        // an extension's own page: only once (it comes to the front when it's already open)
        const open = me.tabs.find((t) => t.url.split("#")[0] === d.url.split("#")[0]);
        if (open) {
          me.activate(open.id);
          return { action: "deny" };
        }
      }
      setImmediate(() => me.open(d.url, d.disposition !== "background-tab", { after: id, private: me.tab(id)?.private }));
      return { action: "deny" };
    });
    // our own right-click menu (the popup layer draws it)
    wc.on("context-menu", (_e, p) => {
      const r = this.rectOf(id) ?? this.bounds;
      const kind = p.mediaType === "image" ? "image" : p.mediaType === "video" ? "video" : p.mediaType === "audio" ? "audio" : p.selectionText ? "text" : "page";
      this.emitTo(["ui"], "page-menu", {
        tab: id,
        x: r.x + p.x,
        y: r.y + p.y,
        kind,
        link: p.linkURL || "",
        src: p.srcURL || "",
        selection: (p.selectionText || "").slice(0, 500),
        editable: !!p.isEditable,
        page: urlNow(),
        // chromium's spell checker: the word and what it suggests
        canBack: wc.navigationHistory.canGoBack(),
        canForward: wc.navigationHistory.canGoForward(),
        misspelled: p.misspelledWord || "",
        suggestions: (p.dictionarySuggestions || []).slice(0, 5),
        // where in the page (a video under the mouse → picture in picture)
        px: p.x,
        py: p.y,
        // items extensions added (chrome.contextMenus)
        ext: this.extMenu?.(wc, p) ?? [],
        // saved addresses for "fill address" on a form field
        addr: p.isEditable && !this.tab(id)?.private ? (this.addrMenu?.() ?? []) : [],
        // a password field: chromium's "suggest strong password"
        pwfield: p.formControlType === "input-password",
      });
    });
    wc.on("found-in-page", (_e, r) => this.emitTo(["ui"], "updatefindmatchescount", { tab: id, active: r.activeMatchOrdinal, count: r.matches, final: r.finalUpdate }));
    wc.on("update-target-url", (_e, url) => this.onStatus?.(id, url));
    wc.on("focus", () => this.emitTo(["ui"], "focus-refresh", { tab: id }));
    // eywa's shortcuts (ctrl+t, ctrl+w …) also while a website has the keyboard
    wc.on("before-input-event", (e, i) => {
      if (this.tabSwitch?.(i)) return e.preventDefault();
      if (i.type !== "keyDown") return;
      if (this.extKey?.(i)) return e.preventDefault();
      const name = shortcut(i);
      if (name) {
        e.preventDefault();
        this.emitTo(["ui"], "shortcut", name);
      }
    });
  }

  setFullscreen(on) {
    this.fullscreen = on;
    this.win.setFullScreen(on);
    setTimeout(() => {
      this.layout();
      this.changed();
    }, 60);
  }

  // ── switching / closing ──
  activate(id) {
    if (!this.tab(id)) return;
    const prev = this.active;
    if (prev != null && prev !== id) this.snap(prev);
    // when each tab was last looked at (tab search shows "· 4 hours ago" like chromium)
    const pt = prev != null ? this.tab(prev) : null;
    if (pt && prev !== id) pt.seen = Date.now();
    this.active = id;
    const t = this.tab(id);
    t.seen = Date.now();
    if (t.workspace !== this.workspace) this.workspace = t.workspace;
    if (t.asleep || !this.views.has(id)) {
      // back to a tab the memory saver put to sleep: the address bar shows it for a moment
      if (t.asleep && t.freed) {
        t.woke = t.freed;
        setTimeout(() => {
          if (this.tab(id)?.woke) {
            delete this.tab(id).woke;
            this.changed();
          }
        }, 12000);
      }
      t.asleep = false;
      this.makeView(id, t);
      this.load(id, t.url);
    }
    this.lastSeen.set(id, Date.now());
    this.layout();
    this.view(id)?.webContents.focus();
    this.changed();
  }
  close(id) {
    const i = this.tabs.findIndex((t) => t.id === id);
    if (i < 0) return;
    const [t] = this.tabs.splice(i, 1);
    if (/^https?:/.test(t.url) && !t.private) {
      this.closed.push([t.url, t.title, Date.now()]);
      if (this.closed.length > 25) this.closed.shift();
    }
    if (this.split && (this.split[0] === id || this.split[1] === id)) {
      if (this.active === id) this.active = this.split[0] === id ? this.split[1] : this.split[0];
      this.split = null;
    }
    if (this.active === id) {
      const same = this.tabs.filter((x) => x.workspace === t.workspace);
      const pos = this.tabs.slice(0, i).filter((x) => x.workspace === t.workspace).length;
      this.active = (same[pos] ?? same[pos - 1] ?? null)?.id ?? null;
    }
    const dv = this.devtools.get(id);
    if (dv) {
      this.devtools.delete(id);
      this.win.contentView.removeChildView(dv);
      dv.webContents.close();
    }
    const v = this.views.get(id);
    this.views.delete(id);
    if (v) {
      this.win.contentView.removeChildView(v);
      // the page goes away for real (its process too, if no other tab uses it)
      v.webContents.close();
    }
    if (this.active == null) {
      if (this.tabs.length === 0) return this.open("eywa://newtab", true);
      this.active = this.tabs[this.tabs.length - 1].id;
    }
    this.layout();
    this.view(this.active)?.webContents.focus();
    this.changed();
  }
  reopen(index) {
    // a picked one from "recently closed" (tab search, the menu), or the last one
    const i = Number.isInteger(index) && index >= 0 && index < this.closed.length ? this.closed.length - 1 - index : this.closed.length - 1;
    const [last] = i >= 0 ? this.closed.splice(i, 1) : [];
    if (last) this.open(last[0], true);
  }

  // ── where tabs go ──
  visible() {
    if (this.active == null) return [];
    const full = this.fullscreen ? { x: 0, y: 0, w: this.win.getContentBounds().width, h: this.win.getContentBounds().height } : this.bounds;
    const s = this.split;
    if (s && (s[0] === this.active || s[1] === this.active) && !this.fullscreen) {
      const gap = 6;
      const half = Math.max(1, Math.floor((full.w - gap) / 2));
      return [
        [s[0], { ...full, w: half }],
        [s[1], { ...full, x: full.x + half + gap, w: Math.max(1, full.w - half - gap) }],
      ];
    }
    return [[this.active, full]];
  }
  rectOf(id) {
    return this.visible().find(([i]) => i === id)?.[1];
  }
  /** chrome's devtools for a tab, docked right of the page like in chrome (F12, Inspect) */
  toggleDevtools(id) {
    const wc = this.view(id)?.webContents;
    if (!wc) return;
    const open = this.devtools.get(id);
    if (open) {
      this.devtools.delete(id);
      wc.closeDevTools();
      this.win.contentView.removeChildView(open);
      open.webContents.close();
    } else {
      const dv = new WebContentsView();
      dv.setBackgroundColor("#202124");
      this.win.contentView.addChildView(dv);
      wc.setDevToolsWebContents(dv.webContents);
      wc.openDevTools({ mode: "detach", activate: true });
      this.devtools.set(id, dv);
    }
    this.layout();
  }
  layout() {
    const shown = new Map(this.visible());
    // the active tab's devtools take the right part of its place
    for (const [id, dv] of this.devtools) {
      const r = shown.get(id);
      if (!r || this.fullscreen) {
        dv.setVisible(false);
        continue;
      }
      const w = Math.min(this.devtoolsW, Math.max(320, Math.round(r.w * 0.45)));
      shown.set(id, { ...r, w: Math.max(1, r.w - w - 6) });
      dv.setBounds({ x: Math.round(r.x + r.w - w), y: Math.round(r.y), width: w, height: Math.round(r.h) });
      if (dv.setBorderRadius) dv.setBorderRadius(Math.round(this.radius));
      dv.setVisible(true);
    }
    for (const [id, v] of this.views) {
      const r = shown.get(id);
      if (r) {
        v.setBounds({ x: Math.round(r.x), y: Math.round(r.y), width: Math.max(1, Math.round(r.w)), height: Math.max(1, Math.round(r.h)) });
        if (v.setBorderRadius) v.setBorderRadius(this.fullscreen ? 0 : Math.round(this.radius));
        if (!v.getVisible()) v.setVisible(true);
        this.lastSeen.set(id, Date.now());
      } else if (v.getVisible()) {
        v.setVisible(false);
      }
    }
    this.onLayout?.();
  }

  newGroup(tabs) {
    const id = this.nextGroup++;
    const color = GROUP_COLORS[(id - 1) % GROUP_COLORS.length];
    this.groups.push({ id, name: "", color, collapsed: false });
    for (const t of this.tabs) if (tabs.includes(t.id)) t.group = id;
    this.changed();
    return id;
  }

  /** a unique file name in the downloads folder */
  uniquePath(name) {
    const clean = name.replace(/[<>:"/\\|?*\u0000-\u001f]/g, "_") || "download";
    const ext = path.extname(clean);
    const base = clean.slice(0, clean.length - ext.length);
    let p = path.join(this.downloadsDir, clean);
    for (let n = 1; fs.existsSync(p) && n < 1000; n++) p = path.join(this.downloadsDir, `${base} (${n})${ext}`);
    return p;
  }
}

module.exports = { Browser, GROUP_COLORS };
