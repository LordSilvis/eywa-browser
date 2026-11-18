//! eywa's own installer: our window and design on the outside, the browser's normal setup (NSIS) runs
//! silently inside. normally a per user install (no admin prompt); "for everyone on this pc" runs the
//! per-machine setup with windows' admin prompt. the same setups are what auto-updates use.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::{path::PathBuf, process::Command};

/// the browser's setups, packed in at build time (github actions puts them in payload/)
const PAYLOAD: &[u8] = include_bytes!("../payload/eywa-setup.exe");
const PAYLOAD_MACHINE: &[u8] = include_bytes!("../payload/eywa-machine-setup.exe");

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
        if payload.len() < 1024 {
            return Err("this installer was built without the browser inside".to_string());
        }
        let tmp = std::env::temp_dir().join(format!("eywa-setup-{}.exe", std::process::id()));
        std::fs::write(&tmp, payload).map_err(|e| format!("couldn't unpack: {e}"))?;
        // /S = silent: no second set of windows
        let status = if everyone {
            // the admin prompt: powershell's Start-Process -Verb RunAs, waiting for the setup to finish
            let cmd = format!("$p = Start-Process -FilePath '{}' -ArgumentList '/S' -Verb RunAs -Wait -PassThru; exit $p.ExitCode", tmp.display().to_string().replace('\'', "''"));
            let mut c = Command::new("powershell");
            c.args(["-NoProfile", "-NonInteractive", "-WindowStyle", "Hidden", "-Command", &cmd]);
            #[cfg(windows)]
            {
                use std::os::windows::process::CommandExt;
                c.creation_flags(0x0800_0000); // no console window
            }
            c.status()
        } else {
            Command::new(&tmp).arg("/S").status()
        }
        .map_err(|e| format!("couldn't start the setup: {e}"));
        let _ = std::fs::remove_file(&tmp);
        match status? {
            s if s.success() => Ok(()),
            _ if everyone => Err("Windows didn't give admin rights, or the setup stopped. Try again, or install just for you.".to_string()),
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
