//! bring your stuff over from another browser: bookmarks, history and extensions.
//! reads the other browser's own files on this pc (copies them first, they're locked while it runs).
//! passwords are never touched.
use rusqlite::{Connection, OpenFlags};
use serde::Serialize;
use serde_json::Value;
use std::{
    fs,
    path::{Path, PathBuf},
};

#[derive(Serialize, Clone, Debug)]
pub struct Source {
    /// "chrome:Default", "firefox:abcd.default-release"
    pub id: String,
    /// "Google Chrome"
    pub browser: String,
    /// the profile's name in that browser ("Person 1", "Work")
    pub profile: String,
    pub bookmarks: bool,
    pub history: bool,
    pub extensions: usize,
    /// the browser's own logo, read from where it's installed on this pc (a data: url)
    pub icon: Option<String>,
}

#[derive(Serialize, Default, Debug)]
pub struct Found {
    pub bookmarks: Vec<(String, String)>,
    /// url, title, time (ms since 1970)
    pub history: Vec<(String, String, i64)>,
    /// extension id + the folder of its newest version
    pub extensions: Vec<(String, PathBuf)>,
}

struct Chromium {
    key: &'static str,
    name: &'static str,
    /// the "User Data" folder (opera keeps one profile right in it)
    root: Option<PathBuf>,
    single: bool,
}

fn chromiums() -> Vec<Chromium> {
    let local = dirs::data_local_dir();
    let roaming = dirs::data_dir();
    let at = |base: &Option<PathBuf>, rel: &str| base.as_ref().map(|b| b.join(rel));
    let mut v = vec![
        Chromium { key: "chrome", name: "Google Chrome", root: at(&local, "Google/Chrome/User Data"), single: false },
        Chromium { key: "brave", name: "Brave", root: at(&local, "BraveSoftware/Brave-Browser/User Data"), single: false },
        Chromium { key: "edge", name: "Microsoft Edge", root: at(&local, "Microsoft/Edge/User Data"), single: false },
        Chromium { key: "vivaldi", name: "Vivaldi", root: at(&local, "Vivaldi/User Data"), single: false },
        Chromium { key: "opera", name: "Opera", root: at(&roaming, "Opera Software/Opera Stable"), single: true },
        Chromium { key: "operagx", name: "Opera GX", root: at(&roaming, "Opera Software/Opera GX Stable"), single: true },
        Chromium { key: "arc", name: "Arc", root: at(&local, "Packages/TheBrowserCompany.Arc_ttt1ap7aakyb4/LocalCache/Local/Arc/User Data"), single: false },
    ];
    // linux / mac test machines
    if !cfg!(windows) {
        let conf = dirs::config_dir();
        v.push(Chromium { key: "chrome", name: "Google Chrome", root: at(&conf, "google-chrome"), single: false });
        v.push(Chromium { key: "brave", name: "Brave", root: at(&conf, "BraveSoftware/Brave-Browser"), single: false });
    }
    v
}

fn read_json(p: &Path) -> Option<Value> {
    let raw = fs::read(p).ok()?;
    serde_json::from_slice(raw.strip_prefix(b"\xEF\xBB\xBF").unwrap_or(&raw)).ok()
}

/// the profiles of a chromium browser: (folder name, display name, folder)
fn chromium_profiles(c: &Chromium) -> Vec<(String, String, PathBuf)> {
    let Some(root) = &c.root else { return vec![] };
    if c.single {
        return if root.join("Bookmarks").is_file() || root.join("History").is_file() { vec![("Default".into(), "Default".into(), root.clone())] } else { vec![] };
    }
    let names = read_json(&root.join("Local State")).map(|v| v["profile"]["info_cache"].clone()).unwrap_or(Value::Null);
    let Ok(rd) = fs::read_dir(root) else { return vec![] };
    let mut out = vec![];
    for e in rd.flatten() {
        let dir = e.path();
        let folder = e.file_name().to_string_lossy().to_string();
        if !(folder == "Default" || folder.starts_with("Profile ")) || !(dir.join("Bookmarks").is_file() || dir.join("History").is_file()) {
            continue;
        }
        let shown = names[&folder]["name"].as_str().unwrap_or(&folder).to_string();
        out.push((folder, shown, dir));
    }
    out.sort_by(|a, b| (a.0 != "Default", &a.0).cmp(&(b.0 != "Default", &b.0)));
    out
}

fn firefox_profiles() -> Vec<(String, PathBuf)> {
    let mut roots = vec![];
    if let Some(r) = dirs::data_dir() {
        roots.push(r.join("Mozilla/Firefox/Profiles"));
        roots.push(r.join("zen/Profiles"));
    }
    if let Some(h) = dirs::home_dir() {
        roots.push(h.join(".mozilla/firefox"));
    }
    let mut out = vec![];
    for r in roots {
        let Ok(rd) = fs::read_dir(&r) else { continue };
        for e in rd.flatten() {
            if e.path().join("places.sqlite").is_file() {
                out.push((e.file_name().to_string_lossy().to_string(), e.path()));
            }
        }
    }
    out
}

/// chrome's own helper extensions that come with it (not something you installed)
const BUILT_IN: &[&str] = &[
    "nmmhkkegccagdldgiimedpiccmgmieda", // web store payments
    "ghbmnnjooekpmoecnnnilnnbdlolhkhi", // docs offline
    "pkedcjkdefgpdelpbcmbmeomcjbeemfm", // cast
    "mhjfbmdgcfjbbpaeojofohoefgiehjai", // pdf viewer
    "fignfifoniblkonapihmkfakmlgkbkcf", // speech
    "kmendfapggjehodndflmmgagdbamhnfd", // crypto token
    "jmjflgjpcpepeafmmgdpfkogkghcpiha", // edge "shopping"
];

fn chromium_extensions(profile: &Path) -> Vec<(String, PathBuf)> {
    let Ok(rd) = fs::read_dir(profile.join("Extensions")) else { return vec![] };
    let mut out = vec![];
    for e in rd.flatten() {
        let id = e.file_name().to_string_lossy().to_string();
        if id.len() != 32 || BUILT_IN.contains(&id.as_str()) {
            continue;
        }
        // newest version folder
        let Ok(vers) = fs::read_dir(e.path()) else { continue };
        let newest = vers.flatten().map(|v| v.path()).filter(|p| p.join("manifest.json").is_file()).max();
        if let Some(v) = newest {
            out.push((id, v));
        }
    }
    out
}

/// where each browser keeps its program files (inside Program Files or the user's AppData)
fn app_dirs(key: &str) -> Vec<PathBuf> {
    let rel: &[&str] = match key {
        "chrome" => &["Google/Chrome/Application"],
        "brave" => &["BraveSoftware/Brave-Browser/Application"],
        "edge" => &["Microsoft/Edge/Application"],
        "vivaldi" => &["Vivaldi/Application"],
        "opera" => &["Programs/Opera", "Opera"],
        "operagx" => &["Programs/Opera GX", "Opera GX"],
        "firefox" => &["Mozilla Firefox", "Programs/Mozilla Firefox"],
        _ => &[],
    };
    let mut roots: Vec<PathBuf> = ["ProgramW6432", "ProgramFiles", "ProgramFiles(x86)"].iter().filter_map(|k| std::env::var_os(k)).map(PathBuf::from).collect();
    if let Some(l) = dirs::data_local_dir() {
        roots.push(l);
    }
    roots.iter().flat_map(|r| rel.iter().map(move |x| r.join(x))).filter(|p| p.is_dir()).collect()
}

/// the logo windows shows on the start menu tile (chrome, edge, brave, vivaldi, firefox all ship one)
fn find_logo(dir: &Path, depth: u32) -> Option<PathBuf> {
    let names = ["Logo.png", "VisualElements_150.png", "SmallLogo.png", "VisualElements_70.png", "logo.png"];
    if dir.file_name().map(|n| n.to_string_lossy().eq_ignore_ascii_case("VisualElements")).unwrap_or(false) {
        for n in names {
            let p = dir.join(n);
            if p.is_file() {
                return Some(p);
            }
        }
    }
    if depth == 0 {
        return None;
    }
    let mut kids: Vec<PathBuf> = fs::read_dir(dir).ok()?.flatten().map(|e| e.path()).filter(|p| p.is_dir()).collect();
    // newest version folder first
    kids.sort();
    kids.reverse();
    kids.iter().find_map(|k| find_logo(k, depth - 1))
}

fn logo(key: &str) -> Option<String> {
    use base64::Engine as _;
    let path = app_dirs(key).iter().find_map(|d| find_logo(d, 3))?;
    let bytes = fs::read(path).ok()?;
    (bytes.len() < 400_000).then(|| format!("data:image/png;base64,{}", base64::engine::general_purpose::STANDARD.encode(bytes)))
}

pub fn sources() -> Vec<Source> {
    let mut out = vec![];
    let mut seen = std::collections::HashSet::new();
    for c in chromiums() {
        for (folder, shown, dir) in chromium_profiles(&c) {
            let id = format!("{}:{}", c.key, folder);
            if !seen.insert(id.clone()) {
                continue;
            }
            out.push(Source { id, browser: c.name.into(), profile: shown, bookmarks: dir.join("Bookmarks").is_file(), history: dir.join("History").is_file(), extensions: chromium_extensions(&dir).len(), icon: logo(c.key) });
        }
    }
    for (folder, _dir) in firefox_profiles() {
        let shown = folder.split_once('.').map(|(_, n)| n.to_string()).unwrap_or(folder.clone());
        out.push(Source { id: format!("firefox:{folder}"), browser: "Firefox".into(), profile: shown, bookmarks: true, history: true, extensions: 0, icon: logo("firefox") });
    }
    out
}

/// chrome counts time in microseconds since 1601
fn chrome_time(t: i64) -> i64 {
    t / 1000 - 11_644_473_600_000
}

/// open a copy: the browser keeps its database locked while it's running
fn open_copy(src: &Path) -> Option<(Connection, PathBuf)> {
    let tmp = std::env::temp_dir().join(format!("eywa-import-{}-{}", std::process::id(), src.file_name()?.to_string_lossy()));
    fs::copy(src, &tmp).ok()?;
    for extra in ["-wal", "-shm"] {
        let side = PathBuf::from(format!("{}{extra}", src.display()));
        if side.is_file() {
            let _ = fs::copy(&side, PathBuf::from(format!("{}{extra}", tmp.display())));
        }
    }
    let db = Connection::open_with_flags(&tmp, OpenFlags::SQLITE_OPEN_READ_WRITE).ok()?;
    Some((db, tmp))
}

fn cleanup(tmp: PathBuf) {
    for extra in ["", "-wal", "-shm"] {
        let _ = fs::remove_file(format!("{}{extra}", tmp.display()));
    }
}

fn walk_bookmarks(node: &Value, out: &mut Vec<(String, String)>) {
    if node["type"] == "url" {
        if let Some(u) = node["url"].as_str() {
            out.push((u.to_string(), node["name"].as_str().unwrap_or("").to_string()));
        }
    }
    if let Some(kids) = node["children"].as_array() {
        for k in kids {
            walk_bookmarks(k, out);
        }
    }
}

const HISTORY_LIMIT: i64 = 10_000;

pub fn read(id: &str, want_bookmarks: bool, want_history: bool, want_extensions: bool) -> Result<Found, String> {
    let (key, folder) = id.split_once(':').ok_or("unknown browser")?;
    let mut found = Found::default();
    let web = |u: &str| u.starts_with("http://") || u.starts_with("https://");

    if key == "firefox" {
        let (_, dir) = firefox_profiles().into_iter().find(|(f, _)| f == folder).ok_or("that Firefox profile is gone")?;
        let (db, tmp) = open_copy(&dir.join("places.sqlite")).ok_or("couldn't read Firefox's data")?;
        if want_bookmarks {
            if let Ok(mut st) = db.prepare("SELECT p.url, COALESCE(b.title, p.title, '') FROM moz_bookmarks b JOIN moz_places p ON p.id = b.fk WHERE b.type = 1 ORDER BY b.parent, b.position") {
                found.bookmarks = st.query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?))).map(|it| it.flatten().filter(|(u, _)| web(u)).collect()).unwrap_or_default();
            }
        }
        if want_history {
            if let Ok(mut st) = db.prepare("SELECT url, COALESCE(title, ''), last_visit_date FROM moz_places WHERE last_visit_date IS NOT NULL ORDER BY last_visit_date DESC LIMIT ?1") {
                found.history = st.query_map([HISTORY_LIMIT], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?, r.get::<_, i64>(2)? / 1000))).map(|it| it.flatten().filter(|(u, _, _)| web(u)).collect()).unwrap_or_default();
            }
        }
        drop(db);
        cleanup(tmp);
        return Ok(found);
    }

    let c = chromiums().into_iter().find(|c| c.key == key && chromium_profiles(c).iter().any(|p| p.0 == folder)).ok_or("that browser isn't on this PC anymore")?;
    let (_, _, dir) = chromium_profiles(&c).into_iter().find(|p| p.0 == folder).ok_or("that profile is gone")?;
    if want_bookmarks {
        if let Some(v) = read_json(&dir.join("Bookmarks")) {
            if let Some(roots) = v["roots"].as_object() {
                for name in ["bookmark_bar", "other", "synced"] {
                    if let Some(r) = roots.get(name) {
                        walk_bookmarks(r, &mut found.bookmarks);
                    }
                }
            }
        }
        found.bookmarks.retain(|(u, _)| web(u));
    }
    if want_history && dir.join("History").is_file() {
        let (db, tmp) = open_copy(&dir.join("History")).ok_or("couldn't read the history")?;
        if let Ok(mut st) = db.prepare("SELECT url, title, last_visit_time FROM urls WHERE hidden = 0 ORDER BY last_visit_time DESC LIMIT ?1") {
            found.history = st.query_map([HISTORY_LIMIT], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?, chrome_time(r.get::<_, i64>(2)?)))).map(|it| it.flatten().filter(|(u, _, t)| web(u) && *t > 0).collect()).unwrap_or_default();
        }
        drop(db);
        cleanup(tmp);
    }
    if want_extensions {
        found.extensions = chromium_extensions(&dir);
    }
    Ok(found)
}

/// copy an extension folder into ours (skips what chrome adds for its own checks)
pub fn copy_dir(from: &Path, to: &Path) -> std::io::Result<()> {
    fs::create_dir_all(to)?;
    for e in fs::read_dir(from)? {
        let e = e?;
        let name = e.file_name();
        if name == "_metadata" {
            continue;
        }
        let ty = e.file_type()?;
        if ty.is_dir() {
            copy_dir(&e.path(), &to.join(&name))?;
        } else if ty.is_file() {
            fs::copy(e.path(), to.join(&name))?;
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn chrome_time_is_unix_ms() {
        // 2024-01-01 00:00:00 utc
        assert_eq!(chrome_time(13_348_540_800_000_000), 1_704_067_200_000);
    }

    #[test]
    fn walks_folders() {
        let v: Value = serde_json::json!({"type":"folder","children":[{"type":"url","url":"https://a.com","name":"A"},{"type":"folder","children":[{"type":"url","url":"https://b.com","name":"B"}]}]});
        let mut out = vec![];
        walk_bookmarks(&v, &mut out);
        assert_eq!(out.len(), 2);
        assert_eq!(out[1].0, "https://b.com");
    }
}
