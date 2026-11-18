//! eywa's own installer: our window and design on the outside, the browser's normal setup (NSIS) runs
//! silently inside. per user install, so no admin prompt. the same setup is what auto-updates use.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::{path::PathBuf, process::Command};

/// the browser's setup, packed in at build time (github actions puts it in payload/)
const PAYLOAD: &[u8] = include_bytes!("../payload/eywa-setup.exe");

/// where the setup puts eywa (per user)
fn install_dir() -> Option<PathBuf> {
    dirs::data_local_dir().map(|d| d.join("eywa"))
}
fn exe() -> Option<PathBuf> {
    install_dir().map(|d| d.join("eywa.exe"))
}

/// is eywa already there? (the button then says "update")
#[tauri::command]
fn installed() -> bool {
    exe().map(|p| p.is_file()).unwrap_or(false)
}

#[tauri::command]
async fn install() -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(|| {
        if PAYLOAD.len() < 1024 {
            return Err("this installer was built without the browser inside".to_string());
        }
        let tmp = std::env::temp_dir().join(format!("eywa-setup-{}.exe", std::process::id()));
        std::fs::write(&tmp, PAYLOAD).map_err(|e| format!("couldn't unpack: {e}"))?;
        // /S = silent: no second set of windows
        let status = Command::new(&tmp).arg("/S").status().map_err(|e| format!("couldn't start the setup: {e}"));
        let _ = std::fs::remove_file(&tmp);
        match status? {
            s if s.success() => Ok(()),
            s => Err(format!("the setup stopped (code {})", s.code().unwrap_or(-1))),
        }
    })
    .await
    .map_err(|e| e.to_string())?
}

/// start eywa and close the installer
#[tauri::command]
fn launch(app: tauri::AppHandle) -> Result<(), String> {
    let p = exe().ok_or("eywa not found")?;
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
        .invoke_handler(tauri::generate_handler![installed, install, launch, default_browser])
        .run(tauri::generate_context!())
        .expect("installer failed to start");
}
