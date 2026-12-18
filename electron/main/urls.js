// eywa's own pages are the react app, served from eywa-app://app/ (or vite while developing).
// in the address bar they're eywa://settings, eywa://newtab …
const DEV = process.env.EYWA_DEV === "1";
const BASE = DEV ? "http://localhost:1420/index.html" : "eywa-app://app/index.html";

/** "settings/you" → the address that loads it */
function pageUrl(page) {
  return `${BASE}#/${String(page).replace(/^\/+/, "")}`;
}

/** one of our pages? → its name ("settings/you"), else null */
function internalPage(url) {
  if (!url) return null;
  const ours = url.startsWith("eywa-app://app/") || (DEV && url.startsWith("http://localhost:1420/"));
  if (!ours) return null;
  const hash = url.split("#")[1] ?? "";
  return hash.replace(/^\/+/, "").replace(/\/+$/, "") || "newtab";
}

/** an address from our own pages (they may ask eywa for things), never from websites */
function isOwn(url) {
  return internalPage(url) != null;
}

const NEWTABS = /^(chrome|edge|brave|opera|vivaldi):\/\/(newtab|new-tab-page)|^about:(newtab|home)$|^chrome-search:/i;

/** what was typed in the address bar → an address */
function resolveInput(input, store, priv) {
  const t = String(input ?? "").trim();
  if (t.startsWith("eywa://")) return `eywa://${t.slice(7).replace(/\/+$/, "")}`;
  if (!t || /\s/.test(t)) return store.searchUrl(t, priv);
  if (NEWTABS.test(t)) return "eywa://newtab";
  // chrome://settings, comet://downloads … → eywa's page of the same kind
  const cr = /^(chrome|comet|edge|brave|about):\/{0,2}([a-z-]+)(\/.*)?$/i.exec(t);
  if (cr) {
    const map = { "chrome-urls": "urls", "about": "urls", "password-manager": "passwords", "settings": "settings", "extensions": "extensions", "downloads": "downloads", "history": "history", "bookmarks": "bookmarks", "version": "version", "flags": "flags", "gpu": "gpu", "taskmanager": "taskmanager", "reading-list": "reading", "profile-picker": "profile-picker" };
    const page = map[cr[2].toLowerCase()];
    if (page) return `eywa://${page}${page === "settings" || page === "extensions" ? (cr[3] ?? "").replace(/\/+$/, "") : ""}`;
  }
  if (/^view-source:https?:/i.test(t)) return t;
  if (/^(https?|file|chrome-extension):/i.test(t)) {
    try {
      return new URL(t).toString();
    } catch {
      /* fall through */
    }
  }
  if ((t.includes(".") || t.startsWith("localhost")) && !t.endsWith(".")) {
    const local = /^(localhost|127\.|192\.168\.|10\.)/.test(t);
    try {
      const u = new URL(`${local ? "http" : "https"}://${t}`);
      if (u.hostname.includes(".") || u.hostname === "localhost") return u.toString();
    } catch {
      /* a search */
    }
  }
  return store.searchUrl(t, priv);
}

module.exports = { DEV, BASE, pageUrl, internalPage, isOwn, resolveInput };
