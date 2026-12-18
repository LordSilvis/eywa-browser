//! eywa-native: eywa's rust code inside eywa chromium (a node addon, built with napi-rs).
//!
//! shields: brave's ad block engine (adblock-rust), the same crate, lists and features as eywa (src-tauri/src/shields.rs),
//! so the tauri browser and the chromium beta block the same things. electron calls `check` for every request
//! (webRequest), builds the engine off the main thread and keeps it as a cache file between starts.
use adblock::{lists::FilterSet, request::Request, resources::Resource, Engine};
use napi::bindgen_prelude::*;
use napi_derive::napi;
use parking_lot::RwLock;
use std::{collections::HashSet, sync::Arc};

// LISTS, COOKIE_LISTS, AGGRESSIVE_LISTS, SOCIAL_LISTS, ANNOYANCE_LISTS, RESOURCES, EYWA_RULES: eywa's own file
include!("../../../src-tauri/src/shield_lists.rs");

static ENGINE: RwLock<Option<Arc<Engine>>> = RwLock::new(None);

fn engine() -> Option<Arc<Engine>> {
    // never wait: this runs for every request. while the engine is being swapped, let it through
    ENGINE.try_read().and_then(|g| g.clone())
}

fn with_resources(e: &mut Engine, resources: Option<String>) {
    if let Some(text) = resources {
        if let Ok(list) = serde_json::from_str::<Vec<Resource>>(&text) {
            e.use_resources(list);
        }
    }
}

/// build the engine from filter list texts (off the main thread); it's live right away. resolves to the engine
/// as bytes, for the cache file
pub struct Build {
    lists: Vec<String>,
    resources: Option<String>,
}
impl Task for Build {
    type Output = Vec<u8>;
    type JsValue = Buffer;
    fn compute(&mut self) -> Result<Self::Output> {
        let mut set = FilterSet::new(false);
        for text in self.lists.drain(..) {
            set.add_filter_list(text, Default::default());
        }
        let mut e = Engine::new_with_filter_set(set);
        with_resources(&mut e, self.resources.take());
        let bytes = e.serialize();
        *ENGINE.write() = Some(Arc::new(e));
        Ok(bytes)
    }
    fn resolve(&mut self, _env: Env, out: Self::Output) -> Result<Self::JsValue> {
        Ok(out.into())
    }
}
#[napi(ts_return_type = "Promise<Buffer>")]
pub fn build_engine(lists: Vec<String>, resources: Option<String>) -> AsyncTask<Build> {
    AsyncTask::new(Build { lists, resources })
}

/// read the engine back from its cache file's bytes (off the main thread). false: the cache is from another version
pub struct Load {
    bytes: Vec<u8>,
    resources: Option<String>,
}
impl Task for Load {
    type Output = bool;
    type JsValue = bool;
    fn compute(&mut self) -> Result<bool> {
        let mut e = Engine::default();
        if e.deserialize(&self.bytes).is_err() {
            return Ok(false);
        }
        with_resources(&mut e, self.resources.take());
        *ENGINE.write() = Some(Arc::new(e));
        Ok(true)
    }
    fn resolve(&mut self, _env: Env, out: bool) -> Result<bool> {
        Ok(out)
    }
}
#[napi(ts_return_type = "Promise<boolean>")]
pub fn load_engine(bytes: Buffer, resources: Option<String>) -> AsyncTask<Load> {
    AsyncTask::new(Load { bytes: bytes.to_vec(), resources })
}

#[napi]
pub fn ready() -> bool {
    engine().is_some()
}

/// a request: null = let it through, "" = block it, anything else = answer with this (a neutered script / image)
#[napi]
pub fn check(url: String, page: String, kind: String) -> Option<String> {
    if !url.starts_with("http") {
        return None;
    }
    let e = engine()?;
    let req = Request::new(&url, if page.starts_with("http") { &page } else { &url }, &kind, "GET").ok()?;
    let r = e.check_network_request(&req);
    if !r.should_block() {
        return None;
    }
    Some(r.redirect.unwrap_or_default())
}

#[napi(object)]
pub struct Cosmetic {
    pub hide: Vec<String>,
    pub script: String,
    pub exceptions: Vec<String>,
    pub generichide: bool,
}

/// what to hide on a page and the scriptlets to run there (before the page's own scripts)
#[napi]
pub fn cosmetic(url: String) -> Option<Cosmetic> {
    let e = engine()?;
    let r = e.url_cosmetic_resources(&url);
    Some(Cosmetic { hide: r.hide_selectors.into_iter().collect(), script: r.injected_script, exceptions: r.exceptions.into_iter().collect(), generichide: r.generichide })
}

/// generic rules ("##.ad-banner") only for the class / id names really on the page
#[napi]
pub fn hidden_selectors(classes: Vec<String>, ids: Vec<String>, exceptions: Vec<String>) -> Vec<String> {
    let Some(e) = engine() else { return Vec::new() };
    let ex: HashSet<String> = exceptions.into_iter().collect();
    e.hidden_class_id_selectors(classes, ids, &ex)
}

#[napi(object)]
pub struct FilterList {
    pub name: String,
    pub url: String,
}

/// the lists to download for these settings (the same as eywa's), plus eywa's own rules and brave's scriptlets
#[napi]
pub fn filter_lists(cookies: bool, aggressive: bool, social: bool, annoyances: bool) -> Vec<FilterList> {
    let pick = |on: bool, l: &'static [(&'static str, &'static str)]| if on { l } else { &[][..] };
    LISTS
        .iter()
        .chain(pick(cookies, COOKIE_LISTS))
        .chain(pick(aggressive, AGGRESSIVE_LISTS))
        .chain(pick(social, SOCIAL_LISTS))
        .chain(pick(annoyances, ANNOYANCE_LISTS))
        .map(|(n, u)| FilterList { name: n.to_string(), url: u.to_string() })
        .collect()
}
#[napi]
pub fn eywa_rules() -> String {
    EYWA_RULES.to_string()
}
#[napi]
pub fn resources_url() -> String {
    RESOURCES.to_string()
}

#[napi]
pub fn version() -> String {
    env!("CARGO_PKG_VERSION").to_string()
}

/// windows' DPAPI: opens data that eywa locked to this windows account (eywa's password key), so eywa chromium can
/// take over eywa's saved passwords. only works for the same windows user that locked it
#[cfg(windows)]
#[napi]
pub fn dpapi_unprotect(data: Buffer) -> Result<Buffer> {
    use windows_sys::Win32::Foundation::LocalFree;
    use windows_sys::Win32::Security::Cryptography::{CryptUnprotectData, CRYPT_INTEGER_BLOB};
    let input = CRYPT_INTEGER_BLOB { cbData: data.len() as u32, pbData: data.as_ptr() as *mut u8 };
    let mut out = CRYPT_INTEGER_BLOB { cbData: 0, pbData: std::ptr::null_mut() };
    // SAFETY: input points at the buffer for the whole call; out is filled by windows and freed with LocalFree
    let ok = unsafe { CryptUnprotectData(&input, std::ptr::null_mut(), std::ptr::null(), std::ptr::null(), std::ptr::null(), 0, &mut out) };
    if ok == 0 || out.pbData.is_null() {
        return Err(Error::from_reason("windows couldn't open it (another windows account?)"));
    }
    let v = unsafe { std::slice::from_raw_parts(out.pbData, out.cbData as usize).to_vec() };
    unsafe { LocalFree(out.pbData as _) };
    Ok(v.into())
}
