// eywa://settings — sections on the left like other browsers' settings
import { useEffect, useRef, useState } from "react";
import {
  ArrowCounterClockwise,
  BookmarkSimple,
  Broom,
  CheckCircle,
  Compass,
  GearSix,
  House,
  ImageSquare,
  Info,
  MagnifyingGlass,
  PaintBrush,
  PuzzlePiece,
  ShieldCheck,
  SidebarSimple,
  Rows,
  ChartBar,
  ArrowCircleUp,
  ArrowsOutSimple,
  CircleHalf,
  Cookie,
  Lightning,
  X,
} from "@phosphor-icons/react";
import { invoke, SEARCH_ENGINES, type Settings } from "@/lib/api";
import { useSettings } from "@/lib/hooks";
import { background, setWallpaper, THEMES, useWallpaper, type Theme } from "@/lib/themes";
import { CometMark, Switch } from "@/lib/ui";

const SECTIONS = [
  { id: "start", name: "Get started", icon: Compass },
  { id: "appearance", name: "Appearance", icon: PaintBrush },
  { id: "shields", name: "Shields", icon: ShieldCheck },
  { id: "search", name: "Search engine", icon: MagnifyingGlass },
  { id: "privacy", name: "Privacy", icon: Broom },
  { id: "extensions", name: "Extensions", icon: PuzzlePiece },
  { id: "about", name: "About eywa", icon: Info },
] as const;

function sectionFromHash() {
  const sub = location.hash.replace(/^#\/?settings\/?/, "").split(/[?/]/)[0];
  return SECTIONS.some((s) => s.id === sub) ? sub : "start";
}

export function SettingsPage() {
  const [s, set] = useSettings();
  const [sec, setSec] = useState(sectionFromHash);
  useEffect(() => {
    const f = () => setSec(sectionFromHash());
    window.addEventListener("hashchange", f);
    return () => window.removeEventListener("hashchange", f);
  }, []);
  if (!s) return null;
  const go = (id: string) => {
    if (id === "extensions") return invoke("go", { input: "eywa://extensions" });
    if (id === "shields") return invoke("go", { input: "eywa://shields" });
    history.replaceState(null, "", `#/settings/${id}`);
    setSec(id);
  };
  return (
    <div className="flex min-h-screen" style={{ background: "var(--page)" }}>
      <nav className="sticky top-0 h-screen w-[230px] shrink-0 border-r px-3 py-6" style={{ borderColor: "var(--line)" }}>
        <p className="mb-4 flex items-center gap-2 px-3 text-[18px] font-semibold">
          <GearSix size={20} /> Settings
        </p>
        {SECTIONS.map((x) => (
          <button key={x.id} onClick={() => go(x.id)} className={`row mb-0.5 w-full text-left text-[13.5px] ${sec === x.id ? "sel font-semibold" : ""}`} style={sec === x.id ? { color: "var(--accent)" } : undefined}>
            <x.icon size={17} />
            {x.name}
          </button>
        ))}
      </nav>
      <main className="min-w-0 flex-1 px-10 py-8">
        <div className="max-w-[760px]">
          {sec === "start" && <Start s={s} set={set} />}
          {sec === "appearance" && <Appearance s={s} set={set} />}
          {sec === "search" && <Search s={s} set={set} />}
          {sec === "privacy" && <Privacy s={s} set={set} />}
          {sec === "about" && <About />}
        </div>
      </main>
    </div>
  );
}

type P = { s: Settings; set: (p: Partial<Settings>) => void };

function H({ children }: { children: React.ReactNode }) {
  return <h2 className="mb-3 mt-8 text-[15px] font-semibold first:mt-0">{children}</h2>;
}
function Row({ icon, title, sub, children }: { icon?: React.ReactNode; title: string; sub?: string; children?: React.ReactNode }) {
  return (
    <div className="flex items-center gap-4 px-4 py-3.5">
      {icon && <span className="text-fg/60">{icon}</span>}
      <div className="min-w-0 flex-1">
        <p className="text-[13.5px]">{title}</p>
        {sub && <p className="mt-0.5 text-[12px] text-fg/50">{sub}</p>}
      </div>
      {children}
    </div>
  );
}

function Start({ s, set }: P) {
  const [asked, setAsked] = useState(false);
  return (
    <>
      <H>Get started</H>
      <div className="card divide-y divide-fg/10">
        <Row icon={<CometMark size={18} />} title="Make eywa your default browser" sub="Windows opens its Default apps page, pick eywa under Web browser.">
          <button
            className="btn primary"
            onClick={() => {
              invoke("make_default");
              setAsked(true);
            }}
          >
            {asked ? "Opened Windows settings" : "Make default"}
          </button>
        </Row>
        <Row icon={<ArrowCounterClockwise size={18} />} title="Open the tabs from last time" sub="Otherwise eywa starts with a new tab.">
          <Switch on={s.restore_session} onChange={(v) => set({ restore_session: v })} />
        </Row>
      </div>
      <H>Import</H>
      <div className="card">
        <Row icon={<BookmarkSimple size={18} />} title="Bookmarks from another browser" sub="Export them there as an HTML file (Bookmarks → Export), then pick the file here.">
          <ImportBookmarks />
        </Row>
      </div>
    </>
  );
}

/** reads a "bookmarks.html" export (the format every browser uses) */
function ImportBookmarks() {
  const ref = useRef<HTMLInputElement>(null);
  const [done, setDone] = useState<number | null>(null);
  return (
    <>
      <input
        ref={ref}
        type="file"
        accept=".html,.htm"
        className="hidden"
        onChange={async (e) => {
          const f = e.target.files?.[0];
          if (!f) return;
          const doc = new DOMParser().parseFromString(await f.text(), "text/html");
          const have = new Set((await invoke<{ url: string }[]>("bookmarks")).map((b) => b.url));
          let n = 0;
          for (const a of Array.from(doc.querySelectorAll("a[href]")).slice(0, 5000)) {
            const url = a.getAttribute("href") ?? "";
            if (!/^https?:\/\//.test(url) || have.has(url)) continue;
            have.add(url);
            await invoke("bookmark_toggle", { url, title: (a.textContent ?? "").trim().slice(0, 200) });
            n++;
          }
          setDone(n);
          e.target.value = "";
        }}
      />
      <button className="btn" onClick={() => ref.current?.click()}>
        {done == null ? "Choose file" : `Imported ${done}`}
      </button>
    </>
  );
}

const GROUPS: Theme["group"][] = ["eywa", "Game worlds", "Plain", "Colour", "Block worlds", "Brick worlds"];

function Appearance({ s, set }: P) {
  const wall = useWallpaper();
  const file = useRef<HTMLInputElement>(null);
  const [err, setErr] = useState<string | null>(null);
  return (
    <>
      <H>Theme</H>
      {GROUPS.map((g) => (
        <div key={g} className="mb-5">
          <p className="mb-2 text-[12px] font-semibold text-fg/50">{g}</p>
          <div className="grid grid-cols-3 gap-3 sm:grid-cols-4">
            {THEMES.filter((t) => t.group === g).map((t) => (
              <ThemeCard key={t.id} t={t} on={s.theme === t.id} pick={() => set({ theme: t.id })} />
            ))}
          </div>
        </div>
      ))}

      <H>New tab picture</H>
      <div className="card">
        <Row icon={<ImageSquare size={18} />} title="Your own picture" sub={wall ? "Shown on every new tab instead of the theme's picture." : "Any picture from your computer. It stays on this computer."}>
          <input
            ref={file}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (!f) return;
              setErr(null);
              try {
                setWallpaper(await shrink(f));
              } catch {
                setErr("That picture couldn't be used.");
              }
            }}
          />
          {wall && (
            <button className="btn" onClick={() => setWallpaper(null)}>
              Remove
            </button>
          )}
          <button className="btn primary" onClick={() => file.current?.click()}>
            {wall ? "Change" : "Choose picture"}
          </button>
        </Row>
        {err && <p className="px-4 pb-3 text-[12px] text-red-400">{err}</p>}
      </div>

      <H>Layout</H>
      <div className="card divide-y divide-fg/10">
        <Row icon={<Rows size={18} />} title="Tabs" sub="In a row on top, or as a list on the left.">
          <div className="flex rounded-lg bg-fg/[0.06] p-0.5">
            {(["top", "side"] as const).map((v) => (
              <button key={v} onClick={() => set({ tabs: v })} className={`h-7 rounded-md px-3 text-[12.5px] ${s.tabs === v ? "bg-fg/15 font-semibold" : "text-fg/60"}`}>
                {v === "top" ? "On top" : "On the left"}
              </button>
            ))}
          </div>
        </Row>
        {s.tabs === "side" && (
          <Row icon={<SidebarSimple size={18} />} title="Small tab list" sub="Only the icons. Ctrl+B switches.">
            <Switch on={s.sidebar_collapsed} onChange={(v) => set({ sidebar_collapsed: v })} />
          </Row>
        )}
        <Row icon={<BookmarkSimple size={18} />} title="Bookmarks bar">
          <Switch on={s.show_bookmarks_bar} onChange={(v) => set({ show_bookmarks_bar: v })} />
        </Row>
        <Row icon={<House size={18} />} title="Home button">
          <Switch on={s.show_home} onChange={(v) => set({ show_home: v })} />
        </Row>
        <Row icon={<ChartBar size={18} />} title="Shields stats on the new tab">
          <Switch on={s.show_stats} onChange={(v) => set({ show_stats: v })} />
        </Row>
        <Row icon={<ArrowsOutSimple size={18} />} title="Compact mode" sub="Tabs and address bar hide until the mouse touches the top (or left) edge.">
          <Switch on={s.compact} onChange={(v) => set({ compact: v })} />
        </Row>
        <Row icon={<CircleHalf size={18} />} title="Websites" sub="Sites that support it switch to a dark or light look.">
          <div className="flex rounded-lg bg-fg/[0.06] p-0.5">
            {(["auto", "dark", "light"] as const).map((v) => (
              <button key={v} onClick={() => set({ site_theme: v })} className={`h-7 rounded-md px-3 text-[12.5px] ${s.site_theme === v ? "bg-fg/15 font-semibold" : "text-fg/60"}`}>
                {v === "auto" ? "Like Windows" : v === "dark" ? "Dark" : "Light"}
              </button>
            ))}
          </div>
        </Row>
      </div>
    </>
  );
}

/** pictures get scaled down to 2560 px wide jpegs so they fit in storage */
async function shrink(f: File): Promise<string> {
  const img = await createImageBitmap(f);
  const scale = Math.min(1, 2560 / img.width);
  const c = document.createElement("canvas");
  c.width = Math.round(img.width * scale);
  c.height = Math.round(img.height * scale);
  c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL("image/jpeg", 0.85);
}

function ThemeCard({ t, on, pick }: { t: Theme; on: boolean; pick: () => void }) {
  const bg = background(t, null);
  return (
    <button onClick={pick} className={`overflow-hidden rounded-xl border-2 text-left transition-colors ${on ? "" : "border-transparent hover:border-fg/20"}`} style={on ? { borderColor: "var(--accent)" } : undefined}>
      {/* a tiny browser: tab strip, toolbar, the new tab picture */}
      <div className="h-[86px]" style={{ background: t.strip }}>
        <div className="flex h-3 items-end gap-1 px-1.5">
          <span className="h-2 w-8 rounded-t-sm" style={{ background: t.toolbar }} />
          <span className="h-2 w-6 rounded-t-sm opacity-40" style={{ background: t.toolbar }} />
        </div>
        <div className="flex h-4 items-center px-1.5" style={{ background: t.toolbar }}>
          <span className="h-2 flex-1 rounded-full" style={{ background: t.field }} />
          <span className="ml-1 h-2 w-2 rounded-full" style={{ background: t.accent }} />
        </div>
        <div className={`h-[62px] ${bg.pixelated ? "pixelated" : ""}`} style={{ background: bg.css }} />
      </div>
      <p className="flex items-center gap-1.5 bg-fg/[0.04] px-2.5 py-2 text-[12.5px]">
        {on && <CheckCircle size={14} weight="fill" style={{ color: "var(--accent)" }} />}
        {t.name}
      </p>
    </button>
  );
}

function Search({ s, set }: P) {
  return (
    <>
      <H>Search engine</H>
      <p className="mb-3 text-[13px] text-fg/55">Used when you type something that isn't a web address.</p>
      <div className="card divide-y divide-fg/10">
        {SEARCH_ENGINES.map((e) => (
          <label key={e.id} className="flex cursor-default items-center gap-3 px-4 py-3">
            <input type="radio" name="engine" checked={s.search === e.id} onChange={() => set({ search: e.id })} style={{ accentColor: "var(--accent)" }} />
            <span className="flex-1 text-[13.5px]">{e.name}</span>
            <span className="text-[12px] text-fg/40">{e.url.replace(/^https:\/\//, "").split("?")[0]}</span>
          </label>
        ))}
      </div>
    </>
  );
}

function Privacy({ s, set }: P) {
  const [cookies, setCookies] = useState(true);
  const [cache, setCache] = useState(true);
  const [hist, setHist] = useState(false);
  const [state, setState] = useState<"idle" | "busy" | "done" | "failed">("idle");
  const opts: [string, string, boolean, (b: boolean) => void][] = [
    ["Cookies and site data", "Signs you out of most sites.", cookies, setCookies],
    ["Cached pictures and files", "Pages load a bit slower the first time again.", cache, setCache],
    ["History", "Every page in eywa://history.", hist, setHist],
  ];
  return (
    <>
      <H>Clear browsing data</H>
      <div className="card">
        {opts.map(([title, sub, v, f]) => (
          <label key={title} className="flex cursor-default items-center gap-3 px-4 py-3">
            <input type="checkbox" checked={v} onChange={(e) => f(e.target.checked)} style={{ accentColor: "var(--accent)" }} />
            <span className="flex-1">
              <span className="block text-[13.5px]">{title}</span>
              <span className="block text-[12px] text-fg/50">{sub}</span>
            </span>
          </label>
        ))}
        <div className="flex items-center justify-end gap-3 border-t border-fg/10 px-4 py-3">
          {state === "done" && <span className="text-[12.5px] text-fg/60">Cleared.</span>}
          {state === "failed" && <span className="text-[12.5px] text-red-400">Couldn't clear everything. Open a tab and try again.</span>}
          <button
            className="btn primary"
            disabled={state === "busy" || (!cookies && !cache && !hist)}
            onClick={async () => {
              setState("busy");
              let ok = true;
              if (hist) await invoke("history_delete", { id: null }).catch(() => (ok = false));
              if (cookies || cache) ok = (await invoke<boolean>("clear_data", { cookies, cache }).catch(() => false)) && ok;
              setState(ok ? "done" : "failed");
            }}
          >
            {state === "busy" ? "Clearing…" : "Clear data"}
          </button>
        </div>
      </div>
      <H>Shields</H>
      <div className="card divide-y divide-fg/10">
        <Row icon={<ShieldCheck size={18} />} title="Block ads and trackers" sub="On every site. You can lower shields per site from the toolbar.">
          <Switch on={s.shields} onChange={(v) => set({ shields: v })} />
        </Row>
        <Row icon={<Cookie size={18} />} title="Block cookie banners" sub="Hides most “we use cookies” popups (extra filter lists).">
          <Switch on={s.block_cookie_banners} onChange={(v) => set({ block_cookie_banners: v })} />
        </Row>
      </div>
      <H>Performance</H>
      <div className="card">
        <Row icon={<Lightning size={18} />} title="Memory saver" sub="Tabs you haven't opened for 15 minutes sleep and wake up when you click them.">
          <Switch on={s.memory_saver} onChange={(v) => set({ memory_saver: v })} />
        </Row>
      </div>
      <H>Site permissions</H>
      <div className="card p-1.5">
        {Object.keys(s.permissions).length === 0 && <p className="px-3 py-3 text-[13px] text-fg/50">Nothing yet. When a site asks for your camera, location and so on, your answer shows up here.</p>}
        {Object.entries(s.permissions).map(([key, allow]) => {
          const [site, kind] = key.split("|");
          return (
            <div key={key} className="row">
              <span className="min-w-0 flex-1 truncate text-[13px]">
                {site} <span className="text-fg/45">· {kind}</span>
              </span>
              <span className={`text-[12px] ${allow ? "text-emerald-500" : "text-red-400"}`}>{allow ? "allowed" : "blocked"}</span>
              <button
                className="ib !h-7 !w-7"
                title="Forget (the site asks again)"
                onClick={() => {
                  const next = { ...s.permissions };
                  delete next[key];
                  set({ permissions: next });
                }}
              >
                <X size={13} />
              </button>
            </div>
          );
        })}
      </div>
    </>
  );
}

function About() {
  const [info, setInfo] = useState<{ version: string } | null>(null);
  const [up, setUp] = useState<"idle" | "checking" | "none" | { version: string } | "error">("idle");
  useEffect(() => {
    invoke<{ version: string }>("app_info").then(setInfo).catch(() => {});
  }, []);
  return (
    <>
      <H>About eywa</H>
      <div className="card">
        <Row icon={<CometMark size={22} />} title={`eywa ${info?.version ?? ""}`} sub="Runs on Microsoft Edge WebView2. Ad blocking by adblock-rust.">
          {typeof up === "object" ? (
            <button className="btn primary" onClick={() => invoke("update_install")}>
              <ArrowCircleUp size={15} /> Update to {up.version}
            </button>
          ) : (
            <button
              className="btn"
              disabled={up === "checking"}
              onClick={async () => {
                setUp("checking");
                try {
                  const u = await invoke<{ version: string } | null>("update_check");
                  setUp(u ?? "none");
                } catch {
                  setUp("error");
                }
              }}
            >
              {up === "checking" ? "Checking…" : up === "none" ? "Up to date" : up === "error" ? "Couldn't check" : "Check for updates"}
            </button>
          )}
        </Row>
      </div>
      <p className="mt-3 text-[12px] text-fg/45">eywa looks for updates by itself a little after it starts and every few hours.</p>
    </>
  );
}
