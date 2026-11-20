// Windows shows the exe's file description in Task Manager. The product stays "Eywa" (install folder,
// updater, shortcuts), only the description becomes "Eywa Browser", by patching the config tauri-build reads.
fn main() {
    let mut patch: serde_json::Value = std::env::var("TAURI_CONFIG")
        .ok()
        .and_then(|s| serde_json::from_str(&s).ok())
        .unwrap_or_else(|| serde_json::json!({}));
    if let Some(o) = patch.as_object_mut() {
        o.insert("productName".into(), "Eywa Browser".into());
    }
    #[allow(unused_unsafe)]
    unsafe {
        std::env::set_var("TAURI_CONFIG", patch.to_string());
    }
    tauri_build::build()
}
