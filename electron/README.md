# Eywa on its own Chromium (Electron)

The same Eywa (the React app in `../src`) on a Chromium that ships with Eywa instead of WebView2 / WebKitGTK.
Same look and features on Windows and Linux, and real Chrome extensions (tabs API, popups, Chrome Web Store).

**Eywa Chromium is the beta** (like Discord's PTB / Canary). Eywa itself (the Tauri version) stays the main
browser. The beta installs next to it as "Eywa Chromium", with its own data folder (`%APPDATA%\lol.eywa.chromium`),
and on its first start copies Eywa's settings, history, bookmarks and tabs. Both can run at the same time.

## Run and build

```
cd electron
npm install
npm run ui          # builds the React app into electron/app
npm start           # runs it
npm run dist:win    # Windows installer  → electron/dist/Eywa-Chromium-Beta-Setup-<version>.exe (build on Windows)
npm run dist:linux  # Linux AppImage     → electron/dist/Eywa-Chromium-Beta-<version>-x86_64.AppImage
```

`npm run dev` loads the React app from `npm run dev` (vite, port 1420) instead of `electron/app`.
`npm run pagejs` copies the page scripts from `../src-tauri/src` again after they change there.

## Layout

- `main/index.js` – window, eywa's own views (frame, popup layer, link bubble), the commands the React app calls
  (same names and arguments as the Tauri commands), permissions, downloads, shields, extensions
- `main/browser.js` – tabs (one WebContentsView each), layout, split view, groups, memory saver, shortcuts
- `main/store.js` – settings, session, stats, history / bookmarks / site icons (`eywa.db`, same schema)
- `main/preload.js` – `window.eywa` for our pages; page scripts and eywa's alert / confirm / prompt for websites
- `main/pagejs.js` + `pagejs.json` – the scripts every website gets (copied from the Tauri version)
- `main/shields-native.js` – shields with `eywa-native` (below); `main/flags.js` – eywa://flags
- `main/crx.js` – "Pack extension" (signed CRX3 + key) and installing a dropped .crx / .zip

## Rust: eywa-native

`native/` is a Rust crate (napi-rs) that brings Eywa's Rust code into the Chromium beta. Right now: the shields,
with Brave's **adblock-rust** and the very same filter lists as Eywa (`../src-tauri/src/shield_lists.rs`, shared by
both). A request check takes about 1–2 µs; the engine is built off the main thread and cached in the profile.

```
npm run native      # needs Rust (rustup.rs) → native/eywa-native.node
```

`dist:win` / `dist:linux` build it too. Without it (no Rust on the machine) Eywa Chromium falls back to Ghostery's
JavaScript blocker, so the app still works.
