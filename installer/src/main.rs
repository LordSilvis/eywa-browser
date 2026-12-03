//! eywa's own installer: our window and design on the outside, the browser's normal setup (NSIS) runs
//! silently inside. normally a per user install (no admin prompt); "for everyone on this pc" runs the
//! per-machine setup with windows' admin prompt. the same setups are what auto-updates use.
//!
//! built with the "updater" feature it's eywa's updater instead (no setups packed in, eywa ships it): when you
//! click "restart to update", eywa hands it the downloaded (and signature-checked) setup and closes. this window
//! then shows the update going in, like the installer, and opens eywa again when it's done:
//!   eywa-updater.exe --update <setup.exe> --version <0.10.41> --app <path to eywa.exe> [--machine]
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::{path::PathBuf, process::Command};

/// the browser's setups, packed in at build time (github actions puts them in payload/). not in the updater
#[cfg(not(feature = "updater"))]
const PAYLOAD: &[u8] = include_bytes!("../payload/eywa-setup.exe");
#[cfg(not(feature = "updater"))]
const PAYLOAD_MACHINE: &[u8] = include_bytes!("../payload/eywa-machine-setup.exe");
#[cfg(feature = "updater")]
const PAYLOAD: &[u8] = &[];
#[cfg(feature = "updater")]
const PAYLOAD_MACHINE: &[u8] = &[];

/// started by eywa to put an update in: what it was given on the command line
struct Update {
    setup: PathBuf,
    version: String,
    app: PathBuf,
    machine: bool,
}
fn update_args() -> Option<Update> {
    let a: Vec<String> = std::env::args().collect();
    let val = |k: &str| a.iter().position(|x| x == k).and_then(|i| a.get(i + 1)).cloned();
    let setup = PathBuf::from(val("--update")?);
    let app = PathBuf::from(val("--app")?);
    // only an .exe eywa itself unpacked into its setup folder, and eywa.exe as what to start again
    let ok_setup = setup.extension().map(|e| e.eq_ignore_ascii_case("exe")).unwrap_or(false) && setup.parent().and_then(|p| p.file_name()).map(|n| n == "eywa-setup").unwrap_or(false);
    let ok_app = app.file_name().map(|n| n.to_string_lossy().to_lowercase().starts_with("eywa")).unwrap_or(false);
    if !ok_setup || !ok_app {
        return None;
    }
    Some(Update { setup, version: val("--version").unwrap_or_default().chars().filter(|c| c.is_ascii_alphanumeric() || *c == '.' || *c == '-').take(24).collect(), app, machine: a.iter().any(|x| x == "--machine") })
}

/// for the window: updating? then which version
#[tauri::command]
fn update_mode() -> Option<serde_json::Value> {
    update_args().map(|u| serde_json::json!({ "version": u.version }))
}

/// put the update in: wait until eywa has closed, run the setup quietly (for everyone: windows' admin prompt),
/// delete it again
#[tauri::command]
async fn run_update() -> Result<(), String> {
    let u = update_args().ok_or("nothing to update")?;
    tauri::async_runtime::spawn_blocking(move || {
        // eywa.exe can't be replaced while it still runs: wait until it can be opened for writing (max ~30 s)
        for _ in 0..60 {
            if std::fs::OpenOptions::new().write(true).open(&u.app).is_ok() {
                break;
            }
            std::thread::sleep(std::time::Duration::from_millis(500));
        }
        let status: Result<Option<i32>, String> = if u.machine {
            run_as_admin(&u.setup)
        } else {
            Command::new(&u.setup).args(["/S", "/UPDATE"]).status().map(|s| s.code()).map_err(|e| format!("couldn't start the update: {e}"))
        };
        let _ = std::fs::remove_file(&u.setup);
        match status? {
            Some(0) => Ok(()),
            _ if u.machine => Err("Windows didn't give admin rights, or the update stopped. Open Eywa and try again.".to_string()),
            c => Err(format!("the update stopped (code {})", c.unwrap_or(-1))),
        }
    })
    .await
    .map_err(|e| e.to_string())?
}

/// where eywa is: per user (%LOCALAPPDATA%\eywa) or for everyone (Program Files\eywa)
fn exe() -> Option<PathBuf> {
    let user = dirs::data_local_dir().map(|d| d.join("eywa").join("eywa.exe"));
    let machine = std::env::var_os("ProgramW6432").or_else(|| std::env::var_os("ProgramFiles")).map(|p| PathBuf::from(p).join("eywa").join("eywa.exe"));
    [user, machine].into_iter().flatten().find(|p| p.is_file())
}

/// is eywa already there? (the button then says "update")
#[tauri::command]
fn installed() -> bool {
    exe().map(|p| p.is_file()).unwrap_or(false)
}

/// install. everyone = for all accounts on this pc (windows asks for admin rights)
#[tauri::command]
async fn install(everyone: Option<bool>) -> Result<(), String> {
    let everyone = everyone.unwrap_or(false);
    tauri::async_runtime::spawn_blocking(move || {
        let payload = if everyone { PAYLOAD_MACHINE } else { PAYLOAD };
        if payload.is_empty() {
            return Err("This is Eywa's updater, not the installer. Get the installer from eywa.lol/browser.".to_string());
        }
        if payload.len() < 1024 {
            return Err("this installer was built without the browser inside".to_string());
        }
        // unpacked into eywa's own folder (not a random name in %TEMP%), deleted again right after
        let dir = dirs::data_local_dir().unwrap_or_else(std::env::temp_dir).join("eywa-setup");
        let _ = std::fs::create_dir_all(&dir);
        let tmp = dir.join(if everyone { "eywa-machine-setup.exe" } else { "eywa-setup.exe" });
        std::fs::write(&tmp, payload).map_err(|e| format!("couldn't unpack: {e}"))?;
        // /S = silent: no second set of windows. for everyone: windows' own admin prompt (ShellExecute "runas",
        // like every installer), not a hidden powershell: antivirus' ai models flag that as malware
        let status: Result<Option<i32>, String> = if everyone { run_as_admin(&tmp) } else { Command::new(&tmp).arg("/S").status().map(|s| s.code()).map_err(|e| format!("couldn't start the setup: {e}")) };
        let _ = std::fs::remove_file(&tmp);
        let _ = std::fs::remove_dir(&dir);
        match status? {
            Some(0) => Ok(()),
            _ if everyone => Err("Windows didn't give admin rights, or the setup stopped. Try again, or install just for you.".to_string()),
            c => Err(format!("the setup stopped (code {})", c.unwrap_or(-1))),
        }
    })
    .await
    .map_err(|e| e.to_string())?
}

/// run the per-machine setup with windows' admin prompt and wait for it. the exit code, or None when it couldn't
/// tell. an error when it didn't start (you said no to the prompt)
#[cfg(windows)]
fn run_as_admin(file: &std::path::Path) -> Result<Option<i32>, String> {
    use std::os::windows::ffi::OsStrExt;
    use windows_sys::Win32::Foundation::CloseHandle;
    use windows_sys::Win32::System::Threading::{GetExitCodeProcess, WaitForSingleObject, INFINITE};
    use windows_sys::Win32::UI::Shell::{ShellExecuteExW, SEE_MASK_NOCLOSEPROCESS, SHELLEXECUTEINFOW};
    let w = |s: &std::ffi::OsStr| s.encode_wide().chain(Some(0)).collect::<Vec<u16>>();
    let verb = w("runas".as_ref());
    let path = w(file.as_os_str());
    let args = w("/S".as_ref());
    let mut info: SHELLEXECUTEINFOW = unsafe { std::mem::zeroed() };
    info.cbSize = std::mem::size_of::<SHELLEXECUTEINFOW>() as u32;
    info.fMask = SEE_MASK_NOCLOSEPROCESS;
    info.lpVerb = verb.as_ptr();
    info.lpFile = path.as_ptr();
    info.lpParameters = args.as_ptr();
    info.nShow = 0;
    let ok = unsafe { ShellExecuteExW(&mut info) } != 0;
    let h = info.hProcess;
    if !ok || h.is_null() {
        return Err("Windows didn't give admin rights. Try again, or install just for you.".to_string());
    }
    let mut code: u32 = 1;
    unsafe {
        WaitForSingleObject(h, INFINITE);
        GetExitCodeProcess(h, &mut code);
        CloseHandle(h);
    }
    Ok(Some(code as i32))
}
#[cfg(not(windows))]
fn run_as_admin(file: &std::path::Path) -> Result<Option<i32>, String> {
    Command::new(file).arg("/S").status().map(|s| s.code()).map_err(|e| e.to_string())
}

/// start eywa and close the installer
#[tauri::command]
fn launch(app: tauri::AppHandle) -> Result<(), String> {
    let p = update_args().map(|u| u.app).filter(|p| p.is_file()).or_else(exe).ok_or("eywa not found")?;
    Command::new(p).spawn().map_err(|e| e.to_string())?;
    app.exit(0);
    Ok(())
}

/// windows' default apps page, with eywa picked
#[tauri::command]
fn default_browser() -> Result<(), String> {
    Command::new("explorer").arg("ms-settings:defaultapps?registeredAppUser=eywa").spawn().map(|_| ()).map_err(|e| e.to_string())
}

fn main() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![installed, install, launch, default_browser, update_mode, run_update])
        .run(tauri::generate_context!())
        .expect("installer failed to start");
}
