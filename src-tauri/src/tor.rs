//! "private tab with tor" (like brave's): eywa starts the tor program that ships with it and sends those tabs
//! through it. tor tabs get their own browser profile with the proxy set, nothing of them is kept.
//! the tor program comes from the official "tor expert bundle" (the build puts it in resources/tor)
use once_cell::sync::Lazy;
use parking_lot::Mutex;
use serde_json::json;
use std::{
    io::{BufRead, BufReader},
    path::PathBuf,
    process::{Child, Command, Stdio},
};
use tauri::{AppHandle, Emitter, Manager};

#[derive(Default)]
struct State {
    child: Option<Child>,
    port: u16,
    progress: u8,
    ready: bool,
    error: Option<String>,
    /// what tor is doing right now ("Loading relay descriptors")
    step: String,
}
static TOR: Lazy<Mutex<State>> = Lazy::new(|| Mutex::new(State::default()));

/// where the tor program is (only in installed eywa: the portable exe has no room for it)
fn exe(app: &AppHandle) -> Option<PathBuf> {
    let dir = app.path().resource_dir().ok()?;
    [dir.join("tor").join("tor").join("tor.exe"), dir.join("tor").join("tor.exe")].into_iter().find(|p| p.exists())
}

/// the port tor tabs go through, 0 while tor isn't running
pub fn port() -> u16 {
    TOR.lock().port
}

pub fn status() -> serde_json::Value {
    let s = TOR.lock();
    json!({ "running": s.child.is_some(), "progress": s.progress, "ready": s.ready, "error": s.error, "step": s.step })
}

fn tell(app: &AppHandle) {
    let _ = app.emit("tor", status());
}

/// start tor if it isn't running. returns the port right away; it's ready when "progress" hits 100
pub fn start(app: &AppHandle) -> Result<u16, String> {
    {
        let s = TOR.lock();
        if s.child.is_some() {
            return Ok(s.port);
        }
    }
    let exe = exe(app).ok_or("Tor isn't part of this Eywa (the portable version doesn't have it). Install Eywa to use Tor tabs.")?;
    // a free port on this pc only
    let port = std::net::TcpListener::bind("127.0.0.1:0").and_then(|l| l.local_addr()).map(|a| a.port()).map_err(|e| e.to_string())?;
    let data = app.path().app_local_data_dir().map_err(|e| e.to_string())?.join(if crate::is_private_window() { "tor-data-pw" } else { "tor-data" });
    let _ = std::fs::create_dir_all(&data);
    let geo = exe.parent().and_then(|p| p.parent()).map(|p| p.join("data"));
    let mut cmd = Command::new(&exe);
    cmd.arg("--SocksPort").arg(format!("127.0.0.1:{port}"));
    cmd.arg("--DataDirectory").arg(&data);
    cmd.args(["--ClientOnly", "1", "--Log", "notice stdout", "--__OwningControllerProcess", &std::process::id().to_string()]);
    if let Some(g) = geo.filter(|g| g.join("geoip").exists()) {
        cmd.arg("--GeoIPFile").arg(g.join("geoip")).arg("--GeoIPv6File").arg(g.join("geoip6"));
    }
    cmd.stdout(Stdio::piped()).stderr(Stdio::null()).stdin(Stdio::null());
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x0800_0000); // no console window
    }
    let mut child = cmd.spawn().map_err(|e| format!("Tor didn't start: {e}"))?;
    let out = child.stdout.take();
    {
        let mut s = TOR.lock();
        *s = State { child: Some(child), port, progress: 0, ready: false, error: None, step: "Starting".into() };
    }
    tell(app);
    // read what tor says: "Bootstrapped 45% …" up to 100
    if let Some(out) = out {
        let app = app.clone();
        std::thread::spawn(move || {
            for line in BufReader::new(out).lines().map_while(Result::ok) {
                if let Some(i) = line.find("Bootstrapped ") {
                    let n: String = line[i + 13..].chars().take_while(|c| c.is_ascii_digit()).collect();
                    if let Ok(p) = n.parse::<u8>() {
                        {
                            let mut s = TOR.lock();
                            s.progress = p;
                            s.ready = p >= 100;
                            if let Some(j) = line.find("): ") {
                                s.step = line[j + 3..].trim().to_string();
                            }
                        }
                        tell(&app);
                    }
                }
                if line.contains("[err]") {
                    TOR.lock().error = Some(line.split("[err]").nth(1).unwrap_or("").trim().to_string());
                    tell(&app);
                }
            }
            // tor stopped
            let mut s = TOR.lock();
            if s.child.is_some() && !s.ready && s.error.is_none() {
                s.error = Some("Tor stopped while connecting.".into());
            }
            s.child = None;
            s.ready = false;
            s.port = 0;
            drop(s);
            tell(&app);
        });
    }
    Ok(port)
}

/// tor off (eywa closes, or the last tor tab went away)
pub fn stop() {
    let mut s = TOR.lock();
    if let Some(mut c) = s.child.take() {
        let _ = c.kill();
        let _ = c.wait();
    }
    s.ready = false;
    s.port = 0;
    s.progress = 0;
}

/// the browser switches for tor tabs: everything through tor's socks port, no dns or webrtc around it
pub fn browser_args(port: u16) -> String {
    format!(
        "--proxy-server=socks5://127.0.0.1:{port} --host-resolver-rules=\"MAP * ~NOTFOUND , EXCLUDE 127.0.0.1\" --force-webrtc-ip-handling-policy=disable_non_proxied_udp --webrtc-ip-handling-policy=disable_non_proxied_udp --disable-features=msSmartScreenProtection,msWebOOUI,msPdfOOUI"
    )
}

/// where tor tabs keep their (throwaway) browser profile
pub fn profile_dir(app: &AppHandle) -> Option<PathBuf> {
    // a private window has its own (two eywas can't share one profile with different tor ports)
    let name = if crate::is_private_window() { "tor-profile-pw" } else { "tor-profile" };
    app.path().app_local_data_dir().ok().map(|d| d.join(name))
}
