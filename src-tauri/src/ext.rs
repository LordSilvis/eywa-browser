//! extensions. installing = download the extension's package from the chrome web store, unpack it into
//! <data>/extensions/<id>, and load it into WebView2 (new tabs load the whole folder on their own).
//! switched off ones move to <data>/extensions-off/<id>.
//! WebView2 only supports part of the chrome extension api, so some extensions won't work fully.
use base64::Engine as _;
use serde::Serialize;
use std::{
    fs,
    io::Read,
    path::{Path, PathBuf},
    time::Duration,
};

pub fn dir(base: &Path) -> PathBuf {
    base.join("extensions")
}
fn off_dir(base: &Path) -> PathBuf {
    base.join("extensions-off")
}

#[derive(Serialize, Clone, Debug)]
pub struct Installed {
    /// the chrome web store id (32 letters a-p)
    pub id: String,
    pub name: String,
    pub version: String,
    pub description: String,
    pub icon: Option<String>,
    pub enabled: bool,
    /// the page that opens when you click the extension's button (relative to its folder)
    pub popup: Option<String>,
    /// its settings page
    pub options: Option<String>,
}

/// "https://chromewebstore.google.com/detail/ublock-origin-lite/ddkjiahejlhfcafbddmgiahcphecmpfh" or the bare id → id
pub fn parse_id(input: &str) -> Option<String> {
    let input = input.trim();
    let valid = |s: &str| s.len() == 32 && s.bytes().all(|b| (b'a'..=b'p').contains(&b));
    if valid(input) {
        return Some(input.to_string());
    }
    let path = url::Url::parse(input).ok()?;
    let host = path.host_str()?;
    if !(host == "chromewebstore.google.com" || host == "chrome.google.com" || host == "microsoftedge.microsoft.com") {
        return None;
    }
    path.path_segments()?.filter(|s| valid(s)).last().map(|s| s.to_string())
}

fn valid_id(id: &str) -> bool {
    id.len() == 32 && id.bytes().all(|b| (b'a'..=b'p').contains(&b))
}

/// a .crx is a zip with a signed header in front. this returns just the zip part
fn strip_crx(bytes: &[u8]) -> Result<&[u8], String> {
    if bytes.len() < 16 || &bytes[0..4] != b"Cr24" {
        // some mirrors hand out the plain zip
        if bytes.starts_with(b"PK") {
            return Ok(bytes);
        }
        return Err("that's not an extension package".into());
    }
    let u32_at = |i: usize| u32::from_le_bytes([bytes[i], bytes[i + 1], bytes[i + 2], bytes[i + 3]]) as usize;
    let start = match u32_at(4) {
        3 => 12 + u32_at(8),
        2 => 16 + u32_at(8) + u32_at(12),
        v => return Err(format!("unknown package version {v}")),
    };
    bytes.get(start..).ok_or_else(|| "broken package".to_string())
}

/// unpack the zip, refusing paths that would land outside the folder
fn unzip(zip_bytes: &[u8], to: &Path) -> Result<(), String> {
    let mut zip = zip::ZipArchive::new(std::io::Cursor::new(zip_bytes)).map_err(|e| e.to_string())?;
    if zip.len() > 20_000 {
        return Err("package has too many files".into());
    }
    let mut total = 0u64;
    for i in 0..zip.len() {
        let mut f = zip.by_index(i).map_err(|e| e.to_string())?;
        let Some(rel) = f.enclosed_name() else { continue };
        let out = to.join(rel);
        if f.is_dir() {
            fs::create_dir_all(&out).map_err(|e| e.to_string())?;
            continue;
        }
        total += f.size();
        if total > 500 * 1024 * 1024 {
            return Err("package is too big".into());
        }
        if let Some(p) = out.parent() {
            fs::create_dir_all(p).map_err(|e| e.to_string())?;
        }
        let mut buf = Vec::with_capacity(f.size() as usize);
        f.read_to_end(&mut buf).map_err(|e| e.to_string())?;
        fs::write(&out, buf).map_err(|e| e.to_string())?;
    }
    Ok(())
}

/// download only: the unpacked extension waits in a temporary folder until you say yes (see `commit`)
pub async fn download(base: &Path, input: &str) -> Result<(String, PathBuf), String> {
    let id = parse_id(input).ok_or("paste a link from the Chrome Web Store or Edge Add-ons")?;
    let edge = input.contains("microsoftedge.microsoft.com");
    let url = if edge {
        format!("https://edge.microsoft.com/extensionwebstorebase/v1/crx?response=redirect&x=id%3D{id}%26installsource%3Dondemand%26uc")
    } else {
        format!("https://clients2.google.com/service/update2/crx?response=redirect&prodversion=138.0&acceptformat=crx2,crx3&x=id%3D{id}%26uc")
    };
    let client = reqwest::Client::builder().timeout(Duration::from_secs(90)).user_agent("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Safari/537.36").build().map_err(|e| e.to_string())?;
    let r = client.get(&url).send().await.map_err(|e| e.to_string())?;
    if !r.status().is_success() {
        return Err(format!("the store answered {}", r.status()));
    }
    let bytes = r.bytes().await.map_err(|e| e.to_string())?;
    if bytes.is_empty() {
        return Err("the store sent nothing (maybe the extension doesn't exist anymore)".into());
    }
    let tmp = unpack(base, &id, &bytes)?;
    Ok((id, tmp))
}

/// a .crx / .zip package → a temporary folder with the extension in it
pub fn unpack(base: &Path, id: &str, bytes: &[u8]) -> Result<PathBuf, String> {
    let zip = strip_crx(bytes)?;
    let tmp = dir(base).join(format!(".{id}.tmp"));
    let _ = fs::remove_dir_all(&tmp);
    fs::create_dir_all(&tmp).map_err(|e| e.to_string())?;
    if let Err(e) = unzip(zip, &tmp) {
        let _ = fs::remove_dir_all(&tmp);
        return Err(e);
    }
    // some zips have everything inside one folder
    if !tmp.join("manifest.json").exists() {
        let inner: Vec<_> = fs::read_dir(&tmp).map(|rd| rd.flatten().map(|e| e.path()).collect()).unwrap_or_default();
        if let [only] = inner.as_slice() {
            if only.join("manifest.json").exists() {
                let tmp2 = dir(base).join(format!(".{id}.tmp2"));
                let _ = fs::remove_dir_all(&tmp2);
                fs::rename(only, &tmp2).map_err(|e| e.to_string())?;
                let _ = fs::remove_dir_all(&tmp);
                fs::rename(&tmp2, &tmp).map_err(|e| e.to_string())?;
            }
        }
    }
    if !tmp.join("manifest.json").exists() {
        let _ = fs::remove_dir_all(&tmp);
        return Err("package has no manifest.json".into());
    }
    // drop chrome's signature folder (WebView2 refuses unpacked extensions that still have it)
    let _ = fs::remove_dir_all(tmp.join("_metadata"));
    Ok(tmp)
}

/// yes: the temporary folder becomes the installed extension
pub fn commit(base: &Path, id: &str, tmp: &Path) -> Result<PathBuf, String> {
    if !valid_id(id) {
        return Err("bad id".into());
    }
    let target = dir(base).join(id);
    let _ = fs::remove_dir_all(&target);
    let _ = fs::remove_dir_all(off_dir(base).join(id));
    fs::rename(tmp, &target).map_err(|e| e.to_string())?;
    Ok(target)
}

/// a folder on your pc ("load unpacked", for making your own): copied in under an id made from its path
pub fn load_unpacked(base: &Path, folder: &Path) -> Result<(String, PathBuf), String> {
    if manifest(folder).is_none() {
        return Err("That folder has no manifest.json. Pick the folder your extension's manifest.json is in.".into());
    }
    use sha2::Digest;
    let h = sha2::Sha256::digest(folder.to_string_lossy().to_lowercase().as_bytes());
    // chrome style id: 32 letters a-p from the hash
    let id: String = h.iter().take(16).flat_map(|b| [b >> 4, b & 15]).map(|n| (b'a' + n) as char).collect();
    let tmp = dir(base).join(format!(".{id}.tmp"));
    let _ = fs::remove_dir_all(&tmp);
    copy_dir(folder, &tmp, 0)?;
    let _ = fs::remove_dir_all(tmp.join("_metadata"));
    Ok((id, tmp))
}

fn copy_dir(from: &Path, to: &Path, depth: u32) -> Result<(), String> {
    if depth > 12 {
        return Ok(());
    }
    fs::create_dir_all(to).map_err(|e| e.to_string())?;
    for e in fs::read_dir(from).map_err(|e| e.to_string())?.flatten() {
        let name = e.file_name();
        let n = name.to_string_lossy();
        // not the developer's git folder or node_modules
        if n == ".git" || n == "node_modules" {
            continue;
        }
        let ft = e.file_type().map_err(|e| e.to_string())?;
        if ft.is_dir() {
            copy_dir(&e.path(), &to.join(&name), depth + 1)?;
        } else if ft.is_file() {
            fs::copy(e.path(), to.join(&name)).map_err(|e| e.to_string())?;
        }
    }
    Ok(())
}

/// what the "add to eywa?" box shows: name, icon, and what the extension may do, in plain words
pub fn describe(folder: &Path) -> serde_json::Value {
    let Some(m) = manifest(folder) else { return serde_json::Value::Null };
    let mut perms: Vec<String> = vec![];
    let list = |k: &str| m[k].as_array().cloned().unwrap_or_default().into_iter().filter_map(|v| v.as_str().map(|s| s.to_string())).collect::<Vec<_>>();
    let mut hosts: Vec<String> = list("host_permissions");
    let p = list("permissions");
    hosts.extend(p.iter().filter(|x| x.contains("://") || *x == "<all_urls>").cloned());
    if let Some(cs) = m["content_scripts"].as_array() {
        for c in cs {
            if let Some(ms) = c["matches"].as_array() {
                hosts.extend(ms.iter().filter_map(|v| v.as_str().map(|s| s.to_string())));
            }
        }
    }
    let all = hosts.iter().any(|h| h == "<all_urls>" || h.starts_with("*://*/") || h.starts_with("http://*/") || h.starts_with("https://*/"));
    if all {
        perms.push("Read and change all your data on all websites".into());
    } else {
        let mut sites: Vec<String> = hosts.iter().filter_map(|h| h.split("://").nth(1)).map(|r| r.split('/').next().unwrap_or("").trim_start_matches("*.").to_string()).filter(|s| !s.is_empty() && s != "*").collect();
        sites.sort();
        sites.dedup();
        match sites.len() {
            0 => {}
            1..=3 => perms.push(format!("Read and change your data on {}", sites.join(", "))),
            n => perms.push(format!("Read and change your data on {} and {} other sites", sites[..2].join(", "), n - 2)),
        }
    }
    let say: &[(&str, &str)] = &[
        ("history", "Read and change your browsing history"),
        ("tabs", "Read your browsing history"),
        ("bookmarks", "Read and change your bookmarks"),
        ("downloads", "Manage your downloads"),
        ("clipboardRead", "Read what you copy and paste"),
        ("clipboardWrite", "Change what you copy and paste"),
        ("notifications", "Show notifications"),
        ("geolocation", "Know your location"),
        ("management", "Manage your apps, extensions and themes"),
        ("proxy", "Change your proxy settings"),
        ("privacy", "Change your privacy settings"),
        ("nativeMessaging", "Talk to programs on your computer"),
        ("declarativeNetRequest", "Block content on any page"),
        ("declarativeNetRequestWithHostAccess", "Block content on any page"),
        ("webNavigation", "Read your browsing history"),
        ("topSites", "Read the sites you visit most"),
        ("desktopCapture", "Capture your screen"),
        ("tabCapture", "Capture the content of your tabs"),
    ];
    for (k, text) in say {
        if p.iter().any(|x| x == k) && !perms.iter().any(|x| x == text) {
            perms.push(text.to_string());
        }
    }
    serde_json::json!({
        "name": localized(folder, &m, m["name"].as_str().unwrap_or("")),
        "version": m["version"].as_str().unwrap_or(""),
        "icon": icon(folder, &m),
        "perms": perms,
    })
}

fn manifest(folder: &Path) -> Option<serde_json::Value> {
    let raw = fs::read(folder.join("manifest.json")).ok()?;
    // some manifests start with a BOM
    let raw = raw.strip_prefix(b"\xEF\xBB\xBF").unwrap_or(&raw);
    serde_json::from_slice(raw).ok()
}

/// "__MSG_appName__" → the text from _locales
fn localized(folder: &Path, m: &serde_json::Value, s: &str) -> String {
    let Some(key) = s.strip_prefix("__MSG_").and_then(|k| k.strip_suffix("__")) else { return s.to_string() };
    let def = m["default_locale"].as_str().unwrap_or("en");
    for loc in ["en", "en_US", def] {
        if let Ok(raw) = fs::read(folder.join("_locales").join(loc).join("messages.json")) {
            if let Ok(v) = serde_json::from_slice::<serde_json::Value>(raw.strip_prefix(b"\xEF\xBB\xBF").unwrap_or(&raw)) {
                if let Some(obj) = v.as_object() {
                    if let Some((_, msg)) = obj.iter().find(|(k, _)| k.eq_ignore_ascii_case(key)) {
                        if let Some(t) = msg["message"].as_str() {
                            return t.to_string();
                        }
                    }
                }
            }
        }
    }
    s.to_string()
}

fn icon(folder: &Path, m: &serde_json::Value) -> Option<String> {
    let icons = m["icons"].as_object()?;
    let (_, rel) = icons.iter().filter_map(|(k, v)| Some((k.parse::<u32>().ok()?, v.as_str()?))).filter(|(k, _)| *k <= 128).max_by_key(|(k, _)| *k)?;
    let p = folder.join(rel.trim_start_matches('/'));
    if !p.starts_with(folder) {
        return None;
    }
    let bytes = fs::read(&p).ok()?;
    if bytes.len() > 300_000 {
        return None;
    }
    let mime = if rel.ends_with(".svg") { "image/svg+xml" } else { "image/png" };
    Some(format!("data:{mime};base64,{}", base64::engine::general_purpose::STANDARD.encode(bytes)))
}

/// "popup.html" → kept if it's really a file inside the extension's folder
fn clean_rel(folder: &Path, rel: &str) -> Option<String> {
    let rel = rel.trim_start_matches('/');
    let path = rel.split(['?', '#']).next().unwrap_or("");
    if path.is_empty() || path.contains("..") || !folder.join(path).is_file() {
        return None;
    }
    Some(rel.to_string())
}

fn page(folder: &Path, m: &serde_json::Value, keys: &[&str], field: &str) -> Option<String> {
    keys.iter().find_map(|k| m[*k][field].as_str()).and_then(|p| clean_rel(folder, p))
}

pub fn display_name(folder: &Path) -> Option<String> {
    let m = manifest(folder)?;
    Some(localized(folder, &m, m["name"].as_str().unwrap_or("")))
}

pub fn installed(base: &Path) -> Vec<Installed> {
    let mut out = vec![];
    for (root, enabled) in [(dir(base), true), (off_dir(base), false)] {
        let Ok(rd) = fs::read_dir(&root) else { continue };
        for e in rd.flatten() {
            let id = e.file_name().to_string_lossy().to_string();
            if !valid_id(&id) {
                continue;
            }
            let folder = e.path();
            let Some(m) = manifest(&folder) else { continue };
            out.push(Installed {
                name: localized(&folder, &m, m["name"].as_str().unwrap_or(&id)),
                version: m["version"].as_str().unwrap_or("").to_string(),
                description: localized(&folder, &m, m["description"].as_str().unwrap_or("")),
                icon: icon(&folder, &m),
                popup: page(&folder, &m, &["action", "browser_action", "page_action"], "default_popup"),
                options: m["options_ui"]["page"].as_str().or(m["options_page"].as_str()).and_then(|p| clean_rel(&folder, p)),
                id,
                enabled,
            });
        }
    }
    out.sort_by(|a, b| a.name.to_lowercase().cmp(&b.name.to_lowercase()));
    out
}

/// move between on / off. returns the folder it's in now
pub fn set_enabled(base: &Path, id: &str, on: bool) -> Result<PathBuf, String> {
    if !valid_id(id) {
        return Err("bad id".into());
    }
    let (from, to) = if on { (off_dir(base).join(id), dir(base).join(id)) } else { (dir(base).join(id), off_dir(base).join(id)) };
    if from.exists() {
        fs::create_dir_all(to.parent().unwrap()).map_err(|e| e.to_string())?;
        let _ = fs::remove_dir_all(&to);
        fs::rename(&from, &to).map_err(|e| e.to_string())?;
    }
    Ok(to)
}

pub fn remove(base: &Path, id: &str) -> Result<(), String> {
    if !valid_id(id) {
        return Err("bad id".into());
    }
    let _ = fs::remove_dir_all(dir(base).join(id));
    let _ = fs::remove_dir_all(off_dir(base).join(id));
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn ids() {
        assert_eq!(parse_id("https://chromewebstore.google.com/detail/ublock-origin-lite/ddkjiahejlhfcafbddmgiahcphecmpfh").as_deref(), Some("ddkjiahejlhfcafbddmgiahcphecmpfh"));
        assert_eq!(parse_id("https://chromewebstore.google.com/detail/ddkjiahejlhfcafbddmgiahcphecmpfh?hl=de").as_deref(), Some("ddkjiahejlhfcafbddmgiahcphecmpfh"));
        assert_eq!(parse_id("ddkjiahejlhfcafbddmgiahcphecmpfh").as_deref(), Some("ddkjiahejlhfcafbddmgiahcphecmpfh"));
        assert_eq!(parse_id("https://evil.com/detail/ddkjiahejlhfcafbddmgiahcphecmpfh"), None);
        assert_eq!(parse_id("hello"), None);
    }
}

/// the content-script address patterns of every extension that's on (read again at most every 20 s)
fn script_patterns(base: &Path) -> Vec<String> {
    use std::sync::OnceLock;
    use std::time::Instant;
    static CACHE: OnceLock<parking_lot::Mutex<(Option<Instant>, Vec<String>)>> = OnceLock::new();
    let mut c = CACHE.get_or_init(Default::default).lock();
    if c.0.map(|t| t.elapsed() < Duration::from_secs(20)).unwrap_or(false) {
        return c.1.clone();
    }
    let mut out = vec![];
    if let Ok(rd) = fs::read_dir(dir(base)) {
        for e in rd.flatten() {
            let Some(m) = manifest(&e.path()) else { continue };
            for cs in m["content_scripts"].as_array().cloned().unwrap_or_default() {
                for p in cs["matches"].as_array().cloned().unwrap_or_default() {
                    if let Some(p) = p.as_str() {
                        out.push(p.to_string());
                    }
                }
            }
        }
    }
    *c = (Some(Instant::now()), out.clone());
    out
}

/// does a match pattern ("*://*.roblox.com/my/avatar*") fit this address
fn pattern_matches(pat: &str, url: &url::Url) -> bool {
    if pat == "<all_urls>" {
        return matches!(url.scheme(), "http" | "https");
    }
    let Some((scheme, rest)) = pat.split_once("://") else { return false };
    if scheme != "*" && scheme != url.scheme() {
        return false;
    }
    if scheme == "*" && !matches!(url.scheme(), "http" | "https") {
        return false;
    }
    let (host_pat, path_pat) = match rest.find('/') {
        Some(i) => (&rest[..i], &rest[i..]),
        None => (rest, "/*"),
    };
    let host = url.host_str().unwrap_or("");
    let host_ok = host_pat == "*" || host == host_pat || host_pat.strip_prefix("*.").map(|d| host == d || host.ends_with(&format!(".{d}"))).unwrap_or(false);
    if !host_ok {
        return false;
    }
    let mut path = url.path().to_string();
    if let Some(q) = url.query() {
        path.push('?');
        path.push_str(q);
    }
    glob(path_pat, &path)
}

/// "*" stands for anything
fn glob(pat: &str, s: &str) -> bool {
    let parts: Vec<&str> = pat.split('*').collect();
    if parts.len() == 1 {
        return pat == s;
    }
    let mut rest = s;
    if !rest.starts_with(parts[0]) {
        return false;
    }
    rest = &rest[parts[0].len()..];
    for (i, p) in parts.iter().enumerate().skip(1) {
        if i == parts.len() - 1 {
            return p.is_empty() || rest.ends_with(p);
        }
        match rest.find(p) {
            Some(j) => rest = &rest[j + p.len()..],
            None => return false,
        }
    }
    true
}

/// a site changed its address without loading a new page (roblox going to the avatar page, youtube to a video …).
/// chrome tells extensions about that, the edge engine under eywa doesn't, so their scripts for the new page never
/// start. true when an extension has scripts for the new address that didn't apply to the old one: then the tab
/// loads the new address for real once
pub fn needs_real_load(base: &Path, old: &str, new: &str) -> bool {
    let (Ok(o), Ok(n)) = (url::Url::parse(old), url::Url::parse(new)) else { return false };
    if o.path() == n.path() {
        return false;
    }
    script_patterns(base).iter().any(|p| pattern_matches(p, &n) && !pattern_matches(p, &o))
}

#[cfg(test)]
mod spa_tests {
    use super::*;
    #[test]
    fn patterns() {
        let u = url::Url::parse("https://www.roblox.com/my/avatar").unwrap();
        assert!(pattern_matches("*://www.roblox.com/my/avatar*", &u));
        assert!(pattern_matches("https://*.roblox.com/*", &u));
        assert!(!pattern_matches("*://www.roblox.com/home*", &u));
        assert!(pattern_matches("<all_urls>", &u));
    }
}
