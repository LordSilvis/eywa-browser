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
}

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
    /// recently closed tabs (ctrl+shift+t)
    pub closed: Vec<String>,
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
    dirty: AtomicBool,
}

pub const INTERNAL: &[&str] = &["newtab", "history", "bookmarks", "downloads", "settings", "extensions", "shields"];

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
        Some(p) => format!("eywa://{p}"),
        None => url.to_string(),
    }
}

/// eywa://settings/appearance → "settings/appearance"
pub fn eywa_page(u: &Url) -> String {
    clean_page(&format!("{}{}", u.host_str().unwrap_or("newtab"), u.path()).trim_end_matches('/'))
}

/// what the user typed → where to go: a url, one of our pages, or a search
pub fn resolve_input(input: &str, store: &Store) -> Result<Url, String> {
    let t = input.trim();
    if let Some(p) = t.strip_prefix("eywa://") {
        return Ok(Url::parse(&format!("eywa://{}", clean_page(p.trim_end_matches('/')))).unwrap());
    }
    if t.contains(' ') || t.is_empty() {
        return Url::parse(&store.settings.lock().search_url(t)).map_err(|e| e.to_string());
    }
    if let Ok(u) = Url::parse(t) {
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
    Url::parse(&store.settings.lock().search_url(t)).map_err(|e| e.to_string())
}

impl Browser {
    pub fn new(store: Arc<Store>, downloads: PathBuf) -> Self {
        Self { inner: Mutex::new(Inner { next_id: 1, ..Default::default() }), store, downloads, allow_internal: Mutex::new(HashMap::new()), pending: Arc::new(Mutex::new(HashMap::new())), download_log: Mutex::new(vec![]), dirty: AtomicBool::new(false) }
    }

    /// everything the ui needs to draw the tab list
    pub fn snapshot(&self) -> serde_json::Value {
        let g = self.inner.lock();
        serde_json::json!({ "tabs": g.tabs, "active": g.active, "fullscreen": g.fullscreen })
    }

    /// tell the ui (and the popup layer) something changed. blocked-counters change a lot, those are batched
    pub fn changed(&self, app: &AppHandle) {
        let snap = self.snapshot();
        let _ = app.emit_to(EventTarget::webview("ui"), "tabs", snap.clone());
        let _ = app.emit_to(EventTarget::webview("overlay"), "tabs", snap);
        self.save_session();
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
            let snap = self.snapshot();
            let _ = app.emit_to(EventTarget::webview("ui"), "tabs", snap.clone());
            let _ = app.emit_to(EventTarget::webview("overlay"), "tabs", snap);
        }
    }

    fn save_session(&self) {
        let g = self.inner.lock();
        let kept: Vec<&Tab> = g.tabs.iter().filter(|t| !t.private).collect();
        let tabs: Vec<String> = kept.iter().map(|t| t.url.clone()).collect();
        let active = g.active.and_then(|a| kept.iter().position(|t| t.id == a)).unwrap_or(0);
        drop(g);
        self.store.save_session(&crate::store::Session { tabs, active });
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

    /// show only the active tab, at the content area
    pub fn apply_layout(&self, app: &AppHandle) {
        let (pos, size) = self.content_rect();
        let (active, ids, overlay) = {
            let g = self.inner.lock();
            (g.active, g.tabs.iter().map(|t| t.id).collect::<Vec<_>>(), g.overlay)
        };
        for id in ids {
            if let Some(wv) = app.get_webview(&label(id)) {
                if Some(id) == active {
                    let _ = wv.set_bounds(Rect { position: pos.into(), size: size.into() });
                    let _ = wv.show();
                } else {
                    let _ = wv.hide();
                }
            }
        }
        if let Some(ov) = app.get_webview("overlay") {
            if overlay {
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
        let id = {
            let mut g = self.inner.lock();
            let id = g.next_id;
            g.next_id += 1;
            id
        };
        let internal = target.scheme() == "eywa";
        let url = if internal { internal_url(&eywa_page(&target)) } else { WebviewUrl::External(target.clone()) };
        if internal {
            self.allow_internal.lock().insert(id, true);
        }
        {
            let mut g = self.inner.lock();
            g.tabs.push(Tab { id, url: if internal { target.to_string() } else { target.to_string() }, title: String::new(), favicon: None, loading: true, can_back: false, can_forward: false, blocked: 0, zoom: 1.0, pinned: false, audible: false, muted: false, private });
            if activate || g.active.is_none() {
                g.active = Some(id);
            }
        }
        let builder = self.builder(app, id, url, private);
        let window = app.get_window("main").ok_or("no window")?;
        let (pos, size) = self.content_rect();
        let wv = window.add_child(builder, pos, size).map_err(|e| e.to_string())?;
        crate::win::hook_tab(app, &wv, self.clone());
        self.apply_layout(app);
        if activate {
            let _ = wv.set_focus();
        }
        self.changed(app);
        Ok(id)
    }

    fn is_private(&self, id: u32) -> bool {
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
        let mut b = WebviewBuilder::new(label(id), url)
            .browser_extensions_enabled(true)
            .zoom_hotkeys_enabled(false)
            .devtools(true)
            .background_color(tauri::webview::Color(13, 13, 16, 255))
            .incognito(private)
            .on_navigation(move |u| {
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
                // real popups (sign in with google etc.) keep their window so they can talk back to the page.
                // plain "open in new tab" links become tabs
                if features.size().is_some() {
                    return NewWindowResponse::Allow;
                }
                let me = me_new.clone();
                let app = app_new.clone();
                std::thread::spawn(move || {
                    let private = me.is_private(id);
                    let _ = me.open_with(&app, u, true, private);
                });
                NewWindowResponse::Deny
            })
            .on_download(move |_wv, ev| {
                match ev {
                    DownloadEvent::Requested { url, destination } => {
                        let name = destination.file_name().map(|n| n.to_string_lossy().to_string()).filter(|n| !n.is_empty()).unwrap_or_else(|| url.path_segments().and_then(|s| s.last().map(|x| x.to_string())).filter(|x| !x.is_empty()).unwrap_or_else(|| "download".into()));
                        let path = unique_path(&me_dl.downloads, &name);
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
                            if let Some(e) = log.iter_mut().find(|e| e["url"] == url.as_str() && e["state"] == "running") {
                                e["state"] = serde_json::json!(if success { "done" } else { "failed" });
                                if let Some(p) = path {
                                    e["path"] = serde_json::json!(p);
                                }
                            }
                        }
                        me_dl.emit_all(&app_dl, "downloads", me_dl.download_log.lock().clone());
                    }
                    _ => {}
                }
                true
            })
            .on_page_load(move |wv, payload| {
                let u = payload.url().clone();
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
        {
            let mut g = self.inner.lock();
            if !g.tabs.iter().any(|t| t.id == id) {
                return;
            }
            g.active = Some(id);
        }
        self.apply_layout(app);
        if let Some(wv) = app.get_webview(&label(id)) {
            let _ = wv.set_focus();
        }
        self.changed(app);
    }

    pub fn close(self: &Arc<Self>, app: &AppHandle, id: u32) {
        let next = {
            let mut g = self.inner.lock();
            let Some(i) = g.tabs.iter().position(|t| t.id == id) else { return };
            let t = g.tabs.remove(i);
            if t.url.starts_with("http") && !t.private {
                g.closed.push(t.url);
                if g.closed.len() > 25 {
                    g.closed.remove(0);
                }
            }
            if g.active == Some(id) {
                g.active = g.tabs.get(i).or_else(|| g.tabs.get(i.saturating_sub(1))).map(|t| t.id);
            }
            g.active
        };
        self.allow_internal.lock().remove(&id);
        self.pending.lock().remove(&label(id));
        if let Some(wv) = app.get_webview(&label(id)) {
            let _ = wv.close();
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

    /// navigate the active tab (or open one) to what was typed in the address bar
    pub fn go(self: &Arc<Self>, app: &AppHandle, id: Option<u32>, input: &str) -> Result<(), String> {
        let target = resolve_input(input, &self.store)?;
        let id = id.or(self.inner.lock().active);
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

fn unique_path(dir: &std::path::Path, name: &str) -> PathBuf {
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
fn after_load(me: &Arc<Browser>, app: &AppHandle, wv: &Webview, id: u32, url: &Url) {
    let me2 = me.clone();
    let app2 = app.clone();
    let _ = wv.eval_with_callback(
        r#"JSON.stringify({f:(function(){var l=document.querySelector('link[rel~="icon"],link[rel="shortcut icon"],link[rel="apple-touch-icon"]');return l?l.href:(location.protocol.indexOf('http')===0?location.origin+'/favicon.ico':'')})(),b:!!(window.navigation&&navigation.canGoBack),n:!!(window.navigation&&navigation.canGoForward),a:Array.prototype.some.call(document.querySelectorAll('video,audio'),function(m){return !m.paused&&!m.muted})})"#,
        move |res| {
            let v: serde_json::Value = serde_json::from_str(&res).ok().and_then(|s: String| serde_json::from_str(&s).ok()).or_else(|| serde_json::from_str(&res).ok()).unwrap_or_default();
            me2.update(id, |t| {
                t.favicon = v["f"].as_str().filter(|s| !s.is_empty()).map(|s| s.to_string());
                t.can_back = v["b"].as_bool().unwrap_or(false);
                t.can_forward = v["n"].as_bool().unwrap_or(false);
                t.audible = v["a"].as_bool().unwrap_or(false);
            });
            me2.changed(&app2);
        },
    );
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
