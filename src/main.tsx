import React, { useEffect, useState } from "react";
import ReactDOM from "react-dom/client";
import "./index.css";
import { Shell } from "./shell/Shell";
import { Overlay } from "./overlay/Overlay";
import { Uninstall } from "./pages/Uninstall";
import { Pages } from "./pages/Pages";
import { useTheme } from "./lib/themes";
import { on } from "./lib/api";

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
      if (!(e.target as HTMLElement).closest("input,textarea")) e.preventDefault();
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

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
