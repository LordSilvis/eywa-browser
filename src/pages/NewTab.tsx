// the new tab page: the theme's picture, shields stats, clock, search and your most used sites.
// a private tab gets its own page saying what private means
import { useEffect, useRef, useState } from "react";
import { Detective, MagnifyingGlass, PaintBrush } from "@phosphor-icons/react";
import { hostOf, invoke, SEARCH_ENGINES, type Bookmark, type HistoryItem, type Settings, type Tab } from "@/lib/api";
import { useSettings } from "@/lib/hooks";
import { background, useTheme, useWallpaper } from "@/lib/themes";
import { CometMark, Favicon } from "@/lib/ui";

type Stats = { blocked: number; bytes: number; seconds: number };

function bytes(n: number) {
  if (n >= 1e9) return [(n / 1e9).toFixed(n >= 1e10 ? 0 : 1), "GB"];
  if (n >= 1e6) return [(n / 1e6).toFixed(0), "MB"];
  return [(n / 1e3).toFixed(0), "KB"];
}
function duration(s: number) {
  if (s >= 3600) return [(s / 3600).toFixed(s >= 36000 ? 0 : 1), "hours"];
  if (s >= 60) return [Math.round(s / 60).toString(), "minutes"];
  return [s.toString(), "seconds"];
}

export function NewTab() {
  const [me, setMe] = useState<Tab | null | undefined>(undefined);
  useEffect(() => {
    if (location.hash.includes("?private")) return setMe({ private: true } as Tab);
    invoke<Tab | null>("whoami").then(setMe).catch(() => setMe(null));
  }, []);
  if (me === undefined) return <div className="h-screen" style={{ background: "var(--page)" }} />;
  if (me?.private) return <PrivateTab />;
  return <NormalTab />;
}

function SearchBox({ placeholder, dark }: { placeholder: string; dark?: boolean }) {
  const [q, setQ] = useState("");
  const input = useRef<HTMLInputElement>(null);
  return (
    <form
      className="w-full max-w-[580px]"
      onSubmit={(e) => {
        e.preventDefault();
        if (q.trim()) invoke("go", { input: q.trim() });
      }}
    >
      <label className={`flex h-12 items-center gap-3 rounded-full px-5 ${dark ? "bg-black/40 ring-1 ring-white/15" : "glass"}`}>
        <MagnifyingGlass size={18} className={`shrink-0 ${dark ? "text-white/70" : "text-fg/70"}`} />
        <input ref={input} value={q} onChange={(e) => setQ(e.target.value)} placeholder={placeholder} spellCheck={false} className={`h-full flex-1 bg-transparent text-[15px] outline-none ${dark ? "text-white placeholder:text-white/60" : "text-fg placeholder:text-fg/60"}`} />
      </label>
    </form>
  );
}

function NormalTab() {
  const theme = useTheme();
  const wall = useWallpaper();
  const [settings] = useSettings();
  const [now, setNow] = useState(() => new Date());
  const [sites, setSites] = useState<{ url: string; title: string }[]>([]);
  const [stats, setStats] = useState<Stats | null>(null);
  const [version, setVersion] = useState("");

  useEffect(() => {
    let t: ReturnType<typeof setTimeout>;
    const tick = () => {
      setNow(new Date());
      t = setTimeout(tick, 60_000 - (Date.now() % 60_000) + 20);
    };
    tick();
    return () => clearTimeout(t);
  }, []);

  useEffect(() => {
    Promise.all([invoke<HistoryItem[]>("top_sites"), invoke<Bookmark[]>("bookmarks")])
      .then(([top, bm]) => setSites([...top, ...bm].filter((x, i, a) => a.findIndex((y) => hostOf(y.url) === hostOf(x.url)) === i).slice(0, 8)))
      .catch(() => {});
    invoke<Stats>("stats").then(setStats).catch(() => {});
    invoke<{ version: string }>("app_info").then((i) => setVersion(i.version)).catch(() => {});
  }, []);

  const bg = background(theme, wall);
  // light themes without an own picture: dark text, no shading
  const light = theme.fg.startsWith("24 ") && !wall;
  const engine = SEARCH_ENGINES.find((e) => e.id === (settings as Settings | null)?.search)?.name ?? "Google";
  const [bv, bu] = bytes(stats?.bytes ?? 0);
  const [tv, tu] = duration(stats?.seconds ?? 0);

  if (theme.skin === "block" && !wall) return <BlockTab sites={sites} stats={stats} engine={engine} bgCss={bg.css} version={version} />;
  if (theme.skin === "classic06" && !wall) return <ClassicTab sites={sites} stats={stats} engine={engine} bgCss={bg.css} version={version} />;

  return (
    <div className={`relative h-screen overflow-hidden text-fg ${light ? "nt-light" : ""}`} style={light ? undefined : ({ "--fg": "255 255 255" } as React.CSSProperties)}>
      <div className={`absolute inset-0 ${bg.pixelated ? "pixelated" : ""}`} style={{ background: bg.css }} />
      {/* darker at the top and bottom so the text stays readable on any picture */}
      {!light && <div className="absolute inset-0 bg-[linear-gradient(180deg,rgba(0,0,0,0.45),transparent_28%,transparent_70%,rgba(0,0,0,0.5))]" />}

      {(settings?.show_stats ?? true) && stats && (
        <div className="absolute left-6 top-5 z-10 flex gap-7 text-fg">
          <Stat value={stats.blocked.toLocaleString()} unit="" label="Trackers & ads blocked" color="var(--accent)" />
          <Stat value={bv} unit={bu} label="Bandwidth saved" />
          <Stat value={tv} unit={tu} label="Time saved" />
        </div>
      )}
      <div className={`absolute right-7 top-4 z-10 text-right text-fg ${theme.pixel ? "font-pixel" : ""}`}>
        <p className={`${theme.pixel ? "text-[34px]" : "text-[44px] font-light"} leading-none tabular-nums [text-shadow:0_1px_8px_rgba(0,0,0,0.5)]`}>{now.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</p>
        <p className="mt-1 font-sans text-[13px] text-fg/80">{now.toLocaleDateString([], { weekday: "long", day: "numeric", month: "long" })}</p>
      </div>

      <div className="relative z-10 flex h-full flex-col items-center justify-center px-6 pb-[10vh]">
        <div className="mb-6 flex items-center gap-2.5 [filter:drop-shadow(0_2px_10px_rgba(0,0,0,0.5))]">
          <CometMark size={30} />
          <span className={`${theme.pixel ? "font-pixel text-[28px]" : "text-[30px] font-semibold"} tracking-tight`}>eywa</span>
        </div>
        <SearchBox placeholder={`Search with ${engine} or type a web address`} />
        {sites.length > 0 && (
          <div className="mt-8 grid grid-cols-4 gap-x-2 gap-y-3 sm:grid-cols-8">
            {sites.map((s) => (
              <button
                key={s.url}
                title={s.url}
                onClick={(e) => (e.ctrlKey ? invoke("tab_new", { url: s.url, background: true }) : invoke("go", { input: s.url }))}
                onAuxClick={(e) => e.button === 1 && invoke("tab_new", { url: s.url, background: true })}
                className="tile flex w-[78px] flex-col items-center gap-1.5"
              >
                <span className={`glass grid h-14 w-14 place-items-center ${theme.pixel ? "rounded-none" : "rounded-xl"}`}>
                  <Favicon url={s.url} size={24} />
                </span>
                <span className="w-full truncate text-center text-[12px] text-fg/90 [text-shadow:0_1px_4px_rgba(0,0,0,0.7)]">{s.title || hostOf(s.url)}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      <span className="absolute bottom-4 left-6 z-10 text-[12px] text-fg/60">{wall ? "Your picture" : `${theme.name} theme`}</span>
      <button className="glass absolute bottom-3 right-5 z-10 flex h-8 items-center gap-2 rounded-lg px-3 text-[12.5px]" onClick={() => invoke("go", { input: "eywa://settings/appearance" })}>
        <PaintBrush size={14} /> Customize
      </button>
    </div>
  );
}

function Stat({ value, unit, label, color }: { value: string; unit: string; label: string; color?: string }) {
  return (
    <div className="nt-shadow">
      <p className="text-[28px] font-semibold leading-none tabular-nums" style={color ? { color } : undefined}>
        {value}
        {unit && <span className="ml-1 text-[14px] font-normal text-fg/80">{unit}</span>}
      </p>
      <p className="mt-1 text-[11.5px] text-fg/75">{label}</p>
    </div>
  );
}

function PrivateTab() {
  return (
    <div className="flex h-screen items-center justify-center bg-[#1b1530] px-6 text-white">
      <div className="max-w-[560px]">
        <div className="flex items-center gap-3">
          <span className="grid h-12 w-12 place-items-center rounded-full bg-[#8b5cf6]/30">
            <Detective size={26} weight="fill" className="text-[#d8b4ff]" />
          </span>
          <h1 className="text-[24px] font-semibold">Private tab</h1>
        </div>
        <p className="mt-4 text-[14px] leading-relaxed text-white/75">
          eywa doesn't keep this tab's history, cookies or site data. When you close it, it's gone. Downloads and bookmarks you make stay.
        </p>
        <p className="mt-2 text-[14px] leading-relaxed text-white/75">Sites, your internet provider and your network (school, work) can still see what you visit. Private isn't the same as anonymous.</p>
        <div className="mt-7">
          <SearchBox placeholder="Search privately or type a web address" dark />
        </div>
      </div>
    </div>
  );
}

type SkinProps = { sites: { url: string; title: string }[]; stats: Stats | null; engine: string; bgCss: string; version: string };

const SPLASHES = ["Now with tabs!", "Made in Rust!", "Ads not included!", "Shields up!", "Also try eywa.lol!", "Comet powered!", "Zero trackers!", "100% blocky!", "Blocks ads, not fun!", "Tabs in every direction!"];

function MenuButton({ children, onClick, wide }: { children: React.ReactNode; onClick: () => void; wide?: boolean }) {
  return (
    <button className={`btn !h-10 justify-center !text-[16px] ${wide ? "w-[404px]" : "w-[200px]"}`} onClick={onClick}>
      {children}
    </button>
  );
}

/** block skin: a title screen — moving panorama, blocky logo, splash text, menu buttons */
function BlockTab({ sites, stats, engine, bgCss, version }: SkinProps) {
  const [q, setQ] = useState("");
  const [splash] = useState(() => SPLASHES[Math.floor(Math.random() * SPLASHES.length)]);
  return (
    <div className="relative h-screen overflow-hidden bg-black font-pixel text-white" style={{ fontFamily: "'Pixelify Sans', monospace" }}>
      <div className="block-pano pixelated absolute inset-[-4%]" style={{ background: bgCss }} />
      <div className="absolute inset-0 bg-black/25" />
      <div className="relative z-10 flex h-full flex-col items-center pt-[11vh]">
        <div className="relative">
          <h1 className="block-logo select-none text-[104px] font-semibold leading-none tracking-[0.04em]">EYWA</h1>
          <span className="block-splash absolute -right-24 bottom-1 whitespace-nowrap text-[22px]">{splash}</span>
        </div>
        <form
          className="mt-12"
          onSubmit={(e) => {
            e.preventDefault();
            if (q.trim()) invoke("go", { input: q.trim() });
          }}
        >
          <input className="field !h-11 w-[404px] !text-[16px]" value={q} onChange={(e) => setQ(e.target.value)} placeholder={`Search with ${engine}…`} spellCheck={false} />
        </form>
        <div className="mt-5 grid grid-cols-2 gap-1">
          {sites.slice(0, 6).map((s) => (
            <MenuButton key={s.url} onClick={() => invoke("go", { input: s.url })}>
              <Favicon url={s.url} size={16} />
              <span className="truncate">{s.title || hostOf(s.url)}</span>
            </MenuButton>
          ))}
        </div>
        <div className="mt-6 flex gap-1">
          <MenuButton onClick={() => invoke("go", { input: "eywa://settings/appearance" })}>Themes…</MenuButton>
          <MenuButton onClick={() => invoke("go", { input: "eywa://settings" })}>Options…</MenuButton>
        </div>
      </div>
      <span className="absolute bottom-2 left-3 z-10 text-[15px] [text-shadow:2px_2px_0_#3f3f3f]">eywa {version}</span>
      {stats && <span className="absolute bottom-2 right-3 z-10 text-[15px] [text-shadow:2px_2px_0_#3f3f3f]">{stats.blocked.toLocaleString()} ads & trackers blocked</span>}
    </div>
  );
}

/** classic 2006 skin: the new tab looks like a website from back then */
function ClassicTab({ sites, stats, engine, bgCss }: SkinProps) {
  const [q, setQ] = useState("");
  const box = (title: string, children: React.ReactNode) => (
    <div className="c06-box">
      <div className="c06-title">{title}</div>
      <div className="p-3">{children}</div>
    </div>
  );
  const nav = [
    ["Home", "eywa://newtab"],
    ["History", "eywa://history"],
    ["Bookmarks", "eywa://bookmarks"],
    ["Downloads", "eywa://downloads"],
    ["Extensions", "eywa://extensions"],
    ["Settings", "eywa://settings"],
  ];
  return (
    <div className="c06 min-h-screen">
      <div className="pixelated h-[190px]" style={{ background: bgCss.replace("center bottom", "center 62%") }} />
      <div className="c06-nav">
        <span className="c06-logo">eywa</span>
        {nav.map(([n, u]) => (
          <button key={n} onClick={() => invoke("go", { input: u })}>
            {n}
          </button>
        ))}
      </div>
      <div className="mx-auto flex max-w-[900px] gap-3 px-3 py-4">
        <div className="flex min-w-0 flex-1 flex-col gap-3">
          {box(
            "Search the Web",
            <form
              className="flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                if (q.trim()) invoke("go", { input: q.trim() });
              }}
            >
              <input className="field !h-7 flex-1" value={q} onChange={(e) => setQ(e.target.value)} placeholder={`Search with ${engine}`} spellCheck={false} />
              <button className="btn primary !h-7 !px-4" type="submit">
                Search
              </button>
            </form>,
          )}
          {box(
            "My Places",
            sites.length ? (
              <div className="grid grid-cols-2 gap-x-4 gap-y-2">
                {sites.map((s) => (
                  <button key={s.url} className="flex min-w-0 items-center gap-2 text-left" onClick={() => invoke("go", { input: s.url })}>
                    <span className="grid h-8 w-8 shrink-0 place-items-center border border-[#b7c4d8] bg-white">
                      <Favicon url={s.url} size={16} />
                    </span>
                    <span className="c06-link truncate">{s.title || hostOf(s.url)}</span>
                  </button>
                ))}
              </div>
            ) : (
              <p>Visit some sites and they show up here.</p>
            ),
          )}
        </div>
        <div className="flex w-[260px] shrink-0 flex-col gap-3">
          {box(
            "Your Shields",
            <div>
              <p className="text-[22px] font-bold text-[#0b5cc4]">{(stats?.blocked ?? 0).toLocaleString()}</p>
              <p>ads &amp; trackers blocked</p>
            </div>,
          )}
          {box(
            "Did you know?",
            <p>
              Press <b>Ctrl+Shift+N</b> for a private tab, or <b>Ctrl+Shift+A</b> to find any open tab.
            </p>,
          )}
        </div>
      </div>
      <p className="pb-6 text-center text-[10px] text-[#777]">eywa · a browser with shields up</p>
    </div>
  );
}
