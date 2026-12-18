// eywa chromium updates itself (electron-updater, electron-builder's "generic" feed): eywa.lol/api/browser/electron/<os>
// hands out the newest beta's latest.yml and the installer. the download's sha512 is checked against the yml before
// anything runs; the yml comes over https from eywa.lol. only the installed app (not tests, not a portable copy) and
// on linux only the AppImage update themselves
const { app } = require("electron");

function install({ emitAll, log = () => {} }) {
  let state = null; // { version, ready?, error? }
  let updater = null;
  const can = app.isPackaged && (process.platform === "win32" || !!process.env.APPIMAGE);
  if (can) {
    try {
      ({ autoUpdater: updater } = require("electron-updater"));
      updater.setFeedURL({ provider: "generic", url: `https://eywa.lol/api/browser/electron/${process.platform === "win32" ? "win" : "linux"}` });
      updater.channel = "latest";
      updater.autoDownload = true;
      updater.autoInstallOnAppQuit = true;
      updater.allowDowngrade = false;
      updater.logger = { info: log, warn: log, error: log, debug: () => {} };
      updater.on("update-available", (i) => emitAll("update", (state = { version: i.version })));
      updater.on("download-progress", (p) => emitAll("update-progress", Math.round(p.percent ?? 0)));
      updater.on("update-downloaded", (i) => emitAll("update", (state = { version: i.version, ready: true })));
      updater.on("error", (e) => {
        if (state && !state.ready) emitAll("update", (state = { ...state, error: String(e?.message ?? e).slice(0, 200) }));
      });
      const check = () => updater.checkForUpdates().catch(() => {});
      setTimeout(check, 20_000);
      setInterval(check, 6 * 3_600_000).unref?.();
    } catch (e) {
      log(`updater: ${e?.message ?? e}`);
      updater = null;
    }
  }
  return {
    check: async (fresh) => {
      if (!updater) return null;
      if (fresh) {
        const r = await updater.checkForUpdates();
        if (!r?.isUpdateAvailable) return state?.ready ? state : null;
      }
      return state;
    },
    install: () => {
      if (!updater || !state?.ready) throw new Error("No update is ready yet");
      setImmediate(() => updater.quitAndInstall(true, true));
    },
  };
}

module.exports = { install };
