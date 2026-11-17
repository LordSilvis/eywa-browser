// no console window next to the browser on windows
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    eywa_browser_lib::run()
}
