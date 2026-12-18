//! linux: what win.rs does on WebView2, here on WebKitGTK (the engine tauri uses on linux).
//!   - eywa's own right-click menu, alert / confirm / prompt and permission questions instead of the engine's
//!   - "this tab plays sound", mute, video fullscreen, back / forward, clearing cookies + cache
//!   - eywa's page when a page crashes or can't be reached
//!   - shields: real network blocking (the filter lists turned into webkit content rules, see shields.rs)
//!   - eywa's own layers (menus, popups) stay above the page windows
//!
//! all of it runs on the window's thread (gtk), like on windows.
use crate::browser::{label, Browser};
use crate::shields;
use std::{cell::RefCell, collections::HashMap, sync::Arc};
use tauri::{AppHandle, Emitter, EventTarget, Manager, Webview};
use webkit2gtk::glib::prelude::*;
use webkit2gtk::glib::translate::ToGlibPtr;
use webkit2gtk::*;

enum Pending {
    Dialog(ScriptDialog),
    Permission(PermissionRequest),
}

thread_local! {
    static PENDING: RefCell<HashMap<u64, Pending>> = RefCell::new(HashMap::new());
    static NEXT: RefCell<u64> = const { RefCell::new(0) };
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

/// run something on the native webkit view (on the window's thread)
fn with(wv: &Webview, f: impl FnOnce(WebView) + Send + 'static) {
    let _ = wv.with_webview(move |p| f(p.inner()));
}

fn permission_name(r: &PermissionRequest) -> &'static str {
    if let Some(m) = r.downcast_ref::<UserMediaPermissionRequest>() {
        return if m.is_for_video_device() { "camera" } else { "microphone" };
    }
    if r.is::<GeolocationPermissionRequest>() {
        return "location";
    }
    if r.is::<NotificationPermissionRequest>() {
        return "notifications";
    }
    // fine without asking (chrome doesn't ask either): drm video (netflix, spotify), the mouse lock games use, which
    // devices exist (no access to them), a site's storage inside another site
    if r.is::<MediaKeySystemPermissionRequest>() || r.is::<PointerLockPermissionRequest>() || r.is::<DeviceInfoPermissionRequest>() || r.is::<WebsiteDataAccessPermissionRequest>() {
        return "fine";
    }
    "other"
}

pub fn hook_tab(app: &AppHandle, wv: &Webview, b: Arc<Browser>) {
    let Some(id) = crate::browser::tab_id(wv.label()) else { return };
    let app = app.clone();
    with(wv, move |w| {
        // ── our right-click menu ──
        {
            let app = app.clone();
            let b = b.clone();
            w.connect_context_menu(move |view, _menu, ev, hit| {
                let (x, y) = ev.coords().unwrap_or((0.0, 0.0));
                let r = b.inner.lock().tab_rects.get(&id).copied().unwrap_or_default();
                let link = hit.link_uri().map(|s| s.to_string()).unwrap_or_default();
                let img = hit.image_uri().map(|s| s.to_string()).unwrap_or_default();
                let media = hit.media_uri().map(|s| s.to_string()).unwrap_or_default();
                let editable = hit.context_is_editable();
                let kind = if !img.is_empty() {
                    "image"
                } else if !media.is_empty() {
                    "video"
                } else if hit.context_is_selection() {
                    "text"
                } else {
                    "page"
                };
                let page = view.uri().map(|s| s.to_string()).unwrap_or_default();
                let src = if img.is_empty() { media } else { img };
                let msg = serde_json::json!({ "tab": id, "x": r.x + x, "y": r.y + y, "kind": kind, "link": link, "src": src, "selection": "", "editable": editable, "page": page });
                // the selected text (and a picture under a see-through layer) comes from the page
                let app = app.clone();
                view.evaluate_javascript(
                    "JSON.stringify([String(getSelection()).slice(0,500), window.__eywaCtxImg||''])",
                    None,
                    None,
                    None::<&gio::Cancellable>,
                    move |res| {
                        let mut msg = msg;
                        if let Ok(v) = res {
                            use javascriptcore::ValueExt;
                            let got: (String, String) = serde_json::from_str(&v.to_str()).unwrap_or_default();
                            msg["selection"] = got.0.into();
                            if msg["kind"] == "page" && !got.1.is_empty() && got.1.len() < 4_000_000 && (got.1.starts_with("http") || got.1.starts_with("data:image/")) {
                                msg["src"] = got.1.into();
                                msg["kind"] = "image".into();
                            }
                        }
                        let _ = app.emit_to(EventTarget::webview("ui"), "page-menu", msg);
                    },
                );
                true
            });
        }

        // ── our alert / confirm / prompt ──
        {
            let app = app.clone();
            w.connect_script_dialog(move |view, d| {
                let kind = match d.dialog_type() {
                    ScriptDialogType::Confirm => "confirm",
                    ScriptDialogType::Prompt => "prompt",
                    ScriptDialogType::BeforeUnloadConfirm => "leave",
                    _ => "alert",
                };
                let message = d.message().map(|s| s.to_string()).unwrap_or_default();
                let value = if kind == "prompt" { d.prompt_get_default_text().map(|s| s.to_string()).unwrap_or_default() } else { String::new() };
                let site = shields::site_of(&view.uri().map(|s| s.to_string()).unwrap_or_default()).unwrap_or_default();
                // kept (a reference) until it's answered: webkit waits for close()
                let key = remember(Pending::Dialog(d.clone()));
                let _ = app.emit_to(EventTarget::webview("ui"), "page-dialog", serde_json::json!({ "id": key, "tab": id, "kind": kind, "message": message.chars().take(2000).collect::<String>(), "value": value, "site": site }));
                true
            });
        }

        // ── our permission question (camera, location …), remembered per site when asked to ──
        {
            let app = app.clone();
            let b = b.clone();
            w.connect_permission_request(move |view, r| {
                let name = permission_name(r);
                if name == "fine" {
                    r.allow();
                    return true;
                }
                if name == "other" {
                    r.deny();
                    return true;
                }
                let site = shields::site_of(&view.uri().map(|s| s.to_string()).unwrap_or_default()).unwrap_or_default();
                if let Some(allow) = b.store.settings.lock().permissions.get(&format!("{site}|{name}")).copied() {
                    if allow {
                        r.allow()
                    } else {
                        r.deny()
                    }
                    return true;
                }
                let key = remember(Pending::Permission(r.clone()));
                let _ = app.emit_to(EventTarget::webview("ui"), "page-permission", serde_json::json!({ "id": key, "tab": id, "kind": name, "site": site }));
                true
            });
        }

        // ── the speaker icon on tabs that play sound ──
        {
            let app = app.clone();
            let b = b.clone();
            w.connect_is_playing_audio_notify(move |view| {
                let playing = view.is_playing_audio();
                {
                    let mut g = b.inner.lock();
                    if let Some(t) = g.tabs.iter_mut().find(|t| t.id == id) {
                        t.audible = playing;
                    }
                }
                if playing {
                    crate::HEARD.lock().insert(id);
                }
                b.changed(&app);
            });
        }

        // ── video fullscreen: the tab covers the whole window ──
        for full in [true, false] {
            let app = app.clone();
            let b = b.clone();
            let go = move || {
                b.inner.lock().fullscreen = full;
                if let Some(win) = app.get_window("main") {
                    let _ = win.set_fullscreen(full);
                }
                let (b2, app2) = (b.clone(), app.clone());
                std::thread::spawn(move || {
                    std::thread::sleep(std::time::Duration::from_millis(60));
                    b2.apply_layout(&app2);
                    b2.changed(&app2);
                });
                false
            };
            if full {
                w.connect_enter_fullscreen(move |_| go());
            } else {
                w.connect_leave_fullscreen(move |_| go());
            }
        }

        // ── a page that crashed: eywa's page instead of an empty tab ──
        w.connect_web_process_terminated(|view, reason| {
            let url = view.uri().map(|s| s.to_string()).unwrap_or_default();
            if url.starts_with("http") && reason != WebProcessTerminationReason::TerminatedByApi {
                view.load_alternate_html(&crate::win::crash_html(&url, false), &url, None);
            }
        });

        // ── "this site can't be reached": eywa's page instead of webkit's ──
        w.connect_load_failed(|view, _ev, url, err| {
            // stopped / replaced by another page / turned into a download: no error page
            if err.matches(NetworkError::Cancelled) || err.domain() != NetworkError::domain() || !url.starts_with("http") {
                return false;
            }
            let host = url::Url::parse(url).ok().and_then(|u| u.host_str().map(|h| h.to_string())).unwrap_or_else(|| url.to_string());
            let text = format!("<b>{}</b> didn't answer. Check the address or your connection.", crate::win::esc(&host));
            view.load_alternate_html(&crate::win::page_html(url, &host, "Can't reach this site", &text, "Try again"), url, None);
            true
        });

        shields_apply_one(&app, &b, &w);
    });
}

/// eywa's own pages (the bar, menus, the side panel): no engine menu, the microphone only for trusted pages (4how)
pub fn hook_own(wv: &Webview, trusted: &'static [&'static str]) {
    with(wv, move |w| {
        w.connect_context_menu(|_, _, _, hit| !hit.context_is_editable());
        w.connect_permission_request(move |view, r| {
            let url = view.uri().map(|s| s.to_string()).unwrap_or_default();
            let ours = url.starts_with("tauri://") || url.starts_with("http://localhost") || url.starts_with("http://tauri.localhost");
            let host = url::Url::parse(&url).ok().and_then(|u| u.host_str().map(|h| h.to_string())).unwrap_or_default();
            let ok = ours || trusted.iter().any(|t| host == *t || host.ends_with(&format!(".{t}")));
            if ok && r.is::<UserMediaPermissionRequest>() {
                r.allow();
            } else {
                r.deny();
            }
            true
        });
    });
}

pub fn answer(id: u64, ok: bool, text: Option<String>) {
    let Some(p) = PENDING.with(|m| m.borrow_mut().remove(&id)) else { return };
    match p {
        Pending::Dialog(d) => {
            match d.dialog_type() {
                ScriptDialogType::Confirm | ScriptDialogType::BeforeUnloadConfirm => d.confirm_set_confirmed(ok),
                ScriptDialogType::Prompt if ok => d.prompt_set_text(&text.unwrap_or_default()),
                _ => {}
            }
            d.close();
        }
        Pending::Permission(r) => {
            if ok {
                r.allow()
            } else {
                r.deny()
            }
        }
    }
}

/// put a layer above the page windows (each webkit view draws into a window of its own)
pub fn bring_to_front(wv: &Webview) {
    with(wv, |w| {
        use gtk::prelude::WidgetExt;
        if let Some(win) = w.window() {
            win.raise();
        }
    });
}

pub fn set_muted(wv: &Webview, muted: bool) {
    with(wv, move |w| w.set_is_muted(muted));
}

pub fn go_back(wv: &Webview) {
    with(wv, |w| w.go_back());
}

pub fn go_forward(wv: &Webview) {
    with(wv, |w| w.go_forward());
}

pub fn clear_data(wv: &Webview, cookies: bool, cache: bool, done: impl FnOnce(bool) + Send + 'static) {
    with(wv, move |w| {
        let Some(m) = w.website_data_manager() else { return done(false) };
        let mut types = WebsiteDataTypes::empty();
        if cookies {
            types |= WebsiteDataTypes::COOKIES | WebsiteDataTypes::LOCAL_STORAGE | WebsiteDataTypes::INDEXEDDB_DATABASES | WebsiteDataTypes::SESSION_STORAGE;
        }
        if cache {
            types |= WebsiteDataTypes::DISK_CACHE | WebsiteDataTypes::MEMORY_CACHE | WebsiteDataTypes::OFFLINE_APPLICATION_CACHE;
        }
        m.clear(types, glib::TimeSpan::from_seconds(0), None::<&gio::Cancellable>, move |r| done(r.is_ok()));
    });
}

// ── shields: the content rules, compiled once by webkit and kept in its store ──

struct Compiled {
    key: String,
    filter: *mut ffi::WebKitUserContentFilter,
}

thread_local! {
    static FILTER: RefCell<Option<Compiled>> = const { RefCell::new(None) };
    static BUSY: RefCell<Option<String>> = const { RefCell::new(None) };
}

/// which rules a tab should get now: None = shields off. the key changes with the lists and the sites shields are off on
fn wanted(b: &Browser) -> Option<(String, Vec<String>)> {
    let s = b.store.settings.lock();
    if !s.shields {
        return None;
    }
    let file = shields::webkit_rules_file(&b.store.dir);
    let meta = std::fs::metadata(&file).ok()?;
    let mut off: Vec<String> = s.shields_off.iter().cloned().collect();
    off.sort();
    let stamp = meta.modified().ok().and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok()).map(|d| d.as_secs()).unwrap_or(0);
    use sha2::Digest;
    let h = sha2::Sha256::digest(format!("{stamp}|{}|{}", meta.len(), off.join(",")).as_bytes());
    let key: String = h.iter().take(8).map(|x| format!("{x:02x}")).collect();
    Some((format!("eywa-{key}"), off))
}

fn manager(w: &WebView) -> Option<UserContentManager> {
    w.user_content_manager()
}

fn shields_apply_one(app: &AppHandle, b: &Arc<Browser>, w: &WebView) {
    let Some(m) = manager(w) else { return };
    m.remove_all_filters();
    let Some((key, off)) = wanted(b) else { return };
    let ready = FILTER.with(|f| f.borrow().as_ref().filter(|c| c.key == key).map(|c| c.filter));
    match ready {
        Some(filter) => unsafe { ffi::webkit_user_content_manager_add_filter(m.as_ptr(), filter) },
        None => compile(app, b, key, off),
    }
}

/// every open tab gets the current rules (after the lists were updated, shields switched, a site switched off)
pub fn shields_changed(app: &AppHandle) {
    let app2 = app.clone();
    let _ = app.run_on_main_thread(move || {
        let b = app2.state::<Arc<Browser>>().inner().clone();
        let ids: Vec<u32> = b.inner.lock().tabs.iter().map(|t| t.id).collect();
        for id in ids {
            if let Some(wv) = app2.get_webview(&label(id)) {
                let (app3, b3) = (app2.clone(), b.clone());
                with(&wv, move |w| shields_apply_one(&app3, &b3, &w));
            }
        }
    });
}

fn store(b: &Browser) -> *mut ffi::WebKitUserContentFilterStore {
    thread_local! {
        static STORE: RefCell<usize> = const { RefCell::new(0) };
    }
    STORE.with(|s| {
        let mut s = s.borrow_mut();
        if *s == 0 {
            let dir = b.store.dir.join("shields").join("webkit");
            let _ = std::fs::create_dir_all(&dir);
            let path = dir.to_string_lossy().to_string();
            let stash: webkit2gtk::glib::translate::Stash<'_, *const std::os::raw::c_char, str> = path.as_str().to_glib_none();
            *s = unsafe { ffi::webkit_user_content_filter_store_new(stash.0) } as usize;
        }
        *s as *mut ffi::WebKitUserContentFilterStore
    })
}

type Done = Box<dyn FnOnce(*mut ffi::WebKitUserContentFilter)>;

unsafe extern "C" fn loaded(src: *mut glib::gobject_ffi::GObject, res: *mut gio::ffi::GAsyncResult, data: glib::ffi::gpointer) {
    let cb: Box<Done> = unsafe { Box::from_raw(data as *mut Done) };
    let mut err = std::ptr::null_mut();
    let f = unsafe { ffi::webkit_user_content_filter_store_load_finish(src as *mut _, res, &mut err) };
    if !err.is_null() {
        unsafe { glib::ffi::g_error_free(err) };
    }
    cb(f);
}

unsafe extern "C" fn saved(src: *mut glib::gobject_ffi::GObject, res: *mut gio::ffi::GAsyncResult, data: glib::ffi::gpointer) {
    let cb: Box<Done> = unsafe { Box::from_raw(data as *mut Done) };
    let mut err = std::ptr::null_mut();
    let f = unsafe { ffi::webkit_user_content_filter_store_save_finish(src as *mut _, res, &mut err) };
    if !err.is_null() {
        unsafe { glib::ffi::g_error_free(err) };
    }
    cb(f);
}

/// first try the rules webkit compiled before (instant), else compile them (a few seconds, once per list update)
fn compile(app: &AppHandle, b: &Arc<Browser>, key: String, off: Vec<String>) {
    if BUSY.with(|x| x.borrow().as_deref() == Some(key.as_str())) {
        return;
    }
    BUSY.with(|x| *x.borrow_mut() = Some(key.clone()));
    let st = store(b) as usize;
    let finish = {
        let (app, key) = (app.clone(), key.clone());
        move |f: *mut ffi::WebKitUserContentFilter| {
            BUSY.with(|x| *x.borrow_mut() = None);
            if f.is_null() {
                return;
            }
            FILTER.with(|c| {
                if let Some(old) = c.borrow_mut().replace(Compiled { key, filter: f }) {
                    unsafe { ffi::webkit_user_content_filter_unref(old.filter) };
                }
            });
            shields_changed(&app);
        }
    };
    let (app2, b2) = (app.clone(), b.clone());
    let fallback: Done = Box::new(move |f| {
        if !f.is_null() {
            return finish(f);
        }
        // not in the store yet: build the rules on another thread (reading + the sites shields are off on), then
        // webkit compiles them
        let file = shields::webkit_rules_file(&b2.store.dir);
        let app3 = app2.clone();
        std::thread::spawn(move || {
            let Some(json) = shields::webkit_rules_with_off(&file, &off) else {
                let _ = app3.run_on_main_thread(|| BUSY.with(|x| *x.borrow_mut() = None));
                return;
            };
            let _ = app3.clone().run_on_main_thread(move || {
                let bytes = glib::Bytes::from_owned(json.into_bytes());
                // the key the rules are kept under in webkit's store (next start: loaded, not compiled again)
                let name = BUSY.with(|x| x.borrow().clone()).unwrap_or_default();
                let name: &str = &name;
                let keep = bytes.clone();
                let cb: Box<Done> = Box::new(Box::new(move |f| {
                    drop(keep);
                    finish(f)
                }));
                unsafe {
                    ffi::webkit_user_content_filter_store_save(st as *mut ffi::WebKitUserContentFilterStore, name.to_glib_none().0, ToGlibPtr::<*const glib::ffi::GBytes>::to_glib_none(&bytes).0 as *mut _, std::ptr::null_mut(), Some(saved), Box::into_raw(cb) as glib::ffi::gpointer);
                }
            });
        });
    });
    let cb: Box<Done> = Box::new(fallback);
    unsafe {
        ffi::webkit_user_content_filter_store_load(st as *mut ffi::WebKitUserContentFilterStore, key.to_glib_none().0, std::ptr::null_mut(), Some(loaded), Box::into_raw(cb) as glib::ffi::gpointer);
    }
}
