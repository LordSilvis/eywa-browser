//! sync between your pcs, with code words instead of an account (like brave's sync chain).
//!
//! the words stay on your pcs. from them come three things: an id for the chain, a password for eywa.lol
//! and a key. bookmarks and settings are encrypted with that key (xchacha20-poly1305) before they leave,
//! so eywa.lol only keeps a locked blob it can't open.
use crate::store::Store;
use base64::Engine as _;
use chacha20poly1305::{aead::Aead, KeyInit, XChaCha20Poly1305, XNonce};
use serde::{Deserialize, Serialize};
use serde_json::{json, Map, Value};
use sha2::{Digest, Sha256};
use std::{
    collections::{BTreeMap, HashSet},
    fs,
    time::{Duration, SystemTime, UNIX_EPOCH},
};

const API: &str = "https://eywa.lol/api/browser/sync";
const WORDS: &str = include_str!("../assets/sync-words.txt");
/// how many words a code has (16 × 11 bits = 176 bits, more than enough)
const LEN: usize = 16;

/// the settings that travel (not window sizes, the welcome flag, site permissions …)
pub const SYNCED_KEYS: &[&str] = &["search", "shields", "shields_off", "show_bookmarks_bar", "theme", "tabs", "show_stats", "show_home", "memory_saver", "site_theme", "block_cookie_banners", "compact", "workspaces", "panels", "show_sidebar", "animations", "strip_tracking", "ask_download", "custom", "profile"];

fn now() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_millis() as u64).unwrap_or(0)
}

fn words() -> Vec<&'static str> {
    WORDS.lines().map(str::trim).filter(|w| !w.is_empty()).collect()
}

/// a fresh code: 16 random words
pub fn new_code() -> String {
    let list = words();
    let mut raw = [0u8; LEN * 2];
    getrandom::getrandom(&mut raw).expect("random");
    (0..LEN).map(|i| list[(u16::from_le_bytes([raw[i * 2], raw[i * 2 + 1]]) as usize) % list.len()]).collect::<Vec<_>>().join(" ")
}

/// cleans up what someone typed or pasted. Err when a word isn't one of ours
pub fn normalize(code: &str) -> Result<String, String> {
    let list: HashSet<&str> = words().into_iter().collect();
    let parts: Vec<String> = code.split(|c: char| c.is_whitespace() || c == ',' || c == '-').filter(|w| !w.is_empty()).map(|w| w.to_lowercase()).collect();
    if parts.len() != LEN {
        return Err(format!("A sync code has {LEN} words, this one has {}.", parts.len()));
    }
    if let Some(bad) = parts.iter().find(|w| !list.contains(w.as_str())) {
        return Err(format!("“{bad}” isn't one of the code words. Check the spelling."));
    }
    Ok(parts.join(" "))
}

struct Keys {
    id: String,
    auth: String,
    key: [u8; 32],
}

fn derive(code: &str) -> Keys {
    let h = |tag: &str| -> [u8; 32] {
        let mut d = Sha256::new();
        d.update(tag.as_bytes());
        d.update([0u8]);
        d.update(code.as_bytes());
        d.finalize().into()
    };
    let hex = |b: [u8; 32]| b.iter().map(|x| format!("{x:02x}")).collect::<String>();
    Keys { id: hex(h("eywa-sync-id")), auth: hex(h("eywa-sync-auth")), key: h("eywa-sync-key") }
}

fn seal(k: &Keys, plain: &[u8]) -> Result<String, String> {
    let mut nonce = [0u8; 24];
    getrandom::getrandom(&mut nonce).map_err(|e| e.to_string())?;
    let ct = XChaCha20Poly1305::new((&k.key).into()).encrypt(XNonce::from_slice(&nonce), plain).map_err(|_| "couldn't lock the data".to_string())?;
    let mut out = nonce.to_vec();
    out.extend(ct);
    Ok(base64::engine::general_purpose::STANDARD.encode(out))
}

fn open(k: &Keys, data: &str) -> Result<Vec<u8>, String> {
    let raw = base64::engine::general_purpose::STANDARD.decode(data).map_err(|e| e.to_string())?;
    if raw.len() < 25 {
        return Err("the synced data is broken".into());
    }
    XChaCha20Poly1305::new((&k.key).into()).decrypt(XNonce::from_slice(&raw[..24]), &raw[24..]).map_err(|_| "this code doesn't open the synced data".to_string())
}

/// what this pc remembers about sync (sync.json next to settings.json)
#[derive(Clone, Default, Serialize, Deserialize)]
#[serde(default)]
pub struct State {
    pub code: Option<String>,
    /// when the synced settings last changed here (ms)
    pub settings_at: u64,
    /// bookmarks removed here (url → when), so other pcs drop them too. forgotten after 60 days
    pub removed: BTreeMap<String, u64>,
    pub rev: i64,
    pub last_sync: u64,
    pub last_error: Option<String>,
    /// this pc in the chain (its open tabs go to the others under this id)
    pub device: String,
    /// the other pcs' open tabs, from the last round ("tabs from other devices")
    pub others: BTreeMap<String, Value>,
}

pub fn load(store: &Store) -> State {
    fs::read(store.dir.join("sync.json")).ok().and_then(|b| serde_json::from_slice(&b).ok()).unwrap_or_default()
}
pub fn save(store: &Store, s: &State) {
    let _ = fs::write(store.dir.join("sync.json"), serde_json::to_vec_pretty(s).unwrap_or_default());
}

/// the synced part of the settings changed here
pub fn touch_settings(store: &Store) {
    let mut s = load(store);
    if s.code.is_some() {
        s.settings_at = now();
        save(store, &s);
    }
}
/// a bookmark was added here (again): it's not "removed" any more
pub fn added_bookmark(store: &Store, url: &str) {
    let mut s = load(store);
    if s.code.is_some() && s.removed.remove(url).is_some() {
        save(store, &s);
    }
}
/// many bookmarks came in at once (an import): one read and one write of the sync state, not one per bookmark
pub fn added_bookmarks(store: &Store, urls: &[String]) {
    let mut s = load(store);
    if s.code.is_none() {
        return;
    }
    let mut changed = false;
    for u in urls {
        changed |= s.removed.remove(u).is_some();
    }
    if changed {
        save(store, &s);
    }
}
/// a bookmark was taken away here
pub fn removed_bookmark(store: &Store, url: &str) {
    let mut s = load(store);
    if s.code.is_some() {
        s.removed.insert(url.to_string(), now());
        save(store, &s);
    }
}

#[derive(Serialize, Deserialize, Default)]
#[serde(default)]
struct Doc {
    v: u32,
    settings_at: u64,
    settings: Map<String, Value>,
    bookmarks: Vec<(String, String)>,
    removed: BTreeMap<String, u64>,
    /// every pc's open tabs: id → { name, app, at, tabs: [[url, title]] } (eywa chromium shows them too)
    devices: BTreeMap<String, Value>,
}

fn client() -> Result<reqwest::Client, String> {
    reqwest::Client::builder().timeout(Duration::from_secs(25)).user_agent(concat!("eywa-browser/", env!("CARGO_PKG_VERSION"))).build().map_err(|e| e.to_string())
}

async fn pull(c: &reqwest::Client, k: &Keys) -> Result<Option<(i64, Doc)>, String> {
    let r = c.get(format!("{API}/{}", k.id)).header("x-sync-auth", &k.auth).send().await.map_err(|e| format!("eywa.lol didn't answer ({e})"))?;
    match r.status().as_u16() {
        404 => Ok(None),
        403 => Err("This code belongs to another sync chain.".into()),
        200 => {
            let v: Value = r.json().await.map_err(|e| e.to_string())?;
            let plain = open(k, v["data"].as_str().unwrap_or(""))?;
            Ok(Some((v["rev"].as_i64().unwrap_or(0), serde_json::from_slice(&plain).map_err(|e| e.to_string())?)))
        }
        s => Err(format!("eywa.lol answered {s}")),
    }
}

/// one round: get what's there, mix it with what's here, put the result back. returns what changed here
pub async fn run(store: &Store) -> Result<(bool, bool), String> {
    let mut st = load(store);
    let Some(code) = st.code.clone() else { return Err("sync is off".into()) };
    let k = derive(&code);
    let c = client()?;
    let cutoff = now().saturating_sub(60 * 24 * 3600 * 1000);
    st.removed.retain(|_, t| *t > cutoff);
    if st.device.is_empty() {
        let mut b = [0u8; 8];
        getrandom::getrandom(&mut b).map_err(|e| e.to_string())?;
        st.device = b.iter().map(|x| format!("{x:02x}")).collect();
    }
    // this pc's open tabs (websites only), for the other pcs
    let my_tabs: Vec<Value> = store.load_session().tabs.into_iter().filter(|u| u.starts_with("http://") || u.starts_with("https://")).take(50).map(|u| json!([u, ""])).collect();
    let name = std::env::var("COMPUTERNAME").or_else(|_| std::env::var("HOSTNAME")).unwrap_or_else(|_| "PC".into());

    for _ in 0..3 {
        let remote = pull(&c, &k).await?;
        let (rev, theirs) = match remote {
            Some((r, d)) => (r, Some(d)),
            None => (0, None),
        };

        // removed bookmarks: everyone's list together (newest time wins)
        let mut removed = st.removed.clone();
        if let Some(t) = &theirs {
            for (u, at) in &t.removed {
                let e = removed.entry(u.clone()).or_insert(*at);
                *e = (*e).max(*at);
            }
        }
        removed.retain(|_, t| *t > cutoff);

        // bookmarks: both sides together, without the removed ones
        let mine: Vec<(String, String)> = store.bookmarks().into_iter().map(|b| (b.url, b.title)).collect();
        let mut seen: HashSet<String> = mine.iter().map(|(u, _)| u.clone()).collect();
        let mut add: Vec<(String, String)> = vec![];
        if let Some(t) = &theirs {
            for (u, title) in &t.bookmarks {
                if !seen.contains(u) && !removed.contains_key(u) {
                    seen.insert(u.clone());
                    add.push((u.clone(), title.clone()));
                }
            }
        }
        let gone: Vec<String> = mine.iter().filter(|(u, _)| removed.contains_key(u)).map(|(u, _)| u.clone()).collect();
        let marks_changed = !add.is_empty() || !gone.is_empty();
        if !add.is_empty() {
            store.add_bookmarks(&add);
        }
        for u in &gone {
            store.remove_bookmark_url(u);
        }

        // settings: the side that changed them last wins
        let mut settings_changed = false;
        let my_settings = serde_json::to_value(store.settings.lock().clone()).unwrap_or(json!({}));
        let mut settings_at = st.settings_at;
        let mut out = Map::new();
        for key in SYNCED_KEYS {
            if let Some(v) = my_settings.get(*key) {
                out.insert(key.to_string(), v.clone());
            }
        }
        if let Some(t) = &theirs {
            if t.settings_at > st.settings_at && !t.settings.is_empty() {
                let mut merged = my_settings.clone();
                for (key, v) in &t.settings {
                    if SYNCED_KEYS.contains(&key.as_str()) {
                        merged[key] = v.clone();
                        out.insert(key.clone(), v.clone());
                    }
                }
                if let Ok(s) = serde_json::from_value(merged) {
                    *store.settings.lock() = s;
                    store.save_settings();
                    settings_changed = true;
                }
                settings_at = t.settings_at;
            }
        }

        // every pc's tabs: theirs as they are (a month at most), this one's fresh
        let month = now().saturating_sub(30 * 24 * 3600 * 1000);
        let mut devices: BTreeMap<String, Value> = theirs.as_ref().map(|t| t.devices.clone()).unwrap_or_default();
        devices.retain(|_, d| d["at"].as_u64().unwrap_or(0) > month);
        devices.insert(st.device.clone(), json!({ "name": name.chars().take(60).collect::<String>(), "app": "Eywa", "at": now(), "tabs": my_tabs }));
        let doc = Doc { v: 1, settings_at, settings: out, bookmarks: store.bookmarks().into_iter().map(|b| (b.url, b.title)).collect(), removed: removed.clone(), devices: devices.clone() };
        let data = seal(&k, &serde_json::to_vec(&doc).map_err(|e| e.to_string())?)?;
        let r = c.put(format!("{API}/{}", k.id)).header("x-sync-auth", &k.auth).json(&json!({ "rev": rev, "data": data })).send().await.map_err(|e| format!("eywa.lol didn't answer ({e})"))?;
        match r.status().as_u16() {
            200 => {
                let v: Value = r.json().await.unwrap_or_default();
                st.rev = v["rev"].as_i64().unwrap_or(rev + 1);
                st.settings_at = settings_at;
                st.removed = removed;
                st.last_sync = now();
                st.last_error = None;
                devices.remove(&st.device);
                st.others = devices;
                save(store, &st);
                return Ok((marks_changed, settings_changed));
            }
            // another pc was faster: go again with its version
            409 => continue,
            403 => return Err("This code belongs to another sync chain.".into()),
            s => return Err(format!("eywa.lol answered {s}")),
        }
    }
    Err("the other pcs kept changing things, try again in a moment".into())
}

/// switch sync on with a code (new or typed in). the first round runs right after
pub fn start(store: &Store, code: &str) -> Result<String, String> {
    let code = normalize(code)?;
    let mut st = load(store);
    st.code = Some(code.clone());
    st.rev = 0;
    st.last_sync = 0;
    st.last_error = None;
    // a pc that joins takes the chain's settings, it doesn't push its own over them
    st.settings_at = 0;
    save(store, &st);
    Ok(code)
}

/// sync with an account: its key comes from eywa.lol instead of code words
pub fn start_account(store: &Store, secret: &str) {
    let code = format!("acct:{secret}");
    let mut st = load(store);
    if st.code.as_deref() == Some(code.as_str()) {
        return;
    }
    st.code = Some(code);
    st.rev = 0;
    st.last_sync = 0;
    st.last_error = None;
    st.settings_at = 0;
    save(store, &st);
}
/// this pc syncs through an account (not code words)
pub fn is_account(store: &Store) -> bool {
    load(store).code.is_some_and(|c| c.starts_with("acct:"))
}

/// sync off on this pc. with `wipe`, the chain's data on eywa.lol goes too (every pc on it stops)
pub async fn stop(store: &Store, wipe: bool) -> Result<(), String> {
    let st = load(store);
    if wipe {
        if let Some(code) = &st.code {
            let k = derive(code);
            let c = client()?;
            let _ = c.delete(format!("{API}/{}", k.id)).header("x-sync-auth", &k.auth).send().await;
        }
    }
    save(store, &State::default());
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn code_and_crypto() {
        let c = new_code();
        assert_eq!(c.split(' ').count(), LEN);
        assert_eq!(normalize(&c.to_uppercase().replace(' ', "  ")).unwrap(), c);
        assert!(normalize("hello world").is_err());
        let k = derive(&c);
        assert_eq!(k.id.len(), 64);
        assert_ne!(k.id, k.auth);
        let sealed = seal(&k, b"bookmarks").unwrap();
        assert_eq!(open(&k, &sealed).unwrap(), b"bookmarks");
        let other = derive(&new_code());
        assert!(open(&other, &sealed).is_err());
    }
}
