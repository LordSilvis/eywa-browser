# eywa browser

A fast browser for Windows, written in Rust (Tauri 2 + Microsoft Edge WebView2).

- **Tabs on the left**, collapsible (Ctrl+B), pinned tabs, drag to reorder, mute
- **Shields**: Brave's ad blocker [adblock-rust](https://github.com/brave/adblock-rust) with EasyList, EasyPrivacy, uBlock's lists, Peter Lowe's list and Brave's unbreak list. Lists update every day; shields can be turned off per site.
- **eywa search** (eywa.lol/search) by default, or Google / DuckDuckGo / Brave / Bing
- Address bar suggestions from history, bookmarks and search
- Bookmarks + bookmarks bar, history, downloads, zoom, find on page, print, devtools
- Extensions from Edge Add-ons / the Chrome Web Store ("Add to eywa" in the address bar)
- Workspaces, split view, web panels, glance, compact mode, reader mode, memory saver
- Themes: eywa, plain, colour, retro desktop (XP / Seven / 98 style), block and brick game worlds
- Own installer (`installer/`): our window, the NSIS setup runs silently inside

## Run it

You need [Node](https://nodejs.org) and [Rust](https://rustup.rs).

```
npm install
npx tauri dev       # opens the browser
npx tauri build     # makes the installer in src-tauri/target/release/bundle/nsis
```

GitHub Actions builds the installer on every push (see `.github/workflows/build.yml`).

## How it's built

- `src-tauri/src/lib.rs` window, commands
- `src-tauri/src/browser.rs` tabs (one WebView2 per tab)
- `src-tauri/src/shields.rs` ad blocker
- `src-tauri/src/win.rs` WebView2 parts (request blocking, shortcuts inside pages, fullscreen video, extensions)
- `src-tauri/src/store.rs` history, bookmarks, settings (sqlite + json)
- `src/` the ui: `shell` (frame), `overlay` (popups), `pages` (eywa:// pages)
