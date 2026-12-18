//! the tabs. every tab is its own child webview ("tab-<id>") inside the main window, placed over the content area
//! the ui reports. only the active one is shown. the ui ("ui") and the popup layer ("overlay") are local pages.
use crate::{shields, store::Store};
use parking_lot::Mutex;
use serde::Serialize;
use std::{
    collections::HashMap,
    path::PathBuf,
    sync::{
        atomic::{AtomicBool, Ordering},
        Arc,
    },
};
use tauri::{
    webview::{DownloadEvent, NewWindowResponse, PageLoadEvent},
    AppHandle, Emitter, EventTarget, LogicalPosition, LogicalSize, Manager, Rect, Url, Webview, WebviewBuilder, WebviewUrl,
};

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Tab {
    pub id: u32,
    /// what the address bar shows (eywa://newtab for our own pages)
    pub url: String,
    pub title: String,
    pub favicon: Option<String>,
    pub loading: bool,
    pub can_back: bool,
    pub can_forward: bool,
    /// requests blocked on the current page
    pub blocked: u32,
    pub zoom: f64,
    pub pinned: bool,
    pub audible: bool,
    pub muted: bool,
    /// private tab: nothing is remembered (no history, no cookies after closing)
    pub private: bool,
    /// put to sleep by the memory saver (wakes up when you open it)
    pub asleep: bool,
    /// goes through tor (always private too)
    pub tor: bool,
    /// which workspace the tab belongs to
    pub workspace: u32,
    /// the page's own colour (theme-color or its background): ambient mode glows with it
    pub tint: Option<String>,
    /// ambient mode: the colour of the video playing in it right now
    #[serde(default)]
    pub vtint: Option<String>,
    /// the tab group it's in
    #[serde(default)]
    pub group: Option<u32>,
}

/// a tab group: a coloured label in the tab strip, tabs of it sit together and can fold away
#[derive(Clone, Serialize, serde::Deserialize, Default)]
#[serde(default)]
pub struct Group {
    pub id: u32,
    pub name: String,
    pub color: String,
    pub collapsed: bool,
}
pub const GROUP_COLORS: &[&str] = &["teal", "blue", "violet", "pink", "red", "orange", "yellow", "green", "grey"];

/// the number of a popup that is drawing its content while the layer stays hidden (0 = none). showing the layer
/// before its new content was drawn flashed the last popup (or an empty half-faded box) at the new place
/// new tabs that open about:blank first and go to their address once that's loaded (id → address). extensions:
/// on the very first page of a brand-new tab WebView2 often hadn't hooked the extensions in yet, so their content
/// scripts didn't run there (roblox extensions in a new tab did nothing until you reloaded). a blank page first
/// gives them that moment
pub static BLANK_FIRST: once_cell::sync::Lazy<Mutex<std::collections::HashMap<u32, Url>>> = once_cell::sync::Lazy::new(|| Mutex::new(std::collections::HashMap::new()));
/// sites where you closed the "translate this page?" popup without choosing: not asked again until eywa restarts
pub static TRANSLATE_SKIP: once_cell::sync::Lazy<Mutex<std::collections::HashSet<String>>> = once_cell::sync::Lazy::new(|| Mutex::new(std::collections::HashSet::new()));
pub static OVERLAY_PENDING: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);

#[derive(Clone, Copy, Default, Serialize)]
pub struct Bounds {
    pub x: f64,
    pub y: f64,
    pub w: f64,
    pub h: f64,
}

#[derive(Default)]
pub struct Inner {
    pub tabs: Vec<Tab>,
    pub active: Option<u32>,
    pub next_id: u32,
    pub bounds: Bounds,
    pub overlay: bool,
    /// where the popup layer sits (window coordinates)
    pub overlay_rect: Bounds,
    /// a video went fullscreen: the active tab covers the whole window
    pub fullscreen: bool,
    pub window_size: (f64, f64),
    /// recently closed tabs (ctrl+shift+t, menu → history): url and title
    pub closed: Vec<(String, String)>,
    /// two tabs side by side (left, right)
    pub split: Option<(u32, u32)>,
    /// the workspace that's open
    pub workspace: u32,
    /// where each visible tab sits right now (window coordinates), for menus and the status bubble
    pub tab_rects: HashMap<u32, Bounds>,
    /// rounded corners of the page (the theme decides, 0 = square)
    pub radius: f64,
    pub groups: Vec<Group>,
    pub next_group: u32,
}

pub struct Browser {
    pub inner: Mutex<Inner>,
    pub store: Arc<Store>,
    pub downloads: PathBuf,
    /// a tab may load our own pages only right after we sent it there (a website can't jump into them)
    pub allow_internal: Mutex<HashMap<u32, bool>>,
    /// the page each tab is navigating to right now (so the ad blocker never blocks the page itself)
    pub pending: Arc<Mutex<HashMap<String, String>>>,
    /// downloads of this run (the downloads page reads these)
    pub download_log: Mutex<Vec<serde_json::Value>>,
    /// tabs that show our error page: the address that failed
    pub error_pages: Mutex<HashMap<u32, String>>,
    /// when each tab was last looked at (memory saver)
    pub last_seen: Mutex<HashMap<u32, std::time::Instant>>,
    dirty: AtomicBool,
    /// the open tabs changed and session.json needs writing (done every 400 ms at most, not on every change)
    session_dirty: AtomicBool,
    /// tabs that just started a download: their "failed" navigation isn't an error (the page became a file)
    pub dl_recent: Mutex<HashMap<u32, std::time::Instant>>,
}

/// the last tab list sent to the frame (to skip sending the same one again) and when
static LAST_SENT: once_cell::sync::Lazy<Mutex<(String, Option<std::time::Instant>)>> = once_cell::sync::Lazy::new(|| Mutex::new((String::new(), None)));

pub const INTERNAL: &[&str] = &["newtab", "history", "bookmarks", "downloads", "settings", "extensions", "shields", "welcome", "tor", "player", "whats-new", "pdf", "media", "passwords", "taskmanager", "gpu", "reading", "version", "urls", "flags", "switch"];

pub fn label(id: u32) -> String {
    format!("tab-{id}")
}
pub fn tab_id(label: &str) -> Option<u32> {
    label.strip_prefix("tab-").and_then(|s| s.parse().ok())
}

/// our own pages: eywa://settings → the app's index.html#/settings
fn internal_url(page: &str) -> WebviewUrl {
    WebviewUrl::App(format!("index.html#/{page}").into())
}
/// http://tauri.localhost/index.html#/settings (windows) or tauri://localhost/… → "settings"
pub fn internal_page(url: &Url) -> Option<String> {
    let host = url.host_str();
    let local = match url.scheme() {
        "tauri" => host == Some("localhost"),
        "http" | "https" => host == Some("tauri.localhost") || (cfg!(debug_assertions) && host == Some("localhost") && url.port() == Some(1420)),
        _ => false,
    };
    if !local {
        return None;
    }
    let frag = url.fragment().unwrap_or("").trim_start_matches('/');
    let path = frag.split('?').next().unwrap_or("").trim_end_matches('/');
    Some(clean_page(path))
}

/// "settings/appearance" stays, anything that isn't one of our pages becomes "newtab"
pub fn clean_page(path: &str) -> String {
    let first = path.split('/').next().unwrap_or("");
    let ok = INTERNAL.contains(&first) && path.len() < 60 && path.chars().all(|c| c.is_ascii_lowercase() || c == '/' || c == '-');
    if ok { path.to_string() } else { "newtab".into() }
}
fn display_url(url: &Url) -> String {
    match internal_page(url) {
        // the pdf viewer shows the file's own address (bookmarks, history and copying get the real one)
        Some(p) if p == "pdf" => pdf_src(url).unwrap_or_else(|| "eywa://pdf".into()),
        // the media player too
        Some(p) if p == "media" => pdf_src(url).unwrap_or_else(|| "eywa://media".into()),
        Some(p) => format!("eywa://{p}"),
        None => url.to_string(),
    }
}

/// the file the pdf viewer shows (…#/pdf?src=…)
fn pdf_src(url: &Url) -> Option<String> {
    let q = url.fragment()?.split_once('?')?.1;
    url::form_urlencoded::parse(q.as_bytes()).find(|(k, _)| k == "src").map(|(_, v)| v.into_owned()).filter(|v| v.starts_with("http") || v.starts_with("file:"))
}

/// a link to a pdf (by its name): eywa's viewer opens it. "#eywa-raw" = edge's basic viewer on purpose
pub fn pdf_viewer_for(u: &Url) -> Option<String> {
    if !matches!(u.scheme(), "http" | "https" | "file") || u.fragment().is_some_and(|f| f.contains("eywa-raw")) {
        return None;
    }
    if !u.path().to_ascii_lowercase().ends_with(".pdf") {
        return None;
    }
    Some(pdf_viewer_url(u.as_str()))
}
/// a link to a song or a video file (.ogg, .mp3, .mp4 …, by its name): eywa's player opens it, not edge's black page
pub fn media_viewer_for(u: &Url) -> Option<String> {
    if !matches!(u.scheme(), "http" | "https" | "file") || u.fragment().is_some_and(|f| f.contains("eywa-raw")) {
        return None;
    }
    let path = u.path().to_ascii_lowercase();
    const EXT: &[&str] = &[".mp3", ".ogg", ".oga", ".opus", ".wav", ".flac", ".m4a", ".aac", ".weba", ".mp4", ".m4v", ".webm", ".mov", ".ogv"];
    EXT.iter().any(|e| path.ends_with(e)).then(|| media_viewer_url(u.as_str()))
}
pub fn media_viewer_url(src: &str) -> String {
    format!("eywa://media?src={}", url::form_urlencoded::byte_serialize(src.as_bytes()).collect::<String>())
}
pub fn pdf_viewer_url(src: &str) -> String {
    format!("eywa://pdf?src={}", url::form_urlencoded::byte_serialize(src.as_bytes()).collect::<String>())
}

/// eywa://settings/appearance → "settings/appearance"
pub fn eywa_page(u: &Url) -> String {
    let page = clean_page(format!("{}{}", u.host_str().unwrap_or("newtab"), u.path()).trim_end_matches('/'));
    // one site's settings keep which site (eywa://settings/site?host=example.com), the pdf viewer which file
    if page == "settings/site" || page == "pdf" || page == "media" {
        if let Some(q) = u.query().filter(|q| q.len() < 4000 && q.chars().all(|c| c.is_ascii_alphanumeric() || ".=&%:-_!~*'()".contains(c))) {
            return format!("{page}?{q}");
        }
    }
    page
}

/// chrome's and edge's built-in new tab pages (they don't exist in a webview)
pub fn is_browser_newtab(u: &Url) -> bool {
    let s = u.as_str();
    u.scheme() == "chrome-search"
        || s.starts_with("chrome://newtab")
        || s.starts_with("chrome://new-tab-page")
        || s.starts_with("edge://newtab")
        || s.starts_with("edge://new-tab-page")
        || s.starts_with("about:newtab")
}

/// what the user typed → where to go: a url, one of our pages, or a search
pub fn resolve_input(input: &str, store: &Store, private: bool) -> Result<Url, String> {
    let t = input.trim();
    if let Some(p) = t.strip_prefix("eywa://") {
        return Ok(Url::parse(&format!("eywa://{}", clean_page(p.trim_end_matches('/')))).unwrap());
    }
    if t.contains(' ') || t.is_empty() {
        return Url::parse(&store.settings.lock().search_url(t, private)).map_err(|e| e.to_string());
    }
    if let Ok(u) = Url::parse(t) {
        if is_browser_newtab(&u) {
            return Ok(Url::parse("eywa://newtab").unwrap());
        }
        if matches!(u.scheme(), "http" | "https" | "file" | "chrome-extension" | "edge") {
            return Ok(u);
        }
    }
    // "example.com", "localhost:3000", "192.168.0.1/x" → https:// (http for local addresses)
    let looks_like_host = t.contains('.') || t.starts_with("localhost");
    if looks_like_host && !t.ends_with('.') {
        let local = t.starts_with("localhost") || t.starts_with("127.") || t.starts_with("192.168.") || t.starts_with("10.");
        if let Ok(u) = Url::parse(&format!("{}://{t}", if local { "http" } else { "https" })) {
            if u.host_str().map(|h| h.contains('.') || h == "localhost").unwrap_or(false) {
                return Ok(u);
            }
        }
    }
    Url::parse(&store.settings.lock().search_url(t, private)).map_err(|e| e.to_string())
}

impl Browser {
    pub fn new(store: Arc<Store>, downloads: PathBuf) -> Self {
        Self { inner: Mutex::new(Inner { next_id: 1, workspace: 1, ..Default::default() }), store, downloads, allow_internal: Mutex::new(HashMap::new()), pending: Arc::new(Mutex::new(HashMap::new())), download_log: Mutex::new(vec![]), error_pages: Mutex::new(HashMap::new()), last_seen: Mutex::new(HashMap::new()), dirty: AtomicBool::new(false), session_dirty: AtomicBool::new(false), dl_recent: Mutex::new(HashMap::new()) }
    }

    /// everything the ui needs to draw the tab list
    pub fn snapshot(&self) -> serde_json::Value {
        let mut g = self.inner.lock();
        // groups without tabs go away
        let used: std::collections::HashSet<u32> = g.tabs.iter().filter_map(|t| t.group).collect();
        g.groups.retain(|x| used.contains(&x.id));
        serde_json::json!({ "tabs": g.tabs, "active": g.active, "fullscreen": g.fullscreen, "split": g.split, "workspace": g.workspace, "groups": g.groups })
    }

    /// tell the ui (and the popup layer) something changed. a page loading sends a burst of changes (title, icon,
    /// address, loading …): the first goes out at once, the rest of the burst together ~50 ms later (the flusher
    /// thread in lib.rs), and a list that didn't really change isn't sent at all. every send re-draws the whole
    /// frame, so this is what keeps eywa smooth with many tabs
    pub fn changed(&self, app: &AppHandle) {
        self.session_dirty.store(true, Ordering::Relaxed);
        let recent = LAST_SENT.lock().1.map(|t| t.elapsed() < std::time::Duration::from_millis(45)).unwrap_or(false);
        if recent {
            self.dirty.store(true, Ordering::Relaxed);
            return;
        }
        self.send_snapshot(app);
    }
    fn send_snapshot(&self, app: &AppHandle) {
        let snap = self.snapshot();
        let text = snap.to_string();
        {
            let mut last = LAST_SENT.lock();
            last.1 = Some(std::time::Instant::now());
            if last.0 == text {
                return;
            }
            last.0 = text;
        }
        let _ = app.emit_to(EventTarget::webview("ui"), "tabs", snap.clone());
        let _ = app.emit_to(EventTarget::webview("overlay"), "tabs", snap);
    }
    /// write session.json if the tabs changed since last time
    pub fn flush_session(&self) {
        if self.session_dirty.swap(false, Ordering::Relaxed) {
            self.save_session();
        }
    }
    /// send an event to our own pages only (ui, popup layer, tabs showing eywa:// pages). websites never get these
    pub fn emit_all<S: Serialize + Clone>(&self, app: &AppHandle, ev: &str, payload: S) {
        let _ = app.emit_to(EventTarget::webview("ui"), ev, payload.clone());
        let _ = app.emit_to(EventTarget::webview("overlay"), ev, payload.clone());
        let ids: Vec<u32> = self.inner.lock().tabs.iter().filter(|t| t.url.starts_with("eywa://")).map(|t| t.id).collect();
        for id in ids {
            let _ = app.emit_to(EventTarget::webview(label(id)), ev, payload.clone());
        }
    }
    pub fn mark_dirty(&self) {
        self.dirty.store(true, Ordering::Relaxed);
    }
    pub fn flush_dirty(&self, app: &AppHandle) {
        if self.dirty.swap(false, Ordering::Relaxed) {
            self.send_snapshot(app);
        }
    }


    pub fn save_session(&self) {
        let g = self.inner.lock();
        let kept: Vec<&Tab> = g.tabs.iter().filter(|t| !t.private).collect();
        let tabs: Vec<String> = kept.iter().map(|t| t.url.clone()).collect();
        let workspaces: Vec<u32> = kept.iter().map(|t| t.workspace).collect();
        let tab_groups: Vec<Option<u32>> = kept.iter().map(|t| t.group).collect();
        let groups = g.groups.clone();
        let active = g.active.and_then(|a| kept.iter().position(|t| t.id == a)).unwrap_or(0);
        let workspace = g.workspace;
        drop(g);
        self.store.save_session(&crate::store::Session { tabs, active, workspaces, workspace, tab_groups, groups });
    }

    pub fn update<F: FnOnce(&mut Tab)>(&self, id: u32, f: F) {
        let mut g = self.inner.lock();
        if let Some(t) = g.tabs.iter_mut().find(|t| t.id == id) {
            f(t);
        }
    }

    /// where the active tab goes (the ui measures the content area and sends it here)
    pub fn content_rect(&self) -> (LogicalPosition<f64>, LogicalSize<f64>) {
        let g = self.inner.lock();
        if g.fullscreen {
            return (LogicalPosition::new(0.0, 0.0), LogicalSize::new(g.window_size.0.max(1.0), g.window_size.1.max(1.0)));
        }
        let b = g.bounds;
        (LogicalPosition::new(b.x, b.y), LogicalSize::new(b.w.max(1.0), b.h.max(1.0)))
    }

    /// which tabs are on screen and where: the active one, or both halves of a split
    fn visible(&self) -> Vec<(u32, Bounds)> {
        let (pos, size) = self.content_rect();
        let g = self.inner.lock();
        let Some(active) = g.active else { return vec![] };
        let full = Bounds { x: pos.x, y: pos.y, w: size.width, h: size.height };
        match g.split {
            Some((l, r)) if (l == active || r == active) && !g.fullscreen => {
                let gap = 6.0;
                let half = ((full.w - gap) / 2.0).floor().max(1.0);
                vec![(l, Bounds { w: half, ..full }), (r, Bounds { x: full.x + half + gap, w: (full.w - half - gap).max(1.0), ..full })]
            }
            _ => vec![(active, full)],
        }
    }

    /// show the active tab (or the split pair) at the content area, hide the rest
    pub fn apply_layout(&self, app: &AppHandle) {
        let shown = self.visible();
        let (full, radius) = {
            let g = self.inner.lock();
            (g.fullscreen, g.radius)
        };
        let (ids, overlay) = {
            let mut g = self.inner.lock();
            g.tab_rects = shown.iter().cloned().collect();
            (g.tabs.iter().map(|t| t.id).collect::<Vec<_>>(), g.overlay)
        };
        let now = std::time::Instant::now();
        // what each tab's webview was last set to: a layout (and there are many: every popup, every tab switch)
        // only touches the tabs that change. moving, showing, hiding and clipping every tab each time, with many
        // tabs open, was a big part of the lag
        static LAST: once_cell::sync::Lazy<Mutex<std::collections::HashMap<u32, Option<[i64; 5]>>>> = once_cell::sync::Lazy::new(|| Mutex::new(std::collections::HashMap::new()));
        let mut last = LAST.lock();
        last.retain(|k, _| ids.contains(k));
        for id in ids {
            if let Some(wv) = app.get_webview(&label(id)) {
                let want = shown.iter().find(|(i, _)| *i == id).map(|(_, b)| [b.x.round() as i64, b.y.round() as i64, b.w.round() as i64, b.h.round() as i64, if full { 0 } else { (radius * 10.0) as i64 }]);
                let before = last.get(&id).copied();
                if let Some((_, b)) = shown.iter().find(|(i, _)| *i == id) {
                    if before != Some(want) {
                        let _ = wv.set_bounds(Rect { position: LogicalPosition::new(b.x, b.y).into(), size: LogicalSize::new(b.w, b.h).into() });
                        let _ = wv.show();
                        crate::win::round_corners(&wv, if full { 0.0 } else { radius });
                        // back on screen: normal memory again
                        if !matches!(before, Some(Some(_))) {
                            crate::win::mem_low(&wv, false);
                        }
                    }
                    self.last_seen.lock().insert(id, now);
                } else if before != Some(None) {
                    let _ = wv.hide();
                    // in the background: it asks for less memory right away
                    crate::win::mem_low(&wv, true);
                }
                last.insert(id, want);
            }
        }
        if let Some(ov) = app.get_webview("overlay") {
            // a popup still drawing its new content stays hidden until it's drawn (overlay_ready)
            if overlay && OVERLAY_PENDING.load(std::sync::atomic::Ordering::Relaxed) != 0 {
            } else if overlay {
                let b = self.inner.lock().overlay_rect;
                let _ = ov.set_bounds(Rect { position: LogicalPosition::new(b.x, b.y).into(), size: LogicalSize::new(b.w.max(1.0), b.h.max(1.0)).into() });
                let _ = ov.show();
                crate::win::bring_to_front(&ov);
            } else {
                let _ = ov.hide();
            }
        }
    }

    /// a new tab. must not run on the main thread (adding a webview waits for it)
    pub fn open(self: &Arc<Self>, app: &AppHandle, target: Url, activate: bool) -> Result<u32, String> {
        self.open_with(app, target, activate, false)
    }

    pub fn open_with(self: &Arc<Self>, app: &AppHandle, target: Url, activate: bool, private: bool) -> Result<u32, String> {
        self.open_full(app, target, activate, private, false)
    }

    pub fn open_full(self: &Arc<Self>, app: &AppHandle, target: Url, activate: bool, private: bool, tor: bool) -> Result<u32, String> {
        let private = private || tor || crate::is_private_window();
        crate::crumb(format!("open tab {}", if target.scheme() == "eywa" { target.as_str().to_string() } else { target.host_str().unwrap_or("?").to_string() }));
        let id = {
            let mut g = self.inner.lock();
            let id = g.next_id;
            g.next_id += 1;
            id
        };
        let internal = target.scheme() == "eywa";
        // with extensions installed, a normal tab starts on about:blank and goes on from there (BLANK_FIRST)
        let has_ext = !private && target.scheme().starts_with("http") && std::fs::read_dir(crate::ext::dir(&self.store.dir)).map(|mut d| d.next().is_some()).unwrap_or(false);
        let url = if internal {
            internal_url(&eywa_page(&target))
        } else if has_ext {
            BLANK_FIRST.lock().insert(id, target.clone());
            WebviewUrl::External("about:blank".parse().unwrap())
        } else {
            WebviewUrl::External(target.clone())
        };
        if internal {
            self.allow_internal.lock().insert(id, true);
        }
        {
            let mut g = self.inner.lock();
            let workspace = g.workspace;
            g.tabs.push(Tab { id, url: target.to_string(), title: String::new(), favicon: None, loading: true, can_back: false, can_forward: false, blocked: 0, zoom: 1.0, pinned: false, audible: false, muted: false, private, asleep: false, tor, workspace, tint: None, vtint: None, group: None });
            if activate || g.active.is_none() {
                g.active = Some(id);
            }
        }
        let mut builder = self.builder(app, id, url, private);
        // tor tabs: their own profile, everything through tor
        if tor {
            let port = crate::tor::port();
            if port == 0 {
                self.inner.lock().tabs.retain(|t| t.id != id);
                return Err("Tor isn't running".into());
            }
            if let Some(dir) = crate::tor::profile_dir(app) {
                builder = builder.data_directory(dir);
            }
            builder = builder.additional_browser_args(&crate::tor::browser_args(port)).browser_extensions_enabled(false);
        }
        let window = app.get_window("main").ok_or("no window")?;
        let (pos, size) = self.content_rect();
        let wv = window.add_child(builder, pos, size).map_err(|e| e.to_string())?;
        // a new page window lands on top of everything (windows puts the newest child on top): eywa's own layers
        // (menus, popups, the link preview, the status bubble) go back over it, or a menu open while a tab opens
        // (the welcome tab at the first start) ended up half under the page
        crate::raise_layers(app);
        crate::win::hook_tab(app, &wv, self.clone());
        self.apply_layout(app);
        if activate {
            let _ = wv.set_focus();
        }
        self.changed(app);
        Ok(id)
    }

    pub fn is_private(&self, id: u32) -> bool {
        self.inner.lock().tabs.iter().any(|t| t.id == id && t.private)
    }

    fn builder(self: &Arc<Self>, app: &AppHandle, id: u32, url: WebviewUrl, private: bool) -> WebviewBuilder<tauri::Wry> {
        let me = self.clone();
        let me_nav = self.clone();
        let me_title = self.clone();
        let me_new = self.clone();
        let me_dl = self.clone();
        let app_nav = app.clone();
        let app_title = app.clone();
        let app_new = app.clone();
        let app_dl = app.clone();
        let app_load = app.clone();
        #[allow(unused_mut)]
        let mut b = crate::WebDir::web_dir(WebviewBuilder::new(label(id), url))
            .browser_extensions_enabled(true)
            .zoom_hotkeys_enabled(false)
            .devtools(true)
            .background_color(tauri::webview::Color(13, 13, 16, 255))
            .incognito(private);
        // linux / mac: the page scripts through tauri (windows adds them through WebView2 in win.rs)
        #[cfg(not(windows))]
        {
            let s = self.store.settings.lock();
            let mut js = crate::page_init_js(&s);
            // shields' early scriptlets + the youtube ad skipper (network blocking: webkit content rules, gtk.rs)
            if s.shields {
                if let Some(early) = crate::shields::early_script(&s.shields_off) {
                    js.push_str(&early);
                }
            }
            drop(s);
            b = b.initialization_script(js);
        }
        let mut b = b
            .on_navigation(move |u| {
                // "Add to eywa" on a store page
                let from = me_nav.inner.lock().tabs.iter().find(|t| t.id == id).map(|t| t.url.clone()).unwrap_or_default();
                if let Some(input) = store_install(u, &from) {
                    let (me, app) = (me_nav.clone(), app_nav.clone());
                    tauri::async_runtime::spawn(async move {
                        crate::install_from_store(app, me, input).await;
                    });
                    return false;
                }
                // extensions and sites that send you to chrome's / edge's own new tab: that's ours here
                if is_browser_newtab(u) && auto_redirect_ok(id, "eywa://newtab") {
                    let (me, app) = (me_nav.clone(), app_nav.clone());
                    tauri::async_runtime::spawn(async move {
                        let _ = me.go(&app, Some(id), "eywa://newtab");
                    });
                    return false;
                }
                // links with tracking bits (utm_source, fbclid …): load the clean address instead. but a site that
                // sends you straight back to the address with the bits would make that go back and forth forever
                // (the page flickering between two addresses, eating memory, nothing clickable): the second time
                // for the same address the page just loads as it is
                if me_nav.store.settings.lock().strip_tracking {
                    if let Some(clean) = crate::clean::clean(u).filter(|c| auto_redirect_ok(id, c.as_str())) {
                        let (me, app) = (me_nav.clone(), app_nav.clone());
                        tauri::async_runtime::spawn(async move {
                            let _ = me.go(&app, Some(id), clean.as_str());
                        });
                        return false;
                    }
                }
                // a song or video in a tab a page just opened for it (discord's download button and the like): that's a
                // download. it goes into downloads (or windows' save box, if that's on) and the tab closes again
                if media_viewer_for(u).is_some() && (crate::opened_by_page_fresh(id) || crate::NEW_TAB_REFERER.lock().contains_key(u.as_str())) && !me_nav.inner.lock().tabs.iter().any(|t| t.id == id && t.can_back) {
                    let (me, app, target) = (me_nav.clone(), app_nav.clone(), u.clone());
                    crate::just_opened_by_page(id);
                    tauri::async_runtime::spawn(async move {
                        crate::download_direct(app.clone(), me.clone(), target).await;
                    });
                    let (me, app) = (me_nav.clone(), app_nav.clone());
                    std::thread::spawn(move || {
                        std::thread::sleep(std::time::Duration::from_millis(250));
                        if me.inner.lock().tabs.len() > 1 {
                            me.close(&app, id);
                        }
                    });
                    return false;
                }
                // a pdf, a song or a video file: eywa's own viewer / player instead of edge's
                if let Some(viewer) = pdf_viewer_for(u).or_else(|| media_viewer_for(u)).filter(|v| auto_redirect_ok(id, v)) {
                    let (me, app) = (me_nav.clone(), app_nav.clone());
                    tauri::async_runtime::spawn(async move {
                        let _ = me.go(&app, Some(id), &viewer);
                    });
                    return false;
                }
                // the blank page a new tab opens first (BLANK_FIRST): the address bar keeps the real address
                if u.as_str() == "about:blank" && BLANK_FIRST.lock().contains_key(&id) {
                    return true;
                }
                // our error page (shown with NavigateToString): the address bar keeps the address that failed
                if u.scheme() == "data" || u.as_str() == "about:blank" {
                    if let Some(failed) = me_nav.error_pages.lock().get(&id).cloned() {
                        me_nav.update(id, |t| {
                            t.url = failed;
                            t.loading = false;
                        });
                        me_nav.changed(&app_nav);
                        return true;
                    }
                }
                me_nav.error_pages.lock().remove(&id);
                // our own pages: only when we sent the tab there (not a website redirecting into them)
                if internal_page(u).is_some() {
                    let ok = me_nav.allow_internal.lock().get(&id).copied().unwrap_or(false);
                    if !ok {
                        return false;
                    }
                } else {
                    me_nav.allow_internal.lock().insert(id, false);
                    me_nav.pending.lock().insert(label(id), u.to_string());
                }
                let shown = display_url(u);
                me_nav.update(id, |t| {
                    t.url = shown;
                    t.loading = true;
                    t.blocked = 0;
                });
                me_nav.changed(&app_nav);
                true
            })
            .on_document_title_changed(move |_wv, title| {
                let url = me_title.inner.lock().tabs.iter().find(|t| t.id == id).map(|t| t.url.clone()).unwrap_or_default();
                if url.starts_with("http") && !title.is_empty() && !me_title.is_private(id) {
                    me_title.store.set_title(&url, &title);
                }
                me_title.update(id, |t| t.title = title);
                me_title.changed(&app_title);
            })
            .on_new_window(move |u, features| {
                crate::crumb(format!("page asks for a new window: {}", u.host_str().unwrap_or(u.scheme())));
                // sign-in popups (google, discord, apple …) keep their own little window so they can talk back to
                // the page. everything else becomes a tab, also when the site asked for a sized window
                // (trading sites' "send trade" & co open sized windows that otherwise never showed up)
                // pop-ups blocked for this site (settings → site → pop-ups and new windows)
                // (pop-ups a site opens on its own are asked about / blocked in the page's script, see POPUP_JS: what
                // gets here comes from your click, a link with target=_blank or a button, and opens like in chrome,
                // also on sites whose pop-ups you blocked)
                let opener = me_new.inner.lock().tabs.iter().find(|t| t.id == id).map(|t| t.url.clone()).unwrap_or_default();
                if u.as_str() == "about:blank" && features.size().is_none() {
                    return NewWindowResponse::Deny;
                }
                // an extension opening its own pages ("welcome", "thanks for installing", options): webview2 tells the
                // extension its tab never opened, and some try again and again, so tabs kept piling up. one tab per
                // extension page: if it's already open it comes to the front, and the same extension gets at most one
                // new tab every 10 minutes
                if u.scheme() == "chrome-extension" {
                    static EXT_TABS: once_cell::sync::Lazy<parking_lot::Mutex<std::collections::HashMap<String, std::time::Instant>>> = once_cell::sync::Lazy::new(Default::default);
                    let ext = u.host_str().unwrap_or("").to_string();
                    let open = me_new.inner.lock().tabs.iter().find(|t| t.url.split('#').next() == u.as_str().split('#').next()).map(|t| t.id);
                    if let Some(t) = open {
                        let (me, app) = (me_new.clone(), app_new.clone());
                        std::thread::spawn(move || {
                            let _ = me.activate(&app, t);
                        });
                        return NewWindowResponse::Deny;
                    }
                    let mut seen = EXT_TABS.lock();
                    if seen.get(&ext).is_some_and(|at| at.elapsed() < std::time::Duration::from_secs(600)) {
                        return NewWindowResponse::Deny;
                    }
                    seen.insert(ext, std::time::Instant::now());
                }
                if features.size().is_some() && is_sign_in_popup(&u) {
                    // in its own small eywa window (windows' frame, dark, eywa's icon), not edge's popup with its address bar
                    let n = POPUP_N.fetch_add(1, std::sync::atomic::Ordering::SeqCst);
                    let host = u.host_str().unwrap_or("").to_string();
                    let built = tauri::WebviewWindowBuilder::new(&app_new, format!("popup-{n}"), WebviewUrl::External("about:blank".parse().unwrap()))
                        .window_features(features)
                        .title(format!("{host} · Eywa"))
                        .theme(Some(tauri::Theme::Dark))
                        .initialization_script(SIGN_IN_JS)
                        .on_document_title_changed(move |w, t| {
                            let _ = w.set_title(&if t.trim().is_empty() { format!("{host} · Eywa") } else { format!("{} · Eywa", t.trim()) });
                        })
                        .build();
                    return match built {
                        Ok(window) => {
                            crate::win::hook_popup(&window);
                            NewWindowResponse::Create { window }
                        }
                        Err(_) => NewWindowResponse::Allow,
                    };
                }
                crate::remember_referer(&u, &opener);
                let me = me_new.clone();
                let app = app_new.clone();
                std::thread::spawn(move || {
                    let private = me.is_private(id);
                    let tor = me.inner.lock().tabs.iter().any(|t| t.id == id && t.tor);
                    if let Ok(t) = me.open_full(&app, u, true, private, tor) {
                        crate::opened_by_page(t);
                    }
                });
                NewWindowResponse::Deny
            })
            .on_download(move |_wv, ev| {
                match ev {
                    DownloadEvent::Requested { url, destination } => {
                        // the page turned into a file: the tab isn't loading anymore, and it's no error
                        me_dl.dl_recent.lock().insert(id, std::time::Instant::now());
                        me_dl.update(id, |t| t.loading = false);
                        me_dl.changed(&app_dl);
                        // a tab a page opened only to start this download ("download the app" buttons): it goes away
                        // again once the download runs, like in chrome. not when a page was shown in it first (it has a title then)
                        // (not closed right away: that stopped the download with it. it goes once the download is done)
                        // (webview2 puts the file's address in as the title while it starts the download, so a title
                        // that is just the address or a file name still counts as "nothing shown")
                        let bare = |t: &crate::browser::Tab| {
                            let title = t.title.trim();
                            title.is_empty() || t.url.contains(title.trim_end_matches('/')) || url.as_str().contains(title) || (!title.contains(' ') && (title.contains('/') || title.contains('.')))
                        };
                        if crate::just_opened_by_page(id) && { let g = me_dl.inner.lock(); g.tabs.len() > 1 && g.tabs.iter().any(|t| t.id == id && !t.can_back && bare(t)) } {
                            crate::CLOSE_AFTER_DL.lock().insert(id);
                        }
                        // an extension from the chrome web store / edge add-ons ("Add to Chrome"): install it instead
                        if let Some(ext_id) = crx_id(url.as_str()) {
                            let (a, b) = (app_dl.clone(), me_dl.clone());
                            tauri::async_runtime::spawn(async move {
                                crate::install_from_store(a, b, ext_id).await;
                            });
                            return false;
                        }
                        let name = destination.file_name().map(|n| n.to_string_lossy().to_string()).filter(|n| !n.is_empty()).unwrap_or_else(|| url.path_segments().and_then(|s| s.last().map(|x| x.to_string())).filter(|x| !x.is_empty()).unwrap_or_else(|| "download".into()));
                        let mut path = unique_path(&me_dl.downloads, &name);
                        // "ask where to save": windows' own save box, starting in Downloads with the file's name
                        #[cfg(windows)]
                        if me_dl.store.settings.lock().ask_download {
                            let ext = std::path::Path::new(&name).extension().map(|e| e.to_string_lossy().to_string());
                            let mut dlg = rfd::FileDialog::new().set_directory(&me_dl.downloads).set_file_name(&name).set_title("Save as");
                            if let Some(e) = ext.filter(|e| !e.is_empty() && e.len() < 10) {
                                dlg = dlg.add_filter(format!("{} file", e.to_uppercase()), &[e.as_str()]).add_filter("All files", &["*"]);
                            }
                            let picked = dlg.save_file();
                            // the save box can stay open a while: the page's "failed" comes after it, not before
                            me_dl.dl_recent.lock().insert(id, std::time::Instant::now());
                            match picked {
                                Some(p) => path = p,
                                // cancelled: no download (and no error page either)
                                None => return false,
                            }
                        }
                        *destination = path.clone();
                        let at = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_millis() as u64).unwrap_or(0);
                        let entry = serde_json::json!({ "id": at, "state": "running", "url": url.to_string(), "path": path, "name": path.file_name().map(|n| n.to_string_lossy().to_string()), "at": at });
                        {
                            let mut log = me_dl.download_log.lock();
                            log.insert(0, entry);
                            log.truncate(200);
                        }
                        me_dl.emit_all(&app_dl, "downloads", me_dl.download_log.lock().clone());
                    }
                    DownloadEvent::Finished { url, path, success } => {
                        {
                            let mut log = me_dl.download_log.lock();
                            // the same file twice (installer (1), (2) …): match by where it's saved, else the oldest one still running
                            let by_path = path.as_ref().and_then(|p| log.iter().position(|e| e["state"] == "running" && e["path"] == serde_json::json!(p)));
                            let i = by_path.or_else(|| log.iter().rposition(|e| e["url"] == url.as_str() && e["state"] == "running"));
                            // the url changed on the way (a redirect): the file's name still tells which one it was
                            let name = path.as_ref().and_then(|p| p.file_name()).map(|n| n.to_string_lossy().to_string());
                            let i = i.or_else(|| name.as_ref().and_then(|n| log.iter().rposition(|e| e["state"] == "running" && e["name"].as_str() == Some(n.as_str()))));
                            if let Some(e) = i.and_then(|i| log.get_mut(i)) {
                                e["state"] = serde_json::json!(if success { "done" } else { "failed" });
                                if success {
                                    if let Some(t) = e["total"].as_u64().filter(|t| *t > 0).or_else(|| e["got"].as_u64()) {
                                        e["got"] = serde_json::json!(t);
                                        e["total"] = serde_json::json!(t);
                                    }
                                }
                                if let Some(p) = path {
                                    e["path"] = serde_json::json!(p);
                                }
                            }
                        }
                        me_dl.emit_all(&app_dl, "downloads", me_dl.download_log.lock().clone());
                        // the tab a page opened only for this download goes away now
                        if crate::CLOSE_AFTER_DL.lock().remove(&id) {
                            let (b, a) = (me_dl.clone(), app_dl.clone());
                            std::thread::spawn(move || {
                                std::thread::sleep(std::time::Duration::from_millis(300));
                                if b.inner.lock().tabs.len() > 1 {
                                    b.close(&a, id);
                                }
                            });
                        }
                    }
                    _ => {}
                }
                true
            })
            .on_page_load(move |wv, payload| {
                let u = payload.url().clone();
                if u.as_str() == "about:blank" && BLANK_FIRST.lock().contains_key(&id) {
                    if let PageLoadEvent::Finished = payload.event() {
                        if let Some(to) = BLANK_FIRST.lock().remove(&id) {
                            let _ = wv.navigate(to);
                        }
                    }
                    return;
                }
                if (u.scheme() == "data" || u.as_str() == "about:blank") && me.error_pages.lock().contains_key(&id) {
                    me.update(id, |t| t.loading = false);
                    me.changed(&app_load);
                    return;
                }
                match payload.event() {
                    PageLoadEvent::Started => {
                        me.update(id, |t| {
                            t.loading = true;
                            t.url = display_url(&u);
                        });
                        me.changed(&app_load);
                    }
                    PageLoadEvent::Finished => {
                        let shown = display_url(&u);
                        let title = me.inner.lock().tabs.iter().find(|t| t.id == id).map(|t| t.title.clone()).unwrap_or_default();
                        if u.scheme().starts_with("http") && internal_page(&u).is_none() && !me.is_private(id) {
                            me.store.visit(u.as_str(), &title);
                        }
                        me.update(id, |t| {
                            t.loading = false;
                            t.url = shown;
                        });
                        me.changed(&app_load);
                        after_load(&me, &app_load, &wv, id, &u);
                    }
                }
            });
        // extensions: everything installed lives in one folder, every tab loads it
        let ext = crate::ext::dir(&self.store.dir);
        if ext.exists() {
            b = b.extensions_path(ext);
        }
        b
    }

    pub fn activate(&self, app: &AppHandle, id: u32) {
        crate::crumb(format!("switch to tab {id}"));
        {
            let mut g = self.inner.lock();
            let Some(t) = g.tabs.iter_mut().find(|t| t.id == id) else { return };
            // opening a sleeping tab wakes it (WebView2 does that by itself once it's shown)
            t.asleep = false;
            let ws = t.workspace;
            g.active = Some(id);
            g.workspace = ws;
        }
        self.apply_layout(app);
        if let Some(wv) = app.get_webview(&label(id)) {
            let _ = wv.set_focus();
        }
        self.changed(app);
    }

    pub fn close(self: &Arc<Self>, app: &AppHandle, id: u32) {
        // closing tabs fast (clicking x after x, ctrl+w held down): one close at a time. before, several ran at once,
        // each closing a page window and laying out the others while the next one was already being taken apart
        // the window's own thread never waits for this: closing a page window from another thread waits for the window
        // thread, so a window thread waiting here would hang eywa for good
        static CLOSING: once_cell::sync::Lazy<parking_lot::Mutex<()>> = once_cell::sync::Lazy::new(Default::default);
        let main = std::thread::current().name() == Some("main");
        let _one = if main { CLOSING.try_lock() } else { Some(CLOSING.lock()) };
        crate::crumb(format!("close tab {id}"));
        let next = {
            let mut g = self.inner.lock();
            let Some(i) = g.tabs.iter().position(|t| t.id == id) else { return };
            let t = g.tabs.remove(i);
            if t.url.starts_with("http") && !t.private {
                g.closed.push((t.url.clone(), t.title.clone()));
                if g.closed.len() > 25 {
                    g.closed.remove(0);
                }
            }
            if let Some((l, r)) = g.split {
                if l == id || r == id {
                    g.split = None;
                    if g.active == Some(id) {
                        g.active = Some(if l == id { r } else { l });
                    }
                }
            }
            if g.active == Some(id) {
                // the neighbour in the same workspace
                let ws = t.workspace;
                let same: Vec<u32> = g.tabs.iter().filter(|x| x.workspace == ws).map(|x| x.id).collect();
                let pos = g.tabs[..i.min(g.tabs.len())].iter().filter(|x| x.workspace == ws).count();
                g.active = same.get(pos).or_else(|| same.get(pos.saturating_sub(1))).copied();
            }
            g.active
        };
        self.error_pages.lock().remove(&id);
        BLANK_FIRST.lock().remove(&id);
        self.last_seen.lock().remove(&id);
        self.allow_internal.lock().remove(&id);
        self.pending.lock().remove(&label(id));
        if let Some(wv) = app.get_webview(&label(id)) {
            let _ = wv.close();
        }
        if next.is_none() && crate::is_private_window() {
            // a private window goes away with its last tab
            app.exit(0);
            return;
        }
        if next.is_none() {
            // last tab closed: a fresh new tab instead of an empty window
            let me = self.clone();
            let app = app.clone();
            std::thread::spawn(move || {
                let _ = me.open(&app, Url::parse("eywa://newtab").unwrap(), true);
            });
            return;
        }
        self.apply_layout(app);
        self.changed(app);
    }

    /// split view: the active tab and another one side by side (a new tab when none is given)
    pub fn split(self: &Arc<Self>, app: &AppHandle, other: Option<u32>) -> Result<(), String> {
        let active = self.inner.lock().active.ok_or("no tab")?;
        let other = match other.filter(|o| *o != active) {
            Some(o) => o,
            None => self.open(app, Url::parse("eywa://newtab").unwrap(), false)?,
        };
        {
            let mut g = self.inner.lock();
            g.split = Some((active, other));
            g.active = Some(other);
        }
        self.apply_layout(app);
        if let Some(wv) = app.get_webview(&label(other)) {
            let _ = wv.set_focus();
        }
        self.changed(app);
        Ok(())
    }

    pub fn unsplit(&self, app: &AppHandle) {
        self.inner.lock().split = None;
        self.apply_layout(app);
        self.changed(app);
    }

    /// a click into the other half of a split makes that tab the active one
    pub fn focused(&self, app: &AppHandle, id: u32) {
        let switch = {
            let mut g = self.inner.lock();
            match g.split {
                Some((l, r)) if (l == id || r == id) && g.active != Some(id) => {
                    g.active = Some(id);
                    true
                }
                _ => false,
            }
        };
        if switch {
            self.changed(app);
        }
    }

    /// open a workspace: its last tab, or a new tab when it has none
    pub fn switch_workspace(self: &Arc<Self>, app: &AppHandle, ws: u32) {
        let target = {
            let mut g = self.inner.lock();
            g.workspace = ws;
            g.split = None;
            let seen = self.last_seen.lock();
            g.tabs.iter().filter(|t| t.workspace == ws).max_by_key(|t| seen.get(&t.id).copied()).map(|t| t.id)
        };
        match target {
            Some(id) => self.activate(app, id),
            None => {
                let _ = self.open(app, Url::parse("eywa://newtab").unwrap(), true);
            }
        }
    }

    /// the link preview bubble bottom-left (what a link points to when you hover it)
    pub fn show_status(&self, app: &AppHandle, id: u32, text: String) {
        let Some(sv) = app.get_webview("status") else { return };
        let rect = self.inner.lock().tab_rects.get(&id).copied();
        let (Some(r), false) = (rect, text.is_empty()) else {
            let _ = sv.hide();
            return;
        };
        let w = (text.chars().count() as f64 * 6.6 + 26.0).clamp(80.0, (r.w - 12.0).min(560.0));
        let _ = sv.set_bounds(Rect { position: LogicalPosition::new(r.x + 4.0, r.y + r.h - 28.0).into(), size: LogicalSize::new(w, 24.0).into() });
        let _ = app.emit_to(EventTarget::webview("status"), "status", text);
        let _ = sv.show();
        crate::win::bring_to_front(&sv);
    }

    /// navigate the active tab (or open one) to what was typed in the address bar
    pub fn go(self: &Arc<Self>, app: &AppHandle, id: Option<u32>, input: &str) -> Result<(), String> {
        let id = id.or(self.inner.lock().active);
        let private = id.map(|i| self.is_private(i)).unwrap_or(false) || crate::is_private_window();
        let target = resolve_input(input, &self.store, private)?;
        let Some(id) = id else {
            self.open(app, target, true)?;
            return Ok(());
        };
        let wv = app.get_webview(&label(id)).ok_or("tab gone")?;
        if target.scheme() == "eywa" {
            self.allow_internal.lock().insert(id, true);
            let page = eywa_page(&target);
            let base = wv.url().map_err(|e| e.to_string())?;
            // already on one of our pages: just switch the page; otherwise load the app page
            let mut u = if internal_page(&base).is_some() { base } else { app_base(app) };
            u.set_fragment(Some(&format!("/{page}")));
            wv.navigate(u).map_err(|e| e.to_string())?;
        } else {
            wv.navigate(target).map_err(|e| e.to_string())?;
        }
        let _ = wv.set_focus();
        Ok(())
    }
}

/// eywa sends a tab somewhere else on its own (clean address, our new tab, our pdf viewer). if it already did that
/// with the same address for this tab a moment ago, the site is bouncing back: let the page load instead of looping
pub fn auto_redirect_ok(id: u32, target: &str) -> bool {
    use std::collections::HashMap;
    use std::time::{Duration, Instant};
    static LAST: std::sync::OnceLock<parking_lot::Mutex<HashMap<u32, (String, Instant)>>> = std::sync::OnceLock::new();
    let mut m = LAST.get_or_init(Default::default).lock();
    let now = Instant::now();
    m.retain(|_, (_, t)| now.duration_since(*t) < Duration::from_secs(10));
    if let Some((u, t)) = m.get(&id) {
        if u == target && now.duration_since(*t) < Duration::from_secs(6) {
            return false;
        }
    }
    m.insert(id, (target.to_string(), now));
    true
}

/// a store's .crx download → the extension's id
fn crx_id(url: &str) -> Option<String> {
    let lower = url.to_ascii_lowercase();
    if !(lower.contains("/crx") || lower.contains(".crx")) {
        return None;
    }
    let valid = |s: &str| s.len() == 32 && s.bytes().all(|b| (b'a'..=b'p').contains(&b));
    let decoded = lower.replace("%3d", "=").replace("%26", "&");
    decoded.split(|c: char| !c.is_ascii_alphanumeric()).find(|w| valid(w)).map(|w| w.to_string())
}

/// the address our own pages are served from (differs per platform)
pub fn app_base(_app: &AppHandle) -> Url {
    #[cfg(windows)]
    let s = "http://tauri.localhost/index.html";
    #[cfg(not(windows))]
    let s = "tauri://localhost/index.html";
    if cfg!(debug_assertions) {
        return Url::parse("http://localhost:1420/index.html").unwrap();
    }
    Url::parse(s).unwrap()
}

pub fn unique_path(dir: &std::path::Path, name: &str) -> PathBuf {
    let clean: String = name.chars().map(|c| if r#"<>:"/\|?*"#.contains(c) || c.is_control() { '_' } else { c }).collect();
    let clean = if clean.trim().is_empty() { "download".to_string() } else { clean };
    let mut p = dir.join(&clean);
    let (stem, ext) = match clean.rsplit_once('.') {
        Some((s, e)) if !s.is_empty() => (s.to_string(), format!(".{e}")),
        _ => (clean.clone(), String::new()),
    };
    let mut n = 1;
    while p.exists() {
        p = dir.join(format!("{stem} ({n}){ext}"));
        n += 1;
    }
    p
}

/// after a page finished loading: favicon, back/forward state, and the ad blocker's cosmetic part
/// on the chrome web store / edge add-ons: hides "Add to Chrome" / "Get" (and edge's own "add to microsoft edge?" box)
/// and puts an "Add to eywa" button on every extension page. the store is one page app, so it keeps watching
const STORE_JS: &str = r#"(function(){
if(window.__eywaStore)return;window.__eywaStore=1;
// the store's own button ("Add to Chrome", "Hinzufügen", "Get" …) gets swapped for ours, in the same spot
var ADD=/^(add to chrome|zu chrome hinzufügen|add to microsoft edge|zu microsoft edge hinzufügen|hinzufügen|add|get|abrufen|herunterladen|install|installieren)$/i;
var REMOVE=/^(remove from chrome|aus chrome entfernen|switch to chrome|remove|entfernen|zu chrome wechseln)$/i;
function id(){var m=location.pathname.match(/\/detail\/(?:[^/]+\/)?([a-p]{32})/);return m?m[1]:null}
var CSS='';
// eywa's comet look: dark glass, a comet-coloured edge that slowly turns, a shine running over it on hover
CSS='@property --eywa-a{syntax:"<angle>";inherits:false;initial-value:0deg}'+
'.eywa-add{position:relative;isolation:isolate;overflow:hidden;display:inline-flex;align-items:center;gap:9px;height:42px;padding:0 22px 0 15px;border:1.5px solid transparent;border-radius:999px;'+
'background:radial-gradient(120% 160% at 0% 0%,rgba(34,184,207,.28),transparent 60%) padding-box,linear-gradient(180deg,#132429,#0a1215) padding-box,conic-gradient(from var(--eywa-a),#22b8cf,#8c5aff,#5fe3ef,#22b8cf) border-box;'+
'color:#eafcff;font:600 14px/40px "Segoe UI Variable","Segoe UI",system-ui,sans-serif;letter-spacing:.01em;box-shadow:0 12px 32px -12px rgba(34,184,207,.8),0 0 0 4px rgba(34,184,207,.07);cursor:pointer;'+
'transition:transform .2s cubic-bezier(.3,1.4,.5,1),box-shadow .25s,filter .2s;animation:eywa-in .5s cubic-bezier(.3,1.4,.5,1) both,eywa-turn 6s linear infinite;white-space:nowrap}'+
'.eywa-add::after{content:"";position:absolute;inset:0;z-index:-1;background:linear-gradient(110deg,transparent 30%,rgba(255,255,255,.16) 50%,transparent 70%);transform:translateX(-120%);transition:transform .7s ease}'+
'.eywa-add:hover{transform:translateY(-1px);box-shadow:0 16px 40px -12px rgba(34,184,207,.95),0 0 0 5px rgba(34,184,207,.1)}.eywa-add:hover::after{transform:translateX(120%)}'+
'.eywa-add:active{transform:scale(.96)}.eywa-add[disabled]{opacity:.8;cursor:default}'+
'.eywa-add svg{width:18px;height:18px;color:#5fe3ef;filter:drop-shadow(0 0 6px rgba(95,227,239,.8))}.eywa-add.busy svg{animation:eywa-spin 1s linear infinite}'+
'.eywa-add.float{position:fixed;right:24px;top:84px;z-index:2147483647}.eywa-add.in-row{margin-left:auto;align-self:center;flex-shrink:0}.eywa-add.below{margin-top:14px}'+
'@keyframes eywa-in{from{opacity:0;transform:scale(.85)}}@keyframes eywa-spin{to{transform:rotate(360deg)}}@keyframes eywa-turn{to{--eywa-a:360deg}}';
try{var sh=new CSSStyleSheet();sh.replaceSync(CSS);document.adoptedStyleSheets=document.adoptedStyleSheets.concat([sh])}catch(e){var st=document.createElement('style');st.textContent=CSS;(document.head||document.documentElement).appendChild(st)}
// built with dom calls, not innerHTML: the store only allows "trusted" html, innerHTML would throw there
function star(){var ns='http://www.w3.org/2000/svg';var v=document.createElementNS(ns,'svg');v.setAttribute('viewBox','0 0 24 24');v.setAttribute('fill','none');
 var a=document.createElementNS(ns,'path');a.setAttribute('d','M3 21 13 11');a.setAttribute('stroke','currentColor');a.setAttribute('stroke-width','2.4');a.setAttribute('stroke-linecap','round');a.setAttribute('opacity','.55');
 var b=document.createElementNS(ns,'path');b.setAttribute('d','M16 3l1.6 3.9L21.5 8.5l-3.9 1.6L16 14l-1.6-3.9L10.5 8.5l3.9-1.6z');b.setAttribute('fill','currentColor');v.appendChild(a);v.appendChild(b);return v}
function mk(x,float){
 var b=document.createElement('button');b.className='eywa-add'+(float?' float':'');b.dataset.id=x;b.appendChild(star());var t=document.createElement('span');t.textContent='Add to Eywa';b.appendChild(t);
 b.onclick=function(ev){ev.preventDefault();ev.stopPropagation();b.disabled=true;b.classList.add('busy');b.lastChild.textContent='Adding…';
  location.href='https://eywa.lol/__eywa_install/'+x+(location.host.indexOf('microsoftedge')>=0?'?edge=1':'');
  setTimeout(function(){b.disabled=false;b.classList.remove('busy');b.lastChild.textContent='Add to Eywa'},8000)};
 return b;
}
var since=Date.now();
function tick(){
 var x=id();
 if(!x){document.querySelectorAll('.eywa-add').forEach(function(e){e.remove()});return}
 var placed=false;
 document.querySelectorAll('button,a[role=button]').forEach(function(e){
  if(e.classList.contains('eywa-add'))return;
  var t=(e.textContent||'').trim();
  if(REMOVE.test(t)){e.style.display='none';return}
  if(!ADD.test(t))return;
  e.style.display='none';
  var n=e.previousElementSibling;
  if(!(n&&n.classList&&n.classList.contains('eywa-add')&&n.dataset.id===x)){if(n&&n.classList&&n.classList.contains('eywa-add'))n.remove();e.parentNode.insertBefore(mk(x,false),e)}
  placed=true;
 });
 var inline=document.querySelector('.eywa-add:not(.float)');
 if(inline&&inline.dataset.id!==x){inline.remove();inline=null}
 // ours is there but hidden (squeezed, clipped, covered): the floating one instead
 if(inline&&Date.now()-since>2500){var rr=inline.getBoundingClientRect();if(rr.width<20||rr.height<10){inline.remove();inline=null;if(!document.querySelector('.eywa-add.float'))document.documentElement.appendChild(mk(x,true));return}}
 var fl=document.querySelector('.eywa-add.float');
 if(inline||placed){if(fl)fl.remove();return}
 // the store shows no button (other browsers get none): ours goes next to the extension's name, where chrome's would be
 if(Date.now()-since>1200){
  var h=document.querySelector('main h1,h1');
  if(h){var b=mk(x,false);b.classList.add('inl');var row=null,p=h.parentElement;
   for(var k=0;k<4&&p&&p!==document.body;k++){var cs=getComputedStyle(p);if(cs.display.indexOf('flex')>=0&&cs.flexDirection.indexOf('column')<0){row=p;break}p=p.parentElement}
   if(row){b.classList.add('in-row');row.appendChild(b)}else{b.classList.add('below');h.insertAdjacentElement('afterend',b)}
   if(fl)fl.remove();return}
  // no title found either: ours floats at the top right
  if(Date.now()-since>2500&&!fl)document.documentElement.appendChild(mk(x,true));
 }
}
tick();new MutationObserver(tick).observe(document.documentElement,{childList:true,subtree:true});
setInterval(tick,800);
})()"#;

/// the "Add to eywa" button on a store page sends the tab here (and only a store page may)
fn store_install(u: &Url, from: &str) -> Option<String> {
    if u.host_str() != Some("eywa.lol") {
        return None;
    }
    let id = u.path().strip_prefix("/__eywa_install/")?;
    let from = Url::parse(from).ok()?;
    if !matches!(from.host_str(), Some("chromewebstore.google.com" | "chrome.google.com" | "microsoftedge.microsoft.com")) {
        return None;
    }
    let edge = u.query().map(|q| q.contains("edge=1")).unwrap_or(false);
    Some(if edge { format!("https://microsoftedge.microsoft.com/addons/detail/x/{id}") } else { id.to_string() })
}

fn after_load(me: &Arc<Browser>, app: &AppHandle, wv: &Webview, id: u32, url: &Url) {
    // the equalizer as it is now (the page's own copy of the script was made when the tab opened)
    let eq = crate::eq_config(&me.store.settings.lock().custom);
    let _ = wv.eval(&format!("window.__eywaEq&&window.__eywaEq({eq})"));
    let me2 = me.clone();
    let app2 = app.clone();
    let _ = wv.eval_with_callback(
        r#"JSON.stringify({f:(function(){var l=document.querySelector('link[rel~="icon"],link[rel="shortcut icon"],link[rel="apple-touch-icon"]');return l?l.href:(location.protocol.indexOf('http')===0?location.origin+'/favicon.ico':'')})(),b:!!(window.navigation&&navigation.canGoBack)||(history.length>1&&!(window.navigation&&navigation.canGoForward)),n:!!(window.navigation&&navigation.canGoForward),a:Array.prototype.some.call(document.querySelectorAll('video,audio'),function(m){return !m.paused&&!m.muted}),t:(function(){var m=document.querySelector('meta[name="theme-color"]');if(m&&m.content)return m.content;var e=document.body||document.documentElement;var c=getComputedStyle(e).backgroundColor;if(!c||c==='rgba(0, 0, 0, 0)'||c==='transparent')c=getComputedStyle(document.documentElement).backgroundColor;return c})(),p:document.contentType,l:(document.documentElement.lang||'').slice(0,12)})"#,
        move |res| {
            let v: serde_json::Value = serde_json::from_str(&res).ok().and_then(|s: String| serde_json::from_str(&s).ok()).or_else(|| serde_json::from_str(&res).ok()).unwrap_or_default();
            me2.update(id, |t| {
                // keep the real picture windows already handed us (see win.rs), else take the page's link
                if !t.favicon.as_deref().is_some_and(|f| f.starts_with("data:")) {
                    t.favicon = v["f"].as_str().filter(|s| !s.is_empty()).map(|s| s.to_string());
                }
                // windows tells us itself (HistoryChanged in win.rs, it knows about other sites too). the page's own
                // navigation api only sees its own site: from eywa.lol search to a result, "back" looked impossible
                if !cfg!(windows) {
                    t.can_back = v["b"].as_bool().unwrap_or(false);
                    t.can_forward = v["n"].as_bool().unwrap_or(false);
                }
                t.audible = v["a"].as_bool().unwrap_or(false);
                if t.audible {
                    crate::HEARD.lock().insert(id);
                }
                t.tint = v["t"].as_str().filter(|c| c.len() < 60 && c.chars().all(|ch| ch.is_ascii_alphanumeric() || " #(),.%".contains(ch))).map(|c| c.to_string());
            });
            me2.changed(&app2);
            // a page in a language you didn't list: offer to translate it (our own popup, every time,
            // unless you said "never" for that language or that site)
            if let Some(lang) = v["l"].as_str().map(|l| l.to_lowercase()).filter(|l| l.len() >= 2) {
                let base = lang.split(['-', '_']).next().unwrap_or("").to_string();
                let (here, private) = me2.inner.lock().tabs.iter().find(|t| t.id == id).map(|t| (t.url.clone(), t.private)).unwrap_or_default();
                let host = Url::parse(&here).ok().and_then(|u| u.host_str().map(String::from)).unwrap_or_default();
                let s = me2.store.settings.lock();
                let mut known: Vec<String> = s.languages.iter().map(|l| l.to_lowercase().split(['-', '_']).next().unwrap_or("").to_string()).collect();
                known.push(s.translate_to.to_lowercase().split(['-', '_']).next().unwrap_or("").to_string());
                if known.len() == 1 {
                    known.push("en".into());
                }
                let never = |key: &str, v: &str| s.custom.get(key).and_then(|a| a.as_array()).is_some_and(|a| a.iter().any(|x| x.as_str() == Some(v)));
                let offer = s.translate
                    && !private
                    && here.starts_with("http")
                    && !host.ends_with("translate.goog")
                    && !host.contains("translate.google")
                    && base.chars().all(|c| c.is_ascii_alphabetic())
                    && !known.contains(&base)
                    && !never("neverTranslateLangs", &base)
                    && !never("neverTranslateSites", &host)
                    && !never("neverTranslateSites", host.trim_start_matches("www."))
                    && !TRANSLATE_SKIP.lock().contains(&host);
                drop(s);
                if offer {
                    me2.emit_all(&app2, "translate-offer", serde_json::json!({ "tab": id, "lang": base, "url": here, "host": host }));
                }
            }
            // a pdf whose address doesn't end in .pdf (download links, "?file=…"): eywa's viewer too
            // a song or video that opened as a file without its name in the address: eywa's player
            if v["p"].as_str().is_some_and(|p| p.starts_with("audio/") || p.starts_with("video/")) {
                let here = me2.inner.lock().tabs.iter().find(|t| t.id == id).map(|t| t.url.clone()).unwrap_or_default();
                if here.starts_with("http") && !here.contains("eywa-raw") {
                    let (me, app) = (me2.clone(), app2.clone());
                    tauri::async_runtime::spawn(async move {
                        let _ = me.go(&app, Some(id), &media_viewer_url(&here));
                    });
                }
            }
            if v["p"].as_str() == Some("application/pdf") {
                let here = me2.inner.lock().tabs.iter().find(|t| t.id == id).map(|t| t.url.clone()).unwrap_or_default();
                if here.starts_with("http") && !here.contains("eywa-raw") {
                    let (me, app) = (me2.clone(), app2.clone());
                    tauri::async_runtime::spawn(async move {
                        let _ = me.go(&app, Some(id), &pdf_viewer_url(&here));
                    });
                }
            }
        },
    );
    // extension stores: their own install buttons talk to chrome / edge, which isn't there. ours instead
    if matches!(url.host_str(), Some("chromewebstore.google.com" | "chrome.google.com" | "microsoftedge.microsoft.com")) {
        let _ = wv.eval(STORE_JS);
    }
    // shields
    let Some(site) = shields::site_of(url.as_str()) else { return };
    let on = {
        let s = me.store.settings.lock();
        s.shields && !s.shields_off.contains(&site)
    };
    if !on || !url.scheme().starts_with("http") {
        return;
    }
    if let Some((js, exceptions, generichide)) = shields::page_script(url.as_str()) {
        if !js.is_empty() {
            let _ = wv.eval(js);
        }
        if !generichide {
            // generic rules for the class / id names on the page, once now and once a bit later (late content)
            let wv = wv.clone();
            let exceptions = Arc::new(exceptions);
            std::thread::spawn(move || {
                for wait in [0u64, 2500] {
                    std::thread::sleep(std::time::Duration::from_millis(wait));
                    let wv2 = wv.clone();
                    let ex = exceptions.clone();
                    let _ = wv.eval_with_callback(shields::COLLECT_JS, move |res| {
                        let raw: String = serde_json::from_str(&res).unwrap_or(res);
                        let v: serde_json::Value = serde_json::from_str(&raw).unwrap_or_default();
                        let list = |k: &str| v[k].as_array().map(|a| a.iter().filter_map(|x| x.as_str().map(String::from)).collect::<Vec<_>>()).unwrap_or_default();
                        let css = shields::generic_css(list("c"), list("i"), &ex);
                        if !css.is_empty() {
                            let _ = wv2.eval(css);
                        }
                    });
                }
            });
        }
    }
}

static POPUP_N: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(1);

/// a window.open that is a sign-in / payment confirmation, which needs to stay a real popup
/// sign-in windows: no edge passkey box under the login field (it can't take eywa's look there). signing in with a
/// passkey still works through the site's own button and windows hello
const SIGN_IN_JS: &str = r#"(function(){var C=navigator.credentials;if(!C||!window.PublicKeyCredential||window.__eywaPkOff)return;window.__eywaPkOff=1;var G=C.get.bind(C);C.get=function(o){if(o&&o.mediation==='conditional'){return new Promise(function(res,rej){if(o.signal)o.signal.addEventListener('abort',function(){rej(new DOMException('The operation was aborted.','AbortError'))})})}return G(o)};try{PublicKeyCredential.isConditionalMediationAvailable=function(){return Promise.resolve(false)}}catch(e){}})();"#;

pub fn is_sign_in_popup(u: &Url) -> bool {
    let host = u.host_str().unwrap_or("").to_ascii_lowercase();
    let path = u.path().to_ascii_lowercase();
    const HOSTS: &[&str] = &["accounts.google.com", "appleid.apple.com", "login.microsoftonline.com", "login.live.com", "discord.com", "facebook.com", "www.facebook.com", "github.com", "api.twitter.com", "x.com", "twitter.com", "www.paypal.com", "paypal.com", "hooks.stripe.com", "js.stripe.com", "id.twitch.tv", "accounts.spotify.com", "steamcommunity.com", "auth.roblox.com", "apis.roblox.com"];
    HOSTS.iter().any(|h| host == *h || host.ends_with(&format!(".{h}"))) && !path.starts_with("/users/")
        || ["oauth", "authorize", "signin", "sign-in", "sso", "/auth/", "/login"].iter().any(|k| path.contains(k))
}
