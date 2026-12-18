//! windows only: the parts tauri doesn't cover, straight on WebView2.
//!   - shields: every request of a tab goes through adblock-rust before it leaves (WebResourceRequested)
//!   - shortcuts: ctrl+t, ctrl+w … also work while a website has the keyboard (AcceleratorKeyPressed)
//!   - video fullscreen, favicon, back/forward state, "this tab plays sound", mute
//!   - extensions: add / list / switch on+off / remove on the shared profile
//! other systems get no-op stubs (the browser runs there, just without network blocking).
#[allow(unused_imports)]
use crate::browser::{tab_id, Browser};
#[allow(unused_imports)]
use std::sync::Arc;
#[allow(unused_imports)]
use tauri::{AppHandle, Webview};

#[derive(serde::Serialize, Clone, Debug)]
pub struct ExtInfo {
    pub id: String,
    pub name: String,
    pub enabled: bool,
}

#[cfg(target_os = "linux")]
pub use crate::gtk::{answer, bring_to_front, clear_data, go_back, go_forward, hook_own, hook_tab, set_muted, shields_changed};
#[cfg(not(target_os = "linux"))]
pub fn shields_changed(_app: &AppHandle) {}
#[cfg(not(any(windows, target_os = "linux")))]
pub fn hook_tab(_app: &AppHandle, _wv: &Webview, _b: Arc<Browser>) {}
#[cfg(not(any(windows, target_os = "linux")))]
pub fn answer(_id: u64, _ok: bool, _text: Option<String>) {}
#[cfg(not(windows))]
pub fn set_color_scheme(_wv: &Webview, _mode: String) {}
#[cfg(not(windows))]
pub fn devtools_call(_wv: &Webview, _method: &str, _params: String, done: impl FnOnce(Result<String, String>) + Send + 'static) {
    done(Err("only on windows".into()));
}
/// eywa's devtools: hear one kind of page event (Network.requestWillBeSent …), as json
#[cfg(not(windows))]
pub fn devtools_listen(_wv: &Webview, _event: &str, _cb: impl Fn(String) + Send + 'static) {}
#[cfg(not(windows))]
pub fn mem_low(_wv: &Webview, _low: bool) {}
#[cfg(not(windows))]
pub fn suspend(_wv: &Webview, done: impl FnOnce(bool) + Send + 'static) {
    done(false);
}
#[cfg(not(windows))]
#[allow(dead_code)]
pub fn dock_devtools(_main: &tauri::Window) {}
#[cfg(not(windows))]
pub fn send_keys(_wv: &Webview, _mods: &[&str], _key: char) {}
#[cfg(not(windows))]
pub fn tab_memory(_wv: &Webview, done: impl FnOnce(Option<u64>) + Send + 'static) {
    done(None);
}
/// a sign-in window (google, discord …): it closes itself when the site says so (window.close() after signing in)
#[cfg(not(windows))]
pub fn hook_popup(_w: &tauri::WebviewWindow) {}
#[cfg(not(windows))]
pub fn round_corners(_wv: &Webview, _radius: f64) {}
#[cfg(not(any(windows, target_os = "linux")))]
pub fn hook_own(_wv: &Webview, _trusted: &'static [&'static str]) {}
/// put a webview above its siblings (the popup layer must cover the tab)
#[cfg(not(any(windows, target_os = "linux")))]
pub fn bring_to_front(_wv: &Webview) {}
#[cfg(not(any(windows, target_os = "linux")))]
pub fn set_muted(_wv: &Webview, _muted: bool) {}
#[cfg(not(any(windows, target_os = "linux")))]
pub fn go_back(wv: &Webview) {
    let _ = wv.eval("history.back()");
}
#[cfg(not(any(windows, target_os = "linux")))]
pub fn go_forward(wv: &Webview) {
    let _ = wv.eval("history.forward()");
}
#[cfg(not(windows))]
pub fn ext_add(_wv: &Webview, _path: std::path::PathBuf, done: impl FnOnce(Result<String, String>) + Send + 'static) {
    done(Err("extensions need windows".into()));
}
#[cfg(not(any(windows, target_os = "linux")))]
pub fn clear_data(_wv: &Webview, _cookies: bool, _cache: bool, done: impl FnOnce(bool) + Send + 'static) {
    done(false);
}
#[cfg(not(windows))]
pub fn ext_list(_wv: &Webview, done: impl FnOnce(Vec<ExtInfo>) + Send + 'static) {
    done(vec![]);
}
#[cfg(not(windows))]
pub fn ext_set(_wv: &Webview, _key: String, _enable: Option<bool>, done: impl FnOnce(bool) + Send + 'static) {
    done(false);
}

#[cfg(windows)]
mod imp {
    use super::*;
    use crate::{browser::label, shields};
    use tauri::{Emitter, EventTarget, Manager};
    use webview2_com::{Microsoft::Web::WebView2::Win32::*, *};
    use std::result::Result;
    use std::{cell::RefCell, collections::HashMap};
    use windows::Win32::Foundation::POINT;
    use windows::{
        core::{Interface, BOOL, HSTRING, PWSTR},
        Win32::UI::Input::KeyboardAndMouse::GetKeyState,
    };

    /// the settings each request looks at, kept for a second (see the shields handler)
    struct ReqSettings {
        at: std::time::Instant,
        gpc: bool,
        cookies: String,
        langs: Option<String>,
        dnt: bool,
        social: crate::SocialBlocks,
        shields: bool,
        shields_off: std::collections::HashSet<String>,
    }

    fn core_of(pv: &tauri::webview::PlatformWebview) -> Option<ICoreWebView2> {
        unsafe { pv.controller().CoreWebView2().ok() }
    }

    /// adblock's name for what kind of request this is
    fn kind(ctx: COREWEBVIEW2_WEB_RESOURCE_CONTEXT) -> &'static str {
        match ctx {
            COREWEBVIEW2_WEB_RESOURCE_CONTEXT_DOCUMENT => "sub_frame",
            COREWEBVIEW2_WEB_RESOURCE_CONTEXT_STYLESHEET => "stylesheet",
            COREWEBVIEW2_WEB_RESOURCE_CONTEXT_IMAGE => "image",
            COREWEBVIEW2_WEB_RESOURCE_CONTEXT_MEDIA => "media",
            COREWEBVIEW2_WEB_RESOURCE_CONTEXT_FONT => "font",
            COREWEBVIEW2_WEB_RESOURCE_CONTEXT_SCRIPT => "script",
            COREWEBVIEW2_WEB_RESOURCE_CONTEXT_XML_HTTP_REQUEST => "xmlhttprequest",
            COREWEBVIEW2_WEB_RESOURCE_CONTEXT_FETCH => "xmlhttprequest",
            COREWEBVIEW2_WEB_RESOURCE_CONTEXT_WEBSOCKET => "websocket",
            COREWEBVIEW2_WEB_RESOURCE_CONTEXT_PING => "ping",
            COREWEBVIEW2_WEB_RESOURCE_CONTEXT_CSP_VIOLATION_REPORT => "csp_report",
            _ => "other",
        }
    }

    /// "news.bbc.co.uk" → "bbc.co.uk", "a.b.example.com" → "example.com" (good enough to tell sites apart)
    fn base_domain(host: &str) -> String {
        let parts: Vec<&str> = host.split('.').collect();
        if parts.len() <= 2 || host.parse::<std::net::IpAddr>().is_ok() {
            return host.to_string();
        }
        let n = parts.len();
        let two = parts[n - 2];
        let keep = if parts[n - 1].len() == 2 && (two.len() <= 3 || ["co", "com", "org", "net", "gov", "ac", "edu"].contains(&two)) { 3 } else { 2 };
        parts[n.saturating_sub(keep)..].join(".")
    }

    fn pressed(vk: i32) -> bool {
        unsafe { GetKeyState(vk) < 0 }
    }

    /// which browser shortcut a key press is (None = let the page have it)
    fn shortcut(vk: u32) -> Option<&'static str> {
        let ctrl = pressed(0x11);
        let shift = pressed(0x10);
        let alt = pressed(0x12);
        Some(match (ctrl, shift, alt, vk) {
            (true, false, false, 0x54) => "new-tab",
            (true, true, false, 0x4E) => "new-private",
            (false, true, true, 0x4E) => "new-tor",
            (false, true, true, 0x50) => "new-group",
            (true, true, false, 0x41) => "tab-search",
            (true, true, false, 0x50) => "palette",
            (true, true, false, 0x54) => "reopen-tab",
            (true, false, false, 0x57) | (true, false, false, 0x73) => "close-tab",
            // alt+f4 while a page has the keyboard: webview2 keeps it in the page and the window stayed open
            (false, false, true, 0x73) => "close-window",
            (true, false, false, 0x4C) | (false, false, true, 0x44) => "focus-address",
            (true, false, false, 0x52) | (false, false, false, 0x74) => "reload",
            (true, true, false, 0x52) | (true, false, false, 0x74) => "hard-reload",
            (true, false, false, 0x44) => "bookmark",
            (true, true, false, 0x53) => "screenshot",
            (true, false, false, 0x48) => "history",
            (true, false, false, 0x4A) => "downloads",
            (true, false, false, 0x46) => "find",
            (true, false, false, 0x50) => "print",
            (true, false, false, 0x09) | (true, false, false, 0x22) => "next-tab",
            (true, true, false, 0x09) | (true, false, false, 0x21) => "prev-tab",
            (true, false, false, 0x31..=0x39) => match vk {
                0x31 => "tab-1",
                0x32 => "tab-2",
                0x33 => "tab-3",
                0x34 => "tab-4",
                0x35 => "tab-5",
                0x36 => "tab-6",
                0x37 => "tab-7",
                0x38 => "tab-8",
                _ => "tab-last",
            },
            (true, _, false, 0xBB) | (true, _, false, 0x6B) => "zoom-in",
            (true, _, false, 0xBD) | (true, _, false, 0x6D) => "zoom-out",
            (true, false, false, 0x30) | (true, false, false, 0x60) => "zoom-reset",
            (false, false, true, 0x25) => "back",
            (false, false, true, 0x27) => "forward",
            (false, false, false, 0x7A) => "fullscreen",
            (false, false, false, 0x7B) | (true, true, false, 0x49) => "devtools",
            (true, false, false, 0x42) => "toggle-sidebar",
            _ => return None,
        })
    }

    /// a sign-in window (google, discord …): edge leaves it open when the site calls window.close() after
    /// signing in, eywa closes it
    pub fn hook_popup(w: &tauri::WebviewWindow) {
        let win = w.clone();
        let _ = w.with_webview(move |pv| unsafe {
            let Some(core) = core_of(&pv) else { return };
            let mut token = 0i64;
            let win = win.clone();
            let _ = core.add_WindowCloseRequested(
                &WindowCloseRequestedEventHandler::create(Box::new(move |_, _| {
                    // not from inside webview2's own event
                    let w = win.clone();
                    std::thread::spawn(move || {
                        let _ = w.close();
                    });
                    Ok(())
                })),
                &mut token,
            );
        });
    }

    pub fn hook_tab(app: &AppHandle, wv: &Webview, b: Arc<Browser>) {
        let wv_for_later = wv.clone();
        let lbl = wv.label().to_string();
        let Some(id) = tab_id(&lbl) else { return };
        let app = app.clone();
        let _ = wv.with_webview(move |pv| unsafe {
            let controller = pv.controller();
            let env = pv.environment();
            let Some(core) = core_of(&pv) else { return };
            let mut token = 0i64;

            // shields: look at every request before it goes out
            let _ = core.AddWebResourceRequestedFilter(&HSTRING::from("*"), COREWEBVIEW2_WEB_RESOURCE_CONTEXT_ALL);
            {
                let b = b.clone();
                let req_cache: std::cell::RefCell<Option<ReqSettings>> = std::cell::RefCell::new(None);
                let lbl = lbl.clone();
                let env = env.clone();
                let _ = core.add_WebResourceRequested(
                    &WebResourceRequestedEventHandler::create(Box::new(move |sender, args| {
                        let (Some(sender), Some(args)) = (sender, args) else { return Ok(()) };
                        let req = args.Request()?;
                        let mut uri = PWSTR::null();
                        req.Uri(&mut uri)?;
                        let uri = take_pwstr(uri);
                        if !uri.starts_with("http") {
                            return Ok(());
                        }
                        // what every request needs from the settings, read again at most once a second (this runs on
                        // the window's thread for every single request; reading and parsing it each time made busy
                        // pages scroll and click slower)
                        let now = std::time::Instant::now();
                        if req_cache.borrow().as_ref().map(|c| now.duration_since(c.at).as_millis() > 1000).unwrap_or(true) {
                            let s = b.store.settings.lock();
                            *req_cache.borrow_mut() = Some(ReqSettings {
                                at: now,
                                gpc: s.gpc,
                                cookies: s.third_party_cookies.clone(),
                                langs: crate::store::accept_language(&s.languages),
                                dnt: s.custom["dnt"].as_bool() == Some(true),
                                social: crate::social_blocks(&s.custom),
                                shields: s.shields,
                                shields_off: s.shields_off.clone(),
                            });
                        }
                        let rc = req_cache.borrow();
                        let rc = rc.as_ref().expect("filled above");
                        let (gpc, cookies, langs, dnt, social) = (rc.gpc, &rc.cookies, &rc.langs, rc.dnt, &rc.social);
                        if let Ok(h) = req.Headers() {
                            if gpc {
                                let _ = h.SetHeader(&HSTRING::from("Sec-GPC"), &HSTRING::from("1"));
                            }
                            if dnt {
                                let _ = h.SetHeader(&HSTRING::from("DNT"), &HSTRING::from("1"));
                            }
                            // a page eywa opened in a new tab for another page: where it came from
                            if let Some(r) = crate::take_referer(&uri) {
                                let _ = h.SetHeader(&HSTRING::from("Referer"), &HSTRING::from(r.as_str()));
                            }
                            // your languages, in your order, right away (no restart needed)
                            if let Some(l) = &langs {
                                let _ = h.SetHeader(&HSTRING::from("Accept-Language"), &HSTRING::from(l.as_str()));
                            }
                        }
                        let mut ctx = COREWEBVIEW2_WEB_RESOURCE_CONTEXT_ALL;
                        args.ResourceContext(&mut ctx)?;
                        // the page itself (the tab is navigating there) is never blocked
                        let pending = b.pending.lock().get(&lbl).cloned().unwrap_or_default();
                        if ctx == COREWEBVIEW2_WEB_RESOURCE_CONTEXT_DOCUMENT && (pending == uri || pending.is_empty()) {
                            return Ok(());
                        }
                        let mut src = PWSTR::null();
                        sender.Source(&mut src)?;
                        let mut page = take_pwstr(src);
                        if ctx == COREWEBVIEW2_WEB_RESOURCE_CONTEXT_DOCUMENT && !pending.is_empty() {
                            page = pending.clone();
                        } else if !pending.is_empty() && page != pending {
                            // early requests of a page that's still loading belong to the new page
                            page = pending.clone();
                        }
                        // third-party cookies: requests to another site go out without cookies
                        let strip = match cookies.as_str() {
                            "block" => true,
                            "private" => b.inner.lock().tabs.iter().any(|t| t.id == id && t.private),
                            _ => false,
                        };
                        if strip {
                            if let (Some(a), Some(p)) = (shields::site_of(&uri), shields::site_of(&page)) {
                                if base_domain(&a) != base_domain(&p) {
                                    if let Ok(h) = req.Headers() {
                                        let _ = h.RemoveHeader(&HSTRING::from("Cookie"));
                                    }
                                }
                            }
                        }
                        // facebook / x / linkedin buttons and posts on other sites (settings → shields → social media)
                        if social.any() && social.blocks(&uri, &page) {
                            let resp = env.CreateWebResourceResponse(None, 403, &HSTRING::from("Blocked"), &HSTRING::from(""))?;
                            args.SetResponse(&resp)?;
                            return Ok(());
                        }
                        let on = rc.shields && !shields::site_of(&page).map(|h| rc.shields_off.contains(&h)).unwrap_or(false);
                        if on && shields::should_block(&uri, &page, kind(ctx)) {
                            let resp = env.CreateWebResourceResponse(None, 403, &HSTRING::from("Blocked"), &HSTRING::from(""))?;
                            args.SetResponse(&resp)?;
                            {
                                let mut g = b.inner.lock();
                                if let Some(t) = g.tabs.iter_mut().find(|t| t.id == id) {
                                    t.blocked += 1;
                                }
                            }
                            b.store.stats.lock().blocked += 1;
                            b.mark_dirty();
                        }
                        Ok(())
                    })),
                    &mut token,
                );
            }

            // downloads: how far along each one is (the list shows a bar, the toolbar button a ring)
            if let Ok(c4) = core.cast::<ICoreWebView2_4>() {
                let b = b.clone();
                let app = app.clone();
                let _ = c4.add_DownloadStarting(
                    &DownloadStartingEventHandler::create(Box::new(move |_, args| {
                        let Some(args) = args else { return Ok(()) };
                        let op = args.DownloadOperation()?;
                        let (b, app) = (b.clone(), app.clone());
                        // done / broken off: straight from edge's own download, so the list never stays on
                        // "13.4 MB of 13.4 MB" when the url changed on the way (github's downloads redirect)
                        {
                            let (b, app) = (b.clone(), app.clone());
                            let mut tok2 = 0i64;
                            let _ = op.add_StateChanged(
                                &StateChangedEventHandler::create(Box::new(move |sender, _| {
                                    let Some(op) = sender else { return Ok(()) };
                                    let mut st = COREWEBVIEW2_DOWNLOAD_STATE_IN_PROGRESS;
                                    op.State(&mut st)?;
                                    let done = st == COREWEBVIEW2_DOWNLOAD_STATE_COMPLETED;
                                    if !done && st != COREWEBVIEW2_DOWNLOAD_STATE_INTERRUPTED {
                                        return Ok(());
                                    }
                                    let (mut got, mut total) = (0i64, 0i64);
                                    let _ = op.BytesReceived(&mut got);
                                    let _ = op.TotalBytesToReceive(&mut total);
                                    let mut p = PWSTR::null();
                                    let _ = op.ResultFilePath(&mut p);
                                    let path = take_pwstr(p);
                                    let hit = {
                                        let mut log = b.download_log.lock();
                                        match log.iter_mut().find(|e| e["state"] == "running" && e["path"].as_str().map(|x| x.eq_ignore_ascii_case(&path)).unwrap_or(false)) {
                                            Some(e) => {
                                                e["state"] = serde_json::json!(if done { "done" } else { "failed" });
                                                if done {
                                                    let size = got.max(total).max(0);
                                                    e["got"] = serde_json::json!(size);
                                                    e["total"] = serde_json::json!(size);
                                                }
                                                true
                                            }
                                            None => false,
                                        }
                                    };
                                    if hit {
                                        b.emit_all(&app, "downloads", b.download_log.lock().clone());
                                    }
                                    Ok(())
                                })),
                                &mut tok2,
                            );
                        }
                        let last = std::cell::Cell::new(std::time::Instant::now() - std::time::Duration::from_secs(1));
                        let mut tok = 0i64;
                        let _ = op.add_BytesReceivedChanged(
                            &BytesReceivedChangedEventHandler::create(Box::new(move |sender, _| {
                                let Some(op) = sender else { return Ok(()) };
                                if last.get().elapsed().as_millis() < 300 {
                                    return Ok(());
                                }
                                last.set(std::time::Instant::now());
                                let (mut got, mut total) = (0i64, 0i64);
                                op.BytesReceived(&mut got)?;
                                op.TotalBytesToReceive(&mut total)?;
                                let mut p = PWSTR::null();
                                op.ResultFilePath(&mut p)?;
                                let path = take_pwstr(p);
                                let hit = {
                                    let mut log = b.download_log.lock();
                                    match log.iter_mut().find(|e| e["state"] == "running" && e["path"].as_str().map(|x| x.eq_ignore_ascii_case(&path)).unwrap_or(false)) {
                                        Some(e) => {
                                            e["got"] = serde_json::json!(got.max(0));
                                            e["total"] = serde_json::json!(total.max(0));
                                            true
                                        }
                                        None => false,
                                    }
                                };
                                if hit {
                                    b.emit_all(&app, "downloads", b.download_log.lock().clone());
                                }
                                Ok(())
                            })),
                            &mut tok,
                        );
                        Ok(())
                    })),
                    &mut token,
                );
            }

            // shortcuts while the page has focus
            {
                let app = app.clone();
                let _ = controller.add_AcceleratorKeyPressed(
                    &AcceleratorKeyPressedEventHandler::create(Box::new(move |_, args| {
                        let Some(args) = args else { return Ok(()) };
                        let mut k = COREWEBVIEW2_KEY_EVENT_KIND_KEY_UP;
                        args.KeyEventKind(&mut k)?;
                        if k != COREWEBVIEW2_KEY_EVENT_KIND_KEY_DOWN && k != COREWEBVIEW2_KEY_EVENT_KIND_SYSTEM_KEY_DOWN {
                            return Ok(());
                        }
                        let mut vk = 0u32;
                        args.VirtualKey(&mut vk)?;
                        if let Some(name) = shortcut(vk) {
                            args.SetHandled(true)?;
                            let _ = app.emit_to(EventTarget::webview("ui"), "shortcut", name);
                        }
                        Ok(())
                    })),
                    &mut token,
                );
            }

            // a video (or anything) went fullscreen: the tab takes the whole window
            {
                let b = b.clone();
                let app = app.clone();
                let _ = core.add_ContainsFullScreenElementChanged(
                    &ContainsFullScreenElementChangedEventHandler::create(Box::new(move |sender, _| {
                        let Some(sender) = sender else { return Ok(()) };
                        let mut full = BOOL(0);
                        sender.ContainsFullScreenElement(&mut full)?;
                        let full = full.as_bool();
                        b.inner.lock().fullscreen = full;
                        if let Some(w) = app.get_window("main") {
                            let _ = w.set_fullscreen(full);
                        }
                        let b2 = b.clone();
                        let app2 = app.clone();
                        // resizing waits for the window, so not on this thread
                        std::thread::spawn(move || {
                            std::thread::sleep(std::time::Duration::from_millis(60));
                            b2.apply_layout(&app2);
                            b2.changed(&app2);
                        });
                        Ok(())
                    })),
                    &mut token,
                );
            }

            // a site going to another of its pages without loading one (roblox → avatar page): extensions with
            // scripts just for that page wouldn't start (the edge engine has no "page changed" event for them like
            // chrome has), so that one time the page loads for real
            {
                let b = b.clone();
                let last = std::cell::RefCell::new(String::new());
                let _ = core.add_SourceChanged(
                    &SourceChangedEventHandler::create(Box::new(move |sender, args| {
                        let (Some(sender), Some(args)) = (sender, args) else { return Ok(()) };
                        let mut uri = PWSTR::null();
                        sender.Source(&mut uri)?;
                        let uri = take_pwstr(uri);
                        let mut fresh = BOOL(0);
                        args.IsNewDocument(&mut fresh)?;
                        let old = last.replace(uri.clone());
                        if !fresh.as_bool() && uri.starts_with("http") && !old.is_empty() && crate::ext::needs_real_load(&b.store.dir, &old, &uri) && crate::browser::auto_redirect_ok(id, &uri) {
                            let _ = sender.Navigate(&HSTRING::from(uri.as_str()));
                        }
                        Ok(())
                    })),
                    &mut token,
                );
            }

            // back / forward buttons
            {
                let b = b.clone();
                let app = app.clone();
                let _ = core.add_HistoryChanged(
                    &HistoryChangedEventHandler::create(Box::new(move |sender, _| {
                        let Some(sender) = sender else { return Ok(()) };
                        let (mut back, mut fwd) = (BOOL(0), BOOL(0));
                        sender.CanGoBack(&mut back)?;
                        sender.CanGoForward(&mut fwd)?;
                        {
                            let mut g = b.inner.lock();
                            if let Some(t) = g.tabs.iter_mut().find(|t| t.id == id) {
                                t.can_back = back.as_bool();
                                t.can_forward = fwd.as_bool();
                            }
                        }
                        b.changed(&app);
                        Ok(())
                    })),
                    &mut token,
                );
            }

            // favicon
            if let Ok(core15) = core.cast::<ICoreWebView2_15>() {
                let b = b.clone();
                let app = app.clone();
                let _ = core15.add_FaviconChanged(
                    &FaviconChangedEventHandler::create(Box::new(move |sender, _| {
                        let Some(sender) = sender else { return Ok(()) };
                        let Ok(s15) = sender.cast::<ICoreWebView2_15>() else { return Ok(()) };
                        let mut uri = PWSTR::null();
                        s15.FaviconUri(&mut uri)?;
                        let uri = take_pwstr(uri);
                        {
                            let mut g = b.inner.lock();
                            if let Some(t) = g.tabs.iter_mut().find(|t| t.id == id) {
                                t.favicon = if uri.is_empty() { None } else { Some(uri.clone()) };
                            }
                        }
                        b.changed(&app);
                        // the icon the page really loaded, as a picture: shows up even where the site
                        // doesn't let other pages load its icon (hotlink rules, logins, cloudflare)
                        if !uri.is_empty() {
                            let b = b.clone();
                            let app = app.clone();
                            let _ = s15.GetFavicon(
                                COREWEBVIEW2_FAVICON_IMAGE_FORMAT_PNG,
                                &GetFaviconCompletedHandler::create(Box::new(move |hr, stream| {
                                    if hr.is_err() {
                                        return Ok(());
                                    }
                                    let Some(stream) = stream else { return Ok(()) };
                                    let bytes = read_stream(&stream);
                                    if bytes.len() < 60 || bytes.len() > 400_000 {
                                        return Ok(());
                                    }
                                    // lag fix: the picture rides along in every tab update the frame gets (several a
                                    // second while pages load), so a 200 KB icon made every one of them heavy. it's
                                    // drawn at 16-32 px anyway: shrunk to 32 px it's ~1-3 KB
                                    let bytes = crate::small_icon(&bytes).unwrap_or(bytes);
                                    if bytes.len() > 24_000 {
                                        return Ok(());
                                    }
                                    use base64::Engine as _;
                                    let data = format!("data:image/png;base64,{}", base64::engine::general_purpose::STANDARD.encode(&bytes));
                                    let keep = {
                                        let mut g = b.inner.lock();
                                        g.tabs.iter_mut().find(|t| t.id == id).map(|t| {
                                            t.favicon = Some(data.clone());
                                            (t.private, url::Url::parse(&t.url).ok().and_then(|u| u.host_str().map(String::from)).unwrap_or_default())
                                        })
                                    };
                                    if let Some((false, host)) = keep {
                                        b.store.set_icon(&host, &data);
                                    }
                                    b.changed(&app);
                                    Ok(())
                                })),
                            );
                        }
                        Ok(())
                    })),
                    &mut token,
                );
            }

            // the speaker icon on tabs that play sound
            if let Ok(core8) = core.cast::<ICoreWebView2_8>() {
                let b = b.clone();
                let app = app.clone();
                let _ = core8.add_IsDocumentPlayingAudioChanged(
                    &IsDocumentPlayingAudioChangedEventHandler::create(Box::new(move |sender, _| {
                        let Some(sender) = sender else { return Ok(()) };
                        let Ok(s8) = sender.cast::<ICoreWebView2_8>() else { return Ok(()) };
                        let mut playing = BOOL(0);
                        s8.IsDocumentPlayingAudio(&mut playing)?;
                        {
                            let mut g = b.inner.lock();
                            if let Some(t) = g.tabs.iter_mut().find(|t| t.id == id) {
                                t.audible = playing.as_bool();
                            }
                        }
                        b.changed(&app);
                        Ok(())
                    })),
                    &mut token,
                );
            }
            // ── no edge look: settings ──
            if let Ok(st) = core.Settings() {
                // edge's devtools off (f12, "inspect"): eywa has its own (they talk to the page the same way)
                let _ = st.SetAreDevToolsEnabled(false);
                // edge's grey link box in the bottom corner off: eywa shows its own (the "status" view, fed by
                // StatusBarTextChanged below, which keeps firing with edge's box turned off)
                let _ = st.SetIsStatusBarEnabled(false);
                // edge's own shortcuts (its find bar, save page …) off: ours handle the keys. copy / paste keep working
                if let Ok(s3) = st.cast::<ICoreWebView2Settings3>() {
                    let _ = s3.SetAreBrowserAcceleratorKeysEnabled(false);
                }
                // edge's "save password?" bubble off
                if let Ok(s4) = st.cast::<ICoreWebView2Settings4>() {
                    let _ = s4.SetIsPasswordAutosaveEnabled(false);
                }
                // alert / confirm / prompt are drawn by us (ScriptDialogOpening below)
                let _ = st.SetAreDefaultScriptDialogsEnabled(false);
                // windows' password manager and autofill inside pages
                if let Ok(s4) = st.cast::<ICoreWebView2Settings4>() {
                    let (pw, af) = {
                        let s = b.store.settings.lock();
                        (s.save_passwords, s.autofill)
                    };
                    // passwords: eywa's own manager (passwords.rs), never edge's box
                    let _ = pw;
                    let _ = s4.SetIsPasswordAutosaveEnabled(false);
                    let _ = s4.SetIsGeneralAutofillEnabled(af);
                }
                // swipe on the touchpad to go back / forward
                if let Ok(s6) = st.cast::<ICoreWebView2Settings6>() {
                    let _ = s6.SetIsSwipeNavigationEnabled(b.store.settings.lock().swipe_nav);
                }
            }
            // ── a page that crashed or froze: eywa's page instead of edge's sad face ──
            {
                let _ = core.add_ProcessFailed(
                    &ProcessFailedEventHandler::create(Box::new(move |sender, args| {
                        let (Some(sender), Some(args)) = (sender, args) else { return Ok(()) };
                        let mut kind = COREWEBVIEW2_PROCESS_FAILED_KIND_BROWSER_PROCESS_EXITED;
                        args.ProcessFailedKind(&mut kind)?;
                        let frozen = kind == COREWEBVIEW2_PROCESS_FAILED_KIND_RENDER_PROCESS_UNRESPONSIVE;
                        if kind != COREWEBVIEW2_PROCESS_FAILED_KIND_RENDER_PROCESS_EXITED && !frozen {
                            return Ok(());
                        }
                        let mut src = PWSTR::null();
                        sender.Source(&mut src)?;
                        let url = take_pwstr(src);
                        if url.starts_with("http") {
                            let _ = sender.NavigateToString(&HSTRING::from(crash_html(&url, frozen)));
                        }
                        Ok(())
                    })),
                    &mut token,
                );
            }

            // ── messages from our scripts in the page (the password manager) ──
            {
                let app = app.clone();
                let b = b.clone();
                let _ = core.add_WebMessageReceived(
                    &WebMessageReceivedEventHandler::create(Box::new(move |_, args| {
                        let Some(args) = args else { return Ok(()) };
                        let mut src = PWSTR::null();
                        args.Source(&mut src)?;
                        let src = take_pwstr(src);
                        let mut m = PWSTR::null();
                        if args.TryGetWebMessageAsString(&mut m).is_err() {
                            return Ok(());
                        }
                        let m = take_pwstr(m);
                        if m.len() < 4000 && m.contains("\"__eywa\":\"pw\"") {
                            crate::pw_message(&app, &b, id, &src, &m);
                        } else if m.len() < 4000 && m.contains("\"__eywa\":\"pk\"") {
                            crate::pk_message(&app, &b, id, &src, &m);
                        } else if m.len() < 24000 && m.contains("\"__eywa\":\"popup\"") {
                            crate::popup_message(&app, &b, id, &src, &m);
                        } else if m.len() < 24000 && m.contains("\"__eywa\":\"dl\"") {
                            crate::dl_message(&app, &b, &m);
                        } else if m.len() < 60000 && m.contains("\"__eywa\":\"pagetext\"") {
                            crate::pagetext_message(&app, id, &m);
                        } else if m.len() < 200 && m.contains("\"__eywa\":\"adwall\"") {
                            crate::adwall_message(&app, &b, id, &src);
                        }
                        Ok(())
                    })),
                    &mut token,
                );
            }

            // ── a site's own sign-in box (http basic auth): eywa's popup instead of edge's ──
            if let Ok(c10) = core.cast::<ICoreWebView2_10>() {
                let app = app.clone();
                let _ = c10.add_BasicAuthenticationRequested(
                    &BasicAuthenticationRequestedEventHandler::create(Box::new(move |_, args| {
                        let Some(args) = args else { return Ok(()) };
                        let mut uri = PWSTR::null();
                        args.Uri(&mut uri)?;
                        let uri = take_pwstr(uri);
                        let host = url::Url::parse(&uri).ok().and_then(|u| u.host_str().map(String::from)).unwrap_or_default();
                        let deferral = args.GetDeferral()?;
                        let key = remember(Pending::Auth(args.clone(), deferral));
                        let _ = app.emit_to(EventTarget::webview("ui"), "page-auth", serde_json::json!({ "id": key, "tab": id, "site": host }));
                        Ok(())
                    })),
                    &mut token,
                );
            }

            // ── a site's notification: eywa shows it (comet style) while eywa is in front, windows does when it isn't ──
            if let Ok(c24) = core.cast::<ICoreWebView2_24>() {
                let app = app.clone();
                let _ = c24.add_NotificationReceived(
                    &NotificationReceivedEventHandler::create(Box::new(move |_, args| {
                        let Some(args) = args else { return Ok(()) };
                        let front = app.get_window("main").and_then(|w| w.is_focused().ok()).unwrap_or(false);
                        if !front {
                            return Ok(());
                        }
                        let n = args.Notification()?;
                        let mut origin = PWSTR::null();
                        args.SenderOrigin(&mut origin)?;
                        let origin = take_pwstr(origin);
                        let (mut title, mut body) = (PWSTR::null(), PWSTR::null());
                        n.Title(&mut title)?;
                        n.Body(&mut body)?;
                        args.SetHandled(true)?;
                        let _ = n.ReportShown();
                        let key = remember(Pending::Note(n));
                        let site = shields::site_of(&origin).unwrap_or_default();
                        let _ = app.emit_to(EventTarget::webview("ui"), "page-note", serde_json::json!({ "id": key, "tab": id, "site": site, "title": take_pwstr(title).chars().take(120).collect::<String>(), "body": take_pwstr(body).chars().take(300).collect::<String>() }));
                        Ok(())
                    })),
                    &mut token,
                );
            }

            // ── "this site wants to open an app" (roblox, discord, steam …): our question instead of edge's ──
            if let Ok(c18) = core.cast::<ICoreWebView2_18>() {
                let app = app.clone();
                let b = b.clone();
                let _ = c18.add_LaunchingExternalUriScheme(
                    &LaunchingExternalUriSchemeEventHandler::create(Box::new(move |_, args| {
                        let Some(args) = args else { return Ok(()) };
                        let mut uri = PWSTR::null();
                        args.Uri(&mut uri)?;
                        let uri = take_pwstr(uri);
                        let mut origin = PWSTR::null();
                        args.InitiatingOrigin(&mut origin)?;
                        let origin = take_pwstr(origin);
                        // edge's own box never shows: eywa asks (or remembers) and opens the app itself
                        args.SetCancel(true)?;
                        crate::external_ask(&app, &b, id, uri, origin);
                        Ok(())
                    })),
                    &mut token,
                );
            }
            // ── a site's own javascript switch (settings → that site → javascript: block) ──
            {
                let b = b.clone();
                let _ = core.add_NavigationStarting(
                    &NavigationStartingEventHandler::create(Box::new(move |sender, args| {
                        let (Some(sender), Some(args)) = (sender, args) else { return Ok(()) };
                        let mut uri = PWSTR::null();
                        args.Uri(&mut uri)?;
                        let uri = take_pwstr(uri);
                        let off = shields::site_of(&uri)
                            .map(|site| {
                                let s = b.store.settings.lock();
                                match s.permissions.get(&format!("{site}|javascript")) {
                                    Some(v) => !*v,
                                    // settings → shields → block javascript: every site that isn't set to allow
                                    None => s.custom["noJs"].as_bool() == Some(true) && uri.starts_with("http"),
                                }
                            })
                            .unwrap_or(false);
                        if let Ok(st) = sender.Settings() {
                            let mut cur = BOOL(1);
                            let _ = st.IsScriptEnabled(&mut cur);
                            if cur.as_bool() == off {
                                let _ = st.SetIsScriptEnabled(!off);
                            }
                        }
                        Ok(())
                    })),
                    &mut token,
                );
            }
            // scripts every page of this tab gets before its own: global privacy control, the focus ring
            {
                let mut js = crate::page_init_js(&b.store.settings.lock());
                // shields' scriptlets for video / music sites, before the page's own scripts (youtube ads)
                let (shields_on, off) = {
                    let s = b.store.settings.lock();
                    (s.shields, s.shields_off.clone())
                };
                if shields_on {
                    match crate::shields::early_script(&off) {
                        Some(early) => js.push_str(&early),
                        None => {
                            // the engine is still loading (eywa just started): add it as soon as it's there
                            let tab = wv_for_later.clone();
                            std::thread::spawn(move || {
                                for _ in 0..120 {
                                    std::thread::sleep(std::time::Duration::from_millis(500));
                                    if let Some(early) = crate::shields::early_script(&off) {
                                        let _ = tab.with_webview(move |pv| {
                                            if let Some(c) = core_of(&pv) {
                                                let _ = c.AddScriptToExecuteOnDocumentCreated(&HSTRING::from(early), &AddScriptToExecuteOnDocumentCreatedCompletedHandler::create(Box::new(|_, _| Ok(()))));
                                            }
                                        });
                                        return;
                                    }
                                }
                            });
                        }
                    }
                }
                if !js.is_empty() {
                    let _ = core.AddScriptToExecuteOnDocumentCreated(&HSTRING::from(js), &AddScriptToExecuteOnDocumentCreatedCompletedHandler::create(Box::new(|_, _| Ok(()))));
                }
            }
            set_color_scheme_core(&core, &b.store.settings.lock().site_theme);

            // ── our right-click menu ──
            if let Ok(c11) = core.cast::<ICoreWebView2_11>() {
                let app = app.clone();
                let b = b.clone();
                let sender_core = core.clone();
                let _ = c11.add_ContextMenuRequested(
                    &ContextMenuRequestedEventHandler::create(Box::new(move |_, args| {
                        let Some(args) = args else { return Ok(()) };
                        args.SetHandled(true)?;
                        let t = args.ContextMenuTarget()?;
                        let mut kind = COREWEBVIEW2_CONTEXT_MENU_TARGET_KIND_PAGE;
                        t.Kind(&mut kind)?;
                        let flag = |f: &dyn Fn(*mut BOOL) -> windows::core::Result<()>| {
                            let mut v = BOOL(0);
                            let _ = f(&mut v);
                            v.as_bool()
                        };
                        let text = |f: &dyn Fn(*mut PWSTR) -> windows::core::Result<()>| {
                            let mut p = PWSTR::null();
                            if f(&mut p).is_ok() {
                                take_pwstr(p)
                            } else {
                                String::new()
                            }
                        };
                        let link = if flag(&|v| t.HasLinkUri(v)) { text(&|p| t.LinkUri(p)) } else { String::new() };
                        let src = if flag(&|v| t.HasSourceUri(v)) { text(&|p| t.SourceUri(p)) } else { String::new() };
                        let selection = if flag(&|v| t.HasSelection(v)) { text(&|p| t.SelectionText(p)) } else { String::new() };
                        let editable = flag(&|v| t.IsEditable(v));
                        let page = text(&|p| t.PageUri(p));
                        let mut pt = POINT::default();
                        args.Location(&mut pt)?;
                        let sf = app.get_window("main").and_then(|w| w.scale_factor().ok()).unwrap_or(1.0);
                        let r = b.inner.lock().tab_rects.get(&id).copied().unwrap_or_default();
                        let kind = match kind {
                            COREWEBVIEW2_CONTEXT_MENU_TARGET_KIND_IMAGE => "image",
                            COREWEBVIEW2_CONTEXT_MENU_TARGET_KIND_VIDEO => "video",
                            COREWEBVIEW2_CONTEXT_MENU_TARGET_KIND_AUDIO => "audio",
                            COREWEBVIEW2_CONTEXT_MENU_TARGET_KIND_SELECTED_TEXT => "text",
                            _ => "page",
                        };
                        let mut msg = serde_json::json!({ "tab": id, "x": r.x + pt.x as f64 / sf, "y": r.y + pt.y as f64 / sf, "kind": kind, "link": link, "src": src, "selection": selection.chars().take(500).collect::<String>(), "editable": editable, "page": page });
                        // a picture inside a link, or under a see-through layer (google images …): the page knows
                        // which <img> was under the mouse, so ask it before the menu opens
                        if src.is_empty() && kind == "page" && !editable {
                            let app2 = app.clone();
                            let _ = sender_core.ExecuteScript(
                                &HSTRING::from("window.__eywaCtxImg||''"),
                                &ExecuteScriptCompletedHandler::create(Box::new(move |_, res| {
                                    let found: String = serde_json::from_str(&res).unwrap_or_default();
                                    if !found.is_empty() && found.len() < 4_000_000 && (found.starts_with("http") || found.starts_with("data:image/")) {
                                        msg["src"] = found.into();
                                        msg["kind"] = "image".into();
                                    }
                                    let _ = app2.emit_to(EventTarget::webview("ui"), "page-menu", msg);
                                    Ok(())
                                })),
                            );
                            return Ok(());
                        }
                        let _ = app.emit_to(EventTarget::webview("ui"), "page-menu", msg);
                        Ok(())
                    })),
                    &mut token,
                );
            }

            // ── our alert / confirm / prompt ──
            {
                let app = app.clone();
                let _ = core.add_ScriptDialogOpening(
                    &ScriptDialogOpeningEventHandler::create(Box::new(move |_, args| {
                        let Some(args) = args else { return Ok(()) };
                        let mut kind = COREWEBVIEW2_SCRIPT_DIALOG_KIND_ALERT;
                        args.Kind(&mut kind)?;
                        let (mut msg, mut def, mut uri) = (PWSTR::null(), PWSTR::null(), PWSTR::null());
                        args.Message(&mut msg)?;
                        args.DefaultText(&mut def)?;
                        args.Uri(&mut uri)?;
                        let deferral = args.GetDeferral()?;
                        let key = remember(Pending::Dialog(args.clone(), deferral));
                        let kind = match kind {
                            COREWEBVIEW2_SCRIPT_DIALOG_KIND_CONFIRM => "confirm",
                            COREWEBVIEW2_SCRIPT_DIALOG_KIND_PROMPT => "prompt",
                            COREWEBVIEW2_SCRIPT_DIALOG_KIND_BEFOREUNLOAD => "leave",
                            _ => "alert",
                        };
                        let site = shields::site_of(&take_pwstr(uri)).unwrap_or_default();
                        let _ = app.emit_to(EventTarget::webview("ui"), "page-dialog", serde_json::json!({ "id": key, "tab": id, "kind": kind, "message": take_pwstr(msg).chars().take(2000).collect::<String>(), "value": take_pwstr(def), "site": site }));
                        Ok(())
                    })),
                    &mut token,
                );
            }

            // ── our permission question (camera, location …), answers per site are remembered when asked to ──
            {
                let app = app.clone();
                let b = b.clone();
                let _ = core.add_PermissionRequested(
                    &PermissionRequestedEventHandler::create(Box::new(move |_, args| {
                        let Some(args) = args else { return Ok(()) };
                        let mut kind = COREWEBVIEW2_PERMISSION_KIND_UNKNOWN_PERMISSION;
                        args.PermissionKind(&mut kind)?;
                        let mut uri = PWSTR::null();
                        args.Uri(&mut uri)?;
                        let site = shields::site_of(&take_pwstr(uri)).unwrap_or_default();
                        let name = permission_name(kind);
                        // the clipboard: pages may read it when you paste (like other browsers)
                        if name == "clipboard" {
                            args.SetState(COREWEBVIEW2_PERMISSION_STATE_ALLOW)?;
                            return Ok(());
                        }
                        if let Some(allow) = b.store.settings.lock().permissions.get(&format!("{site}|{name}")).copied() {
                            args.SetState(if allow { COREWEBVIEW2_PERMISSION_STATE_ALLOW } else { COREWEBVIEW2_PERMISSION_STATE_DENY })?;
                            return Ok(());
                        }
                        let deferral = args.GetDeferral()?;
                        let key = remember(Pending::Permission(args.clone(), deferral));
                        let _ = app.emit_to(EventTarget::webview("ui"), "page-permission", serde_json::json!({ "id": key, "tab": id, "kind": name, "site": site }));
                        Ok(())
                    })),
                    &mut token,
                );
            }

            // ── our error page instead of edge's ──
            {
                let b = b.clone();
                let lbl = lbl.clone();
                let app = app.clone();
                let _ = core.add_NavigationCompleted(
                    &NavigationCompletedEventHandler::create(Box::new(move |sender, args| {
                        let (Some(sender), Some(args)) = (sender, args) else { return Ok(()) };
                        let mut ok = BOOL(1);
                        args.IsSuccess(&mut ok)?;
                        if ok.as_bool() {
                            return Ok(());
                        }
                        let mut status = COREWEBVIEW2_WEB_ERROR_STATUS_UNKNOWN;
                        args.WebErrorStatus(&mut status)?;
                        // the site answered (404, 500 …): its own page stays. extensions build pages on top of those
                        // (roblox.com/rovalra-store), and sites have their own "not found" pages
                        if let Ok(a2) = args.cast::<ICoreWebView2NavigationCompletedEventArgs2>() {
                            let mut code = 0i32;
                            if a2.HttpStatusCode(&mut code).is_ok() && code > 0 {
                                // a page that's gone: offer its copy in the wayback machine (settings → privacy, on by default)
                                if code == 404 || code == 410 {
                                    let url = b.pending.lock().get(&lbl).cloned().unwrap_or_default();
                                    let (on, private) = (b.store.settings.lock().custom["wayback"].as_bool() != Some(false), b.inner.lock().tabs.iter().any(|t| t.id == id && t.private));
                                    if on && !private && url.starts_with("http") {
                                        let _ = app.emit_to(EventTarget::webview("ui"), "page-missing", serde_json::json!({ "tab": id, "url": url }));
                                    }
                                }
                                return Ok(());
                            }
                        }
                        // stopped by the user / replaced by another navigation: no error page
                        if status == COREWEBVIEW2_WEB_ERROR_STATUS_OPERATION_CANCELED || status == COREWEBVIEW2_WEB_ERROR_STATUS_VALID_AUTHENTICATION_CREDENTIALS_REQUIRED {
                            return Ok(());
                        }
                        // the link was a file: the download goes on, an error page here would cut it off
                        if b.dl_recent.lock().get(&id).map(|t| t.elapsed().as_secs() < 30).unwrap_or(false) {
                            return Ok(());
                        }
                        // every failed address gets ours (also chrome-search://, edge:// …), never edge's page
                        let failed = b.pending.lock().get(&lbl).cloned().unwrap_or_default();
                        if failed.is_empty() || failed.starts_with("data:") || failed == "about:blank" {
                            return Ok(());
                        }
                        b.error_pages.lock().insert(id, failed.clone());
                        let _ = sender.NavigateToString(&HSTRING::from(error_html(&failed, status)));
                        Ok(())
                    })),
                    &mut token,
                );
            }
            // bad certificates: no "continue anyway" page from edge, the navigation fails and shows ours
            if let Ok(c14) = core.cast::<ICoreWebView2_14>() {
                let _ = c14.add_ServerCertificateErrorDetected(
                    &ServerCertificateErrorDetectedEventHandler::create(Box::new(|_, args| {
                        if let Some(args) = args {
                            args.SetAction(COREWEBVIEW2_SERVER_CERTIFICATE_ERROR_ACTION_CANCEL)?;
                        }
                        Ok(())
                    })),
                    &mut token,
                );
            }

            // ── link preview bubble bottom-left ──
            if let Ok(c12) = core.cast::<ICoreWebView2_12>() {
                let app = app.clone();
                let b = b.clone();
                let _ = c12.add_StatusBarTextChanged(
                    &StatusBarTextChangedEventHandler::create(Box::new(move |sender, _| {
                        let Some(sender) = sender else { return Ok(()) };
                        let Ok(s12) = sender.cast::<ICoreWebView2_12>() else { return Ok(()) };
                        let mut p = PWSTR::null();
                        s12.StatusBarText(&mut p)?;
                        let text = take_pwstr(p);
                        let b = b.clone();
                        let app2 = app.clone();
                        // moving a webview waits for the main thread: not from inside its own event
                        std::thread::spawn(move || b.show_status(&app2, id, text));
                        Ok(())
                    })),
                    &mut token,
                );
            }

            // ── split view: clicking into a half makes it the active tab ──
            {
                let app = app.clone();
                let b = b.clone();
                let _ = controller.add_GotFocus(
                    &FocusChangedEventHandler::create(Box::new(move |_, _| {
                        // a click into a page closes an open extension popup (not one that is just opening: the
                        // menu it came from closing hands the focus to the page for a moment)
                        if !crate::ext_popup_just_opened() {
                            if let Some(p) = app.get_webview("extpopup") {
                                let _ = p.hide();
                            }
                        }
                        // … and a glance card (the frame hides its bar)
                        if let Some(g) = app.get_webview("glance") {
                            if crate::GLANCE.swap(false, std::sync::atomic::Ordering::Relaxed) {
                                let _ = g.hide();
                                let _ = app.emit_to(EventTarget::webview("ui"), "glance-closed", ());
                            }
                        }
                        let b = b.clone();
                        let app2 = app.clone();
                        std::thread::spawn(move || b.focused(&app2, id));
                        Ok(())
                    })),
                    &mut token,
                );
            }
            let _ = label(id);
        });
    }

    /// the page gets rounded corners (zen / arc style): the webview's own window is clipped to a rounded rect
    pub fn round_corners(wv: &Webview, radius: f64) {
        use windows::Win32::{
            Foundation::{HWND, RECT},
            Graphics::Gdi::{CreateRoundRectRgn, SetWindowRgn, HRGN},
            UI::WindowsAndMessaging::GetClientRect,
        };
        let sf = wv.window().scale_factor().unwrap_or(1.0);
        let _ = wv.with_webview(move |pv| unsafe {
            let mut hwnd = HWND::default();
            if pv.controller().ParentWindow(&mut hwnd).is_err() || hwnd.is_invalid() {
                return;
            }
            if radius <= 0.0 {
                let _ = SetWindowRgn(hwnd, Some(HRGN::default()), true);
                return;
            }
            let mut r = RECT::default();
            if GetClientRect(hwnd, &mut r).is_err() {
                return;
            }
            let d = (radius * 2.0 * sf).round() as i32;
            let rgn = CreateRoundRectRgn(0, 0, r.right + 1, r.bottom + 1, d, d);
            // windows owns the region from here on
            let _ = SetWindowRgn(hwnd, Some(rgn), true);
        });
    }

    /// eywa's own windows (the toolbar, the overlays, the 4how side panel, link previews): edge's grey "… möchte Ihr
    /// Mikrofon verwenden" box must never show up there. our own pages and the sites in `trusted` get the mic and the
    /// clipboard right away (the mic button for voice search, 4how's voice input); anything else is quietly said no to,
    /// a page in a preview or a pop-up has no business asking
    pub fn hook_own(wv: &Webview, trusted: &'static [&'static str]) {
        let _ = wv.with_webview(move |pv| unsafe {
            let Some(core) = core_of(&pv) else { return };
            let mut token = 0i64;
            // no edge look in our own windows either: no edge right-click menu, no edge status box, no edge
            // password or autofill bubbles, no edge devtools
            if let Ok(st) = core.Settings() {
                let _ = st.SetAreDefaultContextMenusEnabled(false);
                let _ = st.SetIsStatusBarEnabled(false);
                let _ = st.SetAreDevToolsEnabled(false);
                if let Ok(s4) = st.cast::<ICoreWebView2Settings4>() {
                    let _ = s4.SetIsPasswordAutosaveEnabled(false);
                    let _ = s4.SetIsGeneralAutofillEnabled(false);
                }
            }
            let _ = core.add_PermissionRequested(
                &PermissionRequestedEventHandler::create(Box::new(move |_, args| {
                    let Some(args) = args else { return Ok(()) };
                    let mut kind = COREWEBVIEW2_PERMISSION_KIND_UNKNOWN_PERMISSION;
                    args.PermissionKind(&mut kind)?;
                    let mut uri = PWSTR::null();
                    args.Uri(&mut uri)?;
                    let uri = take_pwstr(uri);
                    let host = url::Url::parse(&uri).ok().and_then(|u| u.host_str().map(|h| h.to_string())).unwrap_or_default();
                    let ours = host == "tauri.localhost" || host == "localhost" || uri.starts_with("tauri:") || trusted.iter().any(|t| host == *t || host.ends_with(&format!(".{t}")));
                    let name = permission_name(kind);
                    let ok = ours && matches!(name, "microphone" | "clipboard");
                    args.SetState(if ok { COREWEBVIEW2_PERMISSION_STATE_ALLOW } else { COREWEBVIEW2_PERMISSION_STATE_DENY })?;
                    Ok(())
                })),
                &mut token,
            );
        });
    }

    pub fn bring_to_front(wv: &Webview) {
        use windows::Win32::{Foundation::HWND, UI::WindowsAndMessaging::*};
        let _ = wv.with_webview(|pv| unsafe {
            let mut parent = HWND::default();
            if pv.controller().ParentWindow(&mut parent).is_ok() && !parent.is_invalid() {
                let _ = SetWindowPos(parent, Some(HWND_TOP), 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE);
            }
            // and the webview itself inside it
            let _ = pv.controller().NotifyParentWindowPositionChanged();
        });
    }


    /// alert / confirm / prompt and permission questions wait here until the ui answers (main thread only)
    pub enum Pending {
        Dialog(ICoreWebView2ScriptDialogOpeningEventArgs, ICoreWebView2Deferral),
        Permission(ICoreWebView2PermissionRequestedEventArgs, ICoreWebView2Deferral),
        /// a site's own "sign in" box (http basic auth). text = "user\npassword"
        Auth(ICoreWebView2BasicAuthenticationRequestedEventArgs, ICoreWebView2Deferral),
        /// a site's notification shown in eywa: ok = clicked, else closed
        Note(ICoreWebView2Notification),
    }
    thread_local! {
        static PENDING: RefCell<HashMap<u64, Pending>> = RefCell::new(HashMap::new());
        static NEXT: RefCell<u64> = const { RefCell::new(1) };
    }
    fn remember(p: Pending) -> u64 {
        let id = NEXT.with(|n| {
            let mut n = n.borrow_mut();
            *n += 1;
            *n
        });
        PENDING.with(|m| m.borrow_mut().insert(id, p));
        id
    }
    /// the ui answered. ok = accept / allow. text = what was typed into a prompt. must run on the main thread
    pub fn answer(id: u64, ok: bool, text: Option<String>) {
        let Some(p) = PENDING.with(|m| m.borrow_mut().remove(&id)) else { return };
        unsafe {
            match p {
                Pending::Dialog(args, deferral) => {
                    if ok {
                        if let Some(t) = text {
                            let _ = args.SetResultText(&HSTRING::from(t));
                        }
                        let _ = args.Accept();
                    }
                    let _ = deferral.Complete();
                }
                Pending::Permission(args, deferral) => {
                    let _ = args.SetState(if ok { COREWEBVIEW2_PERMISSION_STATE_ALLOW } else { COREWEBVIEW2_PERMISSION_STATE_DENY });
                    let _ = deferral.Complete();
                }
                Pending::Auth(args, deferral) => {
                    match (ok, text) {
                        (true, Some(t)) => {
                            let (user, pass) = t.split_once('\n').unwrap_or((t.as_str(), ""));
                            if let Ok(r) = args.Response() {
                                let _ = r.SetUserName(&HSTRING::from(user));
                                let _ = r.SetPassword(&HSTRING::from(pass));
                            }
                        }
                        _ => {
                            let _ = args.SetCancel(true);
                        }
                    }
                    let _ = deferral.Complete();
                }
                Pending::Note(n) => {
                    let _ = if ok { n.ReportClicked() } else { n.ReportClosed() };
                }
            }
        }
    }

    fn permission_name(k: COREWEBVIEW2_PERMISSION_KIND) -> &'static str {
        match k {
            COREWEBVIEW2_PERMISSION_KIND_MICROPHONE => "microphone",
            COREWEBVIEW2_PERMISSION_KIND_CAMERA => "camera",
            COREWEBVIEW2_PERMISSION_KIND_GEOLOCATION => "location",
            COREWEBVIEW2_PERMISSION_KIND_NOTIFICATIONS => "notifications",
            COREWEBVIEW2_PERMISSION_KIND_CLIPBOARD_READ => "clipboard",
            COREWEBVIEW2_PERMISSION_KIND_OTHER_SENSORS => "sensors",
            COREWEBVIEW2_PERMISSION_KIND_MULTIPLE_AUTOMATIC_DOWNLOADS => "downloads",
            COREWEBVIEW2_PERMISSION_KIND_FILE_READ_WRITE => "files",
            COREWEBVIEW2_PERMISSION_KIND_LOCAL_FONTS => "fonts",
            COREWEBVIEW2_PERMISSION_KIND_MIDI_SYSTEM_EXCLUSIVE_MESSAGES => "midi",
            COREWEBVIEW2_PERMISSION_KIND_WINDOW_MANAGEMENT => "windows",
            _ => "other",
        }
    }


    /// eywa's page for "this site can't be reached"
    fn error_html(url: &str, status: COREWEBVIEW2_WEB_ERROR_STATUS) -> String {
        let host = url::Url::parse(url).ok().and_then(|u| u.host_str().map(|h| h.to_string())).unwrap_or_else(|| url.to_string());
        let (title, text) = match status {
            COREWEBVIEW2_WEB_ERROR_STATUS_HOST_NAME_NOT_RESOLVED => ("Can't find this site", format!("No server answers for <b>{}</b>. Check the address for typos.", esc(&host))),
            COREWEBVIEW2_WEB_ERROR_STATUS_DISCONNECTED => ("You're offline", "Your computer isn't connected to the internet. Check your Wi-Fi or cable.".to_string()),
            COREWEBVIEW2_WEB_ERROR_STATUS_TIMEOUT => ("This site took too long", format!("<b>{}</b> didn't answer in time.", esc(&host))),
            COREWEBVIEW2_WEB_ERROR_STATUS_CANNOT_CONNECT | COREWEBVIEW2_WEB_ERROR_STATUS_SERVER_UNREACHABLE => ("Can't connect", format!("<b>{}</b> refused the connection.", esc(&host))),
            COREWEBVIEW2_WEB_ERROR_STATUS_CONNECTION_ABORTED | COREWEBVIEW2_WEB_ERROR_STATUS_CONNECTION_RESET => ("The connection broke off", format!("The connection to <b>{}</b> was interrupted.", esc(&host))),
            COREWEBVIEW2_WEB_ERROR_STATUS_CERTIFICATE_COMMON_NAME_IS_INCORRECT
            | COREWEBVIEW2_WEB_ERROR_STATUS_CERTIFICATE_EXPIRED
            | COREWEBVIEW2_WEB_ERROR_STATUS_CLIENT_CERTIFICATE_CONTAINS_ERRORS
            | COREWEBVIEW2_WEB_ERROR_STATUS_CERTIFICATE_REVOKED
            | COREWEBVIEW2_WEB_ERROR_STATUS_CERTIFICATE_IS_INVALID => ("This connection isn't safe", format!("<b>{}</b> sent a broken or wrong security certificate. Someone could be reading along, so eywa stopped here.", esc(&host))),
            COREWEBVIEW2_WEB_ERROR_STATUS_REDIRECT_FAILED => ("Too many redirects", format!("<b>{}</b> keeps sending Eywa somewhere else. Clearing its cookies may help.", esc(&host))),
            _ => ("This page didn't load", format!("Something went wrong while opening <b>{}</b>.", esc(&host))),
        };
        page_html(url, &host, title, &text, "Try again")
    }

    /// eywa's own page for "this page crashed / froze" (instead of edge's sad face)


    fn set_color_scheme_core(core: &ICoreWebView2, mode: &str) {
        unsafe {
            if let Some(p) = core.cast::<ICoreWebView2_13>().ok().and_then(|c| c.Profile().ok()) {
                let scheme = match mode {
                    "dark" => COREWEBVIEW2_PREFERRED_COLOR_SCHEME_DARK,
                    "light" => COREWEBVIEW2_PREFERRED_COLOR_SCHEME_LIGHT,
                    _ => COREWEBVIEW2_PREFERRED_COLOR_SCHEME_AUTO,
                };
                let _ = p.SetPreferredColorScheme(scheme);
            }
        }
    }
    /// websites dark / light / like windows
    pub fn set_color_scheme(wv: &Webview, mode: String) {
        let _ = wv.with_webview(move |pv| {
            if let Some(core) = core_of(&pv) {
                set_color_scheme_core(&core, &mode);
            }
        });
    }

    /// one chrome devtools protocol call on the page (Page.captureScreenshot …), answers with its json
    pub fn devtools_call(wv: &Webview, method: &str, params: String, done: impl FnOnce(Result<String, String>) + Send + 'static) {
        let done = std::sync::Arc::new(std::sync::Mutex::new(Some(done)));
        let d2 = done.clone();
        let method = method.to_string();
        let r = wv.with_webview(move |pv| unsafe {
            let fin = move |r: Result<String, String>| {
                if let Some(d) = d2.lock().unwrap_or_else(|e| e.into_inner()).take() {
                    d(r);
                }
            };
            let Some(core) = core_of(&pv) else { return fin(Err("no page".into())) };
            let f2 = fin.clone();
            let h = CallDevToolsProtocolMethodCompletedHandler::create(Box::new(move |hr, json| {
                f2(hr.map(|_| json).map_err(|e| e.message().to_string()));
                Ok(())
            }));
            if let Err(e) = core.CallDevToolsProtocolMethod(&HSTRING::from(method), &HSTRING::from(params), &h) {
                fin(Err(e.message().to_string()));
            }
        });
        if r.is_err() {
            if let Some(d) = done.lock().unwrap_or_else(|e| e.into_inner()).take() {
                d(Err("no page".into()));
            }
        }
    }

    /// eywa's devtools: hear one kind of page event (Network.requestWillBeSent …), its params as json
    pub fn devtools_listen(wv: &Webview, event: &str, cb: impl Fn(String) + Send + 'static) {
        let event = event.to_string();
        let _ = wv.with_webview(move |pv| unsafe {
            let Some(core) = core_of(&pv) else { return };
            let Ok(rx) = core.GetDevToolsProtocolEventReceiver(&HSTRING::from(event)) else { return };
            let mut token = 0i64;
            let _ = rx.add_DevToolsProtocolEventReceived(
                &DevToolsProtocolEventReceivedEventHandler::create(Box::new(move |_, args| {
                    let Some(args) = args else { return Ok(()) };
                    let mut j = PWSTR::null();
                    if args.ParameterObjectAsJson(&mut j).is_ok() {
                        cb(take_pwstr(j));
                    }
                    Ok(())
                })),
                &mut token,
            );
        });
    }

    /// the memory of the process that draws this tab: find the renderer whose frames include the tab's main
    /// frame, then ask windows how much private memory that process holds
    pub fn tab_memory(wv: &Webview, done: impl FnOnce(Option<u64>) + Send + 'static) {
        let done = std::sync::Arc::new(std::sync::Mutex::new(Some(done)));
        let d2 = done.clone();
        let r = wv.with_webview(move |pv| unsafe {
            let fin = move |v: Option<u64>| {
                if let Some(d) = d2.lock().unwrap_or_else(|e| e.into_inner()).take() {
                    d(v);
                }
            };
            let Some(core) = core_of(&pv) else { return fin(None) };
            let mut frame = 0u32;
            let Some(c20) = core.cast::<ICoreWebView2_20>().ok() else { return fin(None) };
            if c20.FrameId(&mut frame).is_err() {
                return fin(None);
            }
            let Some(env) = core.cast::<ICoreWebView2_2>().ok().and_then(|c| c.Environment().ok()).and_then(|e| e.cast::<ICoreWebView2Environment13>().ok()) else { return fin(None) };
            let f2 = fin.clone();
            let h = GetProcessExtendedInfosCompletedHandler::create(Box::new(move |hr, list| {
                let pid = (|| -> Option<u32> {
                    hr.ok()?;
                    let list = list?;
                    let mut n = 0u32;
                    list.Count(&mut n).ok()?;
                    for i in 0..n {
                        let Ok(info) = list.GetValueAtIndex(i) else { continue };
                        let Ok(frames) = info.AssociatedFrameInfos() else { continue };
                        let Ok(it) = frames.GetIterator() else { continue };
                        let mut has = BOOL(0);
                        while it.HasCurrent(&mut has).is_ok() && has.as_bool() {
                            if let Ok(f) = it.GetCurrent().and_then(|f| f.cast::<ICoreWebView2FrameInfo2>()) {
                                let mut fid = 0u32;
                                if f.FrameId(&mut fid).is_ok() && fid == frame {
                                    let mut p = 0i32;
                                    info.ProcessInfo().ok()?.ProcessId(&mut p).ok()?;
                                    return Some(p as u32);
                                }
                            }
                            let mut more = BOOL(0);
                            if it.MoveNext(&mut more).is_err() || !more.as_bool() {
                                break;
                            }
                        }
                    }
                    None
                })();
                f2(pid.and_then(process_memory));
                Ok(())
            }));
            if env.GetProcessExtendedInfos(&h).is_err() {
                fin(None);
            }
        });
        if r.is_err() {
            if let Some(d) = done.lock().unwrap_or_else(|e| e.into_inner()).take() {
                d(None);
            }
        }
    }

    fn process_memory(pid: u32) -> Option<u64> {
        use windows::Win32::Foundation::CloseHandle;
        use windows::Win32::System::ProcessStatus::{GetProcessMemoryInfo, PROCESS_MEMORY_COUNTERS, PROCESS_MEMORY_COUNTERS_EX};
        use windows::Win32::System::Threading::{OpenProcess, PROCESS_QUERY_LIMITED_INFORMATION};
        unsafe {
            let h = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid).ok()?;
            let mut c = PROCESS_MEMORY_COUNTERS_EX { cb: std::mem::size_of::<PROCESS_MEMORY_COUNTERS_EX>() as u32, ..Default::default() };
            let ok = GetProcessMemoryInfo(h, &mut c as *mut _ as *mut PROCESS_MEMORY_COUNTERS, c.cb).is_ok();
            let _ = CloseHandle(h);
            ok.then_some(c.PrivateUsage as u64)
        }
    }

    /// a tab in the background asks for less memory (the engine frees caches, decoded pictures …), a shown one
    /// goes back to normal. far lighter than putting it to sleep, so it's done for every hidden tab right away
    pub fn mem_low(wv: &Webview, low: bool) {
        let _ = wv.with_webview(move |pv| unsafe {
            if let Some(c) = core_of(&pv).and_then(|c| c.cast::<ICoreWebView2_19>().ok()) {
                let _ = c.SetMemoryUsageTargetLevel(if low { COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW } else { COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_NORMAL });
            }
        });
    }

    /// memory saver: a hidden tab gives back its memory until it's shown again
    pub fn suspend(wv: &Webview, done: impl FnOnce(bool) + Send + 'static) {
        let done = std::sync::Arc::new(std::sync::Mutex::new(Some(done)));
        let d2 = done.clone();
        let r = wv.with_webview(move |pv| unsafe {
            let fin = |ok: bool| {
                if let Some(d) = d2.lock().unwrap_or_else(|e| e.into_inner()).take() {
                    d(ok);
                }
            };
            let Some(c3) = core_of(&pv).and_then(|c| c.cast::<ICoreWebView2_3>().ok()) else { return fin(false) };
            let d3 = d2.clone();
            let r = c3.TrySuspend(&TrySuspendCompletedHandler::create(Box::new(move |hr, ok| {
                if let Some(d) = d3.lock().unwrap_or_else(|e| e.into_inner()).take() {
                    d(hr.is_ok() && ok);
                }
                Ok(())
            })));
            if r.is_err() {
                fin(false);
            }
        });
        if r.is_err() {
            if let Some(d) = done.lock().unwrap_or_else(|e| e.into_inner()).take() {
                d(false);
            }
        }
    }

    /// copy / cut / paste / select all inside the page: the same as pressing ctrl+c … there
    /// devtools open in their own window (WebView2 has no docked devtools). this puts that window on the right side
    /// of eywa, below the toolbar, and ties it to eywa (stays on top of it, minimizes with it): it sits like docked ones
    #[allow(dead_code)]
    pub fn dock_devtools(main: &tauri::Window) {
        use windows::Win32::Foundation::{HWND, LPARAM, RECT};
        use windows::Win32::UI::WindowsAndMessaging::*;
        use windows::core::BOOL as WBOOL;
        let Ok(owner) = main.hwnd() else { return };
        let owner = owner.0 as isize;
        let sf = main.scale_factor().unwrap_or(1.0);
        unsafe extern "system" fn collect(h: HWND, l: LPARAM) -> WBOOL {
            let out = &mut *(l.0 as *mut Vec<isize>);
            let mut buf = [0u16; 64];
            let n = GetWindowTextW(h, &mut buf);
            if n > 0 && String::from_utf16_lossy(&buf[..n as usize]).starts_with("DevTools") && IsWindowVisible(h).as_bool() {
                out.push(h.0 as isize);
            }
            WBOOL(1)
        }
        let list = || {
            let mut v: Vec<isize> = vec![];
            unsafe {
                let _ = EnumWindows(Some(collect), LPARAM(&mut v as *mut _ as isize));
            }
            v
        };
        let before = list();
        std::thread::spawn(move || {
            for _ in 0..40 {
                std::thread::sleep(std::time::Duration::from_millis(100));
                let Some(h) = list().into_iter().find(|h| !before.contains(h)) else { continue };
                unsafe {
                    let dt = HWND(h as *mut _);
                    let own = HWND(owner as *mut _);
                    let mut r = RECT::default();
                    if GetWindowRect(own, &mut r).is_err() {
                        return;
                    }
                    let top = (126.0 * sf) as i32;
                    let w = ((r.right - r.left) as f64 * 0.42).max(420.0 * sf) as i32;
                    SetWindowLongPtrW(dt, GWLP_HWNDPARENT, owner as _);
                    let _ = SetWindowPos(dt, None, r.right - w - (8.0 * sf) as i32, r.top + top, w, (r.bottom - r.top) - top - (8.0 * sf) as i32, SWP_NOZORDER | SWP_NOACTIVATE);
                }
                return;
            }
        });
    }

    /// presses a shortcut in this webview, as if you typed it ("ctrl"+"shift"+V, "win"+".")
    pub fn send_keys(wv: &Webview, mods: &[&str], key: char) {
        use windows::Win32::UI::Input::KeyboardAndMouse::*;
        let _ = wv.set_focus();
        let vk = if key == '.' { VK_OEM_PERIOD } else { VIRTUAL_KEY(key.to_ascii_uppercase() as u16) };
        let mods: Vec<VIRTUAL_KEY> = mods
            .iter()
            .filter_map(|m| match *m {
                "ctrl" => Some(VK_CONTROL),
                "shift" => Some(VK_SHIFT),
                "win" => Some(VK_LWIN),
                _ => None,
            })
            .collect();
        std::thread::spawn(move || {
            std::thread::sleep(std::time::Duration::from_millis(80));
            let k = |vk: VIRTUAL_KEY, up: bool| INPUT {
                r#type: INPUT_KEYBOARD,
                Anonymous: INPUT_0 { ki: KEYBDINPUT { wVk: vk, wScan: 0, dwFlags: if up { KEYEVENTF_KEYUP } else { KEYBD_EVENT_FLAGS(0) }, time: 0, dwExtraInfo: 0 } },
            };
            let mut inputs: Vec<INPUT> = mods.iter().map(|m| k(*m, false)).collect();
            inputs.push(k(vk, false));
            inputs.push(k(vk, true));
            inputs.extend(mods.iter().rev().map(|m| k(*m, true)));
            unsafe {
                SendInput(&inputs, std::mem::size_of::<INPUT>() as i32);
            }
        });
    }

    pub fn set_muted(wv: &Webview, muted: bool) {
        let _ = wv.with_webview(move |pv| unsafe {
            if let Some(core) = core_of(&pv) {
                if let Ok(c8) = core.cast::<ICoreWebView2_8>() {
                    let _ = c8.SetIsMuted(muted);
                }
            }
        });
    }
    pub fn go_back(wv: &Webview) {
        let _ = wv.with_webview(|pv| unsafe {
            if let Some(core) = core_of(&pv) {
                let _ = core.GoBack();
            }
        });
    }
    pub fn go_forward(wv: &Webview) {
        let _ = wv.with_webview(|pv| unsafe {
            if let Some(core) = core_of(&pv) {
                let _ = core.GoForward();
            }
        });
    }

    /// cookies + site data and/or the cache, for every site
    pub fn clear_data(wv: &Webview, cookies: bool, cache: bool, done: impl FnOnce(bool) + Send + 'static) {
        let done = std::sync::Arc::new(std::sync::Mutex::new(Some(done)));
        let d2 = done.clone();
        let r = wv.with_webview(move |pv| unsafe {
            let finish = |ok: bool| {
                if let Some(d) = d2.lock().unwrap_or_else(|e| e.into_inner()).take() {
                    d(ok);
                }
            };
            let Some(p) = core_of(&pv).and_then(|c| c.cast::<ICoreWebView2_13>().ok()).and_then(|c| c.Profile().ok()).and_then(|p| p.cast::<ICoreWebView2Profile2>().ok()) else {
                return finish(false);
            };
            let mut kinds = COREWEBVIEW2_BROWSING_DATA_KINDS(0);
            if cookies {
                kinds = kinds | COREWEBVIEW2_BROWSING_DATA_KINDS_ALL_SITE;
            }
            if cache {
                kinds = kinds | COREWEBVIEW2_BROWSING_DATA_KINDS_DISK_CACHE | COREWEBVIEW2_BROWSING_DATA_KINDS_CACHE_STORAGE;
            }
            let d3 = d2.clone();
            let r = p.ClearBrowsingData(
                kinds,
                &ClearBrowsingDataCompletedHandler::create(Box::new(move |hr| {
                    if let Some(d) = d3.lock().unwrap_or_else(|e| e.into_inner()).take() {
                        d(hr.is_ok());
                    }
                    Ok(())
                })),
            );
            if r.is_err() {
                finish(false);
            }
        });
        if r.is_err() {
            if let Some(d) = done.lock().unwrap_or_else(|e| e.into_inner()).take() {
                d(false);
            }
        }
    }

    fn profile(pv: &tauri::webview::PlatformWebview) -> Option<ICoreWebView2Profile7> {
        unsafe { core_of(pv)?.cast::<ICoreWebView2_13>().ok()?.Profile().ok()?.cast::<ICoreWebView2Profile7>().ok() }
    }

    fn info(e: &ICoreWebView2BrowserExtension) -> ExtInfo {
        unsafe {
            let (mut id, mut name) = (PWSTR::null(), PWSTR::null());
            let _ = e.Id(&mut id);
            let _ = e.Name(&mut name);
            let mut on = BOOL(0);
            let _ = e.IsEnabled(&mut on);
            ExtInfo { id: take_pwstr(id), name: take_pwstr(name), enabled: on.as_bool() }
        }
    }

    /// load an unpacked extension folder into the profile all tabs share
    pub fn ext_add(wv: &Webview, path: std::path::PathBuf, done: impl FnOnce(Result<String, String>) + Send + 'static) {
        let done = std::sync::Mutex::new(Some(done));
        let _ = wv.with_webview(move |pv| unsafe {
            let Some(p) = profile(&pv) else {
                if let Some(d) = done.lock().unwrap_or_else(|e| e.into_inner()).take() {
                    d(Err("this WebView2 version can't load extensions, update Microsoft Edge".into()));
                }
                return;
            };
            let done2 = std::sync::Arc::new(done);
            let d3 = done2.clone();
            let r = p.AddBrowserExtension(
                &HSTRING::from(path.as_path()),
                &ProfileAddBrowserExtensionCompletedHandler::create(Box::new(move |hr, ext| {
                    if let Some(d) = d3.lock().unwrap_or_else(|e| e.into_inner()).take() {
                        match (hr.is_ok(), ext) {
                            (true, Some(e)) => d(Ok(info(&e).id)),
                            _ => d(Err(format!("couldn't load it ({:?})", hr))),
                        }
                    }
                    Ok(())
                })),
            );
            if let Err(e) = r {
                if let Some(d) = done2.lock().unwrap_or_else(|e| e.into_inner()).take() {
                    d(Err(e.message().to_string()));
                }
            }
        });
    }

    pub fn ext_list(wv: &Webview, done: impl FnOnce(Vec<ExtInfo>) + Send + 'static) {
        let done = std::sync::Mutex::new(Some(done));
        let _ = wv.with_webview(move |pv| unsafe {
            let Some(p) = profile(&pv) else {
                if let Some(d) = done.lock().unwrap_or_else(|e| e.into_inner()).take() {
                    d(vec![]);
                }
                return;
            };
            let done = std::sync::Arc::new(done);
            let d2 = done.clone();
            let _ = p.GetBrowserExtensions(&ProfileGetBrowserExtensionsCompletedHandler::create(Box::new(move |_, list| {
                let mut out = vec![];
                if let Some(list) = list {
                    let mut n = 0u32;
                    let _ = list.Count(&mut n);
                    for i in 0..n {
                        if let Ok(e) = list.GetValueAtIndex(i) {
                            out.push(info(&e));
                        }
                    }
                }
                if let Some(d) = d2.lock().unwrap_or_else(|e| e.into_inner()).take() {
                    d(out);
                }
                Ok(())
            })));
        });
    }

    /// key = WebView2's id or the extension's name. enable = Some(true/false) switches it, None removes it
    pub fn ext_set(wv: &Webview, key: String, enable: Option<bool>, done: impl FnOnce(bool) + Send + 'static) {
        let done = std::sync::Arc::new(std::sync::Mutex::new(Some(done)));
        let _ = wv.with_webview(move |pv| unsafe {
            let finish = |ok: bool| {
                if let Some(d) = done.lock().unwrap_or_else(|e| e.into_inner()).take() {
                    d(ok);
                }
            };
            let Some(p) = profile(&pv) else { return finish(false) };
            let done2 = done.clone();
            let _ = p.GetBrowserExtensions(&ProfileGetBrowserExtensionsCompletedHandler::create(Box::new(move |_, list| {
                let fin = |ok: bool| {
                    if let Some(d) = done2.lock().unwrap_or_else(|e| e.into_inner()).take() {
                        d(ok);
                    }
                };
                let Some(list) = list else {
                    fin(false);
                    return Ok(());
                };
                let mut n = 0u32;
                let _ = list.Count(&mut n);
                for i in 0..n {
                    let Ok(e) = list.GetValueAtIndex(i) else { continue };
                    let i = info(&e);
                    if i.id != key && i.name != key {
                        continue;
                    }
                    let r = match enable {
                        Some(on) => e.Enable(on, &BrowserExtensionEnableCompletedHandler::create(Box::new(|_| Ok(())))),
                        None => e.Remove(&BrowserExtensionRemoveCompletedHandler::create(Box::new(|_| Ok(())))),
                    };
                    fin(r.is_ok());
                    return Ok(());
                }
                fin(false);
                Ok(())
            })));
        });
    }
}

#[cfg(windows)]
pub use imp::*;

#[cfg(windows)]
/// everything in a COM stream
fn read_stream(stream: &windows::Win32::System::Com::IStream) -> Vec<u8> {
    let mut out = Vec::new();
    let mut buf = [0u8; 16384];
    loop {
        let mut read = 0u32;
        let hr = unsafe { stream.Read(buf.as_mut_ptr() as *mut _, buf.len() as u32, Some(&mut read)) };
        if hr.is_err() || read == 0 {
            break;
        }
        out.extend_from_slice(&buf[..read as usize]);
        if out.len() > 500_000 {
            break;
        }
    }
    out
}

// the pages eywa draws in place of the engine's own (used by windows and linux)

#[allow(dead_code)]
pub(crate) fn esc(s: &str) -> String {
    s.replace('&', "&amp;").replace('<', "&lt;").replace('>', "&gt;").replace('"', "&quot;").replace('\'', "&#39;")
}

#[allow(dead_code)]
pub(crate) fn crash_html(url: &str, frozen: bool) -> String {
    let host = url::Url::parse(url).ok().and_then(|u| u.host_str().map(|h| h.to_string())).unwrap_or_else(|| url.to_string());
    let (title, text) = if frozen {
        ("This page froze", format!("<b>{}</b> stopped answering. Reloading it usually helps.", esc(&host)))
    } else {
        ("This page crashed", format!("Something inside <b>{}</b> went wrong and the page closed. Your other tabs are fine.", esc(&host)))
    };
    page_html(url, &host, title, &text, "Reload")
}

#[allow(dead_code)]
pub(crate) fn page_html(url: &str, host: &str, title: &str, text: &str, button: &str) -> String {
    let (bg, fg, accent) = crate::THEME_COLORS.lock().clone();
    // "search with 4how" for the address (a typo like eywa.lo finds the real site)
    let ask = format!("https://eywa.lol/ask?q={}", url::form_urlencoded::byte_serialize(host.as_bytes()).collect::<String>());
    format!(
        r##"<!doctype html><html><head><meta charset="utf-8"><meta name="color-scheme" content="dark"><title>{host}</title><style>
:root{{--bg:{bg};--fg:{fg};--accent:{accent}}}
html,body{{height:100%;margin:0;overflow:hidden}}
body{{background:radial-gradient(48% 55% at 18% 34%,rgba(46,112,120,.5),transparent 70%),radial-gradient(40% 45% at 38% 78%,rgba(24,66,72,.5),transparent 72%),radial-gradient(38% 38% at 90% 92%,rgba(92,92,52,.38),transparent 70%),linear-gradient(160deg,#0d1b1e 0%,#070b0c 45%,#030404 100%);color:rgb(var(--fg));font-family:"Segoe UI Variable Text","Segoe UI",system-ui,sans-serif;display:flex;align-items:center;justify-content:center}}
/* comet's sky, all still (it costs nothing): stars, a planet low on the right with its lit rim, one orbit */
.stars{{position:fixed;inset:0;pointer-events:none;opacity:.55;background-image:radial-gradient(1.2px 1.2px at 12% 22%,#fff 60%,transparent),radial-gradient(1px 1px at 28% 64%,#fff 60%,transparent),radial-gradient(1.4px 1.4px at 44% 12%,#fff 60%,transparent),radial-gradient(1px 1px at 63% 38%,#fff 60%,transparent),radial-gradient(1.3px 1.3px at 78% 18%,#fff 60%,transparent),radial-gradient(1px 1px at 88% 52%,#fff 60%,transparent),radial-gradient(1px 1px at 8% 82%,#fff 60%,transparent),radial-gradient(1.2px 1.2px at 52% 86%,#fff 60%,transparent),radial-gradient(1px 1px at 35% 40%,#fff 60%,transparent),radial-gradient(1px 1px at 70% 72%,#fff 60%,transparent)}}
.planet{{position:fixed;right:-120px;bottom:-200px;width:540px;height:540px;border-radius:50%;pointer-events:none;background:radial-gradient(75% 60% at 30% 100%,#c2571f 0%,#9c3b16 30%,rgba(120,40,20,0) 62%),radial-gradient(60% 70% at 100% 42%,rgba(0,0,0,.92) 0%,rgba(0,0,0,.6) 40%,transparent 70%),radial-gradient(90% 80% at 34% 18%,#5a1d17 0%,#3c1311 45%,#260b0a 75%,#170606 100%);box-shadow:inset 0 0 0 1px rgba(255,170,130,.08),inset 6px 8px 30px rgba(255,150,110,.08),0 30px 80px -30px rgba(200,80,30,.35)}}
.vig{{position:fixed;inset:0;pointer-events:none;background:radial-gradient(110% 90% at 40% 50%,transparent 50%,rgba(0,0,0,.6) 100%),linear-gradient(200deg,rgba(0,0,0,.45),transparent 40%)}}
.grain{{position:fixed;inset:0;pointer-events:none;opacity:.45;mix-blend-mode:soft-light;background:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='220' height='220'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='1.15' numOctaves='2' stitchTiles='stitch'/%3E%3CfeColorMatrix values='1.6 0 0 0 -.3 0 1.6 0 0 -.3 0 0 1.6 0 -.3 0 0 0 0 1'/%3E%3C/filter%3E%3Crect width='220' height='220' filter='url(%23n)'/%3E%3C/svg%3E") 0 0/220px}}
.orbit{{position:fixed;inset:0;pointer-events:none}}
.box{{position:relative;max-width:540px;padding:32px;animation:in .5s cubic-bezier(.16,1,.3,1) both}}@keyframes in{{from{{opacity:0;transform:translateY(10px)}}}}
svg.mark{{display:block;margin-bottom:22px}}
h1{{font-family:"Instrument Serif",Georgia,serif;font-weight:400;font-size:48px;letter-spacing:-.02em;line-height:1.05;margin:0 0 12px}}
p{{font-size:15px;line-height:1.6;color:rgb(var(--fg)/.65);margin:0 0 26px}}b{{color:rgb(var(--fg));font-weight:600}}
.row{{display:flex;flex-wrap:wrap;gap:10px}}
a.btn{{display:inline-flex;align-items:center;gap:10px;background:rgb(var(--fg));color:var(--bg);text-decoration:none;font-weight:500;font-size:14px;padding:6px 18px 6px 6px;border-radius:999px;transition:filter .15s,transform .15s}}
a.btn i{{width:30px;height:30px;border-radius:50%;background:var(--bg);display:grid;place-items:center;font-style:normal;color:rgb(var(--fg))}}
a.btn:hover{{filter:brightness(1.08)}}a.btn:active,a.ghost:active{{transform:scale(.97)}}
a.ghost{{display:inline-flex;align-items:center;gap:8px;color:rgb(var(--fg)/.85);text-decoration:none;font-size:14px;padding:0 16px;height:42px;border-radius:999px;box-shadow:inset 0 0 0 1px rgb(var(--fg)/.16);transition:background .15s,transform .15s}}
a.ghost:hover{{background:rgb(var(--fg)/.06)}}
small{{display:block;margin-top:30px;font-size:12px;color:rgb(var(--fg)/.35);word-break:break-all}}
</style></head><body><div class="stars"></div><div class="planet"></div><div class="vig"></div><div class="grain"></div>
<svg class="orbit" viewBox="0 0 940 640" preserveAspectRatio="xMidYMid slice" fill="none"><defs><linearGradient id="o1" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#3fc6d6" stop-opacity="0"/><stop offset=".35" stop-color="#3fc6d6" stop-opacity=".55"/><stop offset="1" stop-color="#3fc6d6" stop-opacity="0"/></linearGradient><linearGradient id="o2" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ff5a4e" stop-opacity=".6"/><stop offset=".55" stop-color="#ff5a4e" stop-opacity="0"/></linearGradient><linearGradient id="o3" x1="1" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#e8c86a" stop-opacity="0"/><stop offset=".45" stop-color="#d9d36a" stop-opacity=".55"/><stop offset="1" stop-color="#e8c86a" stop-opacity="0"/></linearGradient></defs><ellipse cx="470" cy="250" rx="660" ry="92" stroke="url(#o1)" stroke-width="1.1" transform="rotate(-6 470 250)"/><ellipse cx="300" cy="470" rx="260" ry="118" stroke="url(#o2)" stroke-width="1.1" transform="rotate(8 300 470)"/><ellipse cx="720" cy="430" rx="320" ry="130" stroke="url(#o3)" stroke-width="1.1" transform="rotate(-24 720 430)"/></svg>
<div class="box">
<svg class="mark" width="56" height="56" viewBox="0 0 64 64"><defs><linearGradient id="t" x1="0" y1="1" x2="1" y2="0"><stop offset="0" stop-color="#7fa8f0" stop-opacity=".1"/><stop offset=".6" stop-color="#a5c8ff" stop-opacity=".8"/><stop offset="1" stop-color="#eef4ff"/></linearGradient><radialGradient id="g" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#cfe0ff" stop-opacity=".8"/><stop offset="1" stop-color="#a5c8ff" stop-opacity="0"/></radialGradient></defs><path d="M4 60 L38.5 17 L45.5 23.5 Z" fill="url(#t)"/><path d="M15 62 L44 26 L46.5 28.2 Z" fill="url(#t)" opacity=".75"/><path d="M2 49 L35.8 17.6 L38 19.8 Z" fill="url(#t)" opacity=".75"/><circle cx="42" cy="20" r="14" fill="url(#g)"/><path d="M42 5 C43.3 16.2 45.8 18.7 57 20 C45.8 21.3 43.3 23.8 42 35 C40.7 23.8 38.2 21.3 27 20 C38.2 18.7 40.7 16.2 42 5 Z" fill="#fff"/></svg>
<h1 data-t>{title}</h1><p data-t>{text}</p><div class="row"><a class="btn" href="{href}"><i>&#8635;</i><span data-t>{button}</span></a><a class="ghost" href="{ask}"><svg width="16" height="16" viewBox="0 0 32 32"><circle cx="16" cy="16" r="11.5" fill="#34c3d6"/><path d="M16 8.6c.5 3.9 1.7 5.6 5.6 6.2-3.9.6-5.1 2.3-5.6 6.2-.5-3.9-1.7-5.6-5.6-6.2 3.9-.6 5.1-2.3 5.6-6.2Z" fill="#fff"/></svg><span data-t>Search with 4how</span></a></div><small>{shown}</small></div>
<script>(function(){{if(!/^de/i.test(navigator.language||''))return;var D={{"Can't find this site":"Seite nicht gefunden","You're offline":"Du bist offline","This site took too long":"Die Seite hat zu lange gebraucht","Can't connect":"Keine Verbindung","The connection broke off":"Die Verbindung ist abgebrochen","This connection isn't safe":"Diese Verbindung ist nicht sicher","Too many redirects":"Zu viele Weiterleitungen","This page didn't load":"Die Seite hat nicht geladen","This page froze":"Die Seite hängt","This page crashed":"Die Seite ist abgestürzt","Try again":"Nochmal versuchen","Reload":"Neu laden","Search with 4how":"Mit 4how suchen","No server answers for ":"Kein Server antwortet für ",". Check the address for typos.":". Prüf die Adresse auf Tippfehler.","Your computer isn't connected to the internet. Check your Wi-Fi or cable.":"Dein Computer ist nicht mit dem Internet verbunden. Prüf dein WLAN oder Kabel."," didn't answer in time.":" hat nicht rechtzeitig geantwortet."," refused the connection.":" hat die Verbindung abgelehnt.","The connection to ":"Die Verbindung zu "," was interrupted.":" wurde unterbrochen."," sent a broken or wrong security certificate. Someone could be reading along, so eywa stopped here.":" hat ein kaputtes oder falsches Sicherheitszertifikat geschickt. Jemand könnte mitlesen, deshalb hat Eywa hier gestoppt."," keeps sending Eywa somewhere else. Clearing its cookies may help.":" schickt Eywa immer woandershin. Die Cookies der Seite zu löschen kann helfen.","Something went wrong while opening ":"Beim Öffnen von ","Something inside ":"Etwas in "," went wrong and the page closed. Your other tabs are fine.":" ist schiefgelaufen und die Seite wurde geschlossen. Deine anderen Tabs sind okay."," stopped answering. Reloading it usually helps.":" antwortet nicht mehr. Neu laden hilft meistens."}};document.documentElement.lang='de';document.querySelectorAll('[data-t]').forEach(function(el){{el.childNodes.forEach(function(n){{if(n.nodeType===3){{var t=n.nodeValue;if(D[t]!=null)n.nodeValue=D[t];else if(D[t.trim()]!=null)n.nodeValue=D[t.trim()]}}}})}});var p=document.querySelector('p[data-t]');if(p&&/^Beim Öffnen von /.test(p.firstChild&&p.firstChild.nodeValue||'')&&p.lastChild&&p.lastChild.nodeType===3)p.lastChild.nodeValue=' ist etwas schiefgelaufen.'}})();</script>
</body></html>"##,
        host = esc(host),
        button = button,
        title = title,
        text = text,
        href = esc(url),
        ask = esc(&ask),
        shown = esc(url),
    )
}
