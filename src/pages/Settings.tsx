// eywa://settings — sections on the left like other browsers' settings
import { CrIcon } from "../lib/crIcons";
import { CometSky } from "@/lib/space";
import { IAmbient, IPuzzle, IShield } from "@/lib/icons";
import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState } from "react";
import { L } from "@/lib/crL";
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
  CaretRight,
  Sparkle,
  WarningCircle,
} from "@phosphor-icons/react";
import { crLook, inElectron, invoke, on, SEARCH_ENGINES, type Settings } from "@/lib/api";
import { useSettings } from "@/lib/hooks";
import {
  background,
  NT_LAYOUTS,
  setLook,
  setWallpaper,
  THEMES,
  PICKER,
  PICKER_IDS,
  useLook,
  useWallpaper,
  type Theme,
} from "@/lib/themes";
import { ColorButton } from "@/lib/ColorPicker";
import { Select } from "@/lib/Select";
import { AccountCard, Modal } from "./Account";
import { SwitchSettings } from "./Switch";
import { Favicon } from "@/lib/ui";
import { LANGUAGES, langName } from "@/lib/pagemenu";
import { CometMark, Switch } from "@/lib/ui";
import { LAYOUTS, LayoutPreview } from "@/lib/layouts";
import { ImportFrom } from "./ImportFrom";
import { lookLike } from "@/lib/looklike";
import { SiteSettings } from "./SiteSettings";
import { UI_LANGS, uiLang, uiLangName } from "@/lib/i18n";
import { ACCENTS, MOTION_LOOKS, customOf, STYLES, type MotionLook, type StyleId, type Custom } from "@/lib/custom";

// laid out like comet / chrome: you, privacy, look… then the smaller stuff, then extensions and about
const SECTIONS = [
  // chromium's order (you, autofill, privacy, performance, appearance, search, default browser, on startup | languages,
  // downloads, accessibility, system, reset | extensions, about), eywa's own pages where comet has its extras
  { id: "you", name: "You and Eywa", icon: L.User, cr: "person" },
  { id: "autofill", name: "Autofill and passwords", icon: L.KeyRound, cr: "password" },
  { id: "privacy", name: "Privacy and security", icon: L.ShieldCheck, cr: "security" },
  { id: "performance", name: "Performance", icon: L.Gauge, cr: "speed" },
  { id: "appearance", name: "Appearance", icon: L.Palette, cr: "palette" },
  { id: "customize", name: "Make it yours", icon: L.SlidersHorizontal, cr: "tune" },
  { id: "tabs", name: "Tabs", icon: L.AppWindow, cr: "tab" },
  { id: "notifications", name: "Notifications", icon: L.Bell, cr: "notifications" },
  { id: "search", name: "Search engine", icon: L.Search, cr: "search" },
  { id: "default", name: "Default browser", icon: L.Monitor, cr: "webAsset" },
  { id: "startup", name: "On startup", icon: L.Power, cr: "power" },
  { id: "-", name: "", icon: L.Minus, cr: "" },
  { id: "languages", name: "Languages", icon: L.Languages, cr: "translate" },
  { id: "downloads", name: "Downloads", icon: L.Download, cr: "download" },
  { id: "accessibility", name: "Accessibility", icon: L.Accessibility, cr: "accessibility" },
  { id: "shortcuts", name: "Keyboard shortcuts", icon: L.Keyboard, cr: "keyboard" },
  { id: "system", name: "System", icon: L.Cpu, cr: "build" },
  { id: "reset", name: "Reset settings", icon: L.RotateCcw, cr: "restart" },
  { id: "-", name: "", icon: L.Minus, cr: "" },
  { id: "extensions", name: "Extensions", icon: IPuzzle, cr: "extension" },
  { id: "chromium", name: "Eywa Chromium", icon: L.AppWindow, cr: "v:select_window" },
  { id: "about", name: "About Eywa", icon: L.Info, cr: "person" },
] as const;

/** the big title + one line on top of each section (comet style) */
const INTRO: Record<string, [string, string]> = {
  you: ["You and Eywa", "Your profile, sync across your devices and bringing things over from another browser."],
  privacy: ["Privacy and security", "Shields, cookies, what sites may do and what Eywa keeps."],
  performance: ["Performance", "Memory saver, sites that stay awake and the tab hover card."],
  customize: ["Make it yours", "The buttons in your toolbar, corners, animations and your own styles."],
  appearance: ["Themes and new tab", "The app icon, the theme and what a new tab looks like."],
  notifications: ["Notifications", "Which sites may send you notifications."],
  tabs: ["Tabs and layout", "Where your tabs go and how the window is laid out."],
  search: ["Search engine", "Where searches from the address bar go, in normal and private windows."],
  default: ["Default browser", "Open links from other apps in Eywa."],
  autofill: ["Autofill and passwords", "Saving passwords and filling in forms, kept on this PC."],
  startup: ["On startup", "What Eywa shows when it opens."],
  languages: ["Languages", "The languages websites use, and translating pages."],
  accessibility: ["Accessibility", "Making pages easier to see and to use."],
  system: ["System", "Graphics acceleration and your computer's proxy."],
  downloads: ["Downloads", "Where files go and whether Eywa asks first."],
  shortcuts: ["Keyboard shortcuts", "Everything you can do from the keyboard."],
  reset: ["Reset settings", "Put Eywa's settings back to how they came."],
  about: ["About Eywa", "The version you have, updates and the people behind it."],
};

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
  if (sub === "site") return "site";
  // chromium's address for its "delete browsing data" box
  if (sub === "clearBrowserData") return "privacy";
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
  // the page's layout (make it yours → settings page)
  const lay = customOf(s).settingsLayout ?? "sidebar";
  return (
    <Query.Provider value="">
      <Sec.Provider value={query ? "*" : sec}>
        <div className="settings-page relative min-h-screen" style={{ background: "var(--strip)" }}>
          <div aria-hidden className="settings-glow pointer-events-none absolute inset-x-0 top-0 h-[360px]" />
          {/* comet's installer sky behind the whole page (fixed, so it stays while you scroll) */}
          <CometSky className="comet-sky-faint !fixed" />
          {/* the bar across the top: title left, search in the middle (like comet) */}
          <header className="settings-head sticky top-0 z-20 flex h-[64px] items-center border-b px-6" style={{ borderColor: "var(--line)" }}>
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
          <div className={lay === "top" ? "flex flex-col" : "flex"}>
            {lay === "top" ? (
              // a bar of sections along the top, like a site's tabs
              <nav className="settings-topnav sticky top-[64px] z-10 flex gap-1 overflow-x-auto border-b px-6 py-2" style={{ borderColor: "var(--line)", background: "var(--strip)" }}>
                {SECTIONS.filter((x) => x.id !== "-").map((x) => (
                  <button key={x.id} onClick={() => go(x.id)} className={`nav-item row !w-auto shrink-0 whitespace-nowrap px-3 text-[13px] ${!query && sec === x.id ? "sel font-semibold" : ""}`}>
                    {x.id === "about" ? <CometMark size={15} /> : <CrIcon name={x.cr} size={16} />}
                    <span>{x.name}</span>
                  </button>
                ))}
              </nav>
            ) : (
              <nav className={`settings-nav sticky top-[64px] h-[calc(100vh-64px)] shrink-0 overflow-y-auto py-4 ${lay === "icons" ? "w-[68px] px-2" : "w-[270px] px-3"}`}>
                {SECTIONS.map((x, i) =>
                  x.id === "-" ? (
                    <div key={i} className="mx-3 my-3 h-px" style={{ background: "var(--line)" }} />
                  ) : (
                    <button
                      key={x.id}
                      onClick={() => go(x.id)}
                      title={lay === "icons" ? x.name : undefined}
                      className={`nav-item row mb-0.5 w-full text-left text-[14px] ${lay === "icons" ? "justify-center !px-0" : ""} ${!query && sec === x.id ? "sel font-semibold" : ""}`}
                    >
                      {x.id === "about" ? <CometMark size={18} /> : <CrIcon name={x.cr} size={20} />}
                      {lay !== "icons" && <span className="flex-1">{x.name}</span>}
                      {lay !== "icons" && x.id === "extensions" && <CrIcon name="openInNew" size={18} className="cr-ext-out" />}
                      {lay !== "icons" && x.id === "about" && version && <span className="text-[11.5px] text-fg/40">v{version}</span>}
                    </button>
                  ),
                )}
              </nav>
            )}
            <main data-searching={query ? "" : undefined} className="relative min-w-0 flex-1 px-10 pb-24 pt-8">
              {/* comet's quiet sky behind "you and eywa": a few still stars and a planet's glow (costs nothing) */}

              <SearchFilter query={query} dep={s} />
              <div id="settings-body" key={query ? "q" : sec} className="settings-body relative mx-auto max-w-[720px]">
                {!query && INTRO[sec] && (
                  <div className="settings-intro">
                    <h1 className="text-[28px] font-semibold tracking-[-0.02em]">{INTRO[sec][0]}</h1>
                    <p className="mt-1.5 text-[13.5px] text-fg/55">{INTRO[sec][1]}</p>
                  </div>
                )}
                {sec === "site" && !query && <SiteSettings s={s} set={set} />}
                <Start s={s} set={set} />
                <Privacy s={s} set={set} />
                <Customize s={s} set={set} />
                <Appearance s={s} set={set} />
                <Search s={s} set={set} />
                <Languages s={s} set={set} />
                <Accessibility s={s} set={set} />
                <System s={s} set={set} />
                <Notifications s={s} set={set} />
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
    <h2 className="cr-title mb-3 mt-9 text-[15px] font-semibold first:mt-0">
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
    <div className="cr-row flex items-center gap-4 px-4 py-3.5">
      {icon && <span className="cr-row-ic text-fg/60">{icon}</span>}
      <div className="min-w-0 flex-1">
        <p className="cr-label text-[13.5px]">{title}</p>
        {sub && <p className="cr-sub mt-0.5 text-[12px] text-fg/50">{sub}</p>}
      </div>
      {children}
    </div>
  );
}

/** "import from another browser": a row that opens up */
/** chromium's row with an icon in front (privacy and security): icon, title, sub, arrow */
function CrLinkRow({ icon, title, sub, onClick }: { icon: string; title: string; sub?: string; onClick: () => void }) {
  const q = useContext(Query);
  if (q && !`${title} ${sub ?? ""}`.toLowerCase().includes(q)) return null;
  return (
    <button className="cr-row cr-icon-row flex w-full items-center gap-4 px-4 py-3.5 text-left transition-colors hover:bg-fg/[0.03]" onClick={onClick}>
      <CrIcon name={icon} size={20} className="shrink-0 text-fg/70" />
      <span className="min-w-0 flex-1">
        <span className="cr-label block text-[13.5px]">{title}</span>
        {sub && <span className="cr-sub block text-[12px] text-fg/50">{sub}</span>}
      </span>
      <L.ChevronRight size={18} className="text-fg/60" />
    </button>
  );
}

/** chromium's "delete browsing data" box: a time range, what to delete, cancel / delete data */
const RANGES: [string, string, number][] = [
  ["15m", "Last 15 minutes", 15 * 60_000],
  ["1h", "Last hour", 3_600_000],
  ["24h", "Last 24 hours", 86_400_000],
  ["7d", "Last 7 days", 7 * 86_400_000],
  ["4w", "Last 4 weeks", 28 * 86_400_000],
  ["all", "All time", 0],
];
function ClearDataDialog({ onClose }: { onClose: () => void }) {
  const [range, setRange] = useState("1h");
  const [hist, setHist] = useState(true);
  const [cookies, setCookies] = useState(true);
  const [cache, setCache] = useState(true);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const opts: [string, string, boolean, (b: boolean) => void][] = [
    ["Browsing history", "Clears history from all synced devices", hist, setHist],
    ["Cookies and other site data", "Signs you out of most sites", cookies, setCookies],
    ["Cached images and files", "Frees up space. Some sites may load more slowly on your next visit.", cache, setCache],
  ];
  const go = async () => {
    setBusy(true);
    const ms = RANGES.find((r) => r[0] === range)![2];
    if (hist) await (inElectron ? invoke("history_delete_since", { since: ms ? Date.now() - ms : 0 }) : ms === 0 ? invoke("history_delete", { id: null }) : Promise.resolve()).catch(() => {});
    if (cookies || cache) await invoke("clear_data", { cookies, cache }).catch(() => {});
    setBusy(false);
    setDone(true);
    setTimeout(onClose, 700);
  };
  return (
    <Modal title="Delete browsing data" onClose={onClose} w={520}>
      <div className="cr-dialog px-6 pb-5 pt-1">
        <div className="cr-chips mb-3 flex flex-wrap gap-2">
          {RANGES.map(([id, name]) => (
            <button key={id} className={range === id ? "on" : ""} onClick={() => setRange(id)}>
              {range === id && <L.Check size={14} />} {name}
            </button>
          ))}
        </div>
        {opts.map(([title, sub, v, f]) => (
          <label key={title} className="flex cursor-default items-start gap-4 py-2.5">
            <input type="checkbox" className="cr-check mt-0.5" checked={v} onChange={(e) => f(e.target.checked)} />
            <span className="flex-1">
              <span className="block text-[13px] font-medium">{title}</span>
              <span className="block text-[12px] text-fg/55">{sub}</span>
            </span>
          </label>
        ))}
        <div className="mt-4 flex items-center justify-end gap-2">
          {done && <span className="mr-auto text-[12.5px] text-fg/60">Deleted.</span>}
          <button className="btn cr-text-btn" onClick={onClose}>
            Cancel
          </button>
          <button className="btn primary" disabled={busy || (!hist && !cookies && !cache)} onClick={go}>
            {busy ? "Deleting…" : "Delete data"}
          </button>
        </div>
      </div>
    </Modal>
  );
}

/** chromium's link row: the whole row clicks, an arrow (or ↗ for something that opens elsewhere) on the right */
function LinkRow({ title, sub, out, onClick }: { title: string; sub?: string; out?: boolean; onClick: () => void }) {
  const q = useContext(Query);
  if (q && !`${title} ${sub ?? ""}`.toLowerCase().includes(q)) return null;
  return (
    <button className="cr-row flex w-full items-center gap-4 px-4 py-3.5 text-left transition-colors hover:bg-fg/[0.03]" onClick={onClick}>
      <span className="min-w-0 flex-1">
        <span className="cr-label block text-[13.5px]">{title}</span>
        {sub && <span className="cr-sub block text-[12px] text-fg/50">{sub}</span>}
      </span>
      {out ? <CrIcon name="openInNew" size={20} className="text-fg/60" /> : <L.ChevronRight size={18} className="text-fg/60" />}
    </button>
  );
}

function ImportRow() {
  const [open, setOpen] = useState(false);
  const [s, set] = useSettings();
  return (
    <div>
      <button className="cr-row flex w-full items-center gap-4 px-4 py-3.5 text-left transition-colors hover:bg-fg/[0.03]" onClick={() => setOpen(!open)}>
        <span className="cr-label flex-1 text-[14px]">Import from another browser</span>
        <L.ChevronRight size={17} className={`text-fg/40 transition-transform ${open ? "rotate-90" : ""}`} />
      </button>
      {open && (
        <div className="px-4 pb-4">
          <ImportFrom onLook={(id) => { const p = s && lookLike(s, id); if (p) set(p); }} />
        </div>
      )}
    </div>
  );
}

function Start({ s, set }: P) {
  const [asked, setAsked] = useState(false);
  // windows says what opens links: checked now, and again when you come back from its settings
  const [isDef, setIsDef] = useState(false);
  useEffect(() => {
    const check = () => invoke<boolean>("is_default").then(setIsDef).catch(() => {});
    check();
    window.addEventListener("focus", check);
    const t = setInterval(check, asked ? 3000 : 30000);
    return () => {
      window.removeEventListener("focus", check);
      clearInterval(t);
    };
  }, [asked]);
  const q = useContext(Query);
  return (
    <>
      <Part id="you">
        <H>You and Eywa</H>
        <AccountCard s={s} set={set} importRow={<ImportRow />} />
        <H>Import</H>
        <div className="card">
          <Row icon={<BookmarkSimple size={18} />} title="Bookmarks file" sub="An HTML bookmarks export from any browser.">
            <ImportBookmarks />
          </Row>
        </div>
      </Part>
      <Part id="default">
        <H>Default browser</H>
        <div className="card">
          <Row icon={<CometMark size={18} />} title={isDef ? "Eywa is your default browser" : "Make Eywa your default browser"} sub={isDef ? "Links from other apps open here." : "Windows opens its Default apps page, pick Eywa under Web browser."}>
            {isDef ? (
              <span className="flex items-center gap-1.5 text-[13px] font-medium" style={{ color: "var(--accent)" }}>
                <L.CircleCheck size={16} /> Default
              </span>
            ) : (
              <button
                className="btn primary"
                onClick={() => {
                  invoke("make_default");
                  setAsked(true);
                }}
              >
                {asked ? "Opened Windows settings" : "Make default"}
              </button>
            )}
          </Row>
        </div>
      </Part>
      <Part id="startup">
        <H>On startup</H>
        <StartupChoice s={s} set={set} />
      </Part>
    </>
  );
}

/** on startup, like chromium: the new tab page, where you left off, or pages you pick */
function StartupChoice({ s, set }: P) {
  const c = customOf(s) as Custom & { startPages?: string[]; startMode?: string };
  const mode = c.startMode === "pages" ? "pages" : s.restore_session ? "continue" : "newtab";
  const pages = c.startPages ?? [];
  const [adding, setAdding] = useState("");
  const pick = (m: "newtab" | "continue" | "pages") => set({ restore_session: m === "continue", custom: { ...c, startMode: m } } as Partial<Settings>);
  const opt = (m: "newtab" | "continue" | "pages", label: string) => (
    <button className={`cr-radio flex w-full items-center gap-4 px-4 py-3 text-left ${mode === m ? "on" : ""}`} onClick={() => pick(m)}>
      <span className="radio" />
      <span className="cr-label text-[13.5px]">{label}</span>
    </button>
  );
  return (
    <div className="card">
      {opt("newtab", "Open the New Tab page")}
      {opt("continue", "Continue where you left off")}
      {opt("pages", "Open a specific page or set of pages")}
      {mode === "pages" && (
        <div className="cr-indent pb-2">
          {pages.map((u) => (
            <div key={u} className="cr-row flex items-center gap-3 px-4 py-2.5">
              <Favicon url={u} size={16} />
              <span className="min-w-0 flex-1 truncate text-[13px]">{u}</span>
              <button className="ib !h-7 !w-7" title="Remove" onClick={() => set({ custom: { ...c, startPages: pages.filter((x) => x !== u) } } as Partial<Settings>)}>
                <X size={13} />
              </button>
            </div>
          ))}
          <form
            className="flex items-center gap-2 px-4 py-2"
            onSubmit={(e) => {
              e.preventDefault();
              let u = adding.trim();
              if (!u) return;
              if (!/^[a-z]+:\/\//i.test(u)) u = `https://${u}`;
              set({ custom: { ...c, startPages: [...pages.filter((x) => x !== u), u].slice(0, 20) } } as Partial<Settings>);
              setAdding("");
            }}
          >
            <input className="field h-9 flex-1 rounded-lg px-3 text-[13px]" value={adding} onChange={(e) => setAdding(e.target.value)} placeholder="Add a new page (address)" spellCheck={false} />
            <button className="btn" disabled={!adding.trim()}>
              Add
            </button>
          </form>
        </div>
      )}
    </div>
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
          // rust reads the whole file in one go (it used to be one call per bookmark from here)
          const n = await invoke<number>("bookmarks_import_html", { html: await f.text() }).catch(() => 0);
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
  "Eywa",
  "Like your old browser",
  "Retro desktop",
  "Game worlds",
  "Plain",
  "Colour",
  "Block worlds",
  "Brick worlds",
  "Effects",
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
      {crLook() ? (
        <CrAppearance s={s} set={set} has={has} />
      ) : (
        <>
      <AppIcon s={s} />
      <H>Theme</H>
      {has("theme themes colour color dark light retro xp windows minecraft comet") && (
        <>
          {/* a theme from before that isn't offered any more stays on, shown here so it can be switched back to */}
          {!PICKER_IDS.has(s.theme) && THEMES.some((t) => t.id === s.theme) && (
            <div className="mb-5">
              <p className="mb-2 text-[12px] font-semibold text-fg/50">Your current theme</p>
              <div className="grid grid-cols-3 gap-3 sm:grid-cols-4">
                <ThemeCard t={THEMES.find((t) => t.id === s.theme)!} on pick={() => {}} />
              </div>
            </div>
          )}
          {PICKER.map((g) => (
            <div key={g.label} className="mb-5">
              <p className="mb-2 text-[12px] font-semibold text-fg/50">{g.label}</p>
              <div className="grid grid-cols-3 gap-3 sm:grid-cols-4">
                {g.ids
                  .map((id) => THEMES.find((t) => t.id === id))
                  .filter((t): t is Theme => !!t)
                  .map((t) => (
                    <ThemeCard key={t.id} t={t} on={s.theme === t.id} pick={() => set({ theme: t.id })} />
                  ))}
              </div>
            </div>
          ))}
        </>
      )}
        </>
      )}

      <H>New tab</H>
      <p className="hint -mt-1 mb-3 text-[12.5px] text-fg/50">
        Keep a theme's layout with a different picture, or the other way round.
      </p>
      <div className="card divide-y divide-fg/10">
        <Row icon={<Rows size={18} />} title="Layout">
          <Select value={look.layout} options={NT_LAYOUTS} onChange={(v) => setLook({ layout: v })} />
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
              {THEMES.filter((t) => PICKER_IDS.has(t.id)).map((t) => {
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
        <Row icon={<L.Wind size={18} strokeWidth={1.75} />} title="Animations like" sub="How popups, menus and new tabs move. Set by the browser style, change it on its own here.">
          <Select
            value={(customOf(s).motion ?? customOf(s).browser ?? "eywa") as MotionLook}
            options={MOTION_LOOKS.map(([id, name]) => ({ id, name }))}
            onChange={(v) => set({ custom: { ...customOf(s), motion: v } })}
            width={150}
          />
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
        <Row icon={<BookmarkSimple size={18} />} title="Bookmarks bar" sub="Your bookmarks under the address bar, with your tab groups at the start.">
          <Select
            width={200}
            value={!s.show_bookmarks_bar ? "never" : customOf(s).bmBar === "newtab" ? "newtab" : "always"}
            options={[
              { id: "always", name: "Always" },
              { id: "newtab", name: "Only on the new tab" },
              { id: "never", name: "Never" },
            ]}
            onChange={(v) => set({ show_bookmarks_bar: v !== "never", custom: { ...customOf(s), bmBar: v === "newtab" ? "newtab" : "always" } } as Partial<Settings>)}
          />
        </Row>
        <Row icon={<L.Link2 size={18} />} title="Always show full addresses" sub="With https:// and everything after the site's name.">
          <Switch on={!!customOf(s).fullUrl} onChange={(v) => set({ custom: { ...customOf(s), fullUrl: v } } as Partial<Settings>)} />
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
        <Row icon={<L.PictureInPicture2 size={18} />} title="Automatic picture in picture" sub="A video keeps playing in a small window when you switch to another tab (Eywa Chromium).">
          <Switch on={(customOf(s) as Custom & { autoPip?: boolean }).autoPip ?? true} onChange={(v) => set({ custom: { ...customOf(s), autoPip: v } } as Partial<Settings>)} />
        </Row>
        {inElectron && (
          <Row icon={<CrIcon name="v:volume_off" size={18} />} title="Mute tabs in the background" sub="Only the tab you're looking at plays sound. A tab you go back to gets its sound back.">
            <Switch on={s.mute_background ?? false} onChange={(v) => set({ mute_background: v })} />
          </Row>
        )}
        {inElectron && (
          <Row icon={<CrIcon name="v:tab" size={18} />} title="Ctrl+Tab shows pictures of your tabs" sub="Hold Ctrl and press Tab to go through them, by when you last used them.">
            <Switch on={(customOf(s) as Custom & { ctrlTabPreview?: boolean }).ctrlTabPreview ?? true} onChange={(v) => set({ custom: { ...customOf(s), ctrlTabPreview: v } } as Partial<Settings>)} />
          </Row>
        )}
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
  // a real screenshot of eywa in that theme; the little drawing only if there's none
  const [shot, setShot] = useState(true);
  return (
    <button
      onClick={pick}
      className={`theme-card group overflow-hidden rounded-xl border-2 text-left transition-colors ${on ? "" : "border-transparent hover:border-fg/20"}`}
      style={on ? { borderColor: "var(--accent)" } : undefined}
    >
      {shot ? (
        <div className="relative h-[86px] overflow-hidden" style={{ background: t.strip }}>
          <img src={`/previews/theme-${t.id}.jpg`} alt="" loading="lazy" draggable={false} onError={() => setShot(false)} className="h-full w-full object-cover object-left-top transition-transform duration-500 group-hover:scale-[1.06]" />
        </div>
      ) : (
      /* a tiny browser: tab strip, toolbar, the new tab picture */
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
      )}
      <p className="flex items-center gap-1.5 bg-fg/[0.04] px-2.5 py-2 text-[12.5px]">
        {on && (
          <CheckCircle
            size={14}
            weight="fill"
            style={{ color: "var(--accent)" }}
          />
        )}
        {/* "like your old browser": that browser's own logo next to the name */}
        {!on && t.group === "Like your old browser" && <img src={`/browsers/${t.id.split("-")[0]}.png`} alt="" draggable={false} className="h-[15px] w-[15px] object-contain" onError={(e) => (e.currentTarget.style.display = "none")} />}
        {t.name}
      </p>
    </button>
  );
}

function Search({ s, set }: P) {
  const [picking, setPicking] = useState<null | "normal" | "private">(null);
  const cur = SEARCH_ENGINES.find((e) => e.id === s.search) ?? SEARCH_ENGINES[0];
  const priv = SEARCH_ENGINES.find((e) => e.id === s.search_private);
  const line = (title: string, sub: string, e: { url: string; name: string } | undefined, which: "normal" | "private") => (
    <div className="px-4 py-3.5">
      <p className="text-[13.5px]">{title}</p>
      <p className="mt-0.5 text-[12px] text-fg/50">{sub}</p>
      <div className="mt-3 flex items-center gap-3">
        <span className="grid h-8 w-6 place-items-center">{e ? <Favicon url={e.url} size={17} /> : <L.Copy size={15} className="text-fg/50" />}</span>
        <span className="flex-1 text-[13.5px] font-medium">{e ? e.name : `Same as normal windows (${cur.name})`}</span>
        <button className="pill-outline" onClick={() => setPicking(which)}>
          Change
        </button>
      </div>
    </div>
  );
  return (
    <Part id="search">
      <H>Search engine</H>
      <div className="card divide-y divide-fg/10">
        {line("Normal windows", "The search engine used in the address bar.", cur, "normal")}
        {line("Private windows and tabs", "The search engine used in the address bar of private tabs and windows.", priv, "private")}
        <Row icon={<L.TextCursorInput size={18} />} title="Show search suggestions" sub="While you type in the address bar. What you type is sent to DuckDuckGo for the suggestions.">
          <Switch on={s.search_suggestions ?? true} onChange={(v) => set({ search_suggestions: v })} />
        </Row>
      </div>
      <H>Address bar suggestions</H>
      <div className="card divide-y divide-fg/10">
        {(
          [
            ["history", <L.History size={18} />, "From your history", "Sites you visited before."],
            ["bookmarks", <L.Bookmark size={18} />, "From your bookmarks", "Sites you saved."],
            ["ai", <L.Sparkles size={18} />, "Ask your assistant", "The last row sends what you typed to your assistant."],
          ] as const
        ).map(([k, icon, title, sub]) => (
          <Row key={k} icon={icon} title={title} sub={sub}>
            <Switch on={customOf(s).suggest?.[k] ?? true} onChange={(v) => set({ custom: { ...customOf(s), suggest: { ...customOf(s).suggest, [k]: v } } } as Partial<Settings>)} />
          </Row>
        ))}
      </div>
      {picking && (
        <EnginePicker
          value={picking === "normal" ? s.search : s.search_private || ""}
          same={picking === "private" ? cur.name : undefined}
          onClose={() => setPicking(null)}
          onPick={(id) => {
            set(picking === "normal" ? { search: id } : { search_private: id });
            setPicking(null);
          }}
        />
      )}
    </Part>
  );
}

/** comet's "choose your search engine" box: every engine with its icon, pick one, then set it */
function EnginePicker({ value, onPick, onClose, same }: { value: string; onPick: (id: string) => void; onClose: () => void; same?: string }) {
  const [sel, setSel] = useState(value);
  return (
    <Modal title="Choose your search engine" onClose={onClose} w={480}>
      <p className="mx-auto mt-1.5 max-w-[360px] text-center text-[12.5px] leading-relaxed text-fg/55">Used when you search from the address bar. You can change it here any time.</p>
      <div className="mx-5 mt-5 max-h-[52vh] overflow-y-auto rounded-2xl p-1 ring-1 ring-fg/10">
        {same !== undefined && (
          <button onClick={() => setSel("")} className={`engine-row stagger flex h-[52px] w-full items-center gap-3.5 rounded-xl px-3.5 text-left ${sel === "" ? "on" : ""}`}>
            <span className="grid h-8 w-6 shrink-0 place-items-center">
              <L.Copy size={16} className="text-fg/60" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-[13.5px] font-medium">Same as normal windows</span>
              <span className="block truncate text-[11.5px] text-fg/40">{same}</span>
            </span>
            <span className="radio" />
          </button>
        )}
        {SEARCH_ENGINES.map((e, i) => (
          <button
            key={e.id}
            onClick={() => setSel(e.id)}
            onDoubleClick={() => onPick(e.id)}
            className={`engine-row stagger flex h-[52px] w-full items-center gap-3.5 rounded-xl px-3.5 text-left ${sel === e.id ? "on" : ""}`}
            style={{ animationDelay: `${i * 18}ms` }}
          >
            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-[10px] bg-fg/[0.06]">
              <Favicon url={e.url} size={18} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-[13.5px] font-medium">{e.name}</span>
              <span className="block truncate text-[11.5px] text-fg/40">{e.url.replace(/^https:\/\//, "").split(/[/?]/)[0]}</span>
            </span>
            <span className="radio" />
          </button>
        ))}
      </div>
      <div className="flex justify-end gap-2 px-5 pb-5 pt-4">
        <button className="btn" onClick={onClose}>
          Cancel
        </button>
        <button className="btn primary" onClick={() => onPick(sel)}>
          Set as default
        </button>
      </div>
    </Modal>
  );
}

/** languages websites are asked for, and "translate page" */
function Languages({ s, set }: P) {
  const langs = s.languages ?? [];
  const [adding, setAdding] = useState(false);
  const [start] = useState(() => JSON.stringify(langs));
  const changed = JSON.stringify(langs) !== start;
  const move = (i: number, d: number) => {
    const n = [...langs];
    const [x] = n.splice(i, 1);
    n.splice(i + d, 0, x);
    set({ languages: n });
  };
  return (
    <Part id="languages">
      <H>Preferred languages</H>
      <div className="card">
        <Row title="Websites in your languages" sub="Tell websites which languages you speak. They show their content in those languages when they can.">
          <button className="btn" onClick={() => setAdding(true)}>
            Add languages
          </button>
        </Row>
        <div className="cr-indent">
          {langs.length === 0 && <p className="cr-row px-4 py-3 text-[13px] text-fg/50">Like Windows</p>}
          {langs.map((l, i) => (
            <div key={l} className="cr-row flex items-center gap-3 px-4 py-2.5">
              <span className="min-w-0 flex-1">
                <span className="cr-label block text-[13.5px]">
                  {i + 1}. {langName(l)}
                </span>
                {i === 0 && <span className="cr-sub block text-[12px] text-fg/50">Pages are translated into this language</span>}
              </span>
              <LangMenu first={i === 0} last={i === langs.length - 1} onUp={() => move(i, -1)} onDown={() => move(i, 1)} onRemove={() => set({ languages: langs.filter((x) => x !== l) })} />
            </div>
          ))}
          {changed && (
            <p className="cr-row flex items-center gap-2 px-4 py-2.5 text-[12.5px] text-fg/60">
              <L.Check size={14} style={{ color: "var(--accent)" }} /> Saved. Pages you load from now on use it
            </p>
          )}
        </div>
      </div>
      <H>Eywa's language</H>
      <div className="card">
        <Row title="Eywa's language" sub="Menus, settings and Eywa's pages. Websites keep their own.">
          <Select
            width={220}
            value={(customOf(s).uiLang ?? "auto") as (typeof UI_LANGS)[number]["id"]}
            options={UI_LANGS.map((l) => ({ id: l.id, name: l.id === "auto" ? `${l.name} (${uiLangName(uiLang(null, s.languages))})` : l.name }))}
            onChange={(v) => set({ custom: { ...customOf(s), uiLang: v } } as Partial<Settings>)}
          />
        </Row>
      </div>
      <H>Google Translate</H>
      <div className="card divide-y divide-fg/10">
        <Row title="Use Google Translate" sub="When this is on, Eywa offers to translate pages into your language (right-click → Translate).">
          <Switch on={s.translate ?? true} onChange={(v) => set({ translate: v })} />
        </Row>
        <Row title="Translate into this language">
          <Select width={220} value={s.translate_to ?? "en"} options={LANGUAGES.filter((l) => !l[0].includes("-") || l[0].startsWith("zh") || l[0] === "pt-BR").map(([id, name]) => ({ id, name }))} onChange={(v) => set({ translate_to: v })} />
        </Row>
      </div>
      {adding && <AddLanguages have={langs} onClose={() => setAdding(false)} onAdd={(add) => (set({ languages: [...langs, ...add] }), setAdding(false))} />}
    </Part>
  );
}

/** the ⋮ next to a language: up, down, remove (chromium's menu) */
function LangMenu({ first, last, onUp, onDown, onRemove }: { first: boolean; last: boolean; onUp: () => void; onDown: () => void; onRemove: () => void }) {
  const [open, setOpen] = useState(false);
  const go = (f: () => void) => () => {
    setOpen(false);
    f();
  };
  return (
    <span className="relative">
      <button className="ib !h-8 !w-8" title="More" onClick={() => setOpen(!open)}>
        <L.EllipsisVertical size={16} />
      </button>
      {open && (
        <span className="cr-menu absolute right-0 top-9 z-30 flex w-[170px] flex-col py-1" onMouseLeave={() => setOpen(false)}>
          {!first && <button onClick={go(onUp)}>Move up</button>}
          {!last && <button onClick={go(onDown)}>Move down</button>}
          <button onClick={go(onRemove)}>Remove</button>
        </span>
      )}
    </span>
  );
}

function AddLanguages({ have, onAdd, onClose }: { have: string[]; onAdd: (l: string[]) => void; onClose: () => void }) {
  const [q, setQ] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const list = LANGUAGES.filter((l) => !have.includes(l[0]) && `${l[1]} ${l[2]} ${l[0]}`.toLowerCase().includes(q.toLowerCase()));
  return (
    <Modal title="Add languages" onClose={onClose} w={440}>
      <label className="mx-5 mt-4 flex h-10 items-center gap-2.5 rounded-xl px-3.5 ring-1 ring-fg/10" style={{ background: "var(--field)" }}>
        <MagnifyingGlass size={15} className="text-fg/50" />
        <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search languages" className="h-full flex-1 bg-transparent text-[13.5px] outline-none placeholder:text-fg/40" />
      </label>
      <div className="mx-5 mt-3 h-[300px] overflow-y-auto rounded-2xl p-1 ring-1 ring-fg/10">
        {list.map(([id, name, own]) => {
          const on = picked.includes(id);
          return (
            <button key={id} onClick={() => setPicked(on ? picked.filter((x) => x !== id) : [...picked, id])} className={`engine-row flex h-11 w-full items-center gap-3 rounded-xl px-3 text-left ${on ? "on" : ""}`}>
              <span className={`check ${on ? "on" : ""}`}>{on && <L.Check size={12} strokeWidth={3} />}</span>
              <span className="flex-1 text-[13.5px]">{name}</span>
              <span className="text-[12px] text-fg/40">{own}</span>
            </button>
          );
        })}
        {list.length === 0 && <p className="py-10 text-center text-[13px] text-fg/45">No language found</p>}
      </div>
      <div className="flex justify-end gap-2 px-5 pb-5 pt-4">
        <button className="btn" onClick={onClose}>
          Cancel
        </button>
        <button className="btn primary" disabled={!picked.length} onClick={() => onAdd(picked)}>
          Add
        </button>
      </div>
    </Modal>
  );
}

function Accessibility({ s, set }: P) {
  const c = customOf(s);
  return (
    <Part id="accessibility">
      <H>Accessibility</H>
      <div className="card divide-y divide-fg/10">
        <Row icon={<L.Scaling size={18} />} title="Interface size" sub="How big Eywa's tabs, toolbar and menus are. Auto makes them a bit smaller on small screens.">
          <Select
            width={160}
            value={c.uiScale ?? "auto"}
            options={[
              { id: "auto", name: "Auto" },
              { id: "0.8", name: "Smallest (80 %)" },
              { id: "0.9", name: "Small (90 %)" },
              { id: "1", name: "Normal (100 %)" },
              { id: "1.1", name: "Large (110 %)" },
              { id: "1.25", name: "Larger (125 %)" },
            ]}
            onChange={(v) => set({ custom: { ...c, uiScale: v as Custom["uiScale"] } } as Partial<Settings>)}
          />
        </Row>
        <Row icon={<L.SquareDashedMousePointer size={18} />} title="Highlight the focused element" sub="A ring around whatever has the keyboard focus on a page. Works on pages you open after switching it on.">
          <Switch on={s.focus_ring ?? false} onChange={(v) => set({ focus_ring: v })} />
        </Row>
        <Row icon={<L.Hand size={18} />} title="Swipe to go back and forward" sub="Two-finger swipe on the touchpad or touchscreen. Works in tabs you open after switching.">
          <Switch on={s.swipe_nav ?? true} onChange={(v) => set({ swipe_nav: v })} />
        </Row>
        <Row icon={<L.ClipboardCheck size={18} />} title="Show a note when you copy a link" sub="A little “Link copied” appears where you clicked.">
          <Switch on={s.copy_toast ?? true} onChange={(v) => set({ copy_toast: v })} />
        </Row>
        <Row icon={<L.ZoomIn size={18} />} title="Page zoom" sub="Ctrl + and Ctrl − on any page, Ctrl 0 back to 100 %. Eywa remembers it per tab." />
        <LinkRow title="Add accessibility features" sub="Open Chrome Web Store" out onClick={() => invoke("tab_new", { url: "https://chromewebstore.google.com/category/extensions/make_chrome_yours/accessibility" })} />
      </div>
    </Part>
  );
}

// the toolbar's own icons in the toolbar list (same signature as lucide's there)
const ShieldIc = ({ size }: { size?: number; strokeWidth?: number }) => <IShield size={size} />;
const AmbientIc = ({ size }: { size?: number; strokeWidth?: number }) => <IAmbient size={size} />;

/** do not track, webrtc, how long history stays, the wayback machine */
function MorePrivacy({ s, set }: P) {
  const c = customOf(s);
  const [startRtc] = useState(() => c.webrtc ?? "default");
  const put = (patch: Partial<Custom>) => set({ custom: { ...c, ...patch } } as Partial<Settings>);
  return (
    <>
      <H>More privacy</H>
      <div className="card divide-y divide-fg/10">
        <Row icon={<L.Hand size={18} />} title="Send “Do Not Track”" sub="Asks every site not to track you. Many sites ignore it.">
          <Switch on={!!c.dnt} onChange={(v) => put({ dnt: v })} />
        </Row>
        <Row icon={<L.Network size={18} />} title="WebRTC" sub={(c.webrtc ?? "default") !== startRtc ? "Takes effect when Eywa restarts." : "What video calls in the browser may tell sites about your network."}>
          <Select
            width={220}
            value={c.webrtc ?? "default"}
            options={[
              { id: "default", name: "Default" },
              { id: "public", name: "Hide your local address" },
              { id: "proxy", name: "Only through a proxy" },
            ]}
            onChange={(v) => put({ webrtc: v as Custom["webrtc"] })}
          />
        </Row>
        <Row icon={<L.CalendarClock size={18} />} title="Keep history for" sub="Older visits go when Eywa starts.">
          <Select
            width={180}
            value={String(c.historyDays ?? 0)}
            options={[
              { id: "0", name: "Always" },
              { id: "365", name: "1 year" },
              { id: "90", name: "3 months" },
              { id: "30", name: "1 month" },
              { id: "7", name: "1 week" },
            ]}
            onChange={(v) => put({ historyDays: Number(v) })}
          />
        </Row>
        <Row icon={<L.Archive size={18} />} title="Offer the Wayback Machine on missing pages" sub="When a page is gone (404), Eywa offers its saved copy from web.archive.org.">
          <Switch on={c.wayback ?? true} onChange={(v) => put({ wayback: v })} />
        </Row>
      </div>
    </>
  );
}

/** settings → notifications, like comet's: may sites ask at all, and the sites you answered */
function Notifications({ s, set }: P) {
  const c = customOf(s) as Custom & { noAskNotify?: boolean };
  const sites = Object.entries(s.permissions ?? {})
    .filter(([k]) => k.endsWith("|notifications"))
    .map(([k, v]) => [k.split("|")[0], v] as const);
  const put = (site: string, v: boolean | null) => {
    const p = { ...(s.permissions ?? {}) };
    if (v === null) delete p[`${site}|notifications`];
    else p[`${site}|notifications`] = v;
    set({ permissions: p });
  };
  return (
    <Part id="notifications">
      <H>Notifications</H>
      <div className="card">
        <Row title="Sites can ask to send notifications" sub="When this is off, sites can't ask and nothing pops up.">
          <Switch on={!c.noAskNotify} onChange={(v) => set({ custom: { ...c, noAskNotify: !v } } as Partial<Settings>)} />
        </Row>
      </div>
      <H>Allowed to send notifications</H>
      <div className="card divide-y divide-fg/10">
        {sites.filter(([, v]) => v).length === 0 && <p className="cr-row px-4 py-3 text-[13px] text-fg/50">No sites added</p>}
        {sites
          .filter(([, v]) => v)
          .map(([site]) => (
            <div key={site} className="cr-row flex items-center gap-3 px-4 py-2.5">
              <Favicon url={`https://${site}`} size={16} />
              <span className="cr-label min-w-0 flex-1 truncate text-[13.5px]">{site}</span>
              <button className="btn" onClick={() => put(site, false)}>
                Block
              </button>
              <button className="ib !h-8 !w-8" title="Remove" onClick={() => put(site, null)}>
                <X size={14} />
              </button>
            </div>
          ))}
      </div>
      <H>Not allowed to send notifications</H>
      <div className="card divide-y divide-fg/10">
        {sites.filter(([, v]) => !v).length === 0 && <p className="cr-row px-4 py-3 text-[13px] text-fg/50">No sites added</p>}
        {sites
          .filter(([, v]) => !v)
          .map(([site]) => (
            <div key={site} className="cr-row flex items-center gap-3 px-4 py-2.5">
              <Favicon url={`https://${site}`} size={16} />
              <span className="cr-label min-w-0 flex-1 truncate text-[13.5px]">{site}</span>
              <button className="btn" onClick={() => put(site, true)}>
                Allow
              </button>
              <button className="ib !h-8 !w-8" title="Remove" onClick={() => put(site, null)}>
                <X size={14} />
              </button>
            </div>
          ))}
      </div>
    </Part>
  );
}

function System({ s, set }: P) {
  const c = customOf(s) as Custom & { bgApps?: boolean };
  const [start] = useState(() => s.hw_accel ?? true);
  return (
    <Part id="system">
      <H>System</H>
      <div className="card divide-y divide-fg/10">
        <Row title="Continue running background apps when Eywa is closed">
          <Switch on={c.bgApps ?? false} onChange={(v) => set({ custom: { ...c, bgApps: v } } as Partial<Settings>)} />
        </Row>
        <Row title="Use graphics acceleration when available" sub={(s.hw_accel ?? true) !== start ? "Takes effect when Eywa restarts." : undefined}>
          <Switch on={s.hw_accel ?? true} onChange={(v) => set({ hw_accel: v })} />
        </Row>
        <LinkRow title="Open your computer's proxy settings" out onClick={() => invoke("open_proxy_settings").catch(() => {})} />
      </div>
    </Part>
  );
}

/** chromium's safety check (eywa chromium): updates, passwords, extensions, shields and site permissions at a glance,
 * each with a link to fix it. "check now" runs it again */
function SafetyCheck({ s }: { s: Settings }) {
  type Row = { id: string; ok: boolean | null; title: string; sub: string; go?: string };
  const [rows, setRows] = useState<Row[] | null>(null);
  const [busy, setBusy] = useState(false);
  const run = async () => {
    setBusy(true);
    const [up, pw, ext, sh] = await Promise.all([
      invoke<{ version: string } | null>("update_check", { fresh: true }).catch(() => "error" as const),
      invoke<{ logins: unknown[] }>("pw_list").catch(() => null),
      invoke<{ enabled: boolean; source?: string }[]>("ext_list").catch(() => []),
      invoke<{ enabled: boolean; ready: boolean; engine?: string | null; offSites: string[] }>("shields_info", { url: "" }).catch(() => null),
    ]);
    const allowed = Object.entries(s.permissions ?? {}).filter(([, v]) => v === true);
    const sites = new Set(allowed.map(([k]) => k.split("|")[0]));
    const on = ext.filter((e) => e.enabled);
    const logins = Array.isArray(pw) ? pw : (pw?.logins ?? []);
    // password checkup: leaks (only a piece of each password's hash leaves the pc) and passwords used twice
    const leak = logins.length ? await invoke<{ leaked: { site: string }[]; reused: number }>("pw_breach").catch(() => null) : null;
    const pwRow: Row = !logins.length
      ? { id: "pw", ok: true, title: "No saved passwords", sub: "Kept encrypted on this device, only for you", go: "eywa://passwords" }
      : !leak
        ? { id: "pw", ok: null, title: `${logins.length} saved password${logins.length === 1 ? "" : "s"}`, sub: "Couldn't check them for leaks right now", go: "eywa://passwords" }
        : leak.leaked.length
          ? { id: "pw", ok: false, title: `${leak.leaked.length} password${leak.leaked.length === 1 ? " was" : "s were"} found in a data leak`, sub: `Change ${leak.leaked.length === 1 ? "it" : "them"} now: ${[...new Set(leak.leaked.map((l) => l.site))].slice(0, 3).join(", ")}`, go: "eywa://passwords/checkup" }
          : leak.reused
            ? { id: "pw", ok: null, title: "No leaked passwords", sub: `${leak.reused} passwords are used on more than one site`, go: "eywa://passwords/checkup" }
            : { id: "pw", ok: true, title: "No leaked passwords", sub: `All ${logins.length} checked, none are reused`, go: "eywa://passwords" };
    setRows([
      up === "error"
        ? { id: "up", ok: null, title: "Couldn't check for updates", sub: "Check your connection and try again" }
        : up
          ? { id: "up", ok: false, title: `Eywa Chromium ${up.version} is available`, sub: "Update to get the newest fixes", go: "eywa://settings/about" }
          : { id: "up", ok: true, title: "Eywa Chromium is up to date", sub: "You have the newest version" },
      pwRow,
      { id: "ext", ok: true, title: on.length ? `${on.length} extension${on.length === 1 ? " is" : "s are"} turned on` : "No extensions turned on", sub: on.length ? "Review what they can read and change" : "Extensions are off in private tabs anyway", go: on.length ? "eywa://extensions" : undefined },
      sh && sh.enabled && sh.ready
        ? { id: "sh", ok: true, title: "Shields are on", sub: `${sh.engine ? `${sh.engine[0].toUpperCase()}${sh.engine.slice(1)}` : "Ads and trackers are blocked"}${sh.offSites.length ? ` · off on ${sh.offSites.length} site${sh.offSites.length === 1 ? "" : "s"}` : ""}` }
        : sh && sh.enabled
          ? { id: "sh", ok: null, title: "Shields are getting ready", sub: "The filter lists are still downloading" }
          : { id: "sh", ok: false, title: "Shields are off", sub: "Ads and trackers aren't blocked", go: "eywa://settings/privacy" },
      { id: "perm", ok: sites.size === 0 ? true : null, title: sites.size ? `${sites.size} site${sites.size === 1 ? " has" : "s have"} extra permissions` : "No site has extra permissions", sub: sites.size ? "Camera, microphone, location, notifications …" : "Sites ask you first", go: sites.size ? "eywa://settings/site" : undefined },
    ]);
    setBusy(false);
  };
  useEffect(() => {
    void run();
  }, []);
  return (
    <>
      <H>Safety check</H>
      <div className="card divide-y divide-fg/10">
        <div className="flex items-center gap-4 px-5 py-4">
          <CrIcon name="v:shield" size={22} className="text-[var(--accent)]" />
          <span className="flex-1 text-[13.5px]">{busy ? "Checking…" : rows?.every((r) => r.ok) ? "Eywa Chromium is keeping you safe" : "A few things to look at"}</span>
          <button className="btn" disabled={busy} onClick={() => void run()}>
            Check now
          </button>
        </div>
        {(rows ?? []).map((r) => (
          <button key={r.id} className="flex w-full items-center gap-4 px-5 py-3.5 text-left disabled:cursor-default" disabled={!r.go} onClick={() => r.go && invoke("go", { input: r.go })}>
            <CrIcon name={r.ok ? "v:check_circle" : "v:warning"} size={20} className={r.ok ? "text-[var(--accent)]" : "text-amber-300"} />
            <span className="min-w-0 flex-1">
              <span className="block text-[13.5px]">{r.title}</span>
              <span className="block text-[12.5px] text-fg/55">{r.sub}</span>
            </span>
            {r.go && <CrIcon name="v:submenu_arrow" size={18} className="text-fg/50" />}
          </button>
        ))}
      </div>
      <div className="h-6" />
    </>
  );
}

function Privacy({ s, set }: P) {
  const [open, setOpen] = useState(() => location.hash.includes("clearBrowserData"));
  return (
    <>
      <Part id="privacy">
      {inElectron && <SafetyCheck s={s} />}
      <H>Privacy and security</H>
      <div className="card divide-y divide-fg/10">
        <CrLinkRow icon="delete" title="Delete browsing data" sub="Delete history, cookies, cache and more" onClick={() => setOpen(true)} />
        <CrLinkRow icon="security" title="Security" sub="Shields, blocking and more protection" onClick={() => document.getElementById("cr-shields")?.scrollIntoView({ behavior: "smooth" })} />
        <CrLinkRow icon="web" title="Site settings" sub="Controls what information sites can use and show (location, camera, pop-ups and more)" onClick={() => invoke("go", { input: "eywa://settings/site" })} />
      </div>
      {inElectron && (
        <>
          <H>Secure connections</H>
          <div className="card divide-y divide-fg/10">
            <Row icon={<CrIcon name="v:lock" size={18} />} title="Always try HTTPS first" sub="Addresses that start with http:// load over a secure connection when the site has one. If it doesn't, the page opens as before.">
              <Switch on={s.https_upgrade ?? true} onChange={(v) => set({ https_upgrade: v })} />
            </Row>
            <Row icon={<CrIcon name="security" size={18} />} title="Use secure DNS" sub="Looks up addresses over an encrypted connection, so your network can't see or change which sites you open.">
              <Select
                value={s.secure_dns ?? "auto"}
                options={[
                  { id: "auto", name: "With your current provider" },
                  { id: "cloudflare", name: "Cloudflare (1.1.1.1)" },
                  { id: "quad9", name: "Quad9 (9.9.9.9)" },
                  { id: "google", name: "Google (Public DNS)" },
                  { id: "nextdns", name: "NextDNS" },
                  { id: "off", name: "Off" },
                ]}
                width={230}
                onChange={(v) => set({ secure_dns: v })}
              />
            </Row>
          </div>
        </>
      )}
      {open && <ClearDataDialog onClose={() => (setOpen(false), location.hash.includes("clearBrowserData") && history.replaceState(null, "", "#/settings/privacy"))} />}
      <span id="cr-shields" />
      <H>Shields</H>
      <div className="card divide-y divide-fg/10">
        <Row
          icon={<ShieldCheck size={18} />}
          title="Block ads and trackers"
          sub="On every site. You can lower shields per site from the toolbar."
        >
          <Switch on={s.shields} onChange={(v) => set({ shields: v })} />
        </Row>
        <Row icon={<L.Hash size={18} />} title="Show the number on the shields button" sub="How many ads and trackers shields blocked on the open page.">
          <Switch on={customOf(s).shieldCount ?? true} onChange={(v) => set({ custom: { ...customOf(s), shieldCount: v } } as Partial<Settings>)} />
        </Row>
        <Row icon={<L.Braces size={18} />} title="Block JavaScript" sub="On every site. Most sites stop working without it: allow it for a site in its site settings.">
          <Switch on={!!customOf(s).noJs} onChange={(v) => set({ custom: { ...customOf(s), noJs: v } } as Partial<Settings>)} />
        </Row>
        <Row icon={<L.ShieldHalf size={18} />} title="Trackers and ads blocking" sub={s.shields_level === "aggressive" ? "Aggressive: more lists (AdGuard, malware and phishing lists), first-party ads too. A site may break now and then." : "Standard: the lists Brave uses. Blocks ads and trackers, sites keep working."}>
          <Select
            width={170}
            value={s.shields_level ?? "standard"}
            options={[
              { id: "standard", name: "Standard" },
              { id: "aggressive", name: "Aggressive" },
            ]}
            onChange={(v) => set({ shields_level: v as Settings["shields_level"] })}
          />
        </Row>
        <Row icon={<L.Fingerprint size={18} />} title="Block fingerprinting" sub="Canvas, audio and your CPU look a little different to every site, so they can't recognise you without cookies.">
          <Switch on={s.block_fingerprinting ?? true} onChange={(v) => set({ block_fingerprinting: v })} />
        </Row>
        <Row icon={<L.Share2 size={18} />} title="Block social media buttons" sub="Like and share buttons and embeds from Facebook, X and LinkedIn that follow you from site to site.">
          <Switch on={s.block_social ?? true} onChange={(v) => set({ block_social: v })} />
        </Row>
        <Row icon={<L.BellOff size={18} />} title="Block annoyances" sub="“Open in app” bars, newsletter boxes, chat bubbles and “allow notifications?” asks.">
          <Switch on={!!s.block_annoyances} onChange={(v) => set({ block_annoyances: v })} />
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
        <Row icon={<L.EyeOff size={18} />} title="Global Privacy Control" sub="Tells every site you don't want your data sold or shared (Sec-GPC). In some places sites have to listen.">
          <Switch on={s.gpc ?? true} onChange={(v) => set({ gpc: v })} />
        </Row>
        <Row icon={<Cookie size={18} />} title="Third-party cookies" sub="Cookies of other sites inside a page (ads, trackers, embeds). Blocked ones aren't sent along.">
          <Select
            width={210}
            value={s.third_party_cookies ?? "private"}
            options={[
              { id: "private", name: "Block in private tabs" },
              { id: "block", name: "Block everywhere" },
              { id: "allow", name: "Allow" },
            ]}
            onChange={(v) => set({ third_party_cookies: v as Settings["third_party_cookies"] })}
          />
        </Row>
        <Row icon={<ShieldCheck size={18} />} title="Sites with shields down" sub="See and change every site you lowered shields for.">
          <button className="btn" onClick={() => invoke("go", { input: "eywa://shields" })}>
            Open
          </button>
        </Row>
        <Row
          icon={<Broom size={18} />}
          title="Clear data when Eywa closes"
          sub="History, cookies and cache are wiped every time you close Eywa. You'll be signed out of sites."
        >
          <Switch on={s.clear_on_exit} onChange={(v) => set({ clear_on_exit: v })} />
        </Row>
      </div>
      <H>Social media on other sites</H>
      <div className="card divide-y divide-fg/10">
        {(
          [
            ["facebook", "Facebook sign-in and posts", "“Sign in with Facebook”, like buttons and Facebook posts on other sites."],
            ["x", "Posts from X (Twitter)", "Posts and timelines from X shown on other sites."],
            ["linkedin", "LinkedIn buttons and posts", "Share buttons and LinkedIn posts on other sites."],
          ] as const
        ).map(([k, title, sub]) => (
          <Row key={k} icon={<L.MessagesSquare size={18} />} title={title} sub={sub}>
            <Switch on={customOf(s).social?.[k] ?? true} onChange={(v) => set({ custom: { ...customOf(s), social: { ...customOf(s).social, [k]: v } } } as Partial<Settings>)} />
          </Row>
        ))}
      </div>
      <MorePrivacy s={s} set={set} />
      </Part>
      <Performance s={s} set={set} />
      <Autofill s={s} set={set} />
      <Part id="privacy">
      <H>Site settings</H>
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
  const [info, setInfo] = useState<{ version: string; portable?: boolean; everyone?: boolean; chromium?: string } | null>(null);
  const cr = crLook();
  const [up, setUp] = useState<
    | "idle"
    | "checking"
    | "none"
    | { version: string; ready?: boolean; error?: string }
    | "error"
  >("idle");
  const [pct, setPct] = useState<number | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    invoke<{ version: string; portable?: boolean; everyone?: boolean; chromium?: string }>("app_info")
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
      {/* eywa://switch as a settings page too: switch between eywa and eywa chromium */}
      <Part id="chromium">
        <SwitchSettings />
      </Part>
      <Part id="about">
        <H>About Eywa</H>
        <div className="card divide-y divide-fg/10">
          <div className="flex items-center gap-3 px-5 py-4">
            <CometMark size={cr ? 38 : 30} />
            <span className={cr ? "text-[22px] font-medium" : "text-[19px] font-medium"}>{inElectron ? "Eywa Chromium" : "Eywa"}</span>
          </div>
          <div className="flex items-center gap-4 px-5 py-4">
            <span style={{ color: "var(--accent)" }}>
              {up === "error" ? <WarningCircle size={22} className="text-red-400" /> : typeof up === "object" ? <ArrowCircleUp size={22} /> : cr ? <CrIcon name="v:check_circle" size={22} /> : <CheckCircle size={22} />}
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-[13.5px]">
                {typeof up === "object" ? (up.ready ? `Eywa ${up.version} is ready` : up.error ? `Eywa ${up.version} couldn't be downloaded` : `Downloading Eywa ${up.version}${pct != null ? ` · ${pct}%` : "…"}`) : up === "error" ? "Couldn't check for updates" : up === "checking" ? "Checking for updates…" : inElectron ? "Eywa Chromium is up to date" : "Eywa is up to date"}
              </p>
              <p className="text-[12.5px] text-fg/50">
                Version {info?.version ?? ""} {inElectron ? "(Beta) " : ""}(64-bit){info?.chromium ? ` · Chromium ${info.chromium}` : ""}{info?.portable ? " · portable" : info?.everyone ? " · installed for everyone" : ""}
              </p>
              {(err || (typeof up === "object" && up.error)) && <p className="mt-1 break-words text-[12px] text-red-400">{err || (typeof up === "object" ? up.error : "")}</p>}
            </div>
            <span className="h-9 w-px bg-fg/10" />
            {typeof up === "object" && (up.ready || up.error) ? (
              <button className="btn primary" onClick={() => invoke("update_install").catch((e) => setErr(String(e)))}>
                {up.ready ? "Restart to update" : "Update now"}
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
          <button className="flex w-full items-center px-5 py-3.5 text-left text-[13.5px] hover:bg-fg/[0.03]" onClick={() => invoke("tab_new", { url: "eywa://whats-new" })}>
            <span className="flex-1">What's new in Eywa</span>
            <Sparkle size={16} className="text-fg/50" />
          </button>
          <button className="flex w-full items-center px-5 py-3.5 text-left text-[13.5px] hover:bg-fg/[0.03]" onClick={() => invoke("tab_new", { url: "eywa://switch" })}>
            <span className="flex-1">{inElectron ? "Switch back to Eywa" : "Try Eywa Chromium (Beta)"}</span>
            {cr ? <CrIcon name="v:chevron_right" size={20} className="text-fg/70" /> : <CaretRight size={16} className="text-fg/50" />}
          </button>
          <button className="flex w-full items-center px-5 py-3.5 text-left text-[13.5px] hover:bg-fg/[0.03]" onClick={() => invoke("tab_new", { url: "https://eywa.lol/support" })}>
            <span className="flex-1">Get help with Eywa</span>
            {cr ? <CrIcon name="v:open_in_new" size={20} className="text-fg/70" /> : <ArrowSquareOut size={16} className="text-fg/50" />}
          </button>
          <button className="flex w-full items-center px-5 py-3.5 text-left text-[13.5px] hover:bg-fg/[0.03]" onClick={() => invoke("tab_new", { url: "https://eywa.lol/discord" })}>
            <span className="flex-1">Report a problem</span>
            {cr ? <CrIcon name="v:open_in_new" size={20} className="text-fg/70" /> : <ArrowSquareOut size={16} className="text-fg/50" />}
          </button>
        </div>
        <div className={cr ? "cr-credits-box mt-6" : "card mt-6 px-5 py-4 text-[12.5px] leading-relaxed text-fg/50"}>
          <p>{inElectron ? "Eywa Chromium" : "Eywa"}</p>
          <p>
            <span data-no-tr>{`Copyright ${new Date().getFullYear()} `}</span>
            <span>{`The Eywa authors. All rights reserved.`}</span>
          </p>
          <p className="mt-2">
            Eywa is made possible by the{" "}
            <button className="underline underline-offset-2" style={{ color: "var(--accent)" }} onClick={() => invoke("tab_new", { url: "https://www.chromium.org" })}>
              Chromium
            </button>{" "}
            {"open-source project,"}{" "}
            <button className="underline underline-offset-2" style={{ color: "var(--accent)" }} onClick={() => invoke("tab_new", { url: inElectron ? "https://www.electronjs.org" : "https://tauri.app" })}>
              {inElectron ? "Electron" : "Tauri"}
            </button>
            {", "}
            <button className="underline underline-offset-2" style={{ color: "var(--accent)" }} onClick={() => invoke("tab_new", { url: inElectron ? "https://github.com/ghostery/adblocker" : "https://github.com/brave/adblock-rust" })}>
              {inElectron ? "Ghostery adblocker" : "adblock-rust"}
            </button>{" "}
            and other{" "}
            <button className="underline underline-offset-2" style={{ color: "var(--accent)" }} onClick={() => document.getElementById("credits")?.scrollIntoView({ behavior: "smooth" })}>
              open-source software
            </button>
            .
          </p>
        </div>
        <Credits />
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
      <div className="card divide-y divide-fg/10">
        <Row icon={<DownloadSimple size={18} />} title="Location" sub={dir || "Your Downloads folder"}>
          <span className="cr-vsep" />
          <button
            className="btn"
            onClick={() =>
              invoke<string | null>("downloads_dir_pick")
                .then((d) => d && setDir(d))
                .catch(() => invoke("tab_new", { url: "eywa://downloads" }))
            }
          >
            Change
          </button>
        </Row>
        <Row icon={<L.FolderOpen size={18} strokeWidth={1.75} />} title="Ask where to save each file before downloading">
          <Switch on={s?.ask_download ?? true} onChange={(v) => set({ ask_download: v })} />
        </Row>
        <Row icon={<L.Download size={18} />} title="Show downloads when they're done">
          <Switch on={(s ? (customOf(s) as Custom & { dlDone?: boolean }).dlDone : true) ?? true} onChange={(v) => s && set({ custom: { ...customOf(s), dlDone: v } } as Partial<Settings>)} />
        </Row>
      </div>
    </Part>
  );
}

/** what eywa is built from, with each one's licence (shown under About) */
const CREDITS: [string, string, string][] = [
  ["Chromium (with Electron) or Microsoft Edge WebView2", "Chromium: BSD-3-Clause; Electron: MIT; WebView2 runtime licence", "https://www.chromium.org"],
  ["Electron, electron-chrome-extensions, electron-chrome-web-store", "MIT", "https://www.electronjs.org"],
  ["Ghostery adblocker", "MPL-2.0", "https://github.com/ghostery/adblocker"],
  ["Chromium WebUI styles and icons (settings, history, downloads, extensions)", "BSD-3-Clause", "https://source.chromium.org/chromium/chromium/src/+/main:ui/webui/resources/"],
  ["Tauri", "MIT / Apache-2.0", "https://tauri.app"],
  ["adblock-rust", "MPL-2.0", "https://github.com/brave/adblock-rust"],
  ["Filter lists: EasyList, EasyPrivacy, uBlock filters, Peter Lowe's list", "GPL-3.0 / CC BY-SA 3.0 (each list's own)", "https://easylist.to"],
  ["Tor (tor expert bundle)", "BSD-3-Clause", "https://www.torproject.org"],
  ["React", "MIT", "https://react.dev"],
  ["Tailwind CSS", "MIT", "https://tailwindcss.com"],
  ["Lucide icons", "ISC", "https://lucide.dev"],
  ["Phosphor icons", "MIT", "https://phosphoricons.com"],
  ["Material Symbols (extension icon)", "Apache-2.0", "https://fonts.google.com/icons"],
  ["Inter", "SIL Open Font License 1.1", "https://rsms.me/inter/"],
  ["Instrument Serif", "SIL Open Font License 1.1", "https://fonts.google.com/specimen/Instrument+Serif"],
  ["SQLite (rusqlite)", "Public domain / MIT", "https://sqlite.org"],
  ["BIP-39 word list (sync codes, via @scure/bip39)", "MIT", "https://github.com/paulmillr/scure-bip39"],
  ["qrcode", "MIT", "https://github.com/soldair/node-qrcode"],
];

function Credits() {
  const [open, setOpen] = useState(false);
  return (
    <div id="credits" className="card mt-3">
      <button className="flex w-full items-center gap-4 px-4 py-3.5 text-left" onClick={() => setOpen(!open)}>
        <L.Scale size={18} strokeWidth={1.75} className="text-fg/60" />
        <span className="flex-1 text-[14px]">Open-source licences</span>
        <L.ChevronRight size={17} className={`text-fg/40 transition-transform ${open ? "rotate-90" : ""}`} />
      </button>
      {open && (
        <div className="divide-y divide-fg/10 border-t border-fg/10">
          {CREDITS.map(([name, lic, url]) => (
            <button key={name} className="flex w-full items-center gap-3 px-4 py-2.5 text-left hover:bg-fg/[0.03]" onClick={() => invoke("tab_new", { url })}>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[13px]">{name}</span>
                <span className="block text-[11.5px] text-fg/45">{lic}</span>
              </span>
              <L.SquareArrowOutUpRight size={14} className="text-fg/35" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

const SHORTCUTS: [string, [string, string][]][] = [
  [
    "Tabs",
    [
      ["New tab", "Ctrl+T"],
      ["Close tab", "Ctrl+W / Ctrl+F4"],
      ["Reopen closed tab", "Ctrl+Shift+T"],
      ["Next tab", "Ctrl+Tab / Ctrl+PgDn"],
      ["Previous tab", "Ctrl+Shift+Tab / Ctrl+PgUp"],
      ["Go to tab 1 to 8", "Ctrl+1–8"],
      ["Go to the last tab", "Ctrl+9"],
      ["Search tabs", "Ctrl+Shift+A"],
      ["Command palette", "Ctrl+Shift+P"],
      ["Create new tab group", "Shift+Alt+P"],
    ],
  ],
  [
    "Windows",
    [
      ["New private window", "Ctrl+Shift+N"],
      ["New private window with Tor", "Shift+Alt+N"],
      ["Full screen", "F11"],
      ["Small sidebar", "Ctrl+B"],
    ],
  ],
  [
    "Page",
    [
      ["Back", "Alt+←"],
      ["Forward", "Alt+→"],
      ["Reload", "Ctrl+R / F5"],
      ["Reload without the cache", "Ctrl+Shift+R / Ctrl+F5"],
      ["Find on page", "Ctrl+F"],
      ["Print…", "Ctrl+P"],
      ["Zoom in", "Ctrl++"],
      ["Zoom out", "Ctrl+−"],
      ["Back to 100 %", "Ctrl+0"],
      ["Screenshot of the whole page", "Ctrl+Shift+S"],
    ],
  ],
  [
    "Address bar and lists",
    [
      ["Address bar", "Ctrl+L / Alt+D"],
      ["Bookmark this page", "Ctrl+D"],
      ["History", "Ctrl+H"],
      ["Downloads", "Ctrl+J"],
    ],
  ],
  [
    "Developer",
    [["Developer tools", "F12 / Ctrl+Shift+I"]],
  ],
];

/** keys the way your keyboard says them (a german keyboard has strg and umschalt) */
const KEY_DE: Record<string, string> = { Ctrl: "Strg", Shift: "Umschalt", PgDn: "Bild ↓", PgUp: "Bild ↑", Esc: "Esc" };
const keyName = (k: string) => (document.documentElement.lang === "de" ? (KEY_DE[k] ?? k) : k);

/** every shortcut, grouped like comet's list, with its own search */
function Shortcuts() {
  const q0 = useContext(Query);
  const [mine, setMine] = useState("");
  const q = (mine || q0).toLowerCase().trim();
  const groups = SHORTCUTS.map(([g, list]) => [g, list.filter(([what, keys]) => !q || what.toLowerCase().includes(q) || keys.toLowerCase().includes(q) || "keyboard shortcuts keys".includes(q))] as const).filter(([, l]) => l.length);
  if (!groups.length && !mine) return null;
  return (
    <Part id="shortcuts">
      <H>Keyboard shortcuts</H>
      <label className="kbd-search mb-4 flex h-10 max-w-[360px] items-center gap-2.5 rounded-xl px-3.5">
        <L.Search size={15} className="text-fg/45" />
        <input value={mine} onChange={(e) => setMine(e.target.value)} placeholder="Search shortcuts" className="min-w-0 flex-1 bg-transparent text-[13.5px] outline-none placeholder:text-fg/40" />
      </label>
      <div className="space-y-4">
        {groups.map(([g, list]) => (
          <div key={g} className="card overflow-hidden">
            <div className="flex items-center px-4 pb-2 pt-3 text-[11px] font-semibold uppercase tracking-[0.14em] text-fg/45">
              <span className="flex-1">{g}</span>
              <span>Shortcut</span>
            </div>
            <div className="divide-y divide-fg/[0.07]">
              {list.map(([what, keys]) => (
                <div key={what} className="kbd-row flex items-center gap-4 px-4 py-2.5">
                  <span className="flex-1 text-[13.5px]">{what}</span>
                  <span className="flex flex-wrap items-center justify-end gap-1.5">
                    {keys.split(" / ").map((k, n) => (
                      <span key={k} className="kbd-combo" data-no-tr>
                        {n > 0 && <span className="kbd-or">/</span>}
                        {k.split(/\+(?=.)/).map((part, i) => (
                          <kbd key={i}>{keyName(part === "" ? "+" : part)}</kbd>
                        ))}
                      </span>
                    ))}
                  </span>
                </div>
              ))}
            </div>
          </div>
        ))}
        {!groups.length && <p className="px-1 text-[13px] text-fg/45">No shortcut found.</p>}
      </div>
    </Part>
  );
}

function Reset() {
  const [open, setOpen] = useState(false);
  const [state, setState] = useState<"idle" | "busy" | "done">("idle");
  return (
    <Part id="reset">
      <H>Reset settings</H>
      <div className="card">
        <button className="cr-row flex w-full items-center gap-4 px-4 py-3.5 text-left transition-colors hover:bg-fg/[0.03]" onClick={() => (setState("idle"), setOpen(true))}>
          <span className="cr-row-ic text-fg/60">
            <ResetIcon size={18} />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-[13.5px]">Restore settings to their original defaults</span>
            {state === "done" && <span className="block text-[12px]" style={{ color: "var(--accent)" }}>Done, everything is back to how it came.</span>}
          </span>
          <L.ChevronRight size={17} className="text-fg/40" />
        </button>
      </div>
      {open && (
        <Modal title="Reset settings?" onClose={() => setOpen(false)} w={520}>
          <div className="cr-dialog px-6 pb-5 pt-2 text-[13px] leading-relaxed text-fg/70">
            <p>This will:</p>
            <ul className="mt-2 list-disc pl-5">
              <li>Reset your startup page, new tab page, search engine and layout</li>
              <li>Reset shields, privacy settings and site permissions</li>
              <li>Reset themes, languages and system settings</li>
            </ul>
            <p className="mt-3">Your bookmarks, history, saved passwords, extensions, workspaces and profile aren't changed.</p>
            <div className="mt-5 flex justify-end gap-2">
              <button className="btn cr-text-btn" onClick={() => setOpen(false)}>
                Cancel
              </button>
              <button
                className="btn primary"
                disabled={state === "busy"}
                onClick={async () => {
                  setState("busy");
                  await invoke("settings_reset").catch(() => {});
                  setState("done");
                  setOpen(false);
                }}
              >
                {state === "busy" ? "Resetting…" : "Reset settings"}
              </button>
            </div>
          </div>
        </Modal>
      )}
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
      <p className="hint -mt-1 mb-3 text-[12.5px] text-fg/50">The whole frame like another browser, with its tabs, address bar, page edges, animations and colours. Pick other colours any time under Theme.</p>
      <div className="mb-2 grid grid-cols-[repeat(auto-fill,minmax(200px,1fr))] gap-3">
        {STYLES.map((st) => (
          <button
            key={st.id}
            onClick={() => {
              // its colours come along: the dark or light version, whichever your theme is now
              const p = lookLike(s, st.id);
              if (p) set(p);
            }}
            className={`cr-stylecard flex flex-col justify-start rounded-xl border-2 p-3 text-left transition-colors ${c.style === st.id ? "" : "border-transparent bg-fg/[0.03] hover:border-fg/20"}`}
            style={c.style === st.id ? { borderColor: "var(--accent)" } : undefined}
          >
            <StylePreview id={st.id} accent={st.set.accent ?? "#5fd6e4"} />
            <span className="mt-2.5 flex items-center gap-2 text-[13.5px] font-semibold" data-no-tr>
              <StyleIcon id={st.id} accent={st.set.accent ?? "#5fd6e4"} />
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
        <Row icon={<IAmbient size={18} />} title="Ambient mode" sub="Playing videos light up the page around them with their own colours, and the frame glows along with the site and the video.">
          <Switch on={!!c.ambient} onChange={(v) => put({ ambient: v })} />
        </Row>
        {c.ambient && (
          <>
            <Row icon={<L.SunDim size={18} strokeWidth={1.75} />} title="How strong" sub="How much the frame glows.">
              <Seg value={c.ambientLevel ?? "normal"} options={[["soft", "Soft"], ["normal", "Normal"], ["strong", "Strong"]]} onChange={(v) => put({ ambientLevel: v as Custom["ambientLevel"] })} />
            </Row>
            <Row icon={<L.Palette size={18} strokeWidth={1.75} />} title="Glow with the site too" sub="In the site's own colour. Off: only while a video plays.">
              <Switch on={c.ambientSites ?? true} onChange={(v) => put({ ambientSites: v })} />
            </Row>
            <Row icon={<L.Activity size={18} strokeWidth={1.75} />} title="Breathe with the video" sub="The glow gets a little brighter and softer again while a video plays.">
              <Switch on={c.ambientBreathe ?? true} onChange={(v) => put({ ambientBreathe: v })} />
            </Row>
          </>
        )}
        <Row icon={<L.Sparkles size={18} strokeWidth={1.75} />} title="Comet look for the bars" sub="Stars and the planets' light behind your tabs and the toolbar.">
          <Switch on={!!c.spaceBar} onChange={(v) => put({ spaceBar: v })} />
        </Row>
        <Row icon={<L.LayoutTemplate size={18} strokeWidth={1.75} />} title="Settings page" sub="Sections in a sidebar, in a bar along the top, or as icons only.">
          <Seg value={c.settingsLayout ?? "sidebar"} options={[["sidebar", "Sidebar"], ["top", "Top bar"], ["icons", "Icons"]]} onChange={(v) => put({ settingsLayout: v as Custom["settingsLayout"] })} />
        </Row>
        <Row icon={<L.Rows3 size={18} strokeWidth={1.75} />} title="Address bar list" sub="Brave's rows with the marker on the side, compact rows, or rounded cards.">
          <Seg value={c.suggestStyle ?? "brave"} options={[["brave", "Rows"], ["compact", "Compact"], ["cards", "Cards"]]} onChange={(v) => put({ suggestStyle: v as Custom["suggestStyle"] })} />
        </Row>
        <Row icon={<L.PanelsTopLeft size={18} strokeWidth={1.75} />} title="Panels and pop-ups" sub="Downloads, extensions, the equalizer, shields and questions like “Add to Eywa?”: the new tab's space, the comet glow, or plain in your theme's own look (gray, Windows XP …).">
          <Seg value={c.panels ?? "auto"} options={[["auto", "With the theme"], ["space", "Space"], ["glow", "Comet glow"], ["theme", "Plain"]]} onChange={(v) => put({ panels: v === "auto" ? undefined : (v as Custom["panels"]) })} />
        </Row>
        <Row icon={<L.MousePointer2 size={18} strokeWidth={1.75} />} title="Eywa cursor" sub="The comet as your mouse pointer, in Eywa and on websites, or your own picture. Open pages pick it up when you reload them.">
          <Switch on={!!c.cursor} onChange={(v) => put({ cursor: v })} />
        </Row>
        {c.cursor && <CursorPick c={c} put={put} />}
        <Row icon={<L.PanelTop size={18} strokeWidth={1.75} />} title="Tab style" sub="For tabs on top and the one-row layout.">
          <Seg value={c.tabStyle ?? "chrome"} options={[["chrome", "Classic"], ["pills", "Pills"], ["floating", "Floating"], ["line", "Line"]]} onChange={(v) => put({ tabStyle: v })} />
        </Row>
      </div>

      <H>Toolbar buttons</H>
      <div className="card divide-y divide-fg/10">
        {(
          [
            ["shields", "Shields", ShieldIc],
            ["split", "Split view", L.Columns2],
            ["ambient", "Ambient mode on / off", AmbientIc],
            ["assistant", "Assistant", L.Sparkles],
            ["eq", "Equalizer", L.AudioLines],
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
            ["wordmark", "The Eywa wordmark", L.Type],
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
        <p className="text-[13px] text-fg/70">Your own styles for Eywa's frame and pages (like Zen mods). Websites aren't touched.</p>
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

function Performance({ s, set }: P) {
  const [adding, setAdding] = useState(false);
  const [site, setSite] = useState("");
  const keep = s.keep_active ?? [];
  const level = s.memory_level ?? "balanced";
  const levels: [NonNullable<Settings["memory_level"]>, string, string][] = [
    ["moderate", "Moderate", "Tabs sleep after an hour without you looking at them."],
    ["balanced", "Balanced (recommended)", "Tabs sleep after 10 minutes."],
    ["maximum", "Maximum", "Tabs sleep after 5 minutes. Saves the most memory."],
  ];
  return (
    <Part id="performance">
      <H>Memory</H>
      <div className="card">
        <Row icon={<Lightning size={18} />} title="Memory saver" sub="Eywa frees the memory of tabs you aren't using, so the tabs you are using stay fast. They wake up as soon as you click them.">
          <Switch on={s.memory_saver} onChange={(v) => set({ memory_saver: v })} />
        </Row>
        <div className={`px-3 pb-3 transition-opacity ${s.memory_saver ? "" : "pointer-events-none opacity-40"}`}>
          {levels.map(([id, name, sub]) => (
            <button key={id} className={`engine-row flex w-full items-center gap-3.5 rounded-xl px-3 py-2.5 text-left ${level === id ? "on" : ""}`} onClick={() => set({ memory_level: id })}>
              <span className="radio" />
              <span className="min-w-0 flex-1">
                <span className="block text-[13.5px]">{name}</span>
                <span className="block text-[12px] text-fg/50">{sub}</span>
              </span>
            </button>
          ))}
        </div>
      </div>
      <div className="card mt-3">
        <div className="flex items-center gap-4 px-4 py-3.5">
          <span className="text-fg/60">
            <L.Pin size={18} />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-[13.5px]">Always keep these sites active</span>
            <span className="block text-[12px] text-fg/50">They never go to sleep (music, chats, dashboards).</span>
          </span>
          <button className="pill-outline" onClick={() => setAdding(true)}>
            Add
          </button>
        </div>
        <div className="border-t border-fg/10 p-1.5">
          {keep.length === 0 && <p className="px-3 py-2.5 text-[12.5px] text-fg/45">No sites added</p>}
          {keep.map((k) => (
            <div key={k} className="row stagger">
              <Favicon url={`https://${k}`} size={16} />
              <span className="flex-1 text-[13px]">{k}</span>
              <button className="ib !h-7 !w-7" title="Remove" onClick={() => set({ keep_active: keep.filter((x) => x !== k) })}>
                <X size={13} />
              </button>
            </div>
          ))}
        </div>
      </div>
      {inElectron && (
        <>
          <H>Power</H>
          <div className="card">
            <Row icon={<CrIcon name="v:speedometer" size={18} />} title="Energy saver" sub="Saves battery: pages draw fewer frames and tabs in the background do less. Video keeps playing.">
              <Switch on={(s.energy_saver ?? "off") !== "off"} onChange={(v) => set({ energy_saver: v ? "unplugged" : "off" })} />
            </Row>
            <div className={`px-3 pb-3 transition-opacity ${(s.energy_saver ?? "off") !== "off" ? "" : "pointer-events-none opacity-40"}`}>
              {(
                [
                  ["unplugged", "Turn on when your computer is unplugged", "Back to full speed as soon as it's charging."],
                  ["always", "Always on", "Also while charging. Scrolling and animations are a bit less smooth."],
                ] as const
              ).map(([id, name, sub]) => (
                <button key={id} className={`engine-row flex w-full items-center gap-3.5 rounded-xl px-3 py-2.5 text-left ${(s.energy_saver ?? "unplugged") === id ? "on" : ""}`} onClick={() => set({ energy_saver: id })}>
                  <span className="radio" />
                  <span className="min-w-0 flex-1">
                    <span className="block text-[13.5px]">{name}</span>
                    <span className="block text-[12px] text-fg/50">{sub}</span>
                  </span>
                </button>
              ))}
            </div>
          </div>
        </>
      )}
      <H>Tab hover card</H>
      <div className="card divide-y divide-fg/10">
        <Row icon={<L.PanelTop size={18} />} title="Show a card when you rest the mouse on a tab" sub="The page title and the site.">
          <Switch on={s.hover_card ?? true} onChange={(v) => set({ hover_card: v })} />
        </Row>
        <Row icon={<L.Gauge size={18} />} title="Show memory usage on the card" sub="How much memory the tab uses right now.">
          <Switch on={s.hover_memory ?? true} onChange={(v) => set({ hover_memory: v })} />
        </Row>
      </div>
      {adding && (
        <Modal title="Keep a site active" onClose={() => setAdding(false)} w={400}>
          <form
            className="px-6 pb-6 pt-4"
            onSubmit={(e) => {
              e.preventDefault();
              let h = site.trim().toLowerCase();
              try {
                h = new URL(/^[a-z]+:\/\//.test(h) ? h : `https://${h}`).hostname.replace(/^www\./, "");
              } catch {
                return;
              }
              if (h && !keep.includes(h)) set({ keep_active: [...keep, h] });
              setSite("");
              setAdding(false);
            }}
          >
            <label className="block text-[12px] font-medium text-fg/60">Site</label>
            <input autoFocus className="field mt-1.5 h-10 w-full rounded-xl px-3.5 text-[13.5px]" value={site} onChange={(e) => setSite(e.target.value)} placeholder="open.spotify.com" spellCheck={false} />
            <div className="mt-5 flex justify-end gap-2">
              <button type="button" className="btn" onClick={() => setAdding(false)}>
                Cancel
              </button>
              <button className="btn primary" disabled={!site.trim()}>
                Add
              </button>
            </div>
          </form>
        </Modal>
      )}
    </Part>
  );
}

/** eywa's own password manager, and windows' form autofill (names, addresses) */
function Autofill({ s, set }: P) {
  return (
    <Part id="autofill">
      <div className="cr-hero">
        <h1>Autofill and passwords</h1>
        <p>Manage your autofill info to browse faster: your passwords, passkeys and what you type into forms.</p>
      </div>
      <H>Autofill and passwords</H>
      <div className="card">
        <LinkRow title="Password manager" out onClick={() => invoke("tab_new", { url: "eywa://passwords" })} />
        <div className="cr-subnav flex gap-2 px-4 pb-3 pt-1">
          <button onClick={() => invoke("tab_new", { url: "eywa://passwords" })}>
            <L.KeyRound size={18} /> Passwords
          </button>
          <button onClick={() => invoke("tab_new", { url: "eywa://passwords" })}>
            <L.Fingerprint size={18} /> Passkeys
          </button>
        </div>
      </div>
      <div className="card mt-3 divide-y divide-fg/10">
        <Row icon={<L.KeyRound size={18} />} title="Save and fill in passwords" sub="Eywa offers to remember a password when you sign in and fills it in next time.">
          <Switch on={s.save_passwords ?? true} onChange={(v) => set({ save_passwords: v })} />
        </Row>
        <Row icon={<L.TextCursorInput size={18} />} title="Fill in forms" sub="Names, addresses and other things you typed into forms before.">
          <Switch on={s.autofill ?? true} onChange={(v) => set({ autofill: v })} />
        </Row>
      </div>
      <p className="mt-2 px-1 text-[12px] text-fg/45">Switching these applies to tabs you open afterwards.</p>
      {inElectron && <Addresses />}
    </Part>
  );
}

/** chromium's appearance page (eywa chromium): a card with the theme row and chromium's colour chips (like
 * customize chrome), the other themes as small pictures, a card with the app icon row that opens its choices.
 * comet's grey and teal */
function CrAppearance({ s, set, has }: { s: Settings; set: (p: Partial<Settings>) => void; has: (w: string) => boolean }) {
  const cur = THEMES.find((t) => t.id === s.theme);
  const [iconsOpen, setIconsOpen] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const icon = s.app_icon ?? "comet";
  const iconName = [...APP_ICONS, ...XMAS_ICONS].find(([id]) => id === icon)?.[1] ?? "Comet";
  const comet = PICKER.find((g) => g.label === "Comet")?.ids ?? [];
  const others = PICKER.filter((g) => g.label !== "Comet");
  const byId = (id: string) => THEMES.find((t) => t.id === id);
  return (
    <>
      <H>Appearance</H>
      {has("theme themes colour color dark light retro xp windows minecraft comet") && (
        <div className="card cr-ap">
          <div className="cr-row flex items-center gap-4 px-4 py-3.5">
            <div className="min-w-0 flex-1">
              <p className="cr-label text-[13.5px]">Theme</p>
              <p className="cr-sub mt-0.5 text-[12px] text-fg/50">{cur ? (cur.group === "Comet" && !cur.name.startsWith("Comet") ? `Comet ${cur.name}` : cur.name) : "Comet"}</p>
            </div>
            <button className="cr-btn" disabled={s.theme === "comet"} onClick={() => set({ theme: "comet" })}>
              Reset to default
            </button>
          </div>
          <div className="cr-ap-block">
            <p className="cr-ap-h">Comet colours</p>
            <div className="cr-ap-chips" role="radiogroup" aria-label="Comet colours">
              {comet.map((id) => {
                const t = byId(id);
                if (!t) return null;
                return (
                  <button key={id} role="radio" aria-checked={s.theme === id} title={t.name} className={`cr-ap-chip ${s.theme === id ? "on" : ""}`} onClick={() => set({ theme: id })}>
                    <span className="cr-ap-dot" style={{ background: `linear-gradient(135deg, ${t.toolbar} 0 50%, ${t.accent} 50% 100%)` }}>
                      {s.theme === id && (
                        <span className="cr-ap-tick">
                          <CrIcon name="check" size={14} />
                        </span>
                      )}
                    </span>
                    <span className="cr-ap-name">{t.name}</span>
                  </button>
                );
              })}
            </div>
          </div>
          {others.map((g) => (
            <div key={g.label} className="cr-ap-block">
              <p className="cr-ap-h">{g.label}</p>
              <div className="cr-ap-pics">
                {g.ids.map((id) => {
                  const t = byId(id);
                  if (!t) return null;
                  return (
                    <button key={id} title={t.name} className={`cr-ap-pic ${s.theme === id ? "on" : ""}`} onClick={() => set({ theme: id })}>
                      <img src={`/previews/theme-${id}.jpg`} alt="" draggable={false} onError={(e) => (e.currentTarget.style.visibility = "hidden")} />
                      <span>{t.name}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}
      {has("app icon taskbar shortcut comet") && (
        <div className="card cr-ap mt-3">
          <button className="cr-row flex w-full items-center gap-4 px-4 py-3.5 text-left" onClick={() => setIconsOpen(!iconsOpen)} aria-expanded={iconsOpen}>
            <img src={`/appicons/${icon}.png`} alt="" className="h-8 w-8" draggable={false} />
            <div className="min-w-0 flex-1">
              <p className="cr-label text-[13.5px]">App icon</p>
              <p className="cr-sub mt-0.5 text-[12px] text-fg/50">{`${iconName} · the window, the taskbar and your shortcuts`}</p>
            </div>
            <span className={`transition-transform ${iconsOpen ? "rotate-180" : ""}`}>
              <CrIcon name="arrowDown" size={20} />
            </span>
          </button>
          {iconsOpen && (
            <div className="cr-ap-block">
              {(
                [
                  ["Just the comet", APP_ICONS.slice(0, 6)],
                  ["Badges", APP_ICONS.slice(6)],
                  ["Christmas", XMAS_ICONS],
                ] as [string, [string, string][]][]
              ).map(([label, list]) => (
                <div key={label}>
                  <p className="cr-ap-h">{label}</p>
                  <div className="cr-ap-icons">
                    {list.map(([id, name]) => (
                      <button
                        key={id}
                        title={name}
                        className={`cr-ap-icon ${icon === id ? "on" : ""}`}
                        onClick={async () => {
                          setBusy(id);
                          await invoke("set_app_icon", { id }).catch(() => {});
                          setBusy(null);
                        }}
                      >
                        <img src={`/appicons/${id}.png`} alt="" className={busy === id ? "animate-pulse" : ""} draggable={false} />
                        <span>{name}</span>
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </>
  );
}

/** eywa's app icon: the window, the taskbar and your shortcuts */
const APP_ICONS: [string, string][] = [
  ["comet", "Comet"],
  ["teal-solo", "Teal"],
  ["violet-solo", "Violet"],
  ["rose-solo", "Rose"],
  ["gold-solo", "Gold"],
  ["mint-solo", "Mint"],
  ["night", "Night"],
  ["teal", "Deep teal"],
  ["nebula", "Nebula"],
  ["sunrise", "Sunrise"],
  ["aurora", "Aurora"],
  ["gold", "Golden"],
  ["mono", "Light"],
];
/** christmas: the comet in a santa hat, lights along its tail */
const XMAS_ICONS: [string, string][] = [
  ["xmas-solo", "Christmas comet"],
  ["xmas", "Christmas night"],
];
function AppIcon({ s }: { s: Settings }) {
  const cur = s.app_icon ?? "comet";
  const [busy, setBusy] = useState<string | null>(null);
  return (
    <>
      <H>App icon</H>
      <p className="hint mb-3 text-[13px] text-fg/55">The icon of Eywa's window, the taskbar and your desktop and start menu shortcuts.</p>
      <p className="mb-2 text-[12px] font-semibold text-fg/50">Just the comet</p>
      <div className="mb-4 flex flex-wrap gap-2.5">{APP_ICONS.slice(0, 6).map(([id, name], i) => tile(id, name, i))}</div>
      <p className="mb-2 text-[12px] font-semibold text-fg/50">Badges</p>
      <div className="mb-4 flex flex-wrap gap-2.5">{APP_ICONS.slice(6).map(([id, name], i) => tile(id, name, i + 6))}</div>
      <p className="mb-2 text-[12px] font-semibold text-fg/50">Christmas</p>
      <div className="mb-6 flex flex-wrap gap-2.5">{XMAS_ICONS.map(([id, name], i) => tile(id, name, i + APP_ICONS.length))}</div>
    </>
  );
  function tile(id: string, name: string, i: number) {
    return (
          <button
            key={id}
            title={name}
            className={`appicon-tile stagger ${cur === id ? "on" : ""}`}
            style={{ animationDelay: `${i * 30}ms` }}
            onClick={async () => {
              setBusy(id);
              await invoke("set_app_icon", { id }).catch(() => {});
              setBusy(null);
            }}
          >
            <img src={`/appicons/${id}.png`} alt="" className={`h-14 w-14 ${busy === id ? "animate-pulse" : ""}`} draggable={false} />
            <span className="appicon-name text-[11.5px] text-fg/70">{name}</span>
            {cur === id && (
              <span className="appicon-check">
                <L.Check size={11} strokeWidth={3} />
              </span>
            )}
          </button>
    );
  }
}

/** a real screenshot of eywa in that style (the little drawing if it can't load) */
function StylePreview({ id, accent }: { id: StyleId; accent: string }) {
  const [bad, setBad] = useState(false);
  if (bad) return <BrowserSketch id={id} accent={accent} />;
  return (
    <div className="overflow-hidden rounded-lg" style={{ boxShadow: "inset 0 0 0 1px rgb(var(--fg) / 0.08)" }}>
      <img src={`/previews/style-${id}.jpg`} alt="" className="block aspect-[11/6] w-full object-cover object-left-top" onError={() => setBad(true)} />
    </div>
  );
}

/** the browser's own app icon next to its name (eywa's comet for eywa); its colour as a dot until the icon is there */
function StyleIcon({ id, accent }: { id: StyleId; accent: string }) {
  const [bad, setBad] = useState(false);
  if (id === "eywa") return <CometMark size={16} />;
  // every browser shows its real app icon (public/browsers/<id>.png)
  void accent;
  if (bad) return <CometMark size={16} />;
  return <img src={`/browsers/${id}.png`} alt="" className="h-4 w-4 object-contain" onError={() => setBad(true)} />;
}

/** a little drawing of a browser style: where the tabs go, how the address bar and the page look */
function BrowserSketch({ id, accent }: { id: StyleId; accent: string }) {
  const side = id === "zen" || id === "arc";
  const flush = id === "brave" || id === "chrome" || id === "firefox" || id === "edge" || id === "opera" || id === "vivaldi";
  const tabR = id === "comet" || id === "safari" ? 99 : id === "chrome" || id === "eywa" || id === "edge" || id === "vivaldi" ? "4px 4px 0 0" : id === "opera" ? 0 : 3;
  const omniR = id === "chrome" || id === "edge" ? 99 : id === "firefox" || id === "opera" ? 2 : id === "brave" ? 3 : 5;
  const omniW = id === "comet" || id === "safari" ? "58%" : id === "firefox" ? "64%" : "100%";
  const bar = "rgb(var(--fg) / 0.14)";
  const tabs = (
    <div className="flex items-end gap-[3px] px-1.5" style={{ height: 12 }}>
      {[0, 1, 2].map((i) => (
        <span key={i} className="h-[8px] w-[24px]" style={{ borderRadius: tabR, background: i === 0 ? (id === "chrome" || id === "eywa" ? "rgb(var(--fg) / 0.2)" : "rgb(var(--fg) / 0.24)") : bar, marginBottom: id === "chrome" || id === "eywa" ? 0 : 2 }} />
      ))}
    </div>
  );
  const toolbar = (
    <div className="flex items-center gap-[3px] px-1.5" style={{ height: 13, background: "rgb(var(--fg) / 0.05)" }}>
      <span className="h-[4px] w-[4px] rounded-full" style={{ background: bar }} />
      <span className="h-[4px] w-[4px] rounded-full" style={{ background: bar }} />
      <span className="mx-auto h-[7px]" style={{ width: omniW, borderRadius: omniR, background: "rgb(var(--fg) / 0.12)" }} />
      <span className="h-[4px] w-[4px] rounded-full" style={{ background: accent }} />
    </div>
  );
  const page = <div className="min-h-0 flex-1" style={{ margin: flush ? 0 : side ? "2px 3px 3px 2px" : "0 3px 3px", borderRadius: flush ? 0 : id === "comet" || side ? 5 : 3, background: "var(--page)", boxShadow: flush ? "0 -1px 0 rgb(var(--fg) / 0.1)" : "0 0 0 1px rgb(var(--fg) / 0.1)" }} />;
  return (
    <div className="flex h-[64px] overflow-hidden rounded-lg" style={{ background: "var(--strip)", boxShadow: "inset 0 0 0 1px rgb(var(--fg) / 0.08)" }} aria-hidden>
      {side ? (
        <>
          <div className="flex w-[28%] flex-col gap-[3px] px-1.5 pt-2">
            {[0, 1, 2, 3].map((i) => (
              <span key={i} className="h-[6px] rounded-[3px]" style={{ background: i === 0 ? "rgb(var(--fg) / 0.24)" : bar }} />
            ))}
          </div>
          <div className="flex min-w-0 flex-1 flex-col">
            <div className="flex items-center px-1" style={{ height: 11 }}>
              <span className="h-[6px] w-full" style={{ borderRadius: 3, background: "rgb(var(--fg) / 0.12)" }} />
            </div>
            {page}
          </div>
        </>
      ) : (
        <div className="flex min-w-0 flex-1 flex-col">
          {tabs}
          {toolbar}
          {page}
        </div>
      )}
    </div>
  );
}

/** the comet app icons that make good pointers (the ones with just the comet): mirrored so the head points to the
 *  top left like an arrow, shrunk to 32 px, the click on the star */
const CURSOR_ICONS: [string, string][] = [
  ["comet", "Comet"],
  ["teal-solo", "Teal"],
  ["violet-solo", "Violet"],
  ["rose-solo", "Rose"],
  ["gold-solo", "Gold"],
  ["mint-solo", "Mint"],
  ["xmas-solo", "Xmas"],
];
function iconCursor(id: string): Promise<string> {
  return new Promise((res, rej) => {
    const img = new Image();
    img.onload = () => {
      const cv = document.createElement("canvas");
      cv.width = cv.height = 32;
      const ctx = cv.getContext("2d")!;
      ctx.translate(32, 0);
      ctx.scale(-1, 1);
      ctx.drawImage(img, 0, 0, 32, 32);
      res(cv.toDataURL("image/png"));
    };
    img.onerror = rej;
    img.src = `/appicons/${id}.png`;
  });
}

/** the eywa cursor: the comet, one of the comet app icons, or your own picture (shrunk to 32 px, kept as a png), and
 *  where it clicks. a small piece of night sky with tiles on it, each showing its pointer without any background */
function CursorPick({ c, put }: { c: Custom; put: (p: Partial<Custom>) => void }) {
  const file = useRef<HTMLInputElement>(null);
  const [err, setErr] = useState<string | null>(null);
  const kind = c.cursorImg ? (c.cursorKind ?? "own") : "eywa";
  const pick = (f: File) => {
    setErr(null);
    if (!/^image\//.test(f.type)) return setErr("That isn't a picture.");
    const url = URL.createObjectURL(f);
    const img = new Image();
    img.onload = () => {
      // 32 px is what windows shows sharp; the picture keeps its shape, the rest stays see-through
      const cv = document.createElement("canvas");
      cv.width = cv.height = 32;
      const ctx = cv.getContext("2d")!;
      const k = Math.min(32 / img.width, 32 / img.height);
      ctx.drawImage(img, 0, 0, Math.round(img.width * k), Math.round(img.height * k));
      URL.revokeObjectURL(url);
      put({ cursorImg: cv.toDataURL("image/png"), cursorKind: "own", cursorX: 2, cursorY: 2 });
    };
    img.onerror = () => setErr("That picture couldn't be read.");
    img.src = url;
  };
  const tile = (id: string, label: string, body: React.ReactNode, click: () => void) => (
    <button key={id} type="button" title={label} onClick={click} className={`cur-tile ${kind === id ? "on" : ""}`}>
      <span className="cur-stage">{body}</span>
      <span className="cur-name">{label}</span>
    </button>
  );
  return (
    <div className="cur-pick">
      <span aria-hidden className="cur-glow" />
      <span aria-hidden className="cur-stars" />
      <p className="cur-label">Pointer</p>
      <div className="cur-grid">
        {tile("eywa", "Eywa", <img src={COMET_CUR} alt="" draggable={false} />, () => put({ cursorImg: null, cursorKind: null }))}
        {CURSOR_ICONS.map(([id, name]) =>
          tile(id, name, <img src={`/appicons/${id}.png`} alt="" draggable={false} style={{ transform: "scaleX(-1)" }} />, () =>
            iconCursor(id)
              .then((img) => put({ cursorImg: img, cursorKind: id, cursorX: 11, cursorY: 10 }))
              .catch(() => setErr("That picture couldn't be read."))
          )
        )}
        {tile(
          "own",
          "Your picture",
          kind === "own" && c.cursorImg ? <img src={c.cursorImg} alt="" draggable={false} /> : <L.ImagePlus size={22} strokeWidth={1.6} className="text-white/70" />,
          () => file.current?.click()
        )}
      </div>
      {kind === "own" && (
        <div className="relative mt-3.5 flex items-center gap-3">
          <span className="text-[12.5px] text-white/55">Clicks with</span>
          <Seg value={(c.cursorX ?? 2) > 8 ? "Middle" : "Top left"} options={[["Top left", "Top left"], ["Middle", "Middle"]]} onChange={(v) => put(v === "Middle" ? { cursorX: 16, cursorY: 16 } : { cursorX: 2, cursorY: 2 })} />
        </div>
      )}
      <input ref={file} type="file" accept="image/png,image/gif,image/webp,image/jpeg,image/svg+xml" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) pick(f); e.target.value = ""; }} />
      {err && <p className="relative mt-2 text-[12px] text-red-400">{err}</p>}
    </div>
  );
}

const COMET_CUR = "data:image/svg+xml,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20width%3D%2232%22%20height%3D%2232%22%20viewBox%3D%220%200%2032%2032%22%3E%3Cdefs%3E%3ClinearGradient%20id%3D%22t%22%20x1%3D%221%22%20y1%3D%221%22%20x2%3D%220%22%20y2%3D%220%22%3E%3Cstop%20offset%3D%220%22%20stop-color%3D%22%23a5c8ff%22%20stop-opacity%3D%220%22%2F%3E%3Cstop%20offset%3D%221%22%20stop-color%3D%22%23cfe0ff%22%20stop-opacity%3D%22.95%22%2F%3E%3C%2FlinearGradient%3E%3C%2Fdefs%3E%3Cpath%20d%3D%22M27%2023.5%20L9.6%206.6%20L6.6%209.6%20Z%22%20fill%3D%22url%28%23t%29%22%20stroke%3D%22%230b1020%22%20stroke-opacity%3D%22.35%22%20stroke-width%3D%22.6%22%2F%3E%3Cpath%20d%3D%22M24%2027.5%20L10.2%209.2%20L9.2%2010.2%20Z%22%20fill%3D%22url%28%23t%29%22%20opacity%3D%22.6%22%2F%3E%3Cpath%20d%3D%22M7%200.8%20C7.5%204.6%209.4%206.5%2013.2%207%20C9.4%207.5%207.5%209.4%207%2013.2%20C6.5%209.4%204.6%207.5%200.8%207%20C4.6%206.5%206.5%204.6%207%200.8%20Z%22%20fill%3D%22%23ffffff%22%20stroke%3D%22%230b1020%22%20stroke-width%3D%221%22%20stroke-linejoin%3D%22round%22%2F%3E%3C%2Fsvg%3E";
const COMET_HAND = "data:image/svg+xml,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20width%3D%2232%22%20height%3D%2232%22%20viewBox%3D%220%200%2032%2032%22%3E%3Cdefs%3E%3ClinearGradient%20id%3D%22t%22%20x1%3D%221%22%20y1%3D%221%22%20x2%3D%220%22%20y2%3D%220%22%3E%3Cstop%20offset%3D%220%22%20stop-color%3D%22%23a5c8ff%22%20stop-opacity%3D%220%22%2F%3E%3Cstop%20offset%3D%221%22%20stop-color%3D%22%23a5c8ff%22%20stop-opacity%3D%22.95%22%2F%3E%3C%2FlinearGradient%3E%3C%2Fdefs%3E%3Cpath%20d%3D%22M27%2023.5%20L9.6%206.6%20L6.6%209.6%20Z%22%20fill%3D%22url%28%23t%29%22%20stroke%3D%22%230b1020%22%20stroke-opacity%3D%22.35%22%20stroke-width%3D%22.6%22%2F%3E%3Cpath%20d%3D%22M24%2027.5%20L10.2%209.2%20L9.2%2010.2%20Z%22%20fill%3D%22url%28%23t%29%22%20opacity%3D%22.6%22%2F%3E%3Cpath%20d%3D%22M7%200.2%20C7.5%204.6%209.4%206.5%2013.8%207%20C9.4%207.5%207.5%209.4%207%2013.8%20C6.5%209.4%204.6%207.5%200.2%207%20C4.6%206.5%206.5%204.6%207%200.2%20Z%22%20fill%3D%22%23cfe0ff%22%20stroke%3D%22%230b1020%22%20stroke-width%3D%221%22%20stroke-linejoin%3D%22round%22%2F%3E%3C%2Fsvg%3E";

type Addr = { id?: number; name: string; org: string; street: string; city: string; zip: string; state: string; country: string; phone: string; email: string };
const EMPTY_ADDR: Addr = { name: "", org: "", street: "", city: "", zip: "", state: "", country: "", phone: "", email: "" };
/** chromium's "addresses and more": kept on this pc only, filled in with a right-click on a form field */
function Addresses() {
  const [list, setList] = useState<Addr[]>([]);
  const [edit, setEdit] = useState<Addr | null>(null);
  const load = () => invoke<Addr[]>("addr_list").then(setList).catch(() => {});
  useEffect(() => {
    load();
  }, []);
  const F = (k: keyof Addr, label: string, wide = false) => (
    <label className={wide ? "col-span-2" : ""}>
      <span className="block text-[12px] font-medium text-fg/60">{label}</span>
      <input className="field mt-1 h-9 w-full rounded-lg px-3 text-[13px]" value={String(edit?.[k] ?? "")} onChange={(e) => setEdit((a) => (a ? { ...a, [k]: e.target.value } : a))} />
    </label>
  );
  return (
    <>
      <H>Addresses and more</H>
      <div className="card divide-y divide-fg/10">
        {list.map((a) => (
          <div key={a.id} className="flex items-center gap-4 px-4 py-3">
            <CrIcon name="v:location_on" size={20} className="text-fg/60" />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[13.5px]">{a.name || "Address"}</span>
              <span className="block truncate text-[12px] text-fg/50">{[a.street, a.zip, a.city, a.country].filter(Boolean).join(", ")}</span>
            </span>
            <button className="ib" title="Edit" onClick={() => setEdit(a)}>
              <CrIcon name="v:edit" size={18} />
            </button>
            <button className="ib" title="Delete" onClick={() => invoke("addr_delete", { id: a.id }).then(load)}>
              <CrIcon name="delete" size={18} />
            </button>
          </div>
        ))}
        <Row icon={<CrIcon name="v:add" size={18} />} title="Add address" sub="Fill it in later with a right-click on a form field. Kept on this PC only, not in private windows.">
          <button className="cr-btn" onClick={() => setEdit({ ...EMPTY_ADDR })}>
            Add
          </button>
        </Row>
      </div>
      {edit && (
        <Modal title={edit.id ? "Edit address" : "Add address"} onClose={() => setEdit(null)} w={480}>
          <form
            className="grid grid-cols-2 gap-3 px-6 pb-6 pt-4"
            onSubmit={(e) => {
              e.preventDefault();
              invoke("addr_save", { addr: edit }).then(load).finally(() => setEdit(null));
            }}
          >
            {F("name", "Name", true)}
            {F("org", "Organization", true)}
            {F("street", "Street address", true)}
            {F("zip", "Postal code")}
            {F("city", "City")}
            {F("state", "State or region")}
            {F("country", "Country")}
            {F("phone", "Phone")}
            {F("email", "Email")}
            <div className="col-span-2 mt-2 flex justify-end gap-2">
              <button type="button" className="btn" onClick={() => setEdit(null)}>
                Cancel
              </button>
              <button type="submit" className="btn primary">
                Save
              </button>
            </div>
          </form>
        </Modal>
      )}
    </>
  );
}
