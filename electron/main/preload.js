// runs in every page before its own scripts (sandboxed, no node).
//  - eywa's own pages (eywa-app://): window.eywa.invoke / on, the same calls the tauri version had
//  - websites: eywa's page scripts (pagejs.js), and alert / confirm / prompt become eywa's own popup (the page
//    waits for the answer like with chrome's)
const { contextBridge, ipcRenderer, webFrame } = require("electron");

const own = location.protocol === "eywa-app:" || (location.hostname === "localhost" && location.port === "1420");

if (own) {
  const listeners = new Map();
  ipcRenderer.on("eywa:event", (_e, ev, payload) => {
    const set = listeners.get(ev);
    if (set) for (const f of set) f(payload);
  });
  contextBridge.exposeInMainWorld("eywa", {
    invoke: (cmd, args) => ipcRenderer.invoke("eywa:cmd", cmd, args ?? {}),
    on: (ev, cb) => {
      let set = listeners.get(ev);
      if (!set) listeners.set(ev, (set = new Set()));
      const f = (p) => cb(p);
      set.add(f);
      return () => set.delete(f);
    },
    platform: process.platform,
  });
  // the frame being dragged by its empty space: the mouse button coming up ends it
  window.addEventListener("mouseup", () => ipcRenderer.send("eywa:drag-end"), true);
  window.addEventListener("blur", () => ipcRenderer.send("eywa:drag-end"));
} else if (location.protocol === "http:" || location.protocol === "https:") {
  // eywa's page scripts talk to eywa through this (webview2's chrome.webview in the tauri version)
  contextBridge.exposeInMainWorld("__eywaW", { postMessage: (m) => ipcRenderer.send("eywa:page-msg", String(m).slice(0, 60000)) });
  try {
    const code = ipcRenderer.sendSync("eywa:page-init");
    if (code) webFrame.executeJavaScript(code);
  } catch {
    /* not a tab (a sign-in window): nothing extra */
  }
  const ask = (kind, message, value) => ipcRenderer.sendSync("eywa:dialog", { kind, message: String(message ?? ""), value: String(value ?? ""), site: location.hostname });
  contextBridge.exposeInMainWorld("__eywaDialog", (kind, message, value) => ask(kind, message, value));
  webFrame.executeJavaScript(`(() => {
    const d = window.__eywaDialog;
    try { delete window.__eywaDialog } catch {}
    window.alert = function (m) { d("alert", m, ""); };
    window.confirm = function (m) { return d("confirm", m, "") === true; };
    window.prompt = function (m, v) { const r = d("prompt", m, v ?? ""); return typeof r === "string" ? r : null; };
  })()`);
}
