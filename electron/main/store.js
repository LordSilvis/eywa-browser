// eywa's own data: settings, the session, stats (json files) and history / bookmarks / site icons (eywa.db).
// the same files and the same database the tauri version used, in the same folder: moving over keeps everything
const fs = require("node:fs");
const path = require("node:path");
const { DatabaseSync } = require("node:sqlite");

const DEFAULTS = {
  search: "4how",
  shields: true,
  shields_off: [],
  sidebar_collapsed: false,
  show_bookmarks_bar: true,
  restore_session: true,
  block_trackers: true,
  theme: "comet",
  tabs: "top",
  show_stats: true,
  show_home: false,
  memory_saver: true,
  site_theme: "auto",
  block_cookie_banners: true,
  compact: false,
  permissions: {},
  workspaces: [{ id: 1, name: "Home", icon: "house" }],
  panels: [],
  show_sidebar: true,
  welcomed: false,
  clear_on_exit: false,
  animations: "lively",
  strip_tracking: true,
  shields_level: "standard",
  block_social: true,
  block_annoyances: false,
  block_fingerprinting: true,
  search_suggestions: true,
  search_private: "",
  app_icon: "comet",
  memory_level: "balanced",
  keep_active: [],
  hover_card: true,
  hover_memory: true,
  save_passwords: true,
  autofill: true,
  gpc: true,
  third_party_cookies: "private",
  focus_ring: false,
  swipe_nav: true,
  copy_toast: true,
  hw_accel: true,
  languages: [],
  translate: true,
  translate_to: "en",
  ask_download: true,
  profile: {},
  custom: {},
};

const ENGINES = {
  google: "https://www.google.com/search?q=",
  eywa: "https://eywa.lol/ask?q=",
  "4how": "https://eywa.lol/ask?q=",
  duckduckgo: "https://duckduckgo.com/?q=",
  brave: "https://search.brave.com/search?q=",
  startpage: "https://www.startpage.com/do/search?q=",
  ecosia: "https://www.ecosia.org/search?q=",
  qwant: "https://www.qwant.com/?q=",
  perplexity: "https://www.perplexity.ai/search?q=",
  bing: "https://www.bing.com/search?q=",
  yahoo: "https://search.yahoo.com/search?p=",
  mojeek: "https://www.mojeek.com/search?q=",
  yandex: "https://yandex.com/search/?text=",
};

const now = () => Date.now();

function readJson(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    return fallback;
  }
}

/** write next to the file first, then swap: a crash mid-write never leaves half a file */
function writeJson(file, value, pretty = false) {
  const tmp = `${file}.tmp`;
  try {
    fs.writeFileSync(tmp, pretty ? JSON.stringify(value, null, 2) : JSON.stringify(value));
    fs.renameSync(tmp, file);
  } catch (e) {
    console.error("store: can't write", file, e.message);
  }
}

function openDb(dir) {
  const file = path.join(dir, "eywa.db");
  const make = (f) => {
    const db = new DatabaseSync(f);
    db.exec(`PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL;
      CREATE TABLE IF NOT EXISTS history (id INTEGER PRIMARY KEY, url TEXT NOT NULL, title TEXT NOT NULL DEFAULT '', at INTEGER NOT NULL);
      CREATE INDEX IF NOT EXISTS history_at ON history(at);
      CREATE INDEX IF NOT EXISTS history_url ON history(url);
      CREATE TABLE IF NOT EXISTS bookmarks (id INTEGER PRIMARY KEY, url TEXT NOT NULL UNIQUE, title TEXT NOT NULL DEFAULT '', pos INTEGER NOT NULL DEFAULT 0);
      CREATE TABLE IF NOT EXISTS favicons (host TEXT PRIMARY KEY, data TEXT NOT NULL, at INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS bookmark_folders (id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE, pos INTEGER NOT NULL DEFAULT 0);`);
    // bookmark folders (eywa chromium): which folder a bookmark is in, '' = the bookmarks bar itself
    if (!db.prepare("PRAGMA table_info(bookmarks)").all().some((c) => c.name === "folder")) db.exec("ALTER TABLE bookmarks ADD COLUMN folder TEXT NOT NULL DEFAULT ''");
    return db;
  };
  try {
    const db = make(file);
    const ok = db.prepare("PRAGMA quick_check").get();
    if (ok && Object.values(ok)[0] === "ok") return db;
    db.close();
  } catch {
    /* broken: put it aside below */
  }
  // a broken database is kept aside (eywa.db.broken-…) and a fresh one made, instead of eywa not starting
  try {
    fs.renameSync(file, `${file}.broken-${now()}`);
  } catch {
    /* wasn't there */
  }
  try {
    return make(file);
  } catch {
    return make(":memory:");
  }
}

class Store {
  constructor(dir) {
    this.dir = dir;
    fs.mkdirSync(dir, { recursive: true });
    this.db = openDb(dir);
    const s = { ...DEFAULTS, ...readJson(path.join(dir, "settings.json"), {}) };
    if (s.search === "eywa") s.search = "4how";
    if (!Array.isArray(s.workspaces) || s.workspaces.length === 0) s.workspaces = DEFAULTS.workspaces;
    this.settings = s;
    this.stats = { blocked: 0, since: 0, ...readJson(path.join(dir, "stats.json"), {}) };
    if (!this.stats.since) this.stats.since = now();
  }

  saveSettings() {
    writeJson(path.join(this.dir, "settings.json"), this.settings, true);
  }
  saveStats() {
    writeJson(path.join(this.dir, "stats.json"), this.stats);
  }
  loadSession() {
    return { tabs: [], active: 0, workspaces: [], workspace: 1, tab_groups: [], groups: [], ...readJson(path.join(this.dir, "session.json"), {}) };
  }
  saveSession(s) {
    writeJson(path.join(this.dir, "session.json"), s);
  }

  searchUrl(q, priv = false) {
    const engine = priv && this.settings.search_private ? this.settings.search_private : this.settings.search;
    return (ENGINES[engine] ?? ENGINES.google) + encodeURIComponent(q);
  }

  // ── history ──
  visit(url, title) {
    const t = now();
    const recent = this.db.prepare("SELECT id FROM history WHERE url = ? AND at > ? ORDER BY at DESC LIMIT 1").get(url, t - 30 * 60_000);
    if (recent) this.db.prepare("UPDATE history SET at = ?, title = CASE WHEN ? = '' THEN title ELSE ? END WHERE id = ?").run(t, title, title, recent.id);
    else this.db.prepare("INSERT INTO history (url, title, at) VALUES (?, ?, ?)").run(url, title, t);
  }
  setTitle(url, title) {
    this.db.prepare("UPDATE history SET title = ? WHERE id = (SELECT id FROM history WHERE url = ? ORDER BY at DESC LIMIT 1)").run(title, url);
    this.db.prepare("UPDATE bookmarks SET title = ? WHERE url = ? AND title = ''").run(title, url);
  }
  history(q = "", limit = 500) {
    return this.db.prepare("SELECT id, url, title, at FROM history WHERE url LIKE ? OR title LIKE ? ORDER BY at DESC LIMIT ?").all(`%${q}%`, `%${q}%`, Math.min(limit, 5000));
  }
  historyOften(q, limit = 8) {
    return this.db
      .prepare("SELECT MIN(id) id, url, MAX(title) title, MAX(at) at, COUNT(*) c FROM history WHERE url LIKE ? OR title LIKE ? GROUP BY url ORDER BY (url LIKE ?) DESC, c DESC, at DESC LIMIT ?")
      .all(`%${q}%`, `%${q}%`, `%://${q}%`, limit);
  }
  pastSearches(q, limit = 3) {
    const rows = this.db.prepare("SELECT url, at FROM history WHERE url LIKE '%q=%' OR url LIKE '%query=%' OR url LIKE '%search_query=%' OR url LIKE '%p=%' OR url LIKE '%text=%' ORDER BY at DESC LIMIT 3000").all();
    const out = [];
    const lq = q.toLowerCase();
    for (const r of rows) {
      const term = searchTerm(r.url);
      if (term && term.toLowerCase().startsWith(lq) && term.toLowerCase() !== lq && !out.includes(term)) out.push(term);
      if (out.length >= limit) break;
    }
    return out;
  }
  deleteHistory(id) {
    if (id == null) this.db.exec("DELETE FROM history");
    else this.db.prepare("DELETE FROM history WHERE id = ?").run(id);
  }
  deleteHistorySite(site) {
    const rows = this.db.prepare("SELECT id, url FROM history").all();
    const del = this.db.prepare("DELETE FROM history WHERE id = ?");
    for (const r of rows) {
      try {
        const h = new URL(r.url).hostname.replace(/^www\./, "");
        if (h === site || h.endsWith(`.${site}`)) del.run(r.id);
      } catch {
        /* not an address */
      }
    }
  }
  pruneHistory(days) {
    this.db.prepare("DELETE FROM history WHERE at < ?").run(now() - Math.min(days, 36500) * 86_400_000);
  }
  topSites(limit = 8) {
    return this.db
      .prepare("SELECT MIN(id) id, url, MAX(title) title, MAX(at) at, COUNT(*) c FROM history WHERE at > ? AND url NOT LIKE '%eywa.lol/search%' AND url NOT LIKE '%eywa.lol/ask%' GROUP BY url ORDER BY c DESC, MAX(at) DESC LIMIT ?")
      .all(now() - 30 * 86_400_000, limit)
      .map(({ id, url, title, at }) => ({ id, url, title, at }));
  }

  // ── site icons ──
  setIcon(host, data) {
    if (!host || !data || data.length > 200_000) return;
    this.db.prepare("INSERT INTO favicons (host, data, at) VALUES (?, ?, ?) ON CONFLICT(host) DO UPDATE SET data = excluded.data, at = excluded.at").run(host, data, now());
  }
  icons(hosts) {
    const out = {};
    const q = this.db.prepare("SELECT data FROM favicons WHERE host = ?");
    for (const h of hosts) {
      const r = q.get(h);
      if (r) out[h] = r.data;
    }
    return out;
  }

  // ── bookmarks ──
  bookmarks() {
    return this.db.prepare("SELECT id, url, title, pos, folder FROM bookmarks ORDER BY pos, id").all();
  }
  // ── bookmark folders (one level, like the folders on chrome's bookmarks bar) ──
  folders() {
    return this.db.prepare("SELECT id, name, pos FROM bookmark_folders ORDER BY pos, id").all();
  }
  folderNew(name) {
    const n = String(name ?? "").trim().slice(0, 80) || "New folder";
    let pick = n;
    for (let i = 2; this.db.prepare("SELECT 1 FROM bookmark_folders WHERE name = ?").get(pick); i++) pick = `${n} (${i})`;
    const max = this.db.prepare("SELECT COALESCE(MAX(pos), 0) m FROM bookmark_folders").get().m;
    return Number(this.db.prepare("INSERT INTO bookmark_folders (name, pos) VALUES (?, ?)").run(pick, max + 1).lastInsertRowid);
  }
  folderRename(id, name) {
    const f = this.db.prepare("SELECT name FROM bookmark_folders WHERE id = ?").get(id);
    const n = String(name ?? "").trim().slice(0, 80);
    if (!f || !n || n === f.name) return;
    if (this.db.prepare("SELECT 1 FROM bookmark_folders WHERE name = ?").get(n)) throw new Error("There's a folder with that name already.");
    this.db.prepare("UPDATE bookmark_folders SET name = ? WHERE id = ?").run(n, id);
    this.db.prepare("UPDATE bookmarks SET folder = ? WHERE folder = ?").run(n, f.name);
  }
  // a folder goes, its bookmarks stay (on the bar)
  folderDelete(id) {
    const f = this.db.prepare("SELECT name FROM bookmark_folders WHERE id = ?").get(id);
    if (!f) return;
    this.db.prepare("UPDATE bookmarks SET folder = '' WHERE folder = ?").run(f.name);
    this.db.prepare("DELETE FROM bookmark_folders WHERE id = ?").run(id);
  }
  moveBookmark(id, folder) {
    const name = String(folder ?? "");
    if (name && !this.db.prepare("SELECT 1 FROM bookmark_folders WHERE name = ?").get(name)) throw new Error("That folder is gone.");
    this.db.prepare("UPDATE bookmarks SET folder = ? WHERE id = ?").run(name, id);
  }
  isBookmarked(url) {
    return !!this.db.prepare("SELECT 1 FROM bookmarks WHERE url = ?").get(url);
  }
  toggleBookmark(url, title) {
    if (this.isBookmarked(url)) {
      this.db.prepare("DELETE FROM bookmarks WHERE url = ?").run(url);
      return false;
    }
    const max = this.db.prepare("SELECT COALESCE(MAX(pos), 0) m FROM bookmarks").get().m;
    this.db.prepare("INSERT INTO bookmarks (url, title, pos) VALUES (?, ?, ?)").run(url, title, max + 1);
    return true;
  }
  editBookmark(id, title, url) {
    this.db.prepare("UPDATE bookmarks SET title = ?, url = ? WHERE id = ?").run(title, url, id);
  }
  deleteBookmark(id) {
    this.db.prepare("DELETE FROM bookmarks WHERE id = ?").run(id);
  }
  addBookmarks(list) {
    let n = 0;
    let pos = this.db.prepare("SELECT COALESCE(MAX(pos), 0) m FROM bookmarks").get().m;
    const ins = this.db.prepare("INSERT OR IGNORE INTO bookmarks (url, title, pos) VALUES (?, ?, ?)");
    for (const [url, title] of list) {
      if (!/^https?:/.test(url)) continue;
      n += Number(ins.run(url, title, ++pos).changes);
    }
    return n;
  }
}

/** the words searched for, from a search page's address */
function searchTerm(url) {
  try {
    const u = new URL(url);
    for (const k of ["q", "query", "search_query", "p", "text"]) {
      const v = u.searchParams.get(k);
      if (v && v.trim()) return v.trim();
    }
  } catch {
    /* not an address */
  }
  return null;
}

module.exports = { Store, DEFAULTS, ENGINES, searchTerm };
