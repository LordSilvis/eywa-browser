//! windows only: the parts tauri doesn't cover, straight on WebView2.
//!   - shields: every request of a tab goes through adblock-rust before it leaves (WebResourceRequested)
//!   - shortcuts: ctrl+t, ctrl+w … also work while a website has the keyboard (AcceleratorKeyPressed)
//!   - video fullscreen, favicon, back/forward state, "this tab plays sound", mute
//!   - extensions: add / list / switch on+off / remove on the shared profile
//! other systems get no-op stubs (the browser runs there, just without network blocking).
#[allow(unused_imports)]
use crate::browser::{tab_id, Browser};
use std::sync::Arc;
use tauri::{AppHandle, Webview};

#[derive(serde::Serialize, Clone, Debug)]
pub struct ExtInfo {
    pub id: String,
    pub name: String,
    pub enabled: bool,
}

#[cfg(not(windows))]
pub fn hook_tab(_app: &AppHandle, _wv: &Webview, _b: Arc<Browser>) {}
/// put a webview above its siblings (the popup layer must cover the tab)
#[cfg(not(windows))]
pub fn bring_to_front(_wv: &Webview) {}
#[cfg(not(windows))]
pub fn set_muted(_wv: &Webview, _muted: bool) {}
#[cfg(not(windows))]
pub fn go_back(wv: &Webview) {
    let _ = wv.eval("history.back()");
}
#[cfg(not(windows))]
pub fn go_forward(wv: &Webview) {
    let _ = wv.eval("history.forward()");
}
#[cfg(not(windows))]
pub fn ext_add(_wv: &Webview, _path: std::path::PathBuf, done: impl FnOnce(Result<String, String>) + Send + 'static) {
    done(Err("extensions need windows".into()));
}
#[cfg(not(windows))]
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
    use windows::{
        core::{Interface, BOOL, HSTRING, PWSTR},
        Win32::UI::Input::KeyboardAndMouse::GetKeyState,
    };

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
            (true, true, false, 0x54) => "reopen-tab",
            (true, false, false, 0x57) | (true, false, false, 0x73) => "close-tab",
            (true, false, false, 0x4C) | (false, false, true, 0x44) => "focus-address",
            (true, false, false, 0x52) | (false, false, false, 0x74) => "reload",
            (true, true, false, 0x52) | (true, false, false, 0x74) => "hard-reload",
            (true, false, false, 0x44) => "bookmark",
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

    pub fn hook_tab(app: &AppHandle, wv: &Webview, b: Arc<Browser>) {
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
                        let on = {
                            let s = b.store.settings.lock();
                            s.shields && !shields::site_of(&page).map(|h| s.shields_off.contains(&h)).unwrap_or(false)
                        };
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
                                t.favicon = if uri.is_empty() { None } else { Some(uri) };
                            }
                        }
                        b.changed(&app);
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
            let _ = label(id);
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
                if let Some(d) = d2.lock().unwrap().take() {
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
                    if let Some(d) = d3.lock().unwrap().take() {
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
            if let Some(d) = done.lock().unwrap().take() {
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
                if let Some(d) = done.lock().unwrap().take() {
                    d(Err("this WebView2 version can't load extensions, update Microsoft Edge".into()));
                }
                return;
            };
            let done2 = std::sync::Arc::new(done);
            let d3 = done2.clone();
            let r = p.AddBrowserExtension(
                &HSTRING::from(path.as_path()),
                &ProfileAddBrowserExtensionCompletedHandler::create(Box::new(move |hr, ext| {
                    if let Some(d) = d3.lock().unwrap().take() {
                        match (hr.is_ok(), ext) {
                            (true, Some(e)) => d(Ok(info(&e).id)),
                            _ => d(Err(format!("couldn't load it ({:?})", hr))),
                        }
                    }
                    Ok(())
                })),
            );
            if let Err(e) = r {
                if let Some(d) = done2.lock().unwrap().take() {
                    d(Err(e.message().to_string()));
                }
            }
        });
    }

    pub fn ext_list(wv: &Webview, done: impl FnOnce(Vec<ExtInfo>) + Send + 'static) {
        let done = std::sync::Mutex::new(Some(done));
        let _ = wv.with_webview(move |pv| unsafe {
            let Some(p) = profile(&pv) else {
                if let Some(d) = done.lock().unwrap().take() {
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
                if let Some(d) = d2.lock().unwrap().take() {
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
                if let Some(d) = done.lock().unwrap().take() {
                    d(ok);
                }
            };
            let Some(p) = profile(&pv) else { return finish(false) };
            let done2 = done.clone();
            let _ = p.GetBrowserExtensions(&ProfileGetBrowserExtensionsCompletedHandler::create(Box::new(move |_, list| {
                let fin = |ok: bool| {
                    if let Some(d) = done2.lock().unwrap().take() {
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
