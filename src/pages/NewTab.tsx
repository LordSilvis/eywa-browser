// the new tab page: the theme's picture, shields stats, clock, search and your most used sites.
// a private tab gets its own page saying what private means
import { CometSky, type SkyMood } from "@/lib/space";
import { createContext, useContext, useEffect, useRef, useState } from "react";
import { ArrowUp, Detective, DotsThree, Gear, MagnifyingGlass, PaintBrush, Plus } from "@phosphor-icons/react";
import { Modal } from "./Account";
import { hostOf, inElectron, invoke, SEARCH_ENGINES, timeAgo, type Bookmark, type HistoryItem, type Settings, type Tab } from "@/lib/api";
import { useBookmarkFolders, useSettings } from "@/lib/hooks";
import { customOf } from "@/lib/custom";
import { background, ntLayout, themeById, useLook, useTheme, useWallpaper, type NtLayout } from "@/lib/themes";
import { CometMark, Favicon } from "@/lib/ui";
import { CustomizeNewTab, openCustomize } from "./NewTabCustomize";
import { Sky } from "./Welcome";
import { TorMark } from "@/overlay/Overlay";
import { PrivateTab } from "./PrivateStart";
import { ChristmasGround, ChristmasScene } from "./ChristmasScene";
import { ChromeTab, EdgeTab, FirefoxTab, PhotoTab } from "./NewTabBrowsers";
import { FourhowMark } from "@/lib/assistants";
import { CrIcon } from "@/lib/crIcons";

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
  // eywa://newtab/customize (from the customize side panel) opens the customize box right away
  useEffect(() => {
    if (location.hash.includes("/customize")) setTimeout(() => openCustomize(), 300);
  }, []);
  const [me, setMe] = useState<Tab | null | undefined>(undefined);
  useEffect(() => {
    if (location.hash.includes("?private")) return setMe({ private: true } as Tab);
    invoke<Tab | null>("whoami").then(setMe).catch(() => setMe(null));
  }, []);
  if (me === undefined) return <div className="h-screen" style={{ background: "var(--page)" }} />;
  if (me?.private) return <PrivateTab />;
  return (
    <>
      <NormalTab />
      <ChristmasScene />
      <SnowFall />
      <CustomizeNewTab />
    </>
  );
}

/** the christmas themes: snow drifting down over the new tab. a light canvas (60 flakes, paused while the tab is
 *  hidden) so it never slows the browser down */
function SnowFall() {
  const theme = useTheme();
  const wall = useWallpaper();
  const ref = useRef<HTMLCanvasElement>(null);
  const on = !!theme.snow && !wall;
  const light = theme.fg.startsWith("24 ");
  useEffect(() => {
    const c = ref.current;
    const ctx = c?.getContext("2d");
    if (!on || !c || !ctx || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let w = 0;
    let h = 0;
    const size = () => {
      w = c.width = innerWidth;
      h = c.height = innerHeight;
    };
    size();
    const flakes = Array.from({ length: 60 }, () => ({ x: Math.random() * w, y: Math.random() * h, r: 0.8 + Math.random() * 2.2, s: 0.25 + Math.random() * 0.7, d: Math.random() * 6.28 }));
    let raf = 0;
    let last = 0;
    const tick = (t: number) => {
      raf = requestAnimationFrame(tick);
      if (document.hidden || t - last < 33) return;
      last = t;
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = light ? "rgba(150,175,215,0.75)" : "rgba(255,255,255,0.8)";
      for (const f of flakes) {
        f.y += f.s;
        f.d += 0.01;
        f.x += Math.sin(f.d) * 0.35;
        if (f.y > h + 4) {
          f.y = -4;
          f.x = Math.random() * w;
        }
        ctx.globalAlpha = 0.35 + f.r / 4;
        ctx.beginPath();
        ctx.arc(f.x, f.y, f.r, 0, 6.283);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    };
    raf = requestAnimationFrame(tick);
    addEventListener("resize", size);
    return () => {
      cancelAnimationFrame(raf);
      removeEventListener("resize", size);
    };
  }, [on, light]);
  if (!on) return null;
  return <canvas ref={ref} aria-hidden className="pointer-events-none fixed inset-0 z-[5]" />;
}

/** true inside the small live previews of the layout picker: nothing there grabs the keyboard */
const Mini = createContext(false);
/** the real new tab page with one layout, for the layout picker's previews */
export function MiniNewTab({ layout }: { layout: NtLayout }) {
  return (
    <Mini.Provider value={true}>
      <NormalTab preview={layout} />
    </Mini.Provider>
  );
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
        {/* the same text as a question for 4how: he searches, reads the pages and answers with sources */}
        <button type="button" disabled={!q.trim()} onClick={() => invoke("go", { input: `https://eywa.lol/ask?q=${encodeURIComponent(q.trim())}` })} title="Ask 4how" className={`-mr-2 flex h-8 shrink-0 items-center gap-1.5 rounded-full pl-1.5 pr-3 text-[12.5px] font-medium transition-opacity disabled:opacity-40 ${dark ? "bg-white/10 text-white" : "bg-fg/[0.07] text-fg"}`}>
          <FourhowMark size={18} /> Ask 4how
        </button>
      </label>
    </form>
  );
}

function NormalTab({ preview }: { preview?: NtLayout }) {
  const theme = useTheme();
  const wall = useWallpaper();
  const look = useLook();
  const [settings, setSettings] = useSettings();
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

  // your shortcuts: only the ones you added (most visited only if you pick that in customize)
  const ntc = customOf(settings).newtab ?? {};
  const mode = ntc.sites ?? "mine";
  const links = ntc.links;
  useEffect(() => {
    if (!settings) return;
    if (mode === "auto") {
      Promise.all([invoke<HistoryItem[]>("top_sites"), invoke<Bookmark[]>("bookmarks")])
        .then(([top, bm]) => setSites([...top, ...bm].filter((x, i, a) => a.findIndex((y) => hostOf(y.url) === hostOf(x.url)) === i).slice(0, 8)))
        .catch(() => {});
    } else if (links) setSites(links);
    // never edited yet: start with your bookmarks (you added those yourself)
    else
      invoke<Bookmark[]>("bookmarks")
        .then((bm) => setSites(bm.slice(0, 8).map((b) => ({ url: b.url, title: b.title }))))
        .catch(() => {});
  }, [!!settings, mode, JSON.stringify(links)]);
  const saveLinks = (l: { url: string; title: string }[]) => {
    const c = customOf(settings);
    setSettings({ custom: { ...c, newtab: { ...c.newtab, sites: "mine", links: l } } } as Partial<Settings>);
    setSites(l);
  };
  const [adding, setAdding] = useState<null | { url: string; title: string; i: number }>(null);
  useEffect(() => {
    invoke<Stats>("stats").then(setStats).catch(() => {});
    invoke<{ version: string }>("app_info").then((i) => setVersion(i.version)).catch(() => {});
  }, []);

  const layout = ntLayout(theme, preview ? { ...look, layout: preview } : look);
  // the picture: yours > one you picked from another theme > the layout's own > the theme's
  const home: Record<string, string> = { xp: "xp", seven: "seven", w98: "w98", classic06: "classic06", block: theme.skin === "block" ? theme.id : "blockworld" };
  const picked = look.bg ? themeById(look.bg) : layout !== (theme.skin ?? "eywa") && home[layout] ? themeById(home[layout]) : theme;
  const custom = !!wall || !!look.bg;
  const bg = background(picked, wall);
  // light pictures without an own picture: dark text, no shading
  const lightPick = !!wall && /^css:#(e|f)/i.test(wall);
  const light = lightPick || (picked.fg.startsWith("24 ") && (!wall || wall === "css:none") && !picked.skin);
  const engine = SEARCH_ENGINES.find((e) => e.id === (settings as Settings | null)?.search)?.name ?? "Google";
  const [bv, bu] = bytes(stats?.bytes ?? 0);
  const [tv, tu] = duration(stats?.seconds ?? 0);
  // the comet theme: stars, planets and shooting stars moving behind everything
  const sky = !!theme.sky && !wall && !look.bg;
  // comet's themes: the installer's sky behind the new tab (not over your own picture)
  const installer = !wall && !look.bg ? theme.installer : undefined;
  const props = { sites, stats, engine, bgCss: bg.css, version, custom, sky, installer };

  // a layout from another theme gets that theme's look for its own buttons and boxes
  const wrap = (skin: string, el: React.ReactNode) => (theme.skin === skin ? el : <div data-skin={skin}>{el}</div>);
  if (layout === "block") return wrap("block", <BlockTab {...props} />);
  if (layout === "xp" || layout === "seven" || layout === "w98") return wrap(layout, <DesktopTab skin={layout} {...props} />);
  if (layout === "classic06") return wrap("classic06", <ClassicTab {...props} />);
  if (layout === "focus") return <FocusTab {...props} pixelated={bg.pixelated} />;
  const nt = customOf(settings).newtab ?? {};
  if (layout === "clock") return <ClockTab {...props} pixelated={bg.pixelated} now={now} />;
  if (layout === "orbit") return <OrbitTab {...props} pixelated={bg.pixelated} />;
  if (layout === "spotlight") return <SpotlightTab {...props} pixelated={bg.pixelated} wordmark={nt.wordmark ?? true} />;
  if (layout === "feed") return <FeedTab {...props} pixelated={bg.pixelated} feeds={nt.feeds?.length ? nt.feeds : defaultFeeds()} showNews={nt.news ?? true} />;
  if (layout === "photo") return <PhotoTab {...props} />;
  if (layout === "chrome") return <ChromeTab {...props} />;
  if (layout === "firefox") return <FirefoxTab {...props} />;
  if (layout === "edge") return <EdgeTab {...props} />;
  if (layout === "launch") return <LaunchTab {...props} pixelated={bg.pixelated} google={(settings as Settings | null)?.search === "google"} />;

  return (
    <div className={`relative h-screen overflow-hidden text-fg ${light ? "nt-light" : ""}`} style={light ? undefined : ({ "--fg": "255 255 255" } as React.CSSProperties)}>
      <div className={`absolute inset-0 ${bg.pixelated ? "pixelated" : ""}`} style={{ background: bg.css }} />
      <ChristmasGround />
      {sky && <Sky planets={false} />}
      {/* darker at the top and bottom so the text stays readable on any picture */}
      {!light && <div className="absolute inset-0 bg-[linear-gradient(180deg,rgba(0,0,0,0.45),transparent_28%,transparent_70%,rgba(0,0,0,0.5))]" />}

      {/* brave style: your sites on top, the search under them, little cards at the bottom */}
      <button className="glass absolute right-5 top-4 z-30 grid h-9 w-9 place-items-center rounded-full" title="Customize" onClick={() => openCustomize()}>
        <Gear size={17} />
      </button>

      <div className="relative z-10 flex h-full flex-col items-center px-6 pt-[9vh]">
        {(sites.length > 0 || mode === "mine") && (customOf(settings).newtab?.shortcuts ?? true) && (
          <div className="flex flex-wrap justify-center gap-x-3 gap-y-3">
            {sites.map((s) => (
              <button
                key={s.url}
                title={s.url}
                onClick={(e) => (e.ctrlKey ? invoke("tab_new", { url: s.url, background: true }) : invoke("go", { input: s.url }))}
                onAuxClick={(e) => e.button === 1 && invoke("tab_new", { url: s.url, background: true })}
                className="tile relative flex w-[84px] flex-col items-center gap-2"
              >
                <span className={`glass grid h-[68px] w-[68px] place-items-center ${theme.pixel ? "rounded-none" : "rounded-[18px]"}`}>
                  <Favicon url={s.url} size={30} />
                </span>
                <span className="w-full truncate text-center text-[12.5px] font-medium text-fg/95 [text-shadow:0_1px_4px_rgba(0,0,0,0.7)]">{s.title || hostOf(s.url)}</span>
                {mode === "mine" && (
                  <span
                    role="button"
                    title="Edit or remove"
                    className="tile-edit"
                    onClick={(e) => {
                      e.stopPropagation();
                      setAdding({ ...s, i: sites.indexOf(s) });
                    }}
                  >
                    <DotsThree size={14} weight="bold" />
                  </span>
                )}
              </button>
            ))}
            {mode === "mine" && sites.length < 12 && (
              <button className="tile flex w-[84px] flex-col items-center gap-2" title="Add a shortcut" onClick={() => setAdding({ url: "", title: "", i: -1 })}>
                <span className={`glass grid h-[68px] w-[68px] place-items-center ${theme.pixel ? "rounded-none" : "rounded-[18px]"}`}>
                  <Plus size={24} />
                </span>
                <span className="w-full truncate text-center text-[12.5px] font-medium text-fg/80 [text-shadow:0_1px_4px_rgba(0,0,0,0.7)]">Add shortcut</span>
              </button>
            )}
          </div>
        )}
        {adding && (
          <ShortcutDialog
            init={adding}
            onClose={() => setAdding(null)}
            onSave={(v) => {
              const l = [...sites];
              if (adding.i >= 0) l[adding.i] = v;
              else l.push(v);
              saveLinks(l);
              setAdding(null);
            }}
            onRemove={
              adding.i >= 0
                ? () => {
                    saveLinks(sites.filter((_, j) => j !== adding.i));
                    setAdding(null);
                  }
                : undefined
            }
          />
        )}
        <div className="mb-6 mt-[7vh] flex min-h-[20px] items-center gap-3 [filter:drop-shadow(0_2px_14px_rgba(0,0,0,0.45))]">
          {(customOf(settings).newtab?.wordmark ?? true) && (theme.pixel ? <span className="font-pixel text-[30px] tracking-tight">Eywa</span> : <span className="serif text-[64px] leading-none">Eywa</span>)}
        </div>
        <SearchBox placeholder={`Search with ${engine} or type a web address`} />
      </div>

      <div className="absolute inset-x-6 bottom-5 z-10 flex items-end gap-3">
        <span className="mb-1 mr-auto text-[12px] text-fg/65 [text-shadow:0_1px_4px_rgba(0,0,0,0.7)]">{wall ? "Your picture" : picked.id !== theme.id ? `${theme.name} · ${picked.name} picture` : `${theme.name} theme`}</span>
        {(settings?.show_stats ?? true) && stats && (
          <div className="glass w-[min(560px,46vw)] rounded-2xl px-5 py-4">
            <p className="text-[11.5px] font-semibold uppercase tracking-[0.08em] text-fg/80">Shields</p>
            <div className="mt-2.5 flex justify-between gap-6">
              <Stat value={stats.blocked.toLocaleString()} unit="" label="Trackers & ads blocked" color="var(--accent)" />
              <Stat value={bv} unit={bu} label="Bandwidth saved" />
              <Stat value={tv} unit={tu} label="Time saved" />
            </div>
          </div>
        )}
        {(customOf(settings).newtab?.clock ?? true) && <div className={`glass rounded-2xl px-5 py-4 text-right ${theme.pixel ? "font-pixel" : ""}`}>
          <p className={`${theme.pixel ? "text-[26px]" : "text-[30px] font-light"} leading-none tabular-nums`}>{now.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</p>
          <p className="mt-1.5 font-sans text-[12px] text-fg/75">{now.toLocaleDateString([], { weekday: "long", day: "numeric", month: "long" })}</p>
        </div>}
      </div>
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

type SkinProps = { sites: { url: string; title: string }[]; stats: Stats | null; engine: string; bgCss: string; version: string; custom?: boolean; sky?: boolean; installer?: SkyMood };

const SPLASHES = ["Now with tabs!", "Made in Rust!", "Ads not included!", "Shields up!", "Also try eywa.lol!", "Comet powered!", "Zero trackers!", "100% blocky!", "Blocks ads, not fun!", "Tabs in every direction!"];

function MenuButton({ children, onClick, wide }: { children: React.ReactNode; onClick: () => void; wide?: boolean }) {
  return (
    <button className={`btn !h-10 justify-center !text-[16px] ${wide ? "w-[404px]" : "w-[200px]"}`} onClick={onClick}>
      {children}
    </button>
  );
}

const MODES = [
  { k: "all", l: "All", icon: "search" },
  { k: "isch", l: "Images", icon: "image" },
  { k: "vid", l: "Videos", icon: "video" },
  { k: "nws", l: "News", icon: "news" },
] as const;

/** a launch pad: the wordmark, one big search card with modes, your sites as pills underneath */
function LaunchTab({ sky, installer, sites, engine, bgCss, pixelated, google }: SkinProps & { pixelated: boolean; google: boolean }) {
  const [q, setQ] = useState("");
  const [mode, setMode] = useState<(typeof MODES)[number]["k"] | "4how">("all");
  const input = useRef<HTMLTextAreaElement>(null);
  const mini = useContext(Mini);
  useEffect(() => {
    if (!mini) input.current?.focus();
  }, []);
  const go = () => {
    const t = q.trim();
    if (!t) return;
    if (mode === "4how") invoke("go", { input: `https://eywa.lol/ask?q=${encodeURIComponent(t)}` });
    else if (google && mode !== "all") invoke("go", { input: `https://www.google.com/search?tbm=${mode}&q=${encodeURIComponent(t)}` });
    else invoke("go", { input: t });
  };
  return (
    <div className="relative h-screen overflow-hidden text-fg">
      <div className={`absolute inset-0 ${pixelated ? "pixelated" : ""}`} style={{ background: bgCss }} />
      {installer && <CometSky mood={installer} />}
      <ChristmasGround />
      {sky && <Sky />}
      <div className="launch-dim absolute inset-0" />
      <div className="relative z-10 flex h-full flex-col items-center justify-center px-6 pb-[12vh]">
        <div className="welcome-rise mb-8 flex items-center gap-3">
          <CometMark size={40} />
          <span className="serif text-[58px] leading-none">Eywa</span>
        </div>
        <form
          className="welcome-rise w-full max-w-[680px] rounded-[22px] border p-3 shadow-[0_24px_60px_-24px_rgba(0,0,0,0.8)] backdrop-blur-xl"
          style={{ animationDelay: "0.08s", background: "color-mix(in srgb, var(--panel) 82%, transparent)", borderColor: "rgb(var(--fg) / 0.12)" }}
          onSubmit={(e) => {
            e.preventDefault();
            go();
          }}
        >
          <textarea
            ref={input}
            value={q}
            rows={2}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                go();
              }
            }}
            placeholder={mode === "4how" ? "Ask 4how anything…" : `Search with ${engine} or type a web address`}
            spellCheck={false}
            className="w-full resize-none bg-transparent px-2 pt-1 text-[16px] text-fg outline-none placeholder:text-fg/45"
          />
          <div className="mt-1 flex items-center gap-3">
            {/* comet's switch: search the web or ask the assistant. what you search for only shows while searching */}
            <div className="nt-seg flex h-9 items-center rounded-full p-[3px]">
              <button type="button" onClick={() => setMode("all")} className={`nt-seg-b flex h-full items-center gap-1.5 rounded-full px-3 text-[12.5px] ${mode !== "4how" ? "on" : ""}`}>
                <MagnifyingGlass size={14} weight="bold" /> Search
              </button>
              <button type="button" onClick={() => setMode("4how")} className={`nt-seg-b flex h-full items-center gap-1.5 rounded-full pl-1.5 pr-3 text-[12.5px] ${mode === "4how" ? "on" : ""}`}>
                <FourhowMark size={17} /> 4how
              </button>
            </div>
            {google && mode !== "4how" && (
              <div className="flex items-center gap-3 text-[12.5px]">
                {MODES.map((m) => (
                  <button key={m.k} type="button" onClick={() => setMode(m.k)} className={`nt-kind ${mode === m.k ? "on" : ""}`}>
                    {m.l}
                  </button>
                ))}
              </div>
            )}
            <div className="flex-1" />
            <button type="submit" disabled={!q.trim()} className="grid h-9 w-9 place-items-center rounded-full transition-opacity disabled:opacity-40" style={{ background: "var(--accent)", color: "var(--page)" }} title="Search">
              {mode === "4how" ? <ArrowUp size={17} weight="bold" /> : <MagnifyingGlass size={17} weight="bold" />}
            </button>
          </div>
        </form>
        {/* the shortcuts as comet does them: a glass tile with the site's icon, its name under it */}
        {sites.length > 0 && (
          <div className="welcome-rise mt-9 flex max-w-[760px] flex-wrap justify-center gap-x-3 gap-y-4" style={{ animationDelay: "0.16s" }}>
            {sites.slice(0, 8).map((s) => (
              <button
                key={s.url}
                title={s.url}
                onClick={(e) => (e.ctrlKey ? invoke("tab_new", { url: s.url, background: true }) : invoke("go", { input: s.url }))}
                onAuxClick={(e) => e.button === 1 && invoke("tab_new", { url: s.url, background: true })}
                className="nt-tile group flex w-[78px] flex-col items-center gap-2"
              >
                <span className="nt-tile-ic grid h-[52px] w-[52px] place-items-center rounded-[16px]">
                  <Favicon url={s.url} size={24} />
                </span>
                <span className="max-w-full truncate px-0.5 text-[12px] text-fg/70 group-hover:text-fg">{s.title || hostOf(s.url)}</span>
              </button>
            ))}
          </div>
        )}
        {inElectron && <FolderChips />}
        {inElectron && <ResumeCard />}
      </div>
      <button className="absolute bottom-5 z-30 left-1/2 -translate-x-1/2 text-[12.5px] text-fg/50 hover:text-fg/80" onClick={() => (inElectron ? invoke("overlay_msg", { msg: { type: "sidepanel", kind: "customize" } }) : openCustomize())}>
        Customize this page
      </button>
    </div>
  );
}

/** just the picture and a search box. nothing else */
function FocusTab({ sky, engine, bgCss, pixelated }: SkinProps & { pixelated: boolean }) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 20_000);
    return () => clearInterval(t);
  }, []);
  return (
    <div className="relative h-screen overflow-hidden text-white" style={{ "--fg": "255 255 255" } as React.CSSProperties}>
      <div className={`absolute inset-0 ${pixelated ? "pixelated" : ""}`} style={{ background: bgCss }} />
      <ChristmasGround />
      {sky && <Sky />}
      <div className="absolute inset-0 bg-black/20" />
      <div className="relative z-10 flex h-full flex-col items-center justify-center px-6 pb-[12vh]">
        <p className="mb-7 text-[64px] font-extralight leading-none tabular-nums [text-shadow:0_2px_16px_rgba(0,0,0,0.45)]">{now.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</p>
        <div className="w-full max-w-[560px]">
          <SearchBox placeholder={`Search with ${engine}`} />
        </div>
      </div>
      <button className="glass absolute right-5 top-4 z-30 grid h-9 w-9 place-items-center rounded-full" title="Customize" onClick={() => openCustomize()}>
        <Gear size={17} />
      </button>
    </div>
  );
}

/** block skin: a title screen — moving panorama, blocky logo, splash text, menu buttons */
function BlockTab({ sites, stats, engine, bgCss, version }: SkinProps) {
  const [q, setQ] = useState("");
  const [splash] = useState(() => SPLASHES[Math.floor(Math.random() * SPLASHES.length)]);
  return (
    <div className="relative h-screen overflow-hidden bg-black font-pixel text-white" style={{ fontFamily: "'Pixelify Sans', monospace" }}>
      <div className="block-pano pixelated absolute inset-[-4%]" style={{ background: bgCss }} />
      <div className="launch-dim absolute inset-0" />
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
          <MenuButton onClick={() => openCustomize()}>Themes…</MenuButton>
          <MenuButton onClick={() => invoke("go", { input: "eywa://settings" })}>Options…</MenuButton>
        </div>
      </div>
      <span className="absolute bottom-2 left-3 z-10 text-[15px] [text-shadow:2px_2px_0_#3f3f3f]">Eywa {version}</span>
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
        <span className="c06-logo">Eywa</span>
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
              Press <b>Ctrl+Shift+N</b> for a private window, or <b>Ctrl+Shift+A</b> to find any open tab.
            </p>,
          )}
        </div>
      </div>
      <p className="pb-6 text-center text-[10px] text-[#777]">Eywa · a browser with shields up</p>
    </div>
  );
}

/** xp / seven / 98: the new tab is a little desktop — your sites as desktop icons, a search window, a taskbar */
function DesktopTab({ skin, sites, stats, engine, bgCss, custom }: SkinProps & { skin: "xp" | "seven" | "w98" }) {
  const [q, setQ] = useState("");
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 20_000);
    return () => clearInterval(t);
  }, []);
  const icons = [
    ...sites.slice(0, 8).map((s) => ({ key: s.url, label: s.title || hostOf(s.url), icon: <Favicon url={s.url} size={22} />, go: s.url })),
    { key: "bm", label: "Bookmarks", icon: <span className="text-[20px]">★</span>, go: "eywa://bookmarks" },
    { key: "dl", label: "Downloads", icon: <span className="text-[20px]">⬇</span>, go: "eywa://downloads" },
    { key: "set", label: "Settings", icon: <span className="text-[20px]">⚙</span>, go: "eywa://settings" },
  ];
  const font = skin === "seven" ? "'Segoe UI', Tahoma, sans-serif" : "Tahoma, sans-serif";
  return (
    <div className={`desk ${skin}`} style={{ background: skin === "w98" && !custom ? "#008080" : bgCss, fontFamily: font }}>
      <div className="desk-icons">
        {icons.map((i) => (
          <button key={i.key} className="desk-icon" onDoubleClick={() => invoke("go", { input: i.go })} title="Double-click to open">
            <span className="ic text-[#1d3f7a]">{i.icon}</span>
            <span className="line-clamp-2 break-words">{i.label}</span>
          </button>
        ))}
      </div>

      <div className="desk-win">
        <div className="desk-title">
          <CometMark size={16} />
          <span>Eywa – Search</span>
        </div>
        <div className={skin === "seven" ? "desk-body p-4" : "p-4"}>
          <p className="mb-2 text-[12px] text-[#222]">Type what you're looking for, or a web address:</p>
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (q.trim()) invoke("go", { input: q.trim() });
            }}
          >
            <input autoFocus className="field !h-7 min-w-0 flex-1 !text-[12px]" value={q} onChange={(e) => setQ(e.target.value)} placeholder={`Search with ${engine}`} spellCheck={false} />
            <button className="btn primary !h-7 !px-4 !text-[12px]" type="submit">
              Search
            </button>
          </form>
          {stats && (
            <p className="mt-3 text-[11px] text-[#555]">
              Shields have blocked <b>{stats.blocked.toLocaleString()}</b> ads &amp; trackers so far.
            </p>
          )}
        </div>
      </div>

      <div className="desk-task">
        <button className="desk-start" onClick={() => invoke("go", { input: "eywa://settings" })} title="Settings">
          {skin === "seven" ? (
            <span className="desk-orb">
              <CometMark size={20} />
            </span>
          ) : (
            <>
              <CometMark size={skin === "w98" ? 14 : 18} />
              Eywa
            </>
          )}
        </button>
        <span className={`desk-clock ${skin === "seven" ? "leading-tight" : ""}`}>
          {now.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
          {skin === "seven" && (
            <>
              <br />
              {now.toLocaleDateString()}
            </>
          )}
        </span>
      </div>
    </div>
  );
}

/** a site as a round button with its name under it */
function Shortcut({ s, shape = "round" }: { s: { url: string; title: string }; shape?: "round" | "square" }) {
  return (
    <button
      title={s.url}
      onClick={(e) => (e.ctrlKey ? invoke("tab_new", { url: s.url, background: true }) : invoke("go", { input: s.url }))}
      onAuxClick={(e) => e.button === 1 && invoke("tab_new", { url: s.url, background: true })}
      className="group flex w-[96px] flex-col items-center gap-2.5 rounded-2xl py-2.5 transition-colors hover:bg-fg/[0.06]"
    >
      <span className={`grid place-items-center transition-transform group-hover:scale-105 ${shape === "round" ? "h-12 w-12 rounded-full" : "h-[68px] w-[68px] rounded-[18px] shadow-[0_8px_24px_-12px_rgba(0,0,0,0.6)]"}`} style={{ background: "color-mix(in srgb, var(--panel) 92%, white 4%)", border: "1px solid rgb(var(--fg) / 0.08)" }}>
        <Favicon url={s.url} size={shape === "round" ? 22 : 30} />
      </span>
      <span className="max-w-full truncate px-1 text-[12.5px] text-fg/85">{s.title || hostOf(s.url)}</span>
    </button>
  );
}

/** the big search pill most browsers have */
function BigSearch({ engine, light }: { engine: string; light?: boolean }) {
  const [q, setQ] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const mini = useContext(Mini);
  useEffect(() => {
    if (!mini) input.current?.focus();
  }, []);
  return (
    <form
      className="w-full max-w-[720px]"
      onSubmit={(e) => {
        e.preventDefault();
        if (q.trim()) invoke("go", { input: q.trim() });
      }}
    >
      <label className={`flex h-[54px] items-center gap-3 rounded-full px-5 shadow-[0_10px_34px_-14px_rgba(0,0,0,0.7)] ${light ? "bg-white text-[#1f1f1f]" : ""}`} style={light ? undefined : { background: "color-mix(in srgb, var(--panel) 90%, white 5%)", border: "1px solid rgb(var(--fg) / 0.1)" }}>
        <MagnifyingGlass size={19} className={light ? "text-[#5f6368]" : "text-fg/60"} />
        <input ref={input} value={q} onChange={(e) => setQ(e.target.value)} spellCheck={false} placeholder={`Search with ${engine} or type a web address`} className={`h-full flex-1 bg-transparent text-[16px] outline-none ${light ? "placeholder:text-[#70757a]" : "text-fg placeholder:text-fg/45"}`} />
      </label>
    </form>
  );
}

/** "spotlight": a big name in the middle, one wide white search, round shortcuts under it */
function SpotlightTab({ sky, sites, engine, bgCss, pixelated, wordmark }: SkinProps & { pixelated: boolean; wordmark: boolean }) {
  return (
    <div className="relative h-screen overflow-hidden text-fg">
      <div className={`absolute inset-0 ${pixelated ? "pixelated" : ""}`} style={{ background: bgCss }} />
      <ChristmasGround />
      {sky && <Sky />}
      <div className="relative z-10 flex h-full flex-col items-center px-6 pt-[17vh]">
        {wordmark && (
          <div className="welcome-rise mb-9 flex items-center gap-4">
            <CometMark size={64} />
            <span className="text-[86px] font-semibold leading-none tracking-[-0.04em]">Eywa</span>
          </div>
        )}
        <div className="welcome-rise w-full max-w-[720px]" style={{ animationDelay: "0.06s" }}>
          <BigSearch engine={engine} light />
        </div>
        {sites.length > 0 && (
          <div className="welcome-rise mt-10 flex max-w-[780px] flex-wrap justify-center gap-1" style={{ animationDelay: "0.12s" }}>
            {sites.slice(0, 10).map((s) => (
              <Shortcut key={s.url} s={s} />
            ))}
          </div>
        )}
      </div>
      <button className="absolute bottom-5 right-5 z-30 flex h-10 items-center gap-2 rounded-full px-4 text-[13px] font-medium shadow-[0_8px_24px_-10px_rgba(0,0,0,0.6)]" style={{ background: "var(--accent)", color: "var(--page)" }} onClick={() => openCustomize()}>
        <PaintBrush size={15} weight="bold" /> Customize Eywa
      </button>
    </div>
  );
}

type NewsItem = { title: string; link: string; image: string | null; source: string; at: string | null };

/** the feeds the news comes from: yours, or one for your language */
export function defaultFeeds(): string[] {
  const lang = (navigator.language || "en").toLowerCase();
  if (lang.startsWith("de")) return ["https://www.tagesschau.de/index~rss2.xml"];
  return ["https://feeds.bbci.co.uk/news/world/rss.xml"];
}

export function useNews(feeds: string[], on: boolean) {
  const [items, setItems] = useState<NewsItem[] | null>(null);
  const key = feeds.join("|");
  useEffect(() => {
    if (!on || !feeds.length) return setItems([]);
    invoke<NewsItem[]>("news", { feeds }).then(setItems).catch(() => setItems([]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, on]);
  return items;
}

/** "feed": the logo top left, search, square tiles and your news as cards under it */
function FeedTab({ sky, sites, engine, bgCss, pixelated, feeds, showNews }: SkinProps & { pixelated: boolean; feeds: string[]; showNews: boolean }) {
  const news = useNews(feeds, showNews);
  return (
    <div className="relative h-screen overflow-y-auto text-fg">
      <div className={`fixed inset-0 ${pixelated ? "pixelated" : ""}`} style={{ background: bgCss }} />
      <ChristmasGround />
      {sky && (
        <div className="fixed inset-0">
          <Sky planets={false} />
        </div>
      )}
      <div className="relative z-10 mx-auto max-w-[1180px] px-8 pb-24">
        <div className="flex items-center gap-3 pt-8">
          <CometMark size={46} />
          <span className="text-[34px] font-semibold tracking-[-0.03em]">Eywa</span>
        </div>
        <div className="mx-auto mt-10 max-w-[760px]">
          <BigSearch engine={engine} />
        </div>
        {sites.length > 0 && (
          <div className="mt-12 flex flex-wrap justify-center gap-2">
            {sites.slice(0, 8).map((s) => (
              <Shortcut key={s.url} s={s} shape="square" />
            ))}
          </div>
        )}
        {showNews && (
          <section className="mx-auto mt-14 max-w-[1100px]">
            <h2 className="mb-4 text-[18px] font-semibold">Top stories</h2>
            {news === null ? (
              <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
                {[0, 1, 2, 3].map((i) => (
                  <div key={i} className="h-[300px] animate-pulse rounded-2xl" style={{ background: "rgb(var(--fg) / 0.05)" }} />
                ))}
              </div>
            ) : news.length === 0 ? (
              <p className="text-[13.5px] text-fg/50">No news right now. Check the feeds under Customize → Cards.</p>
            ) : (
              <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
                {news.slice(0, 16).map((n) => (
                  <button key={n.link} title={n.title} onClick={(e) => (e.ctrlKey ? invoke("tab_new", { url: n.link, background: true }) : invoke("go", { input: n.link }))} className="news-card flex flex-col overflow-hidden rounded-2xl p-3 text-left">
                    {n.image ? <img src={n.image} alt="" loading="lazy" className="aspect-[16/9] w-full rounded-xl object-cover" /> : <span className="grid aspect-[16/9] w-full place-items-center rounded-xl" style={{ background: "rgb(var(--fg) / 0.05)" }}><CometMark size={28} /></span>}
                    <span className="mt-3 line-clamp-3 text-[14px] font-semibold leading-snug">{n.title}</span>
                    <span className="mt-auto flex items-center gap-1.5 pt-3 text-[12px] text-fg/55">
                      <Favicon url={n.link} size={13} /> {n.source}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </section>
        )}
      </div>
      <button className="fixed bottom-5 right-5 z-30 grid h-11 w-11 place-items-center rounded-full shadow-[0_8px_24px_-10px_rgba(0,0,0,0.6)]" style={{ background: "var(--accent)", color: "var(--page)" }} title="Customize" onClick={() => openCustomize()}>
        <PaintBrush size={18} weight="bold" />
      </button>
    </div>
  );
}

/** add / change a shortcut on the new tab page */
function ShortcutDialog({ init, onSave, onClose, onRemove }: { init: { url: string; title: string }; onSave: (v: { url: string; title: string }) => void; onClose: () => void; onRemove?: () => void }) {
  const [title, setTitle] = useState(init.title);
  const [url, setUrl] = useState(init.url);
  const fixed = (() => {
    const u = url.trim();
    if (!u) return "";
    const full = /^[a-z]+:\/\//i.test(u) ? u : `https://${u}`;
    try {
      return new URL(full).protocol.startsWith("http") ? full : "";
    } catch {
      return "";
    }
  })();
  return (
    <Modal title={onRemove ? "Edit shortcut" : "Add shortcut"} onClose={onClose} w={420}>
      <div className="mx-auto mt-4 grid h-14 w-14 place-items-center rounded-[18px] bg-fg/[0.06] ring-1 ring-fg/10">{fixed ? <Favicon url={fixed} size={28} /> : <Plus size={22} className="text-fg/40" />}</div>
      <form
        className="px-6 pb-6 pt-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (fixed) onSave({ url: fixed, title: title.trim() || hostOf(fixed) });
        }}
      >
        <label className="block text-[12px] font-medium text-fg/60">Name</label>
        <input className="field mt-1.5 h-10 w-full rounded-xl px-3.5 text-[13.5px]" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. YouTube" />
        <label className="mt-3.5 block text-[12px] font-medium text-fg/60">Web address</label>
        <input autoFocus className="field mt-1.5 h-10 w-full rounded-xl px-3.5 text-[13.5px]" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="youtube.com" spellCheck={false} />
        <div className="mt-5 flex items-center gap-2">
          {onRemove && (
            <button type="button" className="btn !text-[#ff8a80]" onClick={onRemove}>
              Remove
            </button>
          )}
          <span className="flex-1" />
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
          <button className="btn primary" disabled={!fixed}>
            {onRemove ? "Save" : "Add"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

/** "clock": the time big and thin in the middle, the date, a glass search, your shortcuts */
function ClockTab({ sky, sites, engine, bgCss, pixelated, now }: SkinProps & { pixelated: boolean; now: Date }) {
  const time = now.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  const date = now.toLocaleDateString([], { weekday: "long", day: "numeric", month: "long" });
  return (
    <div className="relative h-screen overflow-hidden text-white" style={{ "--fg": "255 255 255" } as React.CSSProperties}>
      <div className={`absolute inset-0 ${pixelated ? "pixelated" : ""}`} style={{ background: bgCss }} />
      <ChristmasGround />
      {sky && <Sky />}
      <div className="absolute inset-0 bg-[radial-gradient(60%_50%_at_50%_45%,transparent,rgba(0,0,0,0.45))]" />
      <div className="relative z-10 flex h-full flex-col items-center justify-center px-6 pb-[6vh]">
        <p className="welcome-rise text-[13px] font-medium uppercase tracking-[0.28em] text-white/55">{date}</p>
        <h1 className="clock-time welcome-rise mt-2 text-[132px] font-extralight leading-none tracking-[-0.04em] tabular-nums" style={{ animationDelay: "0.05s" }}>
          {time}
        </h1>
        <div className="welcome-rise mt-9 w-full max-w-[640px]" style={{ animationDelay: "0.1s" }}>
          <BigSearch engine={engine} />
        </div>
        {sites.length > 0 && (
          <div className="welcome-rise mt-8 flex max-w-[760px] flex-wrap justify-center gap-1" style={{ animationDelay: "0.16s" }}>
            {sites.slice(0, 8).map((s) => (
              <Shortcut key={s.url} s={s} />
            ))}
          </div>
        )}
      </div>
      <button className="glass absolute right-5 top-4 z-30 grid h-9 w-9 place-items-center rounded-full" title="Customize" onClick={() => openCustomize()}>
        <Gear size={17} />
      </button>
    </div>
  );
}

/** "orbit": your shortcuts circle the search like moons, slowly */
function OrbitTab({ sky, sites, engine, bgCss, pixelated }: SkinProps & { pixelated: boolean }) {
  const ring = sites.slice(0, 8);
  return (
    <div className="relative h-screen overflow-hidden text-white" style={{ "--fg": "255 255 255" } as React.CSSProperties}>
      <div className={`absolute inset-0 ${pixelated ? "pixelated" : ""}`} style={{ background: bgCss }} />
      <ChristmasGround />
      {sky && <Sky planets={false} />}
      <div className="relative z-10 grid h-full place-items-center">
        <div className="orbit-wrap relative grid h-[min(78vh,640px)] w-[min(78vh,640px)] place-items-center">
          <span className="orbit-line absolute inset-0 rounded-full" />
          <span className="orbit-line absolute inset-[16%] rounded-full opacity-60" />
          <div className="orbit-spin absolute inset-0">
            {ring.map((s, i) => {
              const a = (i / Math.max(ring.length, 1)) * Math.PI * 2 - Math.PI / 2;
              return (
                <div key={s.url} className="absolute left-1/2 top-1/2" style={{ transform: `translate(-50%, -50%) translate(${Math.cos(a) * 50}cqw, ${Math.sin(a) * 50}cqh)` }}>
                  <div className="orbit-counter">
                    <Shortcut s={s} />
                  </div>
                </div>
              );
            })}
          </div>
          <div className="welcome-rise relative z-10 flex w-[min(60vh,440px)] flex-col items-center">
            <CometMark size={46} />
            <span className="serif mt-2 text-[54px] leading-none">Eywa</span>
            <div className="mt-6 w-full">
              <BigSearch engine={engine} />
            </div>
          </div>
        </div>
      </div>
      <button className="glass absolute right-5 top-4 z-30 grid h-9 w-9 place-items-center rounded-full" title="Customize" onClick={() => openCustomize()}>
        <Gear size={17} />
      </button>
    </div>
  );
}

/** chromium's "continue with these tabs" card: what you saved to read and haven't read yet, and the last tabs from
 * your other pcs. nothing there, no card */
function ResumeCard() {
  const [s] = useSettings();
  const [devs, setDevs] = useState<{ name: string; at: number; tabs: { url: string; title: string }[] }[]>([]);
  useEffect(() => {
    invoke<typeof devs>("sync_devices").then(setDevs).catch(() => {});
  }, []);
  type Item = { url: string; title: string; sub: string; icon: string };
  const unread = ((customOf(s) as { readingList?: { url: string; title: string; at: number; read: boolean }[] }).readingList ?? []).filter((x) => !x.read).slice(0, 2);
  const items: Item[] = [
    ...unread.map((x) => ({ url: x.url, title: x.title || hostOf(x.url), sub: `Reading list · ${hostOf(x.url)}`, icon: "v:reading_list" })),
    ...devs.flatMap((d) => d.tabs.slice(0, 1).map((t) => ({ url: t.url, title: t.title || hostOf(t.url), sub: `From ${d.name} · ${timeAgo(d.at)}`, icon: "v:devices" }))),
  ].slice(0, 3);
  if (!items.length || (customOf(s).newtab?.resume ?? true) === false) return null;
  return (
    <div className="nt-resume welcome-rise mt-8 w-full max-w-[560px]" style={{ animationDelay: "0.22s" }}>
      <p className="nt-resume-h">Continue where you left off</p>
      {items.map((x) => (
        <button key={x.url} className="nt-resume-row" onClick={(e) => (e.ctrlKey ? invoke("tab_new", { url: x.url, background: true }) : invoke("go", { input: x.url }))}>
          <span className="nt-resume-ic">
            <Favicon url={x.url} size={18} />
          </span>
          <span className="min-w-0 flex-1 text-left">
            <span className="block truncate text-[13px] text-fg/90">{x.title}</span>
            <span className="flex items-center gap-1 truncate text-[11.5px] text-fg/50">
              <CrIcon name={x.icon} size={13} /> {x.sub}
            </span>
          </span>
        </button>
      ))}
    </div>
  );
}

/** your bookmark folders on the new tab: a chip each, opening the folder in the bookmark manager */
function FolderChips() {
  const folders = useBookmarkFolders();
  const [s] = useSettings();
  if (!folders.length || customOf(s).newtab?.shortcuts === false) return null;
  return (
    <div className="welcome-rise mt-5 flex max-w-[640px] flex-wrap justify-center gap-2" style={{ animationDelay: "0.19s" }}>
      {folders.slice(0, 8).map((f) => (
        <button key={f.id} className="nt-folder" onClick={() => invoke("go", { input: `eywa://bookmarks/${encodeURIComponent(f.name)}` })}>
          <CrIcon name="folderOpen" size={16} /> <span className="max-w-[140px] truncate">{f.name}</span>
        </button>
      ))}
    </div>
  );
}
