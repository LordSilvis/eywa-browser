// eywa://settings — sections on the left like other browsers' settings
import { IPuzzle } from "@/lib/icons";
import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState } from "react";
import * as L from "lucide-react";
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
  LinkSimple,
  Lightning,
  X,
  User,
  Gauge,
  Browsers,
  Power,
  DownloadSimple,
  Keyboard,
  ArrowCounterClockwise as ResetIcon,
  ArrowSquareOut,
  Sparkle,
  WarningCircle,
} from "@phosphor-icons/react";
import { invoke, on, SEARCH_ENGINES, type Settings } from "@/lib/api";
import { useSettings } from "@/lib/hooks";
import {
  background,
  NT_LAYOUTS,
  setLook,
  setWallpaper,
  THEMES,
  useLook,
  useWallpaper,
  type Theme,
} from "@/lib/themes";
import { ColorButton } from "@/lib/ColorPicker";
import { AccountCard } from "./Account";
import { CometMark, Switch } from "@/lib/ui";
import { LAYOUTS, LayoutPreview } from "@/lib/layouts";
import { ImportFrom } from "./ImportFrom";
import { ACCENTS, customOf, STYLES, type Custom } from "@/lib/custom";

// laid out like comet / chrome: you, privacy, look… then the smaller stuff, then extensions and about
const SECTIONS = [
  { id: "you", name: "You and eywa", icon: L.User },
  { id: "privacy", name: "Privacy and security", icon: L.ShieldCheck },
  { id: "performance", name: "Performance", icon: L.Gauge },
  { id: "customize", name: "Make it yours", icon: L.SlidersHorizontal },
  { id: "appearance", name: "Themes and new tab", icon: L.Palette },
  { id: "tabs", name: "Tabs and layout", icon: L.AppWindow },
  { id: "search", name: "Search engine", icon: L.Search },
  { id: "default", name: "Default browser", icon: L.Monitor },
  { id: "startup", name: "On startup", icon: L.Power },
  { id: "-", name: "", icon: L.Minus },
  { id: "downloads", name: "Downloads", icon: L.Download },
  { id: "shortcuts", name: "Keyboard shortcuts", icon: L.Keyboard },
  { id: "reset", name: "Reset settings", icon: L.RotateCcw },
  { id: "-", name: "", icon: L.Minus },
  { id: "extensions", name: "Extensions", icon: IPuzzle },
  { id: "about", name: "About eywa", icon: L.Info },
] as const;

/** the section on screen ("*" while searching: everything, filtered) */
const Sec = createContext("you");
/** a block that belongs to one section */
function Part({ id, children }: { id: string; children: React.ReactNode }) {
  const sec = useContext(Sec);
  if (sec === "*") return <section data-part={id}>{children}</section>;
  return sec === id ? <>{children}</> : null;
}

/** settings search, done on what's on screen (like chrome): every block whose text doesn't have the words hides,
 * inside cards row by row, and a heading goes when nothing under it is left. returns how many blocks matched */
function filterSettings(root: HTMLElement, q: string): number {
  root.querySelectorAll<HTMLElement>("[data-hid]").forEach((el) => {
    el.hidden = false;
    delete el.dataset.hid;
  });
  if (!q) return 1;
  const words = q.split(/\s+/).filter(Boolean);
  const hit = (el: Element) => {
    const t = (el.textContent ?? "").toLowerCase() + " " + Array.from(el.querySelectorAll("input[placeholder],[title]")).map((x) => (x.getAttribute("placeholder") ?? "") + " " + (x.getAttribute("title") ?? "")).join(" ").toLowerCase();
    return words.every((w) => t.includes(w));
  };
  const hide = (el: HTMLElement) => {
    el.hidden = true;
    el.dataset.hid = "";
  };
  let found = 0;
  root.querySelectorAll<HTMLElement>("section[data-part]").forEach((sec) => {
    const name = SECTIONS.find((x) => x.id === sec.dataset.part)?.name.toLowerCase() ?? "";
    // the section's own name matches ("privacy"): all of it stays
    if (words.every((w) => name.includes(w))) {
      found++;
      return;
    }
    let heading: HTMLElement | null = null;
    let headingHas = false;
    const closeHeading = () => {
      if (heading && !headingHas) hide(heading);
    };
    for (const el of Array.from(sec.children) as HTMLElement[]) {
      if (el.tagName === "H2") {
        closeHeading();
        heading = el;
        // a heading that matches keeps everything under it
        headingHas = hit(el);
        if (headingHas) found++;
        continue;
      }
      if (heading && hit(heading)) continue;
      if (!hit(el)) {
        hide(el);
        continue;
      }
      found++;
      headingHas = true;
      // a card of rows: only the rows that match
      if (el.classList.contains("card") && el.children.length > 1) {
        const rows = Array.from(el.children) as HTMLElement[];
        // rows that are only buttons ("Clear data", "Apply") belong to the rows above and stay
        const onlyButtons = (r: HTMLElement) => {
          const all = (r.textContent ?? "").trim();
          const btns = Array.from(r.querySelectorAll("button")).map((x) => x.textContent ?? "").join("").trim();
          return all.length > 0 && all === btns;
        };
        if (rows.some((r) => hit(r))) rows.forEach((r) => !hit(r) && !onlyButtons(r) && hide(r));
      }
    }
    closeHeading();
    if (!Array.from(sec.children).some((c) => !(c as HTMLElement).hidden)) hide(sec);
  });
  return found;
}

/** what's typed in the settings search (rows that don't match hide) */
const Query = createContext("");

function sectionFromHash() {
  const sub = location.hash.replace(/^#\/?settings\/?/, "").split(/[?/]/)[0];
  // old links: get started → you
  if (sub === "start") return "you";
  return SECTIONS.some((s) => s.id === sub && s.id !== "-") ? sub : "you";
}

export function SettingsPage() {
  const [s, set] = useSettings();
  const [sec, setSec] = useState(sectionFromHash);
  const [q, setQ] = useState("");
  const [version, setVersion] = useState("");
  useEffect(() => {
    const f = () => setSec(sectionFromHash());
    window.addEventListener("hashchange", f);
    invoke<{ version: string }>("app_info")
      .then((i) => setVersion(i.version))
      .catch(() => {});
    return () => window.removeEventListener("hashchange", f);
  }, []);
  if (!s) return null;
  const go = (id: string) => {
    setQ("");
    if (id === "extensions")
      return invoke("go", { input: "eywa://extensions" });
    history.replaceState(null, "", `#/settings/${id}`);
    setSec(id);
    window.scrollTo(0, 0);
  };
  const query = q.trim().toLowerCase();
  return (
    <Query.Provider value="">
      <Sec.Provider value={query ? "*" : sec}>
        <div className="min-h-screen" style={{ background: "var(--strip)" }}>
          {/* the bar across the top: title left, search in the middle (like comet) */}
          <header className="sticky top-0 z-20 flex h-[64px] items-center border-b px-6" style={{ background: "var(--strip)", borderColor: "var(--line)" }}>
            <p className="flex w-[250px] shrink-0 items-center gap-2.5">
              <CometMark size={22} />
              <span className="text-[19px] font-semibold tracking-[-0.01em]">Settings</span>
            </p>
            <label
              className="mx-auto flex h-10 w-full max-w-[720px] items-center gap-2.5 rounded-xl px-3.5 ring-1 ring-fg/10 focus-within:ring-2"
              style={{ background: "var(--field)", ["--tw-ring-color" as string]: "color-mix(in srgb, var(--accent) 60%, transparent)" }}
            >
              <MagnifyingGlass size={16} className="text-fg/50" />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search settings" className="h-full flex-1 bg-transparent text-[13.5px] outline-none placeholder:text-fg/40" />
              {q && (
                <button className="ib !h-6 !w-6" onClick={() => setQ("")} title="Clear">
                  <X size={13} />
                </button>
              )}
            </label>
            <div className="w-[250px] shrink-0" />
          </header>
          <div className="flex">
            <nav className="sticky top-[64px] h-[calc(100vh-64px)] w-[270px] shrink-0 overflow-y-auto px-3 py-4">
              {SECTIONS.map((x, i) =>
                x.id === "-" ? (
                  <div key={i} className="mx-3 my-3 h-px" style={{ background: "var(--line)" }} />
                ) : (
                  <button
                    key={x.id}
                    onClick={() => go(x.id)}
                    className={`row mb-0.5 w-full text-left text-[14px] ${!query && sec === x.id ? "sel font-semibold" : ""}`}
                    style={!query && sec === x.id ? { color: "var(--accent)" } : undefined}
                  >
                    {x.id === "about" ? <CometMark size={18} /> : <x.icon size={18} strokeWidth={1.75} />}
                    <span className="flex-1">{x.name}</span>
                    {x.id === "extensions" && <L.ExternalLink size={14} className="text-fg/40" />}
                    {x.id === "about" && version && <span className="text-[11.5px] text-fg/40">v{version}</span>}
                  </button>
                ),
              )}
            </nav>
            <main data-searching={query ? "" : undefined} className="min-w-0 flex-1 px-10 pb-24 pt-8">
              <SearchFilter query={query} dep={s} />
              <div id="settings-body" className="mx-auto max-w-[720px]">
                <Start s={s} set={set} />
                <Privacy s={s} set={set} />
                <Customize s={s} set={set} />
                <Appearance s={s} set={set} />
                <Search s={s} set={set} />
                <Downloads />
                <Shortcuts />
                <Reset />
                <About />
              </div>
            </main>
          </div>
        </div>
      </Sec.Provider>
    </Query.Provider>
  );
}

/** runs the search over what's on screen, again whenever something below changes (lists that load later) */
function SearchFilter({ query, dep }: { query: string; dep: unknown }) {
  const [none, setNone] = useState(false);
  useLayoutEffect(() => {
    const root = document.getElementById("settings-body");
    if (!root) return;
    let busy = false;
    const run = () => {
      if (busy) return;
      busy = true;
      setNone(filterSettings(root, query) === 0);
      busy = false;
    };
    run();
    if (!query) return;
    const mo = new MutationObserver((list) => {
      // only new things on the page, not our own hiding
      if (list.some((m) => m.type === "childList")) run();
    });
    mo.observe(root, { childList: true, subtree: true });
    return () => mo.disconnect();
  }, [query, dep]);
  if (!query || !none) return null;
  return (
    <div className="mx-auto max-w-[720px] pt-16 text-center">
      <L.SearchX size={34} strokeWidth={1.5} className="mx-auto text-fg/30" />
      <p className="mt-4 text-[15px]">Nothing in settings for “{query}”</p>
      <p className="mt-1 text-[13px] text-fg/50">Try another word, like “theme”, “tabs” or “cookies”.</p>
    </div>
  );
}

type P = { s: Settings; set: (p: Partial<Settings>) => void };

function H({ children }: { children: React.ReactNode }) {
  // while searching the section titles step back, the matching rows speak for themselves
  const q = useContext(Query);
  if (q) return null;
  return (
    <h2 className="mb-3 mt-9 text-[15px] font-semibold first:mt-0">
      {children}
    </h2>
  );
}
function Row({
  icon,
  title,
  sub,
  children,
}: {
  icon?: React.ReactNode;
  title: string;
  sub?: string;
  children?: React.ReactNode;
}) {
  const q = useContext(Query);
  if (q && !`${title} ${sub ?? ""}`.toLowerCase().includes(q)) return null;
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

/** "import from another browser": a row that opens up */
function ImportRow() {
  const [open, setOpen] = useState(false);
  return (
    <div>
      <button className="flex w-full items-center gap-4 px-4 py-3.5 text-left transition-colors hover:bg-fg/[0.03]" onClick={() => setOpen(!open)}>
        <span className="flex-1 text-[14px]">Import from another browser</span>
        <L.ChevronRight size={17} className={`text-fg/40 transition-transform ${open ? "rotate-90" : ""}`} />
      </button>
      {open && (
        <div className="px-4 pb-4">
          <ImportFrom />
        </div>
      )}
    </div>
  );
}

function Start({ s, set }: P) {
  const [asked, setAsked] = useState(false);
  const q = useContext(Query);
  return (
    <>
      <Part id="you">
        <H>You and eywa</H>
        <AccountCard s={s} set={set} importRow={<ImportRow />} />
        <div className="card mt-3">
          <Row icon={<BookmarkSimple size={18} />} title="Bookmarks file" sub="An HTML bookmarks export from any browser.">
            <ImportBookmarks />
          </Row>
        </div>
      </Part>
      <Part id="default">
        <H>Default browser</H>
        <div className="card">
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
        </div>
      </Part>
      <Part id="startup">
        <H>On startup</H>
        <div className="card">
          <Row icon={<ArrowCounterClockwise size={18} />} title="Open the tabs from last time" sub="Otherwise eywa starts with a new tab.">
            <Switch on={s.restore_session} onChange={(v) => set({ restore_session: v })} />
          </Row>
        </div>
      </Part>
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
          const doc = new DOMParser().parseFromString(
            await f.text(),
            "text/html",
          );
          const have = new Set(
            (await invoke<{ url: string }[]>("bookmarks")).map((b) => b.url),
          );
          let n = 0;
          for (const a of Array.from(doc.querySelectorAll("a[href]")).slice(
            0,
            5000,
          )) {
            const url = a.getAttribute("href") ?? "";
            if (!/^https?:\/\//.test(url) || have.has(url)) continue;
            have.add(url);
            await invoke("bookmark_toggle", {
              url,
              title: (a.textContent ?? "").trim().slice(0, 200),
            });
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

const GROUPS: Theme["group"][] = [
  "eywa",
  "Retro desktop",
  "Game worlds",
  "Plain",
  "Colour",
  "Block worlds",
  "Brick worlds",
];

function Appearance({ s, set }: P) {
  const wall = useWallpaper();
  const look = useLook();
  const q = useContext(Query);
  const has = (words: string) => !q || words.includes(q);
  const file = useRef<HTMLInputElement>(null);
  const [err, setErr] = useState<string | null>(null);
  return (
    <>
      <Part id="appearance">
      <H>Theme</H>
      {has("theme themes colour color dark light retro xp windows") &&
        GROUPS.map((g) => (
          <div key={g} className="mb-5">
            <p className="mb-2 text-[12px] font-semibold text-fg/50">{g}</p>
            <div className="grid grid-cols-3 gap-3 sm:grid-cols-4">
              {THEMES.filter((t) => t.group === g).map((t) => (
                <ThemeCard
                  key={t.id}
                  t={t}
                  on={s.theme === t.id}
                  pick={() => set({ theme: t.id })}
                />
              ))}
            </div>
          </div>
        ))}

      <H>New tab</H>
      <p className="hint -mt-1 mb-3 text-[12.5px] text-fg/50">
        Keep a theme's layout with a different picture, or the other way round.
      </p>
      <div className="card divide-y divide-fg/10">
        <Row icon={<Rows size={18} />} title="Layout">
          <select
            className="field h-8 px-2 text-[13px]"
            value={look.layout}
            onChange={(e) =>
              setLook({ layout: e.target.value as typeof look.layout })
            }
          >
            {NT_LAYOUTS.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
          </select>
        </Row>
        {has("picture background wallpaper image photo") && (
          <div className="px-4 py-3.5">
            <p className="mb-2.5 flex items-center gap-4 text-[13.5px]">
              <span className="text-fg/60">
                <ImageSquare size={18} />
              </span>
              Picture
              {wall ? (
                <span className="text-[12px] text-fg/45">
                  your own picture is on (remove it below to use these)
                </span>
              ) : null}
            </p>
            <div
              className={`flex flex-wrap gap-2 pl-[34px] ${wall ? "opacity-40" : ""}`}
            >
              <button
                onClick={() => setLook({ bg: null })}
                className="grid h-12 w-[72px] place-items-center rounded-lg border-2 text-[11px]"
                style={{
                  borderColor:
                    look.bg == null ? "var(--accent)" : "rgb(var(--fg) / 0.12)",
                }}
                title="The theme's own picture"
              >
                Theme's
              </button>
              {THEMES.map((t) => {
                const bg = background(t, null);
                return (
                  <button
                    key={t.id}
                    title={t.name}
                    onClick={() => setLook({ bg: t.id })}
                    className={`h-12 w-[72px] rounded-lg border-2 ${bg.pixelated ? "pixelated" : ""}`}
                    style={{
                      background: bg.css,
                      borderColor:
                        look.bg === t.id ? "var(--accent)" : "transparent",
                    }}
                  />
                );
              })}
            </div>
          </div>
        )}
      </div>
      <div className="card mt-3">
        <Row
          icon={<ImageSquare size={18} />}
          title="Your own picture"
          sub={
            wall
              ? "Shown on every new tab, inside whatever layout you picked."
              : "Any picture from your computer. The layout stays, only the picture changes."
          }
        >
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

      <H>Motion</H>
      <div className="card">
        <Row icon={<Sparkle size={18} />} title="Animations" sub="Tabs, menus and pages glide in. Subtle keeps it calm, off keeps it still.">
          <div className="flex rounded-lg bg-fg/[0.06] p-0.5">
            {(["lively", "subtle", "off"] as const).map((v) => (
              <button key={v} onClick={() => set({ animations: v })} className={`h-7 rounded-md px-3 text-[12.5px] capitalize ${s.animations === v ? "bg-fg/15 font-semibold" : "text-fg/60"}`}>
                {v}
              </button>
            ))}
          </div>
        </Row>
      </div>
      </Part>
      <Part id="tabs">
      <H>Tabs and layout</H>
      <div
        className={`mb-3 grid grid-cols-2 gap-3 sm:grid-cols-4 ${has("layout tabs top left right row sidebar vertical") ? "" : "hidden"}`}
      >
        {LAYOUTS.map((l) => (
          <button
            key={l.id}
            onClick={() => set({ tabs: l.id })}
            title={l.hint}
            className={`rounded-xl border-2 p-2 text-left transition-colors ${s.tabs === l.id ? "" : "border-transparent hover:border-fg/20"}`}
            style={
              s.tabs === l.id ? { borderColor: "var(--accent)" } : undefined
            }
          >
            <LayoutPreview id={l.id} h={70} />
            <p className="mt-2 flex items-center gap-1.5 text-[12.5px]">
              {s.tabs === l.id && (
                <CheckCircle
                  size={14}
                  weight="fill"
                  style={{ color: "var(--accent)" }}
                />
              )}
              {l.name}
            </p>
          </button>
        ))}
      </div>
      <div className="card divide-y divide-fg/10">
        {(s.tabs === "side" || s.tabs === "right") && (
          <Row
            icon={<SidebarSimple size={18} />}
            title="Small tab list"
            sub="Only the icons. Ctrl+B switches."
          >
            <Switch
              on={s.sidebar_collapsed}
              onChange={(v) => set({ sidebar_collapsed: v })}
            />
          </Row>
        )}
        <Row icon={<BookmarkSimple size={18} />} title="Bookmarks bar">
          <Switch
            on={s.show_bookmarks_bar}
            onChange={(v) => set({ show_bookmarks_bar: v })}
          />
        </Row>
        <Row
          icon={<SidebarSimple size={18} />}
          title="Web panels"
          sub="A rail on the right: Discord, Spotify and other sites open beside the page."
        >
          <Switch
            on={s.show_sidebar}
            onChange={(v) => set({ show_sidebar: v })}
          />
        </Row>
        <Row icon={<House size={18} />} title="Home button">
          <Switch on={s.show_home} onChange={(v) => set({ show_home: v })} />
        </Row>
        <Row icon={<ChartBar size={18} />} title="Shields stats on the new tab">
          <Switch on={s.show_stats} onChange={(v) => set({ show_stats: v })} />
        </Row>
        <Row
          icon={<ArrowsOutSimple size={18} />}
          title="Compact mode"
          sub="Tabs and address bar hide until the mouse touches the top (or left) edge."
        >
          <Switch on={s.compact} onChange={(v) => set({ compact: v })} />
        </Row>
        <Row
          icon={<CircleHalf size={18} />}
          title="Websites"
          sub="Sites that support it switch to a dark or light look."
        >
          <div className="flex rounded-lg bg-fg/[0.06] p-0.5">
            {(["auto", "dark", "light"] as const).map((v) => (
              <button
                key={v}
                onClick={() => set({ site_theme: v })}
                className={`h-7 rounded-md px-3 text-[12.5px] ${s.site_theme === v ? "bg-fg/15 font-semibold" : "text-fg/60"}`}
              >
                {v === "auto"
                  ? "Like Windows"
                  : v === "dark"
                    ? "Dark"
                    : "Light"}
              </button>
            ))}
          </div>
        </Row>
      </div>
      </Part>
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

function ThemeCard({
  t,
  on,
  pick,
}: {
  t: Theme;
  on: boolean;
  pick: () => void;
}) {
  const bg = background(t, null);
  return (
    <button
      onClick={pick}
      className={`overflow-hidden rounded-xl border-2 text-left transition-colors ${on ? "" : "border-transparent hover:border-fg/20"}`}
      style={on ? { borderColor: "var(--accent)" } : undefined}
    >
      {/* a tiny browser: tab strip, toolbar, the new tab picture */}
      <div className="h-[86px]" style={{ background: t.strip }}>
        <div className="flex h-3 items-end gap-1 px-1.5">
          <span
            className="h-2 w-8 rounded-t-sm"
            style={{ background: t.toolbar }}
          />
          <span
            className="h-2 w-6 rounded-t-sm opacity-40"
            style={{ background: t.toolbar }}
          />
        </div>
        <div
          className="flex h-4 items-center px-1.5"
          style={{ background: t.toolbar }}
        >
          <span
            className="h-2 flex-1 rounded-full"
            style={{ background: t.field }}
          />
          <span
            className="ml-1 h-2 w-2 rounded-full"
            style={{ background: t.accent }}
          />
        </div>
        <div
          className={`h-[62px] ${bg.pixelated ? "pixelated" : ""}`}
          style={{ background: bg.css }}
        />
      </div>
      <p className="flex items-center gap-1.5 bg-fg/[0.04] px-2.5 py-2 text-[12.5px]">
        {on && (
          <CheckCircle
            size={14}
            weight="fill"
            style={{ color: "var(--accent)" }}
          />
        )}
        {t.name}
      </p>
    </button>
  );
}

function Search({ s, set }: P) {
  return (
    <Part id="search">
      <H>Search engine</H>
      <p className="hint mb-3 text-[13px] text-fg/55">
        Used when you type something that isn't a web address.
      </p>
      <div className="card divide-y divide-fg/10">
        {SEARCH_ENGINES.map((e) => (
          <label
            key={e.id}
            className="flex cursor-default items-center gap-3 px-4 py-3"
          >
            <input
              type="radio"
              name="engine"
              checked={s.search === e.id}
              onChange={() => set({ search: e.id })}
              style={{ accentColor: "var(--accent)" }}
            />
            <span className="flex-1 text-[13.5px]">{e.name}</span>
            <span className="text-[12px] text-fg/40">
              {e.url.replace(/^https:\/\//, "").split("?")[0]}
            </span>
          </label>
        ))}
      </div>
    </Part>
  );
}

function Privacy({ s, set }: P) {
  const [cookies, setCookies] = useState(true);
  const [cache, setCache] = useState(true);
  const [hist, setHist] = useState(false);
  const [state, setState] = useState<"idle" | "busy" | "done" | "failed">(
    "idle",
  );
  const opts: [string, string, boolean, (b: boolean) => void][] = [
    [
      "Cookies and site data",
      "Signs you out of most sites.",
      cookies,
      setCookies,
    ],
    [
      "Cached pictures and files",
      "Pages load a bit slower the first time again.",
      cache,
      setCache,
    ],
    ["History", "Every page in eywa://history.", hist, setHist],
  ];
  return (
    <>
      <Part id="privacy">
      <H>Clear browsing data</H>
      <div className="card">
        {opts.map(([title, sub, v, f]) => (
          <label
            key={title}
            className="flex cursor-default items-center gap-3 px-4 py-3"
          >
            <input
              type="checkbox"
              checked={v}
              onChange={(e) => f(e.target.checked)}
              style={{ accentColor: "var(--accent)" }}
            />
            <span className="flex-1">
              <span className="block text-[13.5px]">{title}</span>
              <span className="block text-[12px] text-fg/50">{sub}</span>
            </span>
          </label>
        ))}
        <div className="flex items-center justify-end gap-3 border-t border-fg/10 px-4 py-3">
          {state === "done" && (
            <span className="text-[12.5px] text-fg/60">Cleared.</span>
          )}
          {state === "failed" && (
            <span className="text-[12.5px] text-red-400">
              Couldn't clear everything. Open a tab and try again.
            </span>
          )}
          <button
            className="btn primary"
            disabled={state === "busy" || (!cookies && !cache && !hist)}
            onClick={async () => {
              setState("busy");
              let ok = true;
              if (hist)
                await invoke("history_delete", { id: null }).catch(
                  () => (ok = false),
                );
              if (cookies || cache)
                ok =
                  (await invoke<boolean>("clear_data", {
                    cookies,
                    cache,
                  }).catch(() => false)) && ok;
              setState(ok ? "done" : "failed");
            }}
          >
            {state === "busy" ? "Clearing…" : "Clear data"}
          </button>
        </div>
      </div>
      <H>Shields</H>
      <div className="card divide-y divide-fg/10">
        <Row
          icon={<ShieldCheck size={18} />}
          title="Block ads and trackers"
          sub="On every site. You can lower shields per site from the toolbar."
        >
          <Switch on={s.shields} onChange={(v) => set({ shields: v })} />
        </Row>
        <Row
          icon={<Cookie size={18} />}
          title="Block cookie banners"
          sub="Hides most “we use cookies” popups (extra filter lists)."
        >
          <Switch
            on={s.block_cookie_banners}
            onChange={(v) => set({ block_cookie_banners: v })}
          />
        </Row>
        <Row icon={<LinkSimple size={18} />} title="Remove tracking from links" sub="Takes utm_source, fbclid, YouTube's si= and the like off a link before the page loads.">
          <Switch on={s.strip_tracking ?? true} onChange={(v) => set({ strip_tracking: v })} />
        </Row>
        <Row icon={<ShieldCheck size={18} />} title="Sites with shields down" sub="See and change every site you lowered shields for.">
          <button className="btn" onClick={() => invoke("go", { input: "eywa://shields" })}>
            Open
          </button>
        </Row>
        <Row
          icon={<Broom size={18} />}
          title="Clear data when eywa closes"
          sub="History, cookies and cache are wiped every time you close eywa. You'll be signed out of sites."
        >
          <Switch on={s.clear_on_exit} onChange={(v) => set({ clear_on_exit: v })} />
        </Row>
      </div>
      </Part>
      <Part id="performance">
      <H>Performance</H>
      <div className="card">
        <Row
          icon={<Lightning size={18} />}
          title="Memory saver"
          sub="Tabs you haven't opened for 15 minutes sleep and wake up when you click them."
        >
          <Switch
            on={s.memory_saver}
            onChange={(v) => set({ memory_saver: v })}
          />
        </Row>
      </div>
      </Part>
      <Part id="privacy">
      <H>Site permissions</H>
      <div className="card p-1.5">
        {Object.keys(s.permissions).length === 0 && (
          <p className="px-3 py-3 text-[13px] text-fg/50">
            Nothing yet. When a site asks for your camera, location and so on,
            your answer shows up here.
          </p>
        )}
        {Object.entries(s.permissions).map(([key, allow]) => {
          const [site, kind] = key.split("|");
          return (
            <div key={key} className="row">
              <span className="min-w-0 flex-1 truncate text-[13px]">
                {site} <span className="text-fg/45">· {kind}</span>
              </span>
              <span
                className={`text-[12px] ${allow ? "text-emerald-500" : "text-red-400"}`}
              >
                {allow ? "allowed" : "blocked"}
              </span>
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
      </Part>
    </>
  );
}

function About() {
  const [info, setInfo] = useState<{ version: string; portable?: boolean; everyone?: boolean } | null>(null);
  const [up, setUp] = useState<
    | "idle"
    | "checking"
    | "none"
    | { version: string; ready?: boolean }
    | "error"
  >("idle");
  const [pct, setPct] = useState<number | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    invoke<{ version: string; portable?: boolean; everyone?: boolean }>("app_info")
      .then(setInfo)
      .catch(() => {});
    invoke<{ version: string; ready?: boolean } | null>("update_check")
      .then((u) => u && setUp(u))
      .catch(() => {});
    const a = on<{ version: string; ready?: boolean }>("update", setUp);
    const b = on<number>("update-progress", setPct);
    return () => {
      a();
      b();
    };
  }, []);
  return (
    <>
      <Part id="about">
        <H>About eywa</H>
        <div className="card divide-y divide-fg/10">
          <div className="flex items-center gap-3 px-5 py-4">
            <CometMark size={30} />
            <span className="text-[19px] font-medium">eywa</span>
          </div>
          <div className="flex items-center gap-4 px-5 py-4">
            <span style={{ color: "var(--accent)" }}>
              {up === "error" ? <WarningCircle size={22} className="text-red-400" /> : typeof up === "object" ? <ArrowCircleUp size={22} /> : <CheckCircle size={22} />}
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-[13.5px]">
                {typeof up === "object" ? (up.ready ? `eywa ${up.version} is ready` : `Downloading eywa ${up.version}${pct != null ? ` · ${pct}%` : "…"}`) : up === "error" ? "Couldn't check for updates" : up === "checking" ? "Checking for updates…" : "eywa is up to date"}
              </p>
              <p className="text-[12.5px] text-fg/50">
                Version {info?.version ?? ""} (64-bit){info?.portable ? " · portable" : info?.everyone ? " · installed for everyone" : ""}
              </p>
              {err && <p className="mt-1 break-words text-[12px] text-red-400">{err}</p>}
            </div>
            <span className="h-9 w-px bg-fg/10" />
            {typeof up === "object" && up.ready ? (
              <button className="btn primary" onClick={() => invoke("update_install").catch((e) => setErr(String(e)))}>
                Restart to update
              </button>
            ) : (
              <button
                className="btn"
                disabled={up === "checking" || (typeof up === "object" && !up.ready)}
                onClick={async () => {
                  setUp("checking");
                  setErr(null);
                  try {
                    const u = await invoke<{ version: string; ready?: boolean } | null>("update_check", { fresh: true });
                    setUp(u ?? "none");
                  } catch (e) {
                    setUp("error");
                    setErr(String(e));
                  }
                }}
              >
                Check for updates
              </button>
            )}
          </div>
          <button className="flex w-full items-center px-5 py-3.5 text-left text-[13.5px] hover:bg-fg/[0.03]" onClick={() => invoke("tab_new", { url: "https://eywa.lol/support" })}>
            <span className="flex-1">Get help with eywa</span>
            <ArrowSquareOut size={16} className="text-fg/50" />
          </button>
          <button className="flex w-full items-center px-5 py-3.5 text-left text-[13.5px] hover:bg-fg/[0.03]" onClick={() => invoke("tab_new", { url: "https://eywa.lol/discord" })}>
            <span className="flex-1">Report a problem</span>
            <ArrowSquareOut size={16} className="text-fg/50" />
          </button>
        </div>
        <div className="card mt-6 px-5 py-4 text-[12.5px] leading-relaxed text-fg/50">
          <p>eywa</p>
          <p>Copyright {new Date().getFullYear()} eywa.lol. All rights reserved.</p>
          <p className="mt-2">
            eywa is made possible by{" "}
            <button className="underline underline-offset-2" style={{ color: "var(--accent)" }} onClick={() => invoke("tab_new", { url: "https://developer.microsoft.com/microsoft-edge/webview2/" })}>
              Microsoft Edge WebView2
            </button>
            ,{" "}
            <button className="underline underline-offset-2" style={{ color: "var(--accent)" }} onClick={() => invoke("tab_new", { url: "https://github.com/brave/adblock-rust" })}>
              adblock-rust
            </button>
            ,{" "}
            <button className="underline underline-offset-2" style={{ color: "var(--accent)" }} onClick={() => invoke("tab_new", { url: "https://tauri.app" })}>
              Tauri
            </button>{" "}
            and other open-source software.
          </p>
        </div>
      </Part>
    </>
  );
}

function Downloads() {
  const [s, set] = useSettings();
  const [dir, setDir] = useState("");
  useEffect(() => {
    invoke<{ downloads?: string }>("app_info").then((i) => setDir(i.downloads ?? "")).catch(() => {});
  }, []);
  return (
    <Part id="downloads">
      <H>Downloads</H>
      <div className="card">
        <Row icon={<DownloadSimple size={18} />} title="Where downloads go" sub={dir || "Your Downloads folder"}>
          <button className="btn" onClick={() => invoke("tab_new", { url: "eywa://downloads" })}>
            Show downloads
          </button>
        </Row>
        <Row icon={<L.FolderOpen size={18} strokeWidth={1.75} />} title="Ask where to save each file" sub="Windows' “Save as” box opens before every download, so you can pick the folder and name.">
          <Switch on={s?.ask_download ?? true} onChange={(v) => set({ ask_download: v })} />
        </Row>
      </div>
    </Part>
  );
}

const SHORTCUTS: [string, string][] = [
  ["New tab", "Ctrl+T"],
  ["New private tab", "Ctrl+Shift+N"],
  ["Reopen closed tab", "Ctrl+Shift+T"],
  ["Close tab", "Ctrl+W"],
  ["Next / previous tab", "Ctrl+Tab / Ctrl+Shift+Tab"],
  ["Go to tab 1 to 8, last tab", "Ctrl+1…8, Ctrl+9"],
  ["Search tabs", "Ctrl+Shift+A"],
  ["Address bar", "Ctrl+L"],
  ["Find on page", "Ctrl+F"],
  ["Bookmark page", "Ctrl+D"],
  ["History", "Ctrl+H"],
  ["Downloads", "Ctrl+J"],
  ["Zoom in / out / reset", "Ctrl+ + / Ctrl+ - / Ctrl+0"],
  ["Small sidebar", "Ctrl+B"],
  ["Back / forward", "Alt+← / Alt+→"],
  ["Reload", "Ctrl+R or F5"],
  ["Full screen", "F11"],
  ["Developer tools", "F12"],
];

function Shortcuts() {
  const q = useContext(Query);
  const list = SHORTCUTS.filter(([what]) => !q || what.toLowerCase().includes(q) || "keyboard shortcuts keys".includes(q));
  if (!list.length) return null;
  return (
    <Part id="shortcuts">
      <H>Keyboard shortcuts</H>
      <div className="card divide-y divide-fg/10">
        {list.map(([what, keys]) => (
          <div key={what} className="flex items-center gap-4 px-4 py-2.5">
            <span className="flex-1 text-[13.5px]">{what}</span>
            <span className="flex flex-wrap justify-end gap-1">
              {keys.split(" / ").map((k) => (
                <kbd key={k} className="rounded-md border px-1.5 py-0.5 font-sans text-[11.5px] text-fg/70" style={{ borderColor: "var(--line)", background: "rgb(var(--fg) / 0.05)" }}>
                  {k}
                </kbd>
              ))}
            </span>
          </div>
        ))}
      </div>
    </Part>
  );
}

function Reset() {
  const [done, setDone] = useState(false);
  return (
    <Part id="reset">
      <H>Reset settings</H>
      <div className="card">
        <Row icon={<ResetIcon size={18} />} title="Put settings back to how they came" sub="Theme, layout, search engine, shields and so on. Your bookmarks, history, extensions and workspaces stay.">
          <button
            className="btn"
            disabled={done}
            onClick={async () => {
              if (!confirm("Reset all settings?")) return;
              await invoke("settings_reset").catch(() => {});
              setDone(true);
            }}
          >
            {done ? "Done" : "Reset"}
          </button>
        </Row>
      </div>
    </Part>
  );
}

/** a row of choices, like a segmented control */
function Seg<T extends string>({ value, options, onChange }: { value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <div className="flex rounded-lg bg-fg/[0.06] p-0.5">
      {options.map(([v, label]) => (
        <button key={v} onClick={() => onChange(v)} className={`h-7 rounded-md px-3 text-[12.5px] ${value === v ? "bg-fg/15 font-semibold" : "text-fg/60"}`}>
          {label}
        </button>
      ))}
    </div>
  );
}

function Customize({ s, set }: P) {
  const c = customOf(s);
  const put = (patch: Partial<Custom>) => set({ custom: { ...c, ...patch } });
  const [css, setCss] = useState(c.css ?? "");
  const [saved, setSaved] = useState(false);
  const tool = (k: keyof NonNullable<Custom["toolbar"]>) => c.toolbar?.[k] ?? true;
  const nt = (k: keyof NonNullable<Custom["newtab"]>) => c.newtab?.[k] ?? true;
  return (
    <Part id="customize">
      <H>Browser style</H>
      <p className="hint -mt-1 mb-3 text-[12.5px] text-fg/50">A whole look in one click. Your theme's colours stay.</p>
      <div className="mb-2 grid grid-cols-3 gap-3">
        {STYLES.map((st) => (
          <button
            key={st.id}
            onClick={() => set({ custom: { ...c, ...st.set, style: st.id }, ...(st.layout ? { tabs: st.layout } : {}) })}
            className={`rounded-xl border-2 p-3 text-left transition-colors ${c.style === st.id ? "" : "border-transparent bg-fg/[0.03] hover:border-fg/20"}`}
            style={c.style === st.id ? { borderColor: "var(--accent)" } : undefined}
          >
            <span className="flex items-center gap-2 text-[13.5px] font-semibold">
              <span className="h-3 w-3 rounded-full" style={{ background: st.set.accent ?? "#a5c8ff" }} />
              {st.name}
            </span>
            <span className="mt-1 block text-[12px] text-fg/50">{st.hint}</span>
          </button>
        ))}
      </div>

      <H>Make it yours</H>
      <div className="card divide-y divide-fg/10">
        <Row icon={<L.Pipette size={18} strokeWidth={1.75} />} title="Accent colour" sub="Buttons, the active tab line, switches and links.">
          <div className="flex flex-wrap items-center justify-end gap-1.5">
            <button title="The theme's own" onClick={() => put({ accent: null })} className={`grid h-6 w-6 place-items-center rounded-full border text-[10px] ${!c.accent ? "ring-2 ring-fg/60" : ""}`} style={{ borderColor: "var(--line)" }}>
              <L.RotateCcw size={11} />
            </button>
            {ACCENTS.map((a) => (
              <button key={a} title={a} onClick={() => put({ accent: a })} className={`h-6 w-6 rounded-full ${c.accent === a ? "ring-2 ring-fg/80 ring-offset-2 ring-offset-[var(--page)]" : ""}`} style={{ background: a }} />
            ))}
            <ColorButton value={c.accent ?? null} onChange={(hex) => put({ accent: hex })} />
          </div>
        </Row>
        <Row icon={<L.Square size={18} strokeWidth={1.75} />} title="Corners">
          <Seg value={c.corners ?? "soft"} options={[["sharp", "Sharp"], ["soft", "Soft"], ["round", "Round"]]} onChange={(v) => put({ corners: v })} />
        </Row>
        <Row icon={<L.Rows3 size={18} strokeWidth={1.75} />} title="Density" sub="How tall the tab and address bars are.">
          <Seg value={c.density ?? "normal"} options={[["compact", "Compact"], ["normal", "Normal"], ["roomy", "Roomy"]]} onChange={(v) => put({ density: v })} />
        </Row>
        <Row icon={<L.Sun size={18} strokeWidth={1.75} />} title="Ambient mode" sub="The frame around the page glows in the site's own colour.">
          <Switch on={!!c.ambient} onChange={(v) => put({ ambient: v })} />
        </Row>
        <Row icon={<L.PanelTop size={18} strokeWidth={1.75} />} title="Tab style" sub="For tabs on top and the one-row layout.">
          <Seg value={c.tabStyle ?? "chrome"} options={[["chrome", "Classic"], ["pills", "Pills"], ["floating", "Floating"], ["line", "Line"]]} onChange={(v) => put({ tabStyle: v })} />
        </Row>
      </div>

      <H>Toolbar buttons</H>
      <div className="card divide-y divide-fg/10">
        {(
          [
            ["shields", "Shields", L.ShieldCheck],
            ["split", "Split view", L.Columns2],
            ["reader", "Reader mode (in the address bar)", L.BookOpenText],
            ["star", "Bookmark star (in the address bar)", L.Star],
            ["downloads", "Downloads (after a download)", L.Download],
          ] as const
        ).map(([k, label, Icon]) => (
          <Row key={k} icon={<Icon size={18} strokeWidth={1.75} />} title={label}>
            <Switch on={tool(k)} onChange={(v) => put({ toolbar: { ...c.toolbar, [k]: v } })} />
          </Row>
        ))}
        <Row icon={<L.House size={18} strokeWidth={1.75} />} title="Home button">
          <Switch on={s.show_home} onChange={(v) => set({ show_home: v })} />
        </Row>
      </div>

      <H>New tab</H>
      <div className="card divide-y divide-fg/10">
        {(
          [
            ["shortcuts", "Your most visited sites", L.LayoutGrid],
            ["wordmark", "The eywa wordmark", L.Type],
            ["clock", "Clock", L.Clock],
          ] as const
        ).map(([k, label, Icon]) => (
          <Row key={k} icon={<Icon size={18} strokeWidth={1.75} />} title={label}>
            <Switch on={nt(k) !== false} onChange={(v) => put({ newtab: { ...c.newtab, [k]: v } })} />
          </Row>
        ))}
        <Row icon={<L.ChartColumn size={18} strokeWidth={1.75} />} title="Shields stats">
          <Switch on={s.show_stats} onChange={(v) => set({ show_stats: v })} />
        </Row>
      </div>

      <H>Custom CSS</H>
      <div className="card p-4">
        <p className="text-[13px] text-fg/70">Your own styles for eywa's frame and pages (like Zen mods). Websites aren't touched.</p>
        <textarea
          value={css}
          onChange={(e) => {
            setCss(e.target.value);
            setSaved(false);
          }}
          spellCheck={false}
          placeholder={".htab.on {\n  background: hotpink;\n}"}
          rows={10}
          className="field code mt-3 w-full font-mono text-[12.5px] leading-[1.7]"
        />
        <div className="mt-2 flex justify-end gap-2">
          {c.css && (
            <button
              className="btn"
              onClick={() => {
                setCss("");
                put({ css: "" });
              }}
            >
              Remove
            </button>
          )}
          <button
            className="btn primary"
            onClick={() => {
              put({ css });
              setSaved(true);
            }}
          >
            {saved ? "Saved" : "Apply"}
          </button>
        </div>
      </div>
    </Part>
  );
}
