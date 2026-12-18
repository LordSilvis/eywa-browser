import React, { useEffect, useState } from "react";
import ReactDOM from "react-dom/client";
import "./index.css";
import "./chromium.css";
import "./chromium-light.css";
import { Shell } from "./shell/Shell";
import { Overlay } from "./overlay/Overlay";
import { Uninstall } from "./pages/Uninstall";
import { Pages } from "./pages/Pages";
import { useTheme } from "./lib/themes";
import { invoke, on, type Settings } from "./lib/api";
import { startTranslating, uiLang } from "./lib/i18n";
import { customOf } from "./lib/custom";
import { applyZoom } from "./lib/uiscale";
import { installTips } from "./shell/tips";

// eywa chromium (the beta on its own chromium) wears chromium's design: settings, pages, menus, popups (chromium.css).
// the preview in a normal browser can ask for it with ?engine=chromium
if (typeof window !== "undefined" && ("eywa" in window || new URLSearchParams(location.search).get("engine") === "chromium")) document.documentElement.dataset.engine = "chromium";

// the frame's buttons get comet's tooltips instead of windows' grey box
if (typeof location !== "undefined" && location.hash.startsWith("#/shell")) installTips();

// lag: the frame's endless little animations (light lines, comets, pulsing bits) stop while eywa is minimised or
// hidden behind other windows (not on blur: clicking into a page blurs the frame, and a tab opening mid-way would
// freeze). html.eywa-idle in index.css
document.addEventListener("visibilitychange", () => document.documentElement.classList.toggle("eywa-idle", document.hidden));

/** the link preview bubble rust shows bottom-left of the page */
function StatusBubble() {
  const [t, setT] = useState("");
  useEffect(() => on<string>("status", setT), []);
  if (!t) return null;
  return <div className="status-bubble">{t}</div>;
}

/** index.html#/shell = the browser frame, #/overlay = the popup layer, everything else = one of our pages in a tab */
function route() {
  return location.hash.replace(/^#\/?/, "").split(/[?/]/)[0] || "newtab";
}

function App() {
  useTheme();
  const [r, setR] = useState(route);
  useEffect(() => {
    const f = () => setR(route());
    window.addEventListener("hashchange", f);
    return () => window.removeEventListener("hashchange", f);
  }, []);
  useEffect(() => {
    document.body.className = r === "overlay" || r === "status" || r === "uninstall" ? "overlay-body" : r === "shell" ? "" : "page-body";
  }, [r]);
  // no browser context menu / reload keys on our frame
  useEffect(() => {
    if (r !== "shell" && r !== "overlay") return;
    const f = (e: MouseEvent) => {
      const field = (e.target as HTMLElement).closest("input,textarea");
      if (!field) return e.preventDefault();
      // the address bar and other fields in the frame get eywa's own edit menu, not edge's
      if (r === "shell") {
        e.preventDefault();
        window.dispatchEvent(new CustomEvent("eywa-edit-menu", { detail: { x: e.clientX, y: e.clientY } }));
      }
    };
    window.addEventListener("contextmenu", f);
    return () => window.removeEventListener("contextmenu", f);
  }, [r]);
  if (r === "shell") return <Shell />;
  if (r === "overlay") return <Overlay />;
  if (r === "status") return <StatusBubble />;
  if (r === "uninstall") return <Uninstall />;
  return <Pages page={r} />;
}

// eywa's language: set once at the start, a change reloads every eywa view (cheap, they're small)
let langPref: string | undefined;
let langKey: string | undefined;
invoke<Settings>("settings_get")
  .then((s) => {
    applyZoom(s);
    langPref = customOf(s).uiLang ?? "auto";
    langKey = langPref + "|" + (s.languages?.[0] ?? "");
    startTranslating(uiLang(langPref, s.languages));
  })
  .catch(() => startTranslating(uiLang(null)));
on<Settings>("settings", (s) => {
  applyZoom(s);
  const now = (customOf(s).uiLang ?? "auto") + "|" + (s.languages?.[0] ?? "");
  if (langKey !== undefined && now !== langKey) location.reload();
});

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
