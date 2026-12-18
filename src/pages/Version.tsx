// eywa://version (chrome://version) and eywa://urls (chrome://chrome-urls), laid out like chromium's pages
import { useEffect, useState } from "react";
import { inElectron, invoke } from "@/lib/api";
import { CometMark } from "@/lib/ui";
import { CrToolbar } from "./CrToolbar";

type V = { eywa: string; channel: string; chromium: string; v8: string; electron: string; node: string; os: string; userAgent: string; commandLine: string; executable: string; profile: string };

export function VersionPage() {
  const [v, setV] = useState<V | null>(null);
  const [info, setInfo] = useState<{ version: string; os: string } | null>(null);
  useEffect(() => {
    if (inElectron) invoke<V>("version_info").then(setV).catch(() => {});
    else invoke<{ version: string; os: string }>("app_info").then(setInfo).catch(() => {});
  }, []);
  const rows: [string, string][] = v
    ? [
        ["Eywa Chromium", `${v.eywa} (${v.channel})`],
        ["Chromium", v.chromium],
        ["Electron", v.electron],
        ["JavaScript", `V8 ${v.v8}`],
        ["Node", v.node],
        ["OS", v.os],
        ["User agent", v.userAgent],
        ["Command line", v.commandLine],
        ["Executable path", v.executable],
        ["Profile path", v.profile],
      ]
    : info
      ? [
          ["Eywa", info.version],
          ["OS", info.os],
          ["Engine", "The system's web view (WebView2 / WebKitGTK)"],
        ]
      : [];
  return (
    <div className="lib-page cr-version relative min-h-screen" style={{ background: "var(--strip)" }}>
      <CrToolbar title="About version" />
      <main className="mx-auto max-w-[860px] px-6 pb-16 pt-10">
        <div className="mb-8 flex items-center gap-4">
          <CometMark size={44} />
          <div>
            <p className="text-[20px] font-medium">{v ? "Eywa Chromium" : "Eywa"}</p>
            <p className="text-[13px] text-fg/55">Built on open source: Chromium (The Chromium Authors), Electron and many more.</p>
          </div>
        </div>
        <table className="cr-version-table">
          <tbody>
            {rows.map(([k, val]) => (
              <tr key={k}>
                <td>{k}</td>
                <td className="select-text">{val}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </main>
    </div>
  );
}

const URLS: [string, string][] = [
  ["eywa://bookmarks", "Bookmarks"],
  ["eywa://downloads", "Downloads"],
  ["eywa://extensions", "Extensions"],
  ["eywa://extensions/shortcuts", "Extension shortcuts"],
  ["eywa://flags", "Experiments"],
  ["eywa://gpu", "Graphics"],
  ["eywa://history", "History"],
  ["eywa://media", "Media"],
  ["eywa://newtab", "New tab"],
  ["eywa://passwords", "Password manager"],
  ["eywa://reading", "Reading list"],
  ["eywa://settings", "Settings"],
  ["eywa://shields", "Shields"],
  ["eywa://switch", "Eywa Chromium (switch)"],
  ["eywa://taskmanager", "Task manager"],
  ["eywa://urls", "This list"],
  ["eywa://version", "About version"],
  ["eywa://whats-new", "What's new"],
];

export function UrlsPage() {
  return (
    <div className="lib-page cr-version relative min-h-screen" style={{ background: "var(--strip)" }}>
      <CrToolbar title="Eywa URLs" />
      <main className="mx-auto max-w-[680px] px-6 pb-16 pt-8">
        <h2 className="mb-4 text-[16px] font-medium">List of Eywa URLs</h2>
        <ul className="cr-urls">
          {URLS.filter(([u]) => inElectron || !["eywa://flags", "eywa://gpu", "eywa://taskmanager", "eywa://reading", "eywa://passwords"].includes(u)).map(([u, name]) => (
            <li key={u}>
              <button className="cr-ext-link" onClick={() => invoke("go", { input: u })}>
                {u}
              </button>
              <span className="text-fg/50"> · {name}</span>
            </li>
          ))}
        </ul>
        <p className="mt-6 text-[13px] text-fg/50">chrome:// and comet:// addresses for these pages open them in Eywa too.</p>
      </main>
    </div>
  );
}
