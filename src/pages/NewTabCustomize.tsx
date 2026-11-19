// the gear on the new tab: a "customize" window right on the page (like brave's), no trip to settings.
// background (eywa pictures, your own, colours, gradients), layout, search, sites, clock and cards
import { useEffect, useRef, useState } from "react";
import * as L from "lucide-react";
import { SEARCH_ENGINES, type Settings } from "@/lib/api";
import { useSettings } from "@/lib/hooks";
import { customOf, type Custom } from "@/lib/custom";
import { background, NT_LAYOUTS, setLook, setWallpaper, THEMES, useLook, useWallpaper, type NtLayout } from "@/lib/themes";
import { Switch } from "@/lib/ui";
import { defaultFeeds } from "./NewTab";

/** open it from anywhere on the new tab page */
export const openCustomize = () => window.dispatchEvent(new Event("eywa-customize"));

const COLORS = ["#0b0d13", "#191a1a", "#1c1d21", "#10233d", "#1e1b4b", "#2e1065", "#3b0a2a", "#3f1d0b", "#052e2b", "#14532d", "#e9e4da", "#f4f4f5"];
const GRADIENTS = [
  "linear-gradient(135deg,#4f46e5,#c026d3)",
  "linear-gradient(135deg,#0ea5e9,#22d3ee 40%,#a78bfa)",
  "linear-gradient(160deg,#0b0d13,#1d2b53 60%,#7e57c2)",
  "linear-gradient(135deg,#f97316,#db2777)",
  "linear-gradient(160deg,#052e2b,#0f766e 55%,#5eead4)",
  "linear-gradient(135deg,#111827,#374151)",
  "radial-gradient(80% 70% at 50% 0%,#20b8cd55,transparent 70%),#191a1a",
  "linear-gradient(180deg,#fde68a,#fca5a5 50%,#c4b5fd)",
  "linear-gradient(135deg,#1e3a8a,#0f172a)",
];
const NAV = [
  { id: "bg", name: "Background", icon: L.Image },
  { id: "layout", name: "Layout", icon: L.LayoutTemplate },
  { id: "search", name: "Search", icon: L.Search },
  { id: "sites", name: "Top sites", icon: L.LayoutGrid },
  { id: "clock", name: "Clock", icon: L.Clock3 },
  { id: "cards", name: "Cards", icon: L.PanelsTopLeft },
] as const;
type Nav = (typeof NAV)[number]["id"];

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

export function CustomizeNewTab() {
  const [open, setOpen] = useState(false);
  const [nav, setNav] = useState<Nav>("bg");
  useEffect(() => {
    const f = () => setOpen(true);
    window.addEventListener("eywa-customize", f);
    return () => window.removeEventListener("eywa-customize", f);
  }, []);
  useEffect(() => {
    if (!open) return;
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [open]);
  if (!open) return null;
  return (
    <div className="nt-custom fixed inset-0 z-50 grid place-items-center bg-black/45 p-6 backdrop-blur-[2px]" onMouseDown={(e) => e.target === e.currentTarget && setOpen(false)}>
      <div className="pop-in relative flex h-[min(640px,92vh)] w-[min(920px,96vw)] overflow-hidden rounded-[22px] text-fg shadow-[0_30px_80px_-20px_rgba(0,0,0,0.7)] ring-1 ring-fg/10" style={{ background: "var(--strip)" }}>
        <nav className="w-[230px] shrink-0 px-3 py-6">
          <p className="px-3 pb-5 text-[17px] font-semibold">Customize</p>
          {NAV.map((n) => (
            <button key={n.id} onClick={() => setNav(n.id)} className={`relative mb-0.5 flex h-10 w-full items-center gap-3 rounded-xl px-3 text-left text-[14px] transition-colors ${nav === n.id ? "font-semibold" : "text-fg/70 hover:bg-fg/[0.05]"}`} style={nav === n.id ? { color: "var(--accent)", background: "color-mix(in srgb, var(--accent) 10%, transparent)" } : undefined}>
              {nav === n.id && <span className="absolute -left-3 top-2 h-6 w-[3px] rounded-full" style={{ background: "var(--accent)" }} />}
              <n.icon size={18} strokeWidth={1.75} />
              {n.name}
            </button>
          ))}
        </nav>
        <div className="m-2 ml-0 min-w-0 flex-1 overflow-y-auto rounded-[16px] px-8 py-7" style={{ background: "var(--page)" }}>
          {nav === "bg" && <Backgrounds />}
          {nav === "layout" && <Layouts />}
          {nav === "search" && <SearchPick />}
          {nav === "sites" && <Toggles keys={[["shortcuts", "Show top sites", "Your most visited sites and bookmarks."]]} title="Top sites" />}
          {nav === "clock" && <Toggles keys={[["clock", "Show the clock", "Time and date on the new tab."]]} title="Clock" />}
          {nav === "cards" && <Cards />}
        </div>
        <button className="absolute right-4 top-4 grid h-9 w-9 place-items-center rounded-full ring-1 ring-fg/15 transition-colors hover:bg-fg/10" title="Close (Esc)" onClick={() => setOpen(false)}>
          <L.X size={17} />
        </button>
      </div>
    </div>
  );
}

function Title({ children }: { children: React.ReactNode }) {
  return <h2 className="mb-5 text-[17px] font-semibold">{children}</h2>;
}

function Tile({ label, on, onClick, children }: { label: string; on?: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button onClick={onClick} className="group text-left">
      <span className={`relative block aspect-[16/10] overflow-hidden rounded-2xl ring-1 transition ${on ? "ring-2" : "ring-fg/10 group-hover:ring-fg/30"}`} style={on ? ({ ["--tw-ring-color" as string]: "var(--accent)" } as React.CSSProperties) : undefined}>
        {children}
        {on && (
          <span className="absolute bottom-2.5 right-2.5 grid h-7 w-7 place-items-center rounded-full text-black" style={{ background: "var(--accent)" }}>
            <L.Check size={15} strokeWidth={3} />
          </span>
        )}
      </span>
      <span className="mt-2.5 block text-center text-[13.5px] text-fg/80">{label}</span>
    </button>
  );
}

function Backgrounds() {
  const wall = useWallpaper();
  const look = useLook();
  const [sub, setSub] = useState<null | "eywa" | "colors" | "gradients">(null);
  const file = useRef<HTMLInputElement>(null);
  const [err, setErr] = useState<string | null>(null);
  const plain = wall === "css:none";
  const isColor = !!wall?.startsWith("css:#");
  const isGradient = !!wall?.startsWith("css:") && !isColor && !plain;
  const isPhoto = !!wall && !wall.startsWith("css:");
  const pictures = THEMES.filter((t) => !t.skin && (t.art === "comet" || /url\(|gradient/.test(background(t, null).css)));

  if (sub) {
    const items =
      sub === "eywa"
        ? pictures.map((t) => ({ key: t.id, css: background(t, null).css, label: t.name, on: !wall && look.bg === t.id, pick: () => (setWallpaper(null), setLook({ bg: t.id })) }))
        : (sub === "colors" ? COLORS : GRADIENTS).map((c, i) => ({ key: c, css: c, label: sub === "colors" ? "" : `Gradient ${i + 1}`, on: wall === `css:${c}`, pick: () => setWallpaper(`css:${c}`) }));
    return (
      <>
        <button className="mb-4 flex items-center gap-1.5 text-[13.5px] text-fg/60 hover:text-fg" onClick={() => setSub(null)}>
          <L.ChevronLeft size={16} /> Background
        </button>
        <Title>{sub === "eywa" ? "Eywa backgrounds" : sub === "colors" ? "Solid colours" : "Gradients"}</Title>
        <div className={`grid gap-4 ${sub === "colors" ? "grid-cols-4" : "grid-cols-3"}`}>
          {items.map((it) => (
            <Tile key={it.key} label={it.label} on={it.on} onClick={it.pick}>
              <span className="absolute inset-0" style={{ background: it.css }} />
            </Tile>
          ))}
        </div>
      </>
    );
  }

  return (
    <>
      <Title>Background</Title>
      <div className="card mb-6">
        <div className="flex items-center gap-4 px-4 py-3.5">
          <div className="flex-1">
            <p className="text-[14px]">Show a background</p>
            <p className="mt-0.5 text-[12px] text-fg/50">Off: just the theme's plain colour.</p>
          </div>
          <Switch on={!plain} onChange={(v) => setWallpaper(v ? null : "css:none")} />
        </div>
      </div>
      <div className={`grid grid-cols-2 gap-5 ${plain ? "pointer-events-none opacity-40" : ""}`}>
        <Tile label="Eywa backgrounds" on={!wall} onClick={() => setSub("eywa")}>
          <span className="absolute inset-0" style={{ background: background(THEMES[0], null).css }} />
        </Tile>
        <Tile label={isPhoto ? "Your picture" : "Use your own"} on={isPhoto} onClick={() => file.current?.click()}>
          {isPhoto ? (
            <span className="absolute inset-0" style={{ background: `url("${wall}") center / cover` }} />
          ) : (
            <span className="absolute inset-0 grid place-items-center bg-fg/[0.04]">
              <span className="flex flex-col items-center gap-2 text-[13px] text-fg/70">
                <L.Upload size={22} strokeWidth={1.75} />
                Upload from this PC
              </span>
            </span>
          )}
        </Tile>
        <Tile label="Solid colours" on={isColor} onClick={() => setSub("colors")}>
          <span className="absolute inset-0 grid grid-cols-3">
            {COLORS.slice(3, 9).map((c) => (
              <span key={c} style={{ background: c }} />
            ))}
          </span>
        </Tile>
        <Tile label="Gradients" on={isGradient} onClick={() => setSub("gradients")}>
          <span className="absolute inset-0" style={{ background: GRADIENTS[0] }} />
        </Tile>
      </div>
      {err && <p className="mt-3 text-[12.5px] text-red-300">{err}</p>}
      <input
        ref={file}
        type="file"
        accept="image/*"
        hidden
        onChange={async (e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (!f) return;
          try {
            setErr(null);
            setWallpaper(await shrink(f));
          } catch {
            setErr("That picture couldn't be opened.");
          }
        }}
      />
    </>
  );
}

function Layouts() {
  const look = useLook();
  const pick: NtLayout[] = ["theme", "launch", "spotlight", "feed", "eywa", "focus", "xp", "seven", "w98", "block", "classic06"];
  return (
    <>
      <Title>Layout</Title>
      <div className="grid grid-cols-3 gap-3">
        {NT_LAYOUTS.filter((l) => pick.includes(l.id)).map((l) => (
          <button key={l.id} onClick={() => setLook({ layout: l.id })} className={`flex h-[52px] items-center justify-between rounded-xl px-4 text-left text-[13.5px] ring-1 transition ${look.layout === l.id ? "font-semibold ring-2" : "ring-fg/10 hover:ring-fg/25"}`} style={look.layout === l.id ? ({ ["--tw-ring-color" as string]: "var(--accent)" } as React.CSSProperties) : undefined}>
            {l.name}
            {look.layout === l.id && <L.Check size={15} style={{ color: "var(--accent)" }} />}
          </button>
        ))}
      </div>
    </>
  );
}

function SearchPick() {
  const [s, set] = useSettings();
  return (
    <>
      <Title>Search</Title>
      <div className="card divide-y divide-fg/10">
        {SEARCH_ENGINES.map((e) => (
          <label key={e.id} className="flex cursor-default items-center gap-3 px-4 py-3.5">
            <input type="radio" name="engine" className="accent-[var(--accent)]" checked={(s as Settings | null)?.search === e.id} onChange={() => set({ search: e.id } as Partial<Settings>)} />
            <span className="flex-1 text-[14px]">{e.name}</span>
            <span className="text-[12px] text-fg/40">{new URL(e.url).hostname}</span>
          </label>
        ))}
      </div>
    </>
  );
}

type NtKey = "shortcuts" | "clock" | "wordmark" | "news";
function Toggles({ title, keys }: { title: string; keys: [NtKey, string, string][] }) {
  const [s, set] = useSettings();
  const c = customOf(s);
  return (
    <>
      <Title>{title}</Title>
      <div className="card divide-y divide-fg/10">
        {keys.map(([k, name, sub]) => (
          <div key={k} className="flex items-center gap-4 px-4 py-3.5">
            <div className="flex-1">
              <p className="text-[14px]">{name}</p>
              <p className="mt-0.5 text-[12px] text-fg/50">{sub}</p>
            </div>
            <Switch on={c.newtab?.[k] ?? true} onChange={(v) => set({ custom: { ...c, newtab: { ...c.newtab, [k]: v } } } as Partial<Settings>)} />
          </div>
        ))}
      </div>
    </>
  );
}

function Cards() {
  const [s, set] = useSettings();
  const c = customOf(s);
  return (
    <>
      <Title>Cards</Title>
      <div className="card divide-y divide-fg/10">
        <div className="flex items-center gap-4 px-4 py-3.5">
          <div className="flex-1">
            <p className="text-[14px]">Shields stats</p>
            <p className="mt-0.5 text-[12px] text-fg/50">Trackers blocked, data and time saved.</p>
          </div>
          <Switch on={(s as Settings | null)?.show_stats ?? true} onChange={(v) => set({ show_stats: v } as Partial<Settings>)} />
        </div>
        <div className="flex items-center gap-4 px-4 py-3.5">
          <div className="flex-1">
            <p className="text-[14px]">The Eywa wordmark</p>
            <p className="mt-0.5 text-[12px] text-fg/50">The big “Eywa” over the search.</p>
          </div>
          <Switch on={c.newtab?.wordmark ?? true} onChange={(v) => set({ custom: { ...c, newtab: { ...c.newtab, wordmark: v } } } as Partial<Settings>)} />
        </div>
        <div className="flex items-center gap-4 px-4 py-3.5">
          <div className="flex-1">
            <p className="text-[14px]">News</p>
            <p className="mt-0.5 text-[12px] text-fg/50">Top stories on the “Feed” layout, from the news sites you pick below.</p>
          </div>
          <Switch on={c.newtab?.news ?? true} onChange={(v) => set({ custom: { ...c, newtab: { ...c.newtab, news: v } } } as Partial<Settings>)} />
        </div>
      </div>
      <Feeds />
    </>
  );
}

/** the news feeds (rss / atom links of news sites) */
function Feeds() {
  const [s, set] = useSettings();
  const c = customOf(s);
  const list = c.newtab?.feeds?.length ? c.newtab.feeds : defaultFeeds();
  const [add, setAdd] = useState("");
  const put = (feeds: string[]) => set({ custom: { ...c, newtab: { ...c.newtab, feeds } } } as Partial<Settings>);
  return (
    <div className="mt-6">
      <p className="mb-2 text-[13px] font-medium text-fg/70">News sites</p>
      <div className="card divide-y divide-fg/10">
        {list.map((f) => (
          <div key={f} className="flex items-center gap-3 px-4 py-2.5">
            <L.Rss size={15} className="shrink-0 text-fg/45" />
            <span className="min-w-0 flex-1 truncate text-[13px]">{f}</span>
            <button className="ib !h-7 !w-7" title="Remove" onClick={() => put(list.filter((x) => x !== f))}>
              <L.X size={14} />
            </button>
          </div>
        ))}
        <form
          className="flex items-center gap-2 px-3 py-2.5"
          onSubmit={(e) => {
            e.preventDefault();
            const u = add.trim();
            if (/^https?:\/\//.test(u) && !list.includes(u)) put([...list, u]);
            setAdd("");
          }}
        >
          <input value={add} onChange={(e) => setAdd(e.target.value)} placeholder="Add a feed link (RSS), e.g. https://site.com/feed" className="field h-9 flex-1 text-[13px]" />
          <button className="btn" disabled={!add.trim()}>
            <L.Plus size={14} /> Add
          </button>
        </form>
      </div>
    </div>
  );
}
