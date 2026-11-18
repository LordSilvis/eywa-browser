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

/// download + unpack. returns the folder it's in
pub async fn install(base: &Path, input: &str) -> Result<PathBuf, String> {
    let id = parse_id(input).ok_or("paste a link from the Chrome Web Store or Edge Add-ons")?;
    // Edge Add-ons (made for the same engine eywa uses) or the Chrome Web Store
    let edge = input.contains("microsoftedge.microsoft.com");
    let url = if edge {
        format!("https://edge.microsoft.com/extensionwebstorebase/v1/crx?response=redirect&x=id%3D{id}%26installsource%3Dondemand%26uc")
    } else {
        format!("https://clients2.google.com/service/update2/crx?response=redirect&prodversion=138.0&acceptformat=crx2,crx3&x=id%3D{id}%26uc")
    };
    let client = reqwest::Client::builder().timeout(Duration::from_secs(90)).user_agent("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Safari/537.36 Edg/138.0.0.0").build().map_err(|e| e.to_string())?;
    let r = client.get(&url).send().await.map_err(|e| e.to_string())?;
    if !r.status().is_success() {
        return Err(format!("the store answered {}", r.status()));
    }
    let bytes = r.bytes().await.map_err(|e| e.to_string())?;
    if bytes.is_empty() {
        return Err("the store sent nothing (maybe the extension doesn't exist anymore)".into());
    }
    let zip = strip_crx(&bytes)?;
    let target = dir(base).join(&id);
    let tmp = dir(base).join(format!(".{id}.tmp"));
    let _ = fs::remove_dir_all(&tmp);
    fs::create_dir_all(&tmp).map_err(|e| e.to_string())?;
    if let Err(e) = unzip(zip, &tmp) {
        let _ = fs::remove_dir_all(&tmp);
        return Err(e);
    }
    if !tmp.join("manifest.json").exists() {
        let _ = fs::remove_dir_all(&tmp);
        return Err("package has no manifest.json".into());
    }
    // drop chrome's signature folder (WebView2 refuses unpacked extensions that still have it)
    let _ = fs::remove_dir_all(tmp.join("_metadata"));
    let _ = fs::remove_dir_all(&target);
    let _ = fs::remove_dir_all(off_dir(base).join(&id));
    fs::rename(&tmp, &target).map_err(|e| e.to_string())?;
    Ok(target)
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
