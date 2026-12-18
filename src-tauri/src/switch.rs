// switching between eywa and eywa chromium (the beta), like discord's stable and ptb: both write where they're
// installed into one small file, and "use" says which one opens. eywa://switch flips it in either browser.
//
// the file sits in the user's own config folder (%APPDATA% / ~/.config). eywa only starts a program from it that is
// really eywa chromium (its file name says so and it exists), never anything else written there.
use serde_json::{json, Value};
use std::path::{Path, PathBuf};

fn file() -> Option<PathBuf> {
    dirs::config_dir().map(|d| d.join("lol.eywa.switch.json"))
}

pub fn read() -> Value {
    file()
        .and_then(|f| std::fs::read_to_string(f).ok())
        .and_then(|t| serde_json::from_str::<Value>(&t).ok())
        .filter(|v| v.is_object())
        .unwrap_or_else(|| json!({}))
}

fn write(v: &Value) -> bool {
    let Some(f) = file() else { return false };
    if let Some(d) = f.parent() {
        let _ = std::fs::create_dir_all(d);
    }
    let tmp = f.with_extension("json.tmp");
    std::fs::write(&tmp, serde_json::to_vec_pretty(v).unwrap_or_default()).is_ok() && std::fs::rename(&tmp, &f).is_ok()
}

/// eywa chromium's program: the windows setup's "Eywa Chromium.exe", or the linux AppImage
fn looks_like_chromium(p: &Path) -> bool {
    let n = p.file_name().and_then(|n| n.to_str()).unwrap_or("").to_ascii_lowercase();
    p.is_absolute() && p.is_file() && n.contains("eywa") && n.contains("chromium") && (n.ends_with(".exe") || n.ends_with(".appimage") || n == "eywa-chromium")
}

pub fn chromium_exe() -> Option<PathBuf> {
    read()["chromiumExe"].as_str().map(PathBuf::from).filter(|p| looks_like_chromium(p))
}

/// which one opens: "chromium" or "classic" (eywa itself, the default)
pub fn using() -> String {
    match read()["use"].as_str() {
        Some("chromium") => "chromium".into(),
        _ => "classic".into(),
    }
}

/// remember where this eywa is, so eywa chromium can switch back to it
pub fn note_classic() {
    let Ok(exe) = std::env::current_exe() else { return };
    let mut v = read();
    let now = exe.display().to_string();
    if v["classicExe"].as_str() == Some(now.as_str()) {
        return;
    }
    v["classicExe"] = json!(now);
    write(&v);
}

pub fn set_use(which: &str) -> bool {
    let mut v = read();
    v["use"] = json!(if which == "chromium" { "chromium" } else { "classic" });
    write(&v)
}

/// start eywa chromium with these links
pub fn launch_chromium(urls: &[String]) -> bool {
    let Some(exe) = chromium_exe() else { return false };
    let mut c = std::process::Command::new(exe);
    c.args(urls.iter().filter(|u| u.starts_with("http://") || u.starts_with("https://")));
    c.spawn().is_ok()
}

/// on start: when eywa chromium is the one to use, it opens instead (with the same links) and this eywa doesn't.
/// `--classic` (what "switch back" and the start menu's "Eywa" with that flag pass) always opens eywa
pub fn hand_over(args: &[String]) -> bool {
    if args.iter().any(|a| a == "--classic" || a == "--uninstall" || a == "--private-window") || using() != "chromium" {
        return false;
    }
    launch_chromium(&args.iter().skip(1).cloned().collect::<Vec<_>>())
}

/// whether you ever picked one yourself (eywa://switch). no pick yet = eywa chromium, now that it's eywa's engine
pub fn picked() -> bool {
    read().get("use").is_some()
}

/// eywa moves to its own chromium (no more edge webview2): when eywa chromium is installed and you never picked,
/// it's the one that opens. (eywa://switch → switch back still works)
pub fn adopt_chromium() -> bool {
    if picked() || chromium_exe().is_none() {
        return false;
    }
    set_use("chromium")
}

/// windows: eywa chromium isn't there yet → fetch its newest setup from eywa.lol, check it against the sha512 in
/// latest.yml (the same file its own updates use), install it quietly for this user. returns the installed exe
#[cfg(windows)]
pub async fn install_chromium() -> Result<PathBuf, String> {
    use base64::Engine as _;
    use sha2::{Digest, Sha512};
    const FEED: &str = "https://eywa.lol/api/browser/electron/win";
    let c = reqwest::Client::builder().timeout(std::time::Duration::from_secs(600)).user_agent(concat!("eywa-browser/", env!("CARGO_PKG_VERSION"))).build().map_err(|e| e.to_string())?;
    let yml = c.get(format!("{FEED}/latest.yml")).send().await.map_err(|e| e.to_string())?;
    if !yml.status().is_success() {
        return Err(format!("no eywa chromium yet ({})", yml.status()));
    }
    let yml = yml.text().await.map_err(|e| e.to_string())?;
    let field = |k: &str| yml.lines().map(str::trim).find_map(|l| l.strip_prefix(&format!("{k}:")).map(|v| v.trim().trim_matches('\'').trim_matches('"').to_string()));
    let (Some(file), Some(sum)) = (field("path"), field("sha512")) else { return Err("latest.yml without path / sha512".into()) };
    // only eywa chromium's own setup, never another file
    if !(file.starts_with("Eywa-Chromium") && file.ends_with(".exe") && file.chars().all(|ch| ch.is_ascii_alphanumeric() || "._-".contains(ch))) {
        return Err("unexpected file in latest.yml".into());
    }
    let bytes = c.get(format!("{FEED}/{file}")).send().await.map_err(|e| e.to_string())?.error_for_status().map_err(|e| e.to_string())?.bytes().await.map_err(|e| e.to_string())?;
    let got = base64::engine::general_purpose::STANDARD.encode(Sha512::digest(&bytes));
    if got != sum {
        return Err("the download doesn't match its checksum".into());
    }
    let dir = std::env::temp_dir().join("eywa-chromium-setup");
    let _ = std::fs::create_dir_all(&dir);
    let setup = dir.join(&file);
    std::fs::write(&setup, &bytes).map_err(|e| e.to_string())?;
    // electron-builder's one-click setup: /S = quietly, for this user only
    let ok = std::process::Command::new(&setup).arg("/S").status().map_err(|e| e.to_string())?.success();
    let _ = std::fs::remove_file(&setup);
    if !ok {
        return Err("the setup didn't finish".into());
    }
    let exe = dirs::data_local_dir().ok_or("no local app data")?.join("Programs").join("eywa-chromium").join("eywa-chromium.exe");
    if !exe.is_file() {
        return Err("eywa chromium isn't where its setup puts it".into());
    }
    let mut v = read();
    v["chromiumExe"] = json!(exe.display().to_string());
    if !picked() {
        v["use"] = json!("chromium");
    }
    write(&v);
    Ok(exe)
}
