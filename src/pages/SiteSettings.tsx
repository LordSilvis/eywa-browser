// settings → one site (eywa://settings/site?host=…): what it may do, its shields and its data. like brave's / chrome's page
import { useEffect, useState } from "react";
import * as L from "lucide-react";
import { invoke, on, type Settings } from "@/lib/api";
import { Select } from "@/lib/Select";
import { Favicon, Switch } from "@/lib/ui";

type Perm = { kind: string; name: string; icon: typeof L.Camera; def: "ask" | "allow" | "block"; what: string };

/** every permission a site can get. "def" = what happens when you never decided */
export const SITE_PERMS: Perm[] = [
  { kind: "location", name: "Location", icon: L.MapPin, def: "ask", what: "Where you are" },
  { kind: "camera", name: "Camera", icon: L.Video, def: "ask", what: "Your webcam" },
  { kind: "microphone", name: "Microphone", icon: L.Mic, def: "ask", what: "Your microphone" },
  { kind: "notifications", name: "Notifications", icon: L.Bell, def: "ask", what: "Pop-up messages on your desktop" },
  { kind: "sensors", name: "Motion sensors", icon: L.Activity, def: "ask", what: "Movement and orientation of your device" },
  { kind: "downloads", name: "Automatic downloads", icon: L.Download, def: "ask", what: "Several files at once" },
  { kind: "files", name: "File editing", icon: L.FilePen, def: "ask", what: "Changing files and folders you pick" },
  { kind: "fonts", name: "Fonts", icon: L.Type, def: "ask", what: "The fonts on your PC" },
  { kind: "midi", name: "MIDI devices", icon: L.Piano, def: "ask", what: "Full control of music devices" },
  { kind: "windows", name: "Window management", icon: L.AppWindow, def: "ask", what: "Placing windows on your screens" },
  { kind: "popups", name: "Pop-ups and new windows", icon: L.SquareArrowOutUpRight, def: "allow", what: "Opening new tabs on its own" },
  { kind: "javascript", name: "JavaScript", icon: L.Code, def: "allow", what: "Running scripts (most sites need this)" },
];

const LABEL = { ask: "Ask", allow: "Allow", block: "Block" } as const;

export function siteFromHash() {
  const q = location.hash.split("?")[1] ?? "";
  return (new URLSearchParams(q).get("host") ?? "").toLowerCase().replace(/^www\./, "").replace(/[^a-z0-9.:-]/g, "");
}

export function SiteSettings({ s, set }: { s: Settings; set: (p: Partial<Settings>) => void }) {
  const [host, setHost] = useState(siteFromHash);
  const [sh, setSh] = useState<{ site: string | null; siteOn: boolean } | null>(null);
  const [cleared, setCleared] = useState<"no" | "busy" | "done">("no");
  useEffect(() => {
    const f = () => setHost(siteFromHash());
    window.addEventListener("hashchange", f);
    return () => window.removeEventListener("hashchange", f);
  }, []);
  useEffect(() => {
    if (!host) return;
    const load = () => invoke<{ site: string | null; siteOn: boolean }>("shields_info", { url: `https://${host}/` }).then(setSh).catch(() => {});
    load();
    return on<unknown>("settings", load);
  }, [host]);
  if (!host) return <p className="text-fg/60">No site picked.</p>;
  const perms = s.permissions ?? {};
  const key = (k: string) => `${host}|${k}`;
  const value = (p: Perm): "default" | "allow" | "block" => {
    const v = perms[key(p.kind)] ?? (p.kind === "location" ? perms[key("geolocation")] : undefined);
    return v === undefined ? "default" : v ? "allow" : "block";
  };
  const put = (p: Perm, v: "default" | "allow" | "block") => {
    const next = { ...perms };
    delete next[key(p.kind)];
    if (v !== "default") next[key(p.kind)] = v === "allow";
    set({ permissions: next });
  };
  const changed = SITE_PERMS.some((p) => value(p) !== "default");
  const apps = Object.entries(perms).filter(([k]) => k.startsWith(`${host}|app:`));
  const back = () => (history.length > 1 ? history.back() : invoke("go", { input: "eywa://settings/privacy" }));
  return (
    <div className="site-page">
      <div className="mb-6 flex items-center gap-3">
        <button className="site-back" title="Back" onClick={back}>
          <L.ArrowLeft size={17} />
        </button>
        <span className="grid h-10 w-10 place-items-center rounded-xl bg-fg/[0.06]">
          <Favicon url={`https://${host}/`} size={22} />
        </span>
        <div className="min-w-0">
          <h1 className="truncate text-[24px] font-semibold tracking-[-0.02em]">{host}</h1>
          <p className="text-[12.5px] text-fg/50">What this site may do, and what it keeps on your PC</p>
        </div>
      </div>

      <p className="settings-label">Usage</p>
      <div className="card divide-y divide-fg/10">
        <div className="flex items-center gap-4 px-4 py-3.5">
          <L.ShieldCheck size={18} className="text-fg/70" />
          <div className="min-w-0 flex-1">
            <p className="text-[13.5px]">Shields</p>
            <p className="text-[12px] text-fg/50">Blocks ads and trackers on {host}</p>
          </div>
          <Switch on={sh ? sh.siteOn : true} label="Shields" onChange={() => sh?.site && invoke("shields_site", { site: sh.site, on: !sh.siteOn })} />
        </div>
        <div className="flex items-center gap-4 px-4 py-3.5">
          <L.Database size={18} className="text-fg/70" />
          <div className="min-w-0 flex-1">
            <p className="text-[13.5px]">Cookies and site data</p>
            <p className="text-[12px] text-fg/50">Clearing it signs you out of {host}</p>
          </div>
          <button
            className="btn"
            disabled={cleared === "busy"}
            onClick={async () => {
              setCleared("busy");
              await invoke("site_clear", { id: null, origin: `https://${host}` }).catch(() => {});
              await invoke("site_clear", { id: null, origin: `https://www.${host}` }).catch(() => {});
              setCleared("done");
            }}
          >
            {cleared === "done" ? <L.Check size={15} style={{ color: "var(--accent)" }} /> : <L.Trash2 size={14} />} {cleared === "done" ? "Cleared" : "Clear data"}
          </button>
        </div>
      </div>

      <div className="mt-7 flex items-center">
        <p className="settings-label !mb-0 flex-1">Permissions</p>
        <button className="pill-outline" disabled={!changed} onClick={() => set({ permissions: Object.fromEntries(Object.entries(perms).filter(([k]) => !k.startsWith(`${host}|`))) })}>
          Reset permissions
        </button>
      </div>
      <div className="card mt-3 divide-y divide-fg/10">
        {SITE_PERMS.map((p, i) => {
          const v = value(p);
          return (
            <div key={p.kind} className="site-perm stagger flex items-center gap-4 px-4 py-3" style={{ animationDelay: `${i * 22}ms` }}>
              <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-full ${v === "allow" ? "bg-emerald-400/12 text-emerald-300" : v === "block" ? "bg-red-400/12 text-red-300" : "bg-fg/[0.06] text-fg/70"}`}>
                <p.icon size={16} />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-[13.5px]">{p.name}</p>
                <p className="truncate text-[12px] text-fg/45">{p.what}</p>
              </div>
              <Select
                width={190}
                value={v}
                options={[
                  { id: "default", name: `${LABEL[p.def]} (default)` },
                  { id: "allow", name: "Allow" },
                  { id: "block", name: "Block" },
                ]}
                onChange={(x) => put(p, x)}
              />
            </div>
          );
        })}
      </div>

      {apps.length > 0 && (
        <>
          <p className="settings-label mt-7">Apps it may open</p>
          <div className="card divide-y divide-fg/10">
            {apps.map(([k, allow]) => (
              <div key={k} className="flex items-center gap-4 px-4 py-3">
                <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-full ${allow ? "bg-emerald-400/12 text-emerald-300" : "bg-red-400/12 text-red-300"}`}>
                  <L.AppWindowMac size={16} />
                </span>
                <p className="min-w-0 flex-1 truncate text-[13.5px]">{appName(k.split("|app:")[1] ?? "")}</p>
                <Select
                  width={150}
                  value={allow ? "allow" : "block"}
                  options={[
                    { id: "allow", name: "Open it" },
                    { id: "block", name: "Never" },
                  ]}
                  onChange={(v) => set({ permissions: { ...perms, [k]: v === "allow" } })}
                />
                <button className="ib" title="Forget (ask again)" onClick={() => set({ permissions: Object.fromEntries(Object.entries(perms).filter(([x]) => x !== k)) })}>
                  <L.X size={15} />
                </button>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

const appName = (scheme: string) =>
  scheme
    .split(/[-_.+]/)
    .filter(Boolean)
    .map((w) => w[0].toUpperCase() + w.slice(1))
    .join(" ");
