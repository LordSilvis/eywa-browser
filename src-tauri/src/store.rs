//! everything the browser keeps on disk: history + bookmarks (sqlite), settings and the last session (json).
use parking_lot::Mutex;
use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};
use std::{
    collections::{HashMap, HashSet},
    fs,
    path::PathBuf,
};

#[derive(Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct Settings {
    /// "google" | "eywa" | "duckduckgo" | "brave" | "bing"
    pub search: String,
    pub shields: bool,
    /// sites (host names) where the shields are switched off
    pub shields_off: HashSet<String>,
    pub sidebar_collapsed: bool,
    pub show_bookmarks_bar: bool,
    pub restore_session: bool,
    pub block_trackers: bool,
    /// look of the browser (see src/lib/themes.ts)
    pub theme: String,
    /// "top" = tabs in a row above the address bar, "side" / "right" = a tab list on that side, "single" = one bar for address + tabs
    pub tabs: String,
    /// stats (ads blocked …) on the new tab page
    pub show_stats: bool,
    /// a home button next to reload
    pub show_home: bool,
    /// tabs you haven't looked at for a while are put to sleep (frees memory)
    pub memory_saver: bool,
    /// how websites should look: "auto" (like windows), "dark", "light"
    pub site_theme: String,
    /// extra filter lists against "we use cookies" popups
    pub block_cookie_banners: bool,
    /// the bars hide until the mouse goes to the top edge
    pub compact: bool,
    /// what sites may use: "youtube.com|camera" → true / false
    pub permissions: HashMap<String, bool>,
    /// groups of tabs (zen style). there's always at least one
    pub workspaces: Vec<Workspace>,
    /// web panels: sites that open beside the page from the right-hand rail (brave / zen style)
    pub panels: Vec<String>,
    /// the rail with the web panels
    pub show_sidebar: bool,
    /// the welcome page was shown
    pub welcomed: bool,
    /// forget history, cookies and cache when eywa closes (brave's "clear on exit")
    pub clear_on_exit: bool,
    /// "lively" | "subtle" | "off": how much the browser moves
    pub animations: String,
    /// downloads: ask where to save every file (a windows "save as" box) instead of straight into Downloads
    pub ask_download: bool,
    /// you: name and picture (settings → you and eywa)
    pub profile: serde_json::Value,
    /// take tracking bits (utm_source, fbclid …) off links before the page loads
    pub strip_tracking: bool,
    /// brave's "trackers & ads blocking": "standard" or "aggressive" (more lists, first-party ads too)
    pub shields_level: String,
    /// facebook / x / linkedin buttons and embeds that follow you around (fanboy's social list)
    pub block_social: bool,
    /// "open in app" bars, newsletter boxes, chat bubbles, notification asks (annoyance lists)
    pub block_annoyances: bool,
    /// brave's fingerprinting protection: canvas, audio and cpu answers are a little different on every site
    pub block_fingerprinting: bool,
    /// eywa's own app icon (window, taskbar, shortcuts): "comet", "night", "teal", "nebula", "sunrise", "aurora", "mono"
    pub app_icon: String,
    /// memory saver strength: "moderate" (1 h), "balanced" (15 min), "maximum" (5 min)
    pub memory_level: String,
    /// sites that never go to sleep
    pub keep_active: Vec<String>,
    /// the card when you rest the mouse on a tab, and whether it shows memory
    pub hover_card: bool,
    pub hover_memory: bool,
    /// windows' password manager in pages (offers to save, fills in) and form autofill (addresses …)
    pub save_passwords: bool,
    pub autofill: bool,
    /// the search engine in private tabs and windows ("" = the same as normal)
    pub search_private: String,
    /// search suggestions while typing in the address bar (the typed text goes to duckduckgo)
    pub search_suggestions: bool,
    /// global privacy control: tell sites not to sell or share your data (Sec-GPC header)
    pub gpc: bool,
    /// "allow" | "private" | "block": third-party cookies aren't sent with requests to other sites
    pub third_party_cookies: String,
    /// accessibility: a ring around whatever has the keyboard focus on a page
    pub focus_ring: bool,
    /// go back / forward by swiping on the touchpad
    pub swipe_nav: bool,
    /// a little "copied" note when you copy a link
    pub copy_toast: bool,
    /// use the graphics card (off = --disable-gpu, after a restart)
    pub hw_accel: bool,
    /// the languages websites are asked for, in order ("de-DE", "en" …). empty = like windows
    pub languages: Vec<String>,
    /// "translate page" in the right-click menu (opens the page through google translate)
    pub translate: bool,
    /// the language pages are translated into
    pub translate_to: String,
    /// the look you build yourself: browser style, accent, corners, density, tab style, toolbar buttons,
    /// new tab bits, custom css (see src/lib/custom.ts)
    pub custom: serde_json::Value,
}

#[derive(Clone, Serialize, Deserialize)]
pub struct Workspace {
    pub id: u32,
    pub name: String,
    /// a phosphor icon name the ui knows (house, briefcase, game-controller …)
    pub icon: String,
}

impl Default for Settings {
    fn default() -> Self {
        Self {
            search: "4how".into(),
            shields: true,
            shields_off: HashSet::new(),
            sidebar_collapsed: false,
            show_bookmarks_bar: true,
            restore_session: true,
            block_trackers: true,
            theme: "comet".into(),
            tabs: "top".into(),
            show_stats: true,
            show_home: false,
            memory_saver: true,
            site_theme: "auto".into(),
            block_cookie_banners: true,
            compact: false,
            permissions: HashMap::new(),
            workspaces: vec![Workspace { id: 1, name: "Home".into(), icon: "house".into() }],
            panels: vec![],
            show_sidebar: true,
            welcomed: false,
            clear_on_exit: false,
            animations: "lively".into(),
            strip_tracking: true,
            shields_level: "standard".into(),
            block_social: true,
            block_annoyances: false,
            block_fingerprinting: true,
            search_suggestions: true,
            search_private: String::new(),
            app_icon: "comet".into(),
            memory_level: "balanced".into(),
            keep_active: vec![],
            hover_card: true,
            hover_memory: true,
            save_passwords: true,
            autofill: true,
            gpc: true,
            third_party_cookies: "private".into(),
            focus_ring: false,
            swipe_nav: true,
            copy_toast: true,
            hw_accel: true,
            languages: vec![],
            translate: true,
            translate_to: "en".into(),
            ask_download: true,
            profile: serde_json::json!({}),
            custom: serde_json::json!({}),
        }
    }
}
/// the search engines you can pick (same list as the settings page)
const ENGINES: &[(&str, &str)] = &[
    ("google", "https://www.google.com/search?q="),
    // eywa search became 4how (eywa.lol/search sends you there anyway)
    ("eywa", "https://eywa.lol/ask?q="),
    ("4how", "https://eywa.lol/ask?q="),
    ("duckduckgo", "https://duckduckgo.com/?q="),
    ("brave", "https://search.brave.com/search?q="),
    ("startpage", "https://www.startpage.com/do/search?q="),
    ("ecosia", "https://www.ecosia.org/search?q="),
    ("qwant", "https://www.qwant.com/?q="),
    ("perplexity", "https://www.perplexity.ai/search?q="),
    ("bing", "https://www.bing.com/search?q="),
    ("yahoo", "https://search.yahoo.com/search?p="),
    ("mojeek", "https://www.mojeek.com/search?q="),
    ("yandex", "https://yandex.com/search/?text="),
];

impl Settings {
    /// the search url for some text typed in the address bar
    /// where a search goes. private tabs / windows can have their own engine
    pub fn search_url(&self, q: &str, private: bool) -> String {
        let q = url::form_urlencoded::byte_serialize(q.as_bytes()).collect::<String>();
        let engine = if private && !self.search_private.is_empty() { &self.search_private } else { &self.search };
        let base = ENGINES.iter().find(|(id, _)| *id == engine).map(|(_, u)| *u).unwrap_or(ENGINES[0].1);
        format!("{base}{q}")
    }
}

#[derive(Clone, Serialize, Deserialize, Default)]
#[serde(default)]
pub struct Session {
    pub tabs: Vec<String>,
    pub active: usize,
    /// the workspace of each tab (same order as tabs)
    pub workspaces: Vec<u32>,
    pub workspace: u32,
    /// the group of each tab (same order), and the groups
    pub tab_groups: Vec<Option<u32>>,
    pub groups: Vec<crate::browser::Group>,
}

#[derive(Serialize, Clone)]
pub struct HistoryItem {
    pub id: i64,
    pub url: String,
    pub title: String,
    pub at: i64,
}
#[derive(Serialize, Clone)]
pub struct Bookmark {
    pub id: i64,
    pub url: String,
    pub title: String,
    pub pos: i64,
}

/// what shields did since install (new tab page)
#[derive(Clone, Serialize, Deserialize, Default)]
#[serde(default)]
pub struct Stats {
    pub blocked: u64,
    pub since: i64,
}

pub struct Store {
    pub dir: PathBuf,
    db: Mutex<Connection>,
    pub settings: Mutex<Settings>,
    pub stats: Mutex<Stats>,
}

/// the history/bookmarks database. a broken file (a crash mid-write, a full disk) is put aside as
/// eywa.db.broken and a fresh one is made; if even that fails eywa runs with one in memory instead of not starting
fn open_db(dir: &std::path::Path) -> Connection {
    let path = dir.join("eywa.db");
    let ok = |c: &Connection| c.query_row("PRAGMA quick_check", [], |r| r.get::<_, String>(0)).map(|v| v == "ok").unwrap_or(false);
    if let Ok(c) = Connection::open(&path) {
        let _ = c.busy_timeout(std::time::Duration::from_secs(3));
        if ok(&c) {
            return c;
        }
        drop(c);
        let _ = fs::rename(&path, dir.join(format!("eywa.db.broken-{}", now())));
        let _ = fs::remove_file(dir.join("eywa.db-wal"));
        let _ = fs::remove_file(dir.join("eywa.db-shm"));
    }
    match Connection::open(&path) {
        Ok(c) => c,
        Err(_) => Connection::open_in_memory().expect("sqlite in memory"),
    }
}

fn now() -> i64 {
    std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_millis() as i64).unwrap_or(0)
}

impl Store {
    pub fn open(dir: PathBuf) -> Self {
        let _ = fs::create_dir_all(&dir);
        let db = open_db(&dir);
        let _ = db.execute_batch(
            "PRAGMA journal_mode=WAL;
             CREATE TABLE IF NOT EXISTS history (id INTEGER PRIMARY KEY, url TEXT NOT NULL, title TEXT NOT NULL DEFAULT '', at INTEGER NOT NULL);
             CREATE INDEX IF NOT EXISTS history_at ON history(at);
             CREATE INDEX IF NOT EXISTS history_url ON history(url);
             CREATE TABLE IF NOT EXISTS bookmarks (id INTEGER PRIMARY KEY, url TEXT NOT NULL UNIQUE, title TEXT NOT NULL DEFAULT '', pos INTEGER NOT NULL DEFAULT 0);
             CREATE TABLE IF NOT EXISTS favicons (host TEXT PRIMARY KEY, data TEXT NOT NULL, at INTEGER NOT NULL);",
        );
        let mut settings: Settings = fs::read(dir.join("settings.json")).ok().and_then(|b| serde_json::from_slice(&b).ok()).unwrap_or_default();
        // "eywa search" is 4how now
        if settings.search == "eywa" {
            settings.search = "4how".into();
        }
        if settings.search_private == "eywa" {
            settings.search_private = "4how".into();
        }
        if settings.workspaces.is_empty() {
            settings.workspaces = Settings::default().workspaces;
        }
        let mut stats: Stats = fs::read(dir.join("stats.json")).ok().and_then(|b| serde_json::from_slice(&b).ok()).unwrap_or_default();
        if stats.since == 0 {
            stats.since = now();
        }
        Self { dir, db: Mutex::new(db), settings: Mutex::new(settings), stats: Mutex::new(stats) }
    }

    pub fn save_settings(&self) {
        // a private window changes settings for itself only
        if crate::is_private_window() {
            return;
        }
        let s = self.settings.lock().clone();
        let _ = fs::write(self.dir.join("settings.json"), serde_json::to_vec_pretty(&s).unwrap_or_default());
    }

    pub fn save_stats(&self) {
        if crate::is_private_window() {
            return;
        }
        let s = self.stats.lock().clone();
        let _ = fs::write(self.dir.join("stats.json"), serde_json::to_vec(&s).unwrap_or_default());
    }

    pub fn load_session(&self) -> Session {
        fs::read(self.dir.join("session.json")).ok().and_then(|b| serde_json::from_slice(&b).ok()).unwrap_or_default()
    }
    pub fn save_session(&self, s: &Session) {
        if crate::is_private_window() {
            return;
        }
        let _ = fs::write(self.dir.join("session.json"), serde_json::to_vec(s).unwrap_or_default());
    }

    /// a visit. the same page again within 30 minutes only bumps the time (no wall of duplicates)
    pub fn visit(&self, url: &str, title: &str) {
        let db = self.db.lock();
        let t = now();
        let recent: Option<i64> = db.query_row("SELECT id FROM history WHERE url = ?1 AND at > ?2 ORDER BY at DESC LIMIT 1", params![url, t - 30 * 60_000], |r| r.get(0)).ok();
        match recent {
            Some(id) => {
                let _ = db.execute("UPDATE history SET at = ?1, title = CASE WHEN ?2 = '' THEN title ELSE ?2 END WHERE id = ?3", params![t, title, id]);
            }
            None => {
                let _ = db.execute("INSERT INTO history (url, title, at) VALUES (?1, ?2, ?3)", params![url, title, t]);
            }
        }
    }
    /// the title shows up after the page loaded: put it on the newest visit of that page
    pub fn set_title(&self, url: &str, title: &str) {
        let db = self.db.lock();
        let _ = db.execute("UPDATE history SET title = ?1 WHERE id = (SELECT id FROM history WHERE url = ?2 ORDER BY at DESC LIMIT 1)", params![title, url]);
        let _ = db.execute("UPDATE bookmarks SET title = ?1 WHERE url = ?2 AND title = ''", params![title, url]);
    }
    /// the icon of a site, as a picture (kept so suggestions and lists can show it without asking the site)
    /// forget visits older than `days`
    pub fn prune_history(&self, days: u64) {
        let cut = now() - (days.min(36_500) as i64) * 86_400_000;
        let _ = self.db.lock().execute("DELETE FROM history WHERE at < ?1", [cut]);
    }

    pub fn set_icon(&self, host: &str, data: &str) {
        if host.is_empty() || crate::is_private_window() {
            return;
        }
        let db = self.db.lock();
        let _ = db.execute("INSERT OR REPLACE INTO favicons (host, data, at) VALUES (?1, ?2, ?3)", rusqlite::params![host, data, now()]);
        // the 800 most recent sites are plenty
        let _ = db.execute("DELETE FROM favicons WHERE host NOT IN (SELECT host FROM favicons ORDER BY at DESC LIMIT 800)", []);
    }

    pub fn icons(&self, hosts: &[String]) -> std::collections::HashMap<String, String> {
        let db = self.db.lock();
        let mut out = std::collections::HashMap::new();
        if let Ok(mut st) = db.prepare("SELECT data FROM favicons WHERE host = ?1") {
            for h in hosts {
                if out.contains_key(h) {
                    continue;
                }
                if let Ok(d) = st.query_row([h], |r| r.get::<_, String>(0)) {
                    out.insert(h.clone(), d);
                }
            }
        }
        out
    }

    pub fn history(&self, q: &str, limit: i64) -> Vec<HistoryItem> {
        let db = self.db.lock();
        let like = format!("%{}%", q.replace('%', "").replace('_', ""));
        let Ok(mut st) = db.prepare("SELECT id, url, title, at FROM history WHERE url LIKE ?1 OR title LIKE ?1 ORDER BY at DESC LIMIT ?2") else { return Vec::new() };
        st.query_map(params![like, limit], |r| Ok(HistoryItem { id: r.get(0)?, url: r.get(1)?, title: r.get(2)?, at: r.get(3)? })).map(|it| it.flatten().collect()).unwrap_or_default()
    }
    /// sites for the address bar: what you open most (and lately) first, one row per address, search result
    /// pages left out (they come as past searches)
    pub fn history_often(&self, q: &str, limit: i64) -> Vec<HistoryItem> {
        let db = self.db.lock();
        let like = format!("%{}%", q.replace('%', "").replace('_', ""));
        let Ok(mut st) = db.prepare(
            // only the last 40 000 visits: a big imported history made this slow on every key
            "SELECT MIN(id), url, MAX(title), MAX(at), COUNT(*) c FROM history WHERE id > (SELECT IFNULL(MAX(id), 0) - 40000 FROM history) AND (url LIKE ?1 OR title LIKE ?1) GROUP BY url ORDER BY (url LIKE ?3) DESC, c DESC, MAX(at) DESC LIMIT ?2",
        ) else {
            return vec![];
        };
        // typed text at the start of the site's name counts most ("you" → youtube.com before a page about you)
        let starts = format!("%://{}%", q.trim_start_matches("www.").replace('%', "").replace('_', ""));
        st.query_map(params![like, limit * 3, starts], |r| Ok(HistoryItem { id: r.get(0)?, url: r.get(1)?, title: r.get(2)?, at: r.get(3)? }))
            .map(|it| it.flatten().filter(|h| search_term(&h.url).is_none()).take(limit as usize).collect())
            .unwrap_or_default()
    }

    /// what you searched for before that starts like `q` (most often, then most lately), from the result pages
    /// in your history
    pub fn past_searches(&self, q: &str, limit: usize) -> Vec<String> {
        let lower = q.trim().to_lowercase();
        if lower.is_empty() {
            return vec![];
        }
        // the search words in your history are read once and kept for a minute, not on every key you type
        static TERMS: once_cell::sync::Lazy<parking_lot::Mutex<(Option<std::time::Instant>, Vec<(String, i64)>)>> = once_cell::sync::Lazy::new(|| parking_lot::Mutex::new((None, vec![])));
        let fresh = TERMS.lock().0.map(|t| t.elapsed() < std::time::Duration::from_secs(60)).unwrap_or(false);
        if !fresh {
            let db = self.db.lock();
            let Ok(mut st) = db.prepare("SELECT url, at FROM history WHERE url LIKE '%q=%' OR url LIKE '%query=%' OR url LIKE '%search_query=%' OR url LIKE '%p=%' OR url LIKE '%text=%' ORDER BY at DESC LIMIT 3000") else {
                return vec![];
            };
            let rows: Vec<(String, i64)> = st.query_map([], |r| Ok((r.get(0)?, r.get(1)?))).map(|it| it.flatten().collect()).unwrap_or_default();
            let terms: Vec<(String, i64)> = rows.into_iter().filter_map(|(u, at)| search_term(&u).map(|t| (t, at))).collect();
            *TERMS.lock() = (Some(std::time::Instant::now()), terms);
        }
        let mut seen: std::collections::HashMap<String, (String, usize, i64)> = std::collections::HashMap::new();
        for (term, at) in TERMS.lock().1.iter() {
            let key = term.to_lowercase();
            if !key.starts_with(&lower) && !key.split_whitespace().any(|w| w.starts_with(&lower)) {
                continue;
            }
            let e = seen.entry(key).or_insert((term.clone(), 0, *at));
            e.1 += 1;
            e.2 = e.2.max(*at);
        }
        let mut v: Vec<(String, usize, i64)> = seen.into_values().collect();
        v.sort_by(|a, b| b.1.cmp(&a.1).then(b.2.cmp(&a.2)));
        v.into_iter().map(|x| x.0).take(limit).collect()
    }

    pub fn delete_history(&self, id: Option<i64>) {
        let db = self.db.lock();
        let _ = match id {
            Some(id) => db.execute("DELETE FROM history WHERE id = ?1", params![id]),
            None => db.execute("DELETE FROM history", []),
        };
    }
    /// every visit to a site (and its subdomains)
    pub fn delete_history_site(&self, site: &str) {
        let site = site.trim_start_matches("www.").to_ascii_lowercase();
        if site.is_empty() {
            return;
        }
        let db = self.db.lock();
        let ids: Vec<i64> = {
            let Ok(mut st) = db.prepare("SELECT id, url FROM history") else { return };
            st.query_map([], |r| Ok((r.get::<_, i64>(0)?, r.get::<_, String>(1)?)))
                .map(|rows| {
                    rows.flatten()
                        .filter(|(_, u)| url::Url::parse(u).ok().and_then(|u| u.host_str().map(|h| h.to_ascii_lowercase())).map(|h| h == site || h.ends_with(&format!(".{site}"))).unwrap_or(false))
                        .map(|(id, _)| id)
                        .collect()
                })
                .unwrap_or_default()
        };
        for id in ids {
            let _ = db.execute("DELETE FROM history WHERE id = ?1", params![id]);
        }
    }
    /// most visited pages of the last 30 days (new tab shortcuts)
    pub fn top_sites(&self, limit: i64) -> Vec<HistoryItem> {
        let db = self.db.lock();
        let Ok(mut st) = db
            .prepare("SELECT MIN(id), url, MAX(title), MAX(at), COUNT(*) c FROM history WHERE at > ?1 AND url NOT LIKE '%eywa.lol/search%' AND url NOT LIKE '%eywa.lol/ask%' GROUP BY url ORDER BY c DESC, MAX(at) DESC LIMIT ?2")
        else {
            return Vec::new();
        };
        st.query_map(params![now() - 30 * 86_400_000, limit], |r| Ok(HistoryItem { id: r.get(0)?, url: r.get(1)?, title: r.get(2)?, at: r.get(3)? })).map(|it| it.flatten().collect()).unwrap_or_default()
    }

    pub fn bookmarks(&self) -> Vec<Bookmark> {
        let db = self.db.lock();
        let Ok(mut st) = db.prepare("SELECT id, url, title, pos FROM bookmarks ORDER BY pos, id") else { return Vec::new() };
        st.query_map([], |r| Ok(Bookmark { id: r.get(0)?, url: r.get(1)?, title: r.get(2)?, pos: r.get(3)? })).map(|it| it.flatten().collect()).unwrap_or_default()
    }
    pub fn is_bookmarked(&self, url: &str) -> bool {
        self.db.lock().query_row("SELECT 1 FROM bookmarks WHERE url = ?1", params![url], |_| Ok(())).is_ok()
    }
    /// star / unstar a page. returns whether it's bookmarked now
    pub fn toggle_bookmark(&self, url: &str, title: &str) -> bool {
        let db = self.db.lock();
        if db.execute("DELETE FROM bookmarks WHERE url = ?1", params![url]).unwrap_or(0) > 0 {
            return false;
        }
        let pos: i64 = db.query_row("SELECT COALESCE(MAX(pos), 0) + 1 FROM bookmarks", [], |r| r.get(0)).unwrap_or(0);
        let _ = db.execute("INSERT INTO bookmarks (url, title, pos) VALUES (?1, ?2, ?3)", params![url, title, pos]);
        true
    }
    pub fn edit_bookmark(&self, id: i64, title: &str, url: &str) {
        let _ = self.db.lock().execute("UPDATE bookmarks SET title = ?1, url = ?2 WHERE id = ?3", params![title, url, id]);
    }
    pub fn remove_bookmark_url(&self, url: &str) {
        let _ = self.db.lock().execute("DELETE FROM bookmarks WHERE url = ?1", params![url]);
    }
    pub fn bookmark_url(&self, id: i64) -> Option<String> {
        self.db.lock().query_row("SELECT url FROM bookmarks WHERE id = ?1", params![id], |r| r.get(0)).ok()
    }
    pub fn delete_bookmark(&self, id: i64) {
        let _ = self.db.lock().execute("DELETE FROM bookmarks WHERE id = ?1", params![id]);
    }

    /// bookmarks from another browser. ones you already have are skipped. returns how many were added
    pub fn add_bookmarks(&self, list: &[(String, String)]) -> usize {
        let mut db = self.db.lock();
        let Ok(tx) = db.transaction() else { return 0 };
        let mut pos: i64 = tx.query_row("SELECT COALESCE(MAX(pos), 0) + 1 FROM bookmarks", [], |r| r.get(0)).unwrap_or(0);
        let mut n = 0;
        for (url, title) in list {
            if tx.execute("INSERT OR IGNORE INTO bookmarks (url, title, pos) VALUES (?1, ?2, ?3)", params![url, title.chars().take(300).collect::<String>(), pos]).unwrap_or(0) > 0 {
                n += 1;
                pos += 1;
            }
        }
        let _ = tx.commit();
        n
    }
    /// history from another browser (one entry per page, its last visit)
    pub fn add_history(&self, list: &[(String, String, i64)]) -> usize {
        let mut db = self.db.lock();
        let Ok(tx) = db.transaction() else { return 0 };
        let mut n = 0;
        for (url, title, at) in list {
            let have = tx.query_row("SELECT 1 FROM history WHERE url = ?1 AND at = ?2", params![url, at], |_| Ok(())).is_ok();
            if !have && tx.execute("INSERT INTO history (url, title, at) VALUES (?1, ?2, ?3)", params![url, title.chars().take(300).collect::<String>(), at]).unwrap_or(0) > 0 {
                n += 1;
            }
        }
        let _ = tx.commit();
        n
    }
}

/// the languages from the settings, only proper codes ("de-DE", "en")
pub fn clean_languages(l: &[String]) -> Vec<String> {
    l.iter().map(|x| x.trim().to_string()).filter(|x| !x.is_empty() && x.len() < 12 && x.chars().all(|c| c.is_ascii_alphanumeric() || c == '-')).collect()
}

/// "de-DE,de;q=0.9,en;q=0.8" for the Accept-Language header. None = leave it as windows says
pub fn accept_language(l: &[String]) -> Option<String> {
    let l = clean_languages(l);
    if l.is_empty() {
        return None;
    }
    Some(l.iter().enumerate().map(|(i, x)| if i == 0 { x.clone() } else { format!("{x};q={:.1}", (10 - i.min(9)) as f32 / 10.0) }).collect::<Vec<_>>().join(","))
}

/// the search behind a result page (google, bing, duckduckgo, brave, eywa's own, youtube …), if `url` is one
pub fn search_term(url: &str) -> Option<String> {
    let u = url::Url::parse(url).ok()?;
    let host = u.host_str()?.trim_start_matches("www.").to_ascii_lowercase();
    let path = u.path();
    let key = match () {
        // web, images, videos, news: every results page of an engine
        _ if host == "search.brave.com" => "q",
        _ if host == "bing.com" && (path.starts_with("/search") || path.ends_with("/search")) => "q",
        _ if (host.starts_with("google.") || host == "ecosia.org" || host == "startpage.com" || host == "qwant.com") && path.starts_with("/search") => "q",
        _ if (host == "ecosia.org" || host == "qwant.com") && (path.starts_with("/images") || path.starts_with("/videos") || path.starts_with("/news")) => "q",
        _ if host == "eywa.lol" && path.starts_with("/search") => "q",
        _ if host == "duckduckgo.com" || host == "html.duckduckgo.com" => "q",
        _ if host == "search.yahoo.com" => "p",
        _ if host.starts_with("yandex.") && path.starts_with("/search") => "text",
        _ if host == "youtube.com" && path == "/results" => "search_query",
        _ if host == "perplexity.ai" && path.starts_with("/search") => "q",
        _ => return None,
    };
    let term = u.query_pairs().find(|(k, _)| k == key).map(|(_, v)| v.trim().to_string())?;
    (!term.is_empty() && term.len() < 200).then_some(term)
}
