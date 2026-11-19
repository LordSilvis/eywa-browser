// the popup layer: a small see-through view rust places exactly where a popup should be, above the page.
// the frame says what to draw ({kind: …}); clicks go back to the frame as "overlay-msg"
import { IPuzzle, IShield } from "@/lib/icons";
import { Avatar } from "@/pages/Account";
import { useEffect, useRef, useState } from "react";
import * as L from "lucide-react";
import {
  ArrowCounterClockwise,
  ArrowLineRight,
  BookmarkSimple,
  Broom,
  ClockCounterClockwise,
  Copy,
  DownloadSimple,
  GearSix,
  Globe,
  MagnifyingGlass,
  MagnifyingGlassPlus,
  Plus,
  Printer,
  PushPin,
  PushPinSlash,
  PuzzlePiece,
  ShieldCheck,
  SpeakerHigh,
  SpeakerSlash,
  Star,
  Code,
  X,
  ArrowSquareOut,
  ClockClockwise,
  Detective,
  PaintBrush,
  FolderOpen,
  CheckCircle,
  CircleNotch,
  WarningCircle,
  ArrowCircleUp,
  SquareSplitHorizontal,
  PencilSimple,
  Trash,
  BookOpenText,
  SidebarSimple,
} from "@phosphor-icons/react";
import { inTauri, invoke, on, tabTitle, timeAgo, type Download, type Extension, type ShieldsInfo, type Tab, type TabState } from "@/lib/api";
import { TabIcon } from "@/shell/TabStrip";
import { useBookmarks, useSettings } from "@/lib/hooks";
import { pageMenu, translateUrl, type PageTarget } from "@/lib/pagemenu";
import { WS_ICONS, WsIcon } from "@/lib/workspace";
import { CometMark, Favicon, Switch } from "@/lib/ui";
import type { Item } from "@/shell/Omnibox";

type Panel = {
  kind: string;
  tab?: Tab | null;
  items?: Item[];
  sel?: number;
  target?: PageTarget;
  dialog?: { id: number; kind: string; message: string; value: string; site: string };
  permission?: { id: number; kind: string; site: string };
  __rect?: { x: number; y: number; w: number; h: number };
} | null;

const close = () => invoke("overlay_close");
/** a little "copied" pill near the spot, gone by itself */
export const toast = (text: string, x: number, y: number) => invoke("overlay_open", { panel: { kind: "toast", text }, x: Math.max(8, x - 70), y: Math.max(8, y - 44), w: 150, h: 38 });

export function Overlay() {
  const [p, setP] = useState<Panel>(null);
  useEffect(() => {
    if (inTauri) invoke<Panel>("overlay_panel").then(setP).catch(() => {});
    const a = on<Panel>("panel", setP);
    const b = on("overlay-closed", () => setP(null));
    return () => {
      a();
      b();
    };
  }, []);
  // clicking anywhere else (the page, the frame) closes popups that took the focus
  useEffect(() => {
    // a page's question (alert / permission) has to be answered, it doesn't close on its own
    if (!inTauri || !p || p.kind === "suggest" || p.kind === "dialog" || p.kind === "permission" || p.kind === "glancebar") return;
    const f = () => close();
    const esc = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("blur", f);
    window.addEventListener("keydown", esc);
    return () => {
      window.removeEventListener("blur", f);
      window.removeEventListener("keydown", esc);
    };
  }, [p]);
  if (!p) return null;

  const body = (() => {
    switch (p.kind) {
      case "suggest":
        return <Suggest items={p.items ?? []} sel={p.sel ?? 0} />;
      case "shields":
        return <Shields tab={p.tab ?? null} />;
      case "menu":
        return <Menu tab={p.tab ?? null} />;
      case "extensions":
        return <Extensions />;
      case "tabmenu":
        return p.tab ? <TabMenu tab={p.tab} /> : null;
      case "tabsearch":
        return <TabSearch />;
      case "downloads":
        return <DownloadsPanel />;
      case "glancebar":
        return <GlanceBar url={(p as { url?: string }).url ?? ""} />;
      case "siteinfo":
        return <SiteInfo url={String((p as { url?: string }).url ?? "")} id={(p as { id?: number }).id ?? null} />;
      case "bookmark":
        return <EditBookmark url={String((p as { url?: string }).url ?? "")} title={String((p as { title?: string }).title ?? "")} />;
      case "extconfirm":
        return <ExtConfirm info={(p as unknown as { info: ExtAsk }).info} />;
      case "toast":
        return <Toast text={String((p as { text?: string }).text ?? "")} />;
      case "tabcard":
        return p.tab ? <TabCard tab={p.tab} /> : null;
      case "note":
        return <Note text={String((p as { text?: string }).text ?? "")} />;
      case "bookmarks":
        return <MoreBookmarks items={(p as { items?: { url: string; title: string }[] }).items ?? []} />;
      case "panelmenu":
        return <PanelMenu url={(p as { url?: string }).url ?? ""} />;
      case "addpanel":
        return <AddPanel current={(p as { current?: string | null }).current ?? null} />;
      case "pagemenu":
        return p.target ? <PageMenu t={p.target} /> : null;
      case "dialog":
        return p.dialog ? <Dialog d={p.dialog} /> : null;
      case "permission":
        return p.permission ? <Permission p={p.permission} /> : null;
      case "workspaces":
        return <Workspaces />;
      case "share":
        return <SharePanel url={(p as { url?: string }).url ?? ""} title={(p as { title?: string }).title ?? ""} />;
      case "update":
        return <UpdatePanel version={(p as { update?: { version: string; notes?: string } }).update?.version ?? ""} notes={(p as { update?: { notes?: string } }).update?.notes} />;
      default:
        return null;
    }
  })();

  // in tauri this view is exactly the popup's size. in the dev preview it's drawn at the spot instead
  const style = !inTauri && p.__rect ? { position: "fixed" as const, left: p.__rect.x, top: p.__rect.y, width: p.__rect.w, height: p.__rect.h, zIndex: 60 } : { position: "fixed" as const, inset: 0 };
  return (
    <div style={style}>
      <div key={p.kind} className="pop h-full overflow-hidden">
        {body}
      </div>
    </div>
  );
}

function Suggest({ items, sel }: { items: Item[]; sel: number }) {
  return (
    <div className="p-1.5">
      {items.map((it, i) => (
        <button
          key={i}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => invoke("overlay_msg", { msg: { type: "pick", index: i } })}
          className={`row h-[42px] w-full text-left ${i === sel ? "sel" : ""}`}
        >
          <span className="grid w-5 shrink-0 place-items-center text-fg/45">
            {it.kind === "calc" ? <span className="text-[14px] font-semibold">=</span> : it.kind === "search" ? <MagnifyingGlass size={15} /> : it.kind === "history" ? <ClockCounterClockwise size={15} /> : it.kind === "bookmark" ? <Star size={15} /> : <Globe size={15} />}
          </span>
          <span className="min-w-0 flex-1 truncate text-[13.5px]">
            {it.kind === "calc" ? <b className="text-[15px] font-semibold">{it.label}</b> : it.label}
            {it.sub && it.kind !== "search" && it.kind !== "calc" && <span className="ml-2 text-fg/35">{it.sub}</span>}
          </span>
          {it.kind === "calc" && <span className="shrink-0 text-[11.5px] text-fg/35">calculator</span>}
        </button>
      ))}
    </div>
  );
}

function Shields({ tab }: { tab: Tab | null }) {
  const [info, setInfo] = useState<ShieldsInfo | null>(null);
  const [settings, setSettings] = useSettings();
  const [busy, setBusy] = useState(false);
  const load = () => invoke<ShieldsInfo>("shields_info", { url: tab?.url }).then(setInfo).catch(() => {});
  useEffect(() => {
    load();
    const a = on("tabs", load);
    const b = on("settings", load);
    return () => {
      a();
      b();
    };
  }, [tab?.url]);
  if (!info || !settings) return null;
  const site = info.site;
  const up = info.enabled && info.siteOn;
  const opt = (icon: React.ReactNode, label: string, value: boolean, set: (v: boolean) => void, sub?: string) => (
    <div className="flex items-center gap-3 px-1 py-2">
      <span className="grid w-5 place-items-center text-fg/60">{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="block text-[13px]">{label}</span>
        {sub && <span className="block text-[11.5px] text-fg/45">{sub}</span>}
      </span>
      <Switch on={value} label={label} onChange={set} />
    </div>
  );
  const ic = { size: 16, strokeWidth: 1.75 };
  return (
    <div className="flex h-full flex-col overflow-y-auto">
      {/* brave style: the site, one big switch, the count */}
      <div className="flex items-center gap-3 px-4 pb-3 pt-4">
        {tab ? <TabIcon t={tab} size={30} /> : <L.Globe size={28} />}
        <div className="min-w-0 flex-1">
          <p className="truncate text-[16px] font-semibold">{site ?? "Shields"}</p>
          <p className="text-[12.5px] text-fg/60">{site ? (info.siteOn ? <>Shields are <b className="text-fg">up</b> for this site</> : <>Shields are <b className="text-fg">down</b> for this site</>) : "Nothing to block on this page"}</p>
        </div>
        {site && <Switch on={info.siteOn} label="Shields for this site" onChange={(v) => invoke("shields_site", { site, on: v })} />}
      </div>
      <div className="mx-4 rounded-xl px-4 py-3" style={{ background: "rgb(var(--fg) / 0.06)" }}>
        <span className="mr-2 text-[22px] font-semibold tabular-nums" style={up ? { color: "var(--accent)" } : undefined}>
          {up ? info.blocked : 0}
        </span>
        <span className="text-[13px] text-fg/70">trackers, ads and more blocked</span>
      </div>

      <p className="mt-4 flex items-center gap-2 px-4 text-[12.5px] font-medium" style={{ color: "var(--accent)" }}>
        <L.Settings2 size={15} /> Options
      </p>
      <div className="mx-3 mt-1 divide-y divide-fg/[0.06] px-1">
        {opt(<L.Hand {...ic} />, "Block trackers & ads", info.enabled, (v) => setSettings({ shields: v }), "On every site")}
        {opt(<L.Cookie {...ic} />, "Close cookie banners", settings.block_cookie_banners, (v) => setSettings({ block_cookie_banners: v }))}
        {opt(<L.Eraser {...ic} />, "Forget me when Eywa closes", settings.clear_on_exit, (v) => setSettings({ clear_on_exit: v }), "History, cookies and cache")}
      </div>

      <div className="mt-auto grid grid-cols-2 gap-2 px-4 pb-3 pt-4">
        <button
          className="btn !h-9 justify-center !rounded-full"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            await invoke("shields_update").catch(() => {});
            setBusy(false);
            load();
          }}
        >
          <L.RefreshCw size={14} className={busy ? "animate-spin" : ""} /> {busy ? "Updating…" : "Filter lists"}
        </button>
        <button
          className="btn !h-9 justify-center !rounded-full"
          onClick={() => {
            invoke("tab_new", { url: "eywa://settings/privacy" });
            close();
          }}
        >
          Global settings
        </button>
      </div>
      <p className="border-t px-4 py-2.5 text-center text-[11.5px] leading-snug text-fg/45" style={{ borderColor: "var(--line)" }}>
        Site looks broken? Try it with shields down. {info.filters ? `${Math.round(info.filters / 1000)}k rules · updated ${info.updated ? timeAgo(info.updated * 1000) : "now"}` : ""}
      </p>
    </div>
  );
}

/** the main menu, laid out like brave's / chrome's */
function Menu({ tab }: { tab: Tab | null }) {
  const [settings, setSettings] = useSettings();
  // the zoom shown here follows every click (the tab we got when the menu opened doesn't change)
  const [zoom, setZoom] = useState(tab?.zoom ?? 1);
  const zoomBy = (step: number) => invoke<number>("zoom", { id: tab?.id ?? null, step }).then(setZoom).catch(() => {});
  const go = (fn: () => unknown) => () => {
    fn();
    close();
  };
  const row = (icon: React.ReactNode, label: string, keys: string, fn: () => unknown, chevron = false) => (
    <button className="row w-full text-left" onClick={go(fn)}>
      <span className="grid w-[18px] place-items-center text-fg/70">{icon}</span>
      <span className="flex-1 text-[13px]">{label}</span>
      {keys && <span className="text-[11.5px] text-fg/40">{keys}</span>}
      {chevron && <L.ChevronRight size={14} className="text-fg/40" />}
    </button>
  );
  const sep = <div className="mx-2 my-1 h-px bg-fg/[0.08]" />;
  const id = tab?.id;
  const ic = { size: 16, strokeWidth: 1.75 };
  const panelsOn = settings?.show_sidebar ?? true;
  const [sub, setSub] = useState<null | "history" | "profile" | "profiles">(null);
  const [syncOn, setSyncOn] = useState<boolean | null>(null);
  useEffect(() => {
    invoke<{ on: boolean }>("sync_status").then((v) => setSyncOn(v.on)).catch(() => {});
  }, []);
  const [closedTabs, setClosedTabs] = useState<{ url: string; title: string }[]>([]);
  useEffect(() => {
    if (sub === "history") invoke<{ url: string; title: string }[]>("tabs_closed").then(setClosedTabs).catch(() => {});
  }, [sub]);
  const prof = settings?.profile ?? {};
  const back = (title: string) => (
    <>
      <button className="row w-full text-left" onClick={() => setSub(null)}>
        <L.ChevronLeft size={16} className="text-fg/60" />
        <span className="flex-1 text-[13.5px] font-semibold">{title}</span>
      </button>
      {sep}
    </>
  );
  if (sub === "profile")
    return (
      <div className="slide-in p-1.5">
        {back(prof.name?.trim() || "Your profile")}
        {row(<L.RefreshCw {...ic} />, syncOn ? "Sync is on" : "Turn on sync", "", () => invoke("tab_new", { url: "eywa://settings" }))}
        {row(<L.Pencil {...ic} />, "Customize profile", "", () => invoke("tab_new", { url: "eywa://settings" }))}
        {sep}
        {row(<L.Trash2 {...ic} />, "Clear browsing data", "", () => invoke("tab_new", { url: "eywa://settings/privacy" }))}
      </div>
    );
  if (sub === "profiles")
    return (
      <div className="slide-in p-1.5">
        {back("Profiles")}
        {row(<L.VenetianMask {...ic} />, "Open a guest tab", "", () => invoke("tab_new", { private: true }))}
        {row(<L.FolderInput {...ic} />, "Import from another browser", "", () => invoke("tab_new", { url: "eywa://settings" }))}
      </div>
    );
  if (sub === "history")
    return (
      <div className="slide-in p-1.5">
        <button className="row w-full text-left" onClick={() => setSub(null)}>
          <L.ChevronLeft size={16} className="text-fg/60" />
          <span className="flex-1 text-[13.5px] font-semibold">History</span>
        </button>
        {sep}
        {row(<L.History {...ic} />, "Open history page", "Ctrl+H", () => invoke("tab_new", { url: "eywa://history" }))}
        {sep}
        <p className="px-3 pb-1 pt-2 text-[12px] font-semibold text-fg/50">Recently closed</p>
        {closedTabs.length === 0 && <p className="px-3 py-2 text-[12.5px] text-fg/40">Nothing closed yet.</p>}
        {closedTabs.map((t, i) => (
          <button key={i} className="row w-full text-left" title={t.url} onClick={go(() => invoke("tab_reopen", { index: i }))}>
            <Favicon url={t.url} size={16} />
            <span className="min-w-0 flex-1 truncate text-[13px]">{t.title || t.url}</span>
            {i === 0 && <span className="text-[11.5px] text-fg/40">Ctrl+Shift+T</span>}
          </button>
        ))}
      </div>
    );
  const tile = (icon: React.ReactNode, label: string, title: string, fn: () => unknown) => (
    <button className="menu-tile" title={title} onClick={go(fn)}>
      <span className="menu-tile-ic">{icon}</span>
      <span className="text-[11px] leading-tight text-fg/75">{label}</span>
    </button>
  );
  return (
    <div className="menu-root p-1.5">
      {/* sync off: an invite on top (like firefox's), comet style */}
      {syncOn === false && (
        <div className="sync-invite mb-1.5 flex items-center gap-3 rounded-2xl px-3.5 py-3">
          <span className="sync-invite-ic grid h-10 w-10 shrink-0 place-items-center rounded-full">
            <CometMark size={22} />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-[13.5px] font-semibold leading-tight">Turn on sync</span>
            <span className="block text-[11.5px] leading-snug text-white/65">Your bookmarks and settings everywhere</span>
          </span>
          <button className="sync-invite-btn h-8 shrink-0 rounded-full px-3.5 text-[12.5px] font-semibold" onClick={go(() => invoke("tab_new", { url: "eywa://settings/you" }))}>
            Start
          </button>
        </div>
      )}
      {/* you, like comet's menu: your picture and name, sync state, on a soft glow */}
      <button className="menu-me flex w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-left" onClick={() => setSub("profile")}>
        <Avatar p={prof} size={34} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[14px] font-semibold">{prof.name?.trim() || "Your profile"}</span>
          <span className="mt-0.5 flex items-center gap-1.5 text-[11.5px] text-fg/55">
            <span className={`h-1.5 w-1.5 rounded-full ${syncOn ? "bg-emerald-400 shadow-[0_0_6px_1px_rgba(52,211,153,0.7)]" : "bg-fg/30"}`} />
            {syncOn ? "Synced" : "Sync off"}
          </span>
        </span>
        <L.ChevronRight size={15} className="text-fg/40" />
      </button>
      <div className="grid grid-cols-4 gap-1.5 px-1 pb-1 pt-2">
        {tile(<L.SquarePlus {...ic} />, "New tab", "New tab (Ctrl+T)", () => invoke("tab_new", {}))}
        {tile(<L.AppWindow {...ic} />, "Private", "New private window (Ctrl+Shift+N)", () => invoke("window_private", {}))}
        {tile(<TorMark size={17} />, "Tor", "New private tab with Tor (Shift+Alt+N)", () => invoke("tab_new_tor").catch(() => invoke("tab_new", { url: "eywa://tor", private: true })))}
        {tile(<L.RotateCcw {...ic} />, "Reopen", "Reopen closed tab (Ctrl+Shift+T)", () => invoke("tab_reopen"))}
      </div>
      {sep}
      {row(<L.VenetianMask {...ic} />, "New private tab", "", () => invoke("tab_new", { private: true }))}
      {row(<TorMark size={16} />, "New private window with Tor", "", () => invoke("window_private", { tor: true }))}
      <button className="row w-full text-left" onClick={() => setSub("profiles")}>
        <span className="grid w-[18px] place-items-center text-fg/70">
          <L.Users {...ic} />
        </span>
        <span className="flex-1 text-[13px]">Profiles</span>
        <L.ChevronRight size={14} className="text-fg/40" />
      </button>
      <div className="row" onClick={() => setSettings({ show_sidebar: !panelsOn })}>
        <span className="grid w-[18px] place-items-center text-fg/70">
          <L.PanelRight {...ic} />
        </span>
        <span className="flex-1 text-[13px]">Sidebar</span>
        <Switch on={panelsOn} label="Sidebar" onChange={() => {}} />
      </div>
      {sep}
      <button className="row w-full text-left" onClick={() => setSub("history")}>
        <span className="grid w-[18px] place-items-center text-fg/70">
          <L.History {...ic} />
        </span>
        <span className="flex-1 text-[13px]">History</span>
        <L.ChevronRight size={14} className="text-fg/40" />
      </button>
      {row(<L.Bookmark {...ic} />, "Bookmarks", "", () => invoke("tab_new", { url: "eywa://bookmarks" }))}
      {row(<L.Download {...ic} />, "Downloads", "Ctrl+J", () => invoke("tab_new", { url: "eywa://downloads" }))}
      {row(<L.Music {...ic} />, "Player", "", () => invoke("tab_new", { url: "eywa://player" }))}
      {row(<IPuzzle size={16} />, "Extensions", "", () => invoke("tab_new", { url: "eywa://extensions" }))}
      {row(<L.Trash2 {...ic} />, "Clear browsing data", "", () => invoke("tab_new", { url: "eywa://settings/privacy" }))}
      {sep}
      <div className="row !cursor-default">
        <span className="grid w-[18px] place-items-center text-fg/70">
          <L.ZoomIn {...ic} />
        </span>
        <span className="flex-1 text-[13px]">Zoom</span>
        <span className="menu-zoom flex items-center rounded-full p-0.5">
          <button className="ib !h-7 !w-7" title="Zoom out" onClick={() => zoomBy(-1)}>
            <L.Minus size={14} />
          </button>
          <button key={zoom} className="zoom-num w-12 rounded-full text-center text-[12.5px] tabular-nums text-fg/80" title="Back to 100 %" onClick={() => zoomBy(0)}>
            {Math.round(zoom * 100)} %
          </button>
          <button className="ib !h-7 !w-7" title="Zoom in" onClick={() => zoomBy(1)}>
            <L.Plus size={14} />
          </button>
        </span>
        <button className="ib !h-7 !w-7" title="Full screen (F11)" onClick={go(() => invoke("window_action", { action: "fullscreen" }))}>
          <L.Maximize size={14} />
        </button>
      </div>
      {sep}
      {row(<L.Printer {...ic} />, "Print…", "Ctrl+P", () => invoke("nav", { id, action: "print" }))}
      {row(<L.Search {...ic} />, "Find on page", "Ctrl+F", () => invoke("overlay_msg", { msg: { type: "find" } }))}
      {row(<L.Camera {...ic} />, "Screenshot page", "Ctrl+Shift+S", () => invoke("screenshot", { id }))}
      {row(<L.Columns2 {...ic} />, "Split view", "", () => invoke("tab_split", {}))}
      {row(<L.BookOpenText {...ic} />, "Reader mode", "", () => invoke("reader", { id }))}
      {row(<L.CodeXml {...ic} />, "Developer tools", "F12", () => invoke("nav", { id, action: "devtools" }))}
      {sep}
      {row(<L.Sparkles {...ic} />, "What's new", "", () => invoke("tab_new", { url: "eywa://whats-new" }))}
      {row(<L.CircleHelp {...ic} />, "Help", "", () => invoke("tab_new", { url: "https://eywa.lol/support" }))}
      {row(<L.Settings {...ic} />, "Settings", "", () => invoke("tab_new", { url: "eywa://settings" }))}
      {row(<L.LogOut {...ic} />, "Exit", "", () => invoke("window_action", { action: "close" }))}
    </div>
  );
}

function Extensions() {
  const [list, setList] = useState<Extension[] | null>(null);
  const [menu, setMenu] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [pins, setPins] = useState<string[]>(() => {
    try {
      return JSON.parse(localStorage.getItem("eywa.pinned-extensions") ?? "[]");
    } catch {
      return [];
    }
  });
  useEffect(() => {
    invoke<Extension[]>("ext_list").then(setList).catch(() => setList([]));
  }, []);
  const pin = (id: string) => {
    const next = pins.includes(id) ? pins.filter((p) => p !== id) : [...pins, id];
    setPins(next);
    try {
      localStorage.setItem("eywa.pinned-extensions", JSON.stringify(next));
    } catch {
      /* no storage */
    }
    // the frame (another view of the same page origin) gets a storage event; this nudges it too
    invoke("overlay_msg", { msg: { type: "pins" } });
  };
  const openExt = (e: Extension, page: "popup" | "options") => {
    invoke("overlay_msg", { msg: { type: "ext-open", id: e.id, page } });
    close();
  };
  const set = async (e: Extension, on: boolean | null) => {
    setBusy(e.id);
    setMenu(null);
    try {
      setList(await invoke<Extension[]>("ext_set", { id: e.id, on }));
    } catch {
      /* stays as it was */
    }
    setBusy(null);
  };
  const on = list?.filter((e) => e.enabled) ?? [];
  const off = list?.filter((e) => !e.enabled) ?? [];
  const row = (e: Extension, i: number) => (
    <div key={e.id} className="ext-row group relative flex items-center gap-3 rounded-xl px-2.5 py-1.5" style={{ animationDelay: `${i * 30}ms` }}>
      <span className="grid h-8 w-8 shrink-0 place-items-center rounded-[10px] bg-fg/[0.06] ring-1 ring-fg/[0.06]">{e.icon ? <img src={e.icon} className="h-[18px] w-[18px]" alt="" /> : <PuzzlePiece size={17} className="text-fg/45" />}</span>
      <button
        className={`min-w-0 flex-1 truncate text-left text-[13px] ${e.enabled ? "" : "text-fg/40"}`}
        disabled={!e.enabled || (!e.popup && !e.options)}
        title={e.popup ? `Open ${e.name}` : e.options ? "Settings" : "This extension has no window of its own"}
        onClick={() => openExt(e, e.popup ? "popup" : "options")}
      >
        {e.name}
      </button>
      {busy === e.id && <L.LoaderCircle size={14} className="animate-spin text-fg/40" />}
      {e.enabled && (
        <button className={`ib !h-8 !w-8 ${pins.includes(e.id) ? "" : "opacity-60 group-hover:opacity-100"}`} title={pins.includes(e.id) ? "Unpin from toolbar" : "Pin to toolbar"} onClick={() => pin(e.id)}>
          {pins.includes(e.id) ? <L.Pin size={16} fill="currentColor" style={{ color: "var(--accent)" }} /> : <L.Pin size={16} strokeWidth={1.75} />}
        </button>
      )}
      <button className="ib !h-8 !w-8" title="More" onClick={() => setMenu(menu === e.id ? null : e.id)}>
        <L.EllipsisVertical size={16} />
      </button>
      {menu === e.id && (
        <div className="ext-menu pop-in absolute right-2 top-11 z-20 w-[190px] rounded-2xl p-1.5">
          {e.enabled && e.popup && (
            <button className="row w-full text-left text-[13px]" onClick={() => openExt(e, "popup")}>
              <L.SquareArrowOutUpRight size={15} className="text-fg/60" /> Open
            </button>
          )}
          {e.enabled && e.options && (
            <button className="row w-full text-left text-[13px]" onClick={() => openExt(e, "options")}>
              <GearSix size={15} className="text-fg/60" /> Options
            </button>
          )}
          <button className="row w-full text-left text-[13px]" onClick={() => set(e, !e.enabled)}>
            {e.enabled ? <L.PowerOff size={15} className="text-fg/60" /> : <L.Power size={15} className="text-fg/60" />} {e.enabled ? "Turn off" : "Turn on"}
          </button>
          <button className="row w-full text-left text-[13px] text-[#ff8a80]" onClick={() => set(e, null)}>
            <L.Trash2 size={15} /> Remove from Eywa
          </button>
        </div>
      )}
    </div>
  );
  return (
    <div className="flex h-full flex-col" onClick={(ev) => menu && !(ev.target as HTMLElement).closest(".ext-menu, [title=More]") && setMenu(null)}>
      <div className="flex items-center gap-2 px-4 pb-1 pt-3.5">
        <span className="flex-1 text-[16px] font-semibold">Extensions</span>
        <button className="ib !h-7 !w-7" title="Close" onClick={close}>
          <L.X size={15} />
        </button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-1.5 pb-1">
        {list && list.length === 0 && (
          <div className="flex flex-col items-center px-6 py-6 text-center">
            <span className="grid h-12 w-12 place-items-center rounded-2xl bg-fg/[0.06]">
              <L.Puzzle size={22} className="text-fg/50" />
            </span>
            <p className="mt-3 text-[13.5px] font-medium">No extensions yet</p>
            <p className="mt-1 text-[12px] leading-relaxed text-fg/50">Open one in the Chrome Web Store and click “Add to Eywa”.</p>
          </div>
        )}
        {on.length > 0 && (
          <>
            <p className="px-2.5 pt-1.5 text-[12.5px] font-semibold">Turned on</p>
            <p className="px-2.5 pb-1.5 text-[11.5px] text-fg/50">Pin one to give it a button in the toolbar.</p>
            {on.map(row)}
          </>
        )}
        {off.length > 0 && (
          <>
            <p className="px-2.5 pb-1 pt-3 text-[12.5px] font-semibold text-fg/60">Turned off</p>
            {off.map(row)}
          </>
        )}
      </div>
      <div className="border-t border-fg/[0.07] p-1.5">
        <button
          className="row w-full text-left"
          onClick={() => {
            invoke("tab_new", { url: "eywa://extensions" });
            close();
          }}
        >
          <L.Settings size={16} strokeWidth={1.75} className="text-fg/65" />
          <span className="flex-1 text-[13px]">Manage extensions</span>
        </button>
        <button
          className="row w-full text-left"
          onClick={() => {
            invoke("tab_new", { url: "https://chromewebstore.google.com/category/extensions" });
            close();
          }}
        >
          <ArrowSquareOut size={15} className="text-fg/55" />
          <span className="flex-1 text-[13px]">Find more in the Chrome Web Store</span>
        </button>
      </div>
    </div>
  );
}

function TabMenu({ tab }: { tab: Tab }) {
  const [settings] = useSettings();
  const [st, setSt] = useState<TabState | null>(null);
  useEffect(() => {
    invoke<TabState>("state").then(setSt).catch(() => {});
  }, []);
  const item = (icon: React.ReactNode, label: string, fn: () => unknown) => (
    <button
      className="row w-full text-left text-[13px]"
      onClick={() => {
        fn();
        close();
      }}
    >
      <span className="text-fg/55">{icon}</span>
      {label}
    </button>
  );
  const others = (settings?.workspaces ?? []).filter((w) => w.id !== tab.workspace);
  const canSplit = st && st.active !== tab.id;
  return (
    <div className="p-1.5">
      {item(<Plus size={15} />, "New tab", () => invoke("tab_new", {}))}
      {item(<ArrowCounterClockwise size={15} />, "Reload", () => invoke("nav", { id: tab.id, action: "reload" }))}
      {item(<Copy size={15} />, "Duplicate", () => invoke("tab_duplicate", { id: tab.id }))}
      {item(tab.pinned ? <PushPinSlash size={15} /> : <PushPin size={15} />, tab.pinned ? "Unpin" : "Pin", () => invoke("tab_pin", { id: tab.id }))}
      {item(tab.muted ? <SpeakerHigh size={15} /> : <SpeakerSlash size={15} />, tab.muted ? "Unmute" : "Mute", () => invoke("tab_mute", { id: tab.id, muted: !tab.muted }))}
      {canSplit && item(<SquareSplitHorizontal size={15} />, "Split view with the open tab", () => invoke("tab_split", { other: tab.id }))}
      {others.map((w) => (
        <span key={w.id}>{item(<WsIcon name={w.icon} size={15} />, `Move to ${w.name}`, () => invoke("tab_workspace", { id: tab.id, workspace: w.id }))}</span>
      ))}
      <div className="my-1 h-px bg-fg/[0.07]" />
      {item(<Broom size={15} />, "Close other tabs", () => invoke("tab_close_others", { id: tab.id }))}
      {item(<ArrowLineRight size={15} />, "Close tabs to the right", () => invoke("tab_close_right", { id: tab.id }))}
      {item(<X size={15} />, "Close", () => invoke("tab_close", { id: tab.id }))}
    </div>
  );
}

/** our right-click menu on a page */
function PageMenu({ t }: { t: PageTarget }) {
  const items = pageMenu(t);
  const [st] = useSettings();
  let copied = "";
  const copy = (text: string, what = "") => {
    copied = what;
    return navigator.clipboard.writeText(text).catch(() => {});
  };
  // the share box with the qr code, right where the menu was
  const qr = (url: string) => invoke("overlay_open", { panel: { kind: "share", url, title: "" }, x: t.x, y: t.y, w: 300, h: 444 });
  const icons: Record<string, React.ReactNode> = {
    "link-tab": <L.SquareArrowOutUpRight size={15} />,
    "link-glance": <L.Eye size={15} />,
    "link-private": <L.VenetianMask size={15} />,
    "link-private-window": <L.AppWindow size={15} />,
    "link-tor": <TorMark size={15} />,
    "link-split": <L.Columns2 size={15} />,
    "link-qr": <L.QrCode size={15} />,
    "link-save": <L.Download size={15} />,
    "link-copy": <L.Link size={15} />,
    "src-tab": <L.ImageUp size={15} />,
    "src-save": <L.Download size={15} />,
    "src-copy": <L.Link size={15} />,
    "src-qr": <L.QrCode size={15} />,
    "page-qr": <L.QrCode size={15} />,
    translate: <L.Languages size={15} />,
    shot: <L.Camera size={15} />,
    cut: <L.Scissors size={15} />,
    copy: <L.Copy size={15} />,
    paste: <L.ClipboardPaste size={15} />,
    all: <L.TextSelect size={15} />,
    "paste-plain": <L.ClipboardType size={15} />,
    undo: <L.Undo2 size={15} />,
    redo: <L.Redo2 size={15} />,
    emoji: <L.Smile size={15} />,
    "img-copy": <L.ImagePlus size={15} />,
    "img-lens": <L.ScanSearch size={15} />,
    search: <L.Search size={15} />,
    back: <L.ArrowLeft size={15} />,
    forward: <L.ArrowRight size={15} />,
    reload: <L.RotateCw size={15} />,
    reader: <L.BookOpenText size={15} />,
    split: <L.Columns2 size={15} />,
    print: <L.Printer size={15} />,
    inspect: <L.Code size={15} />,
  };
  const act = (id: string) => {
    const tab = t.tab;
    switch (id) {
      case "link-tab":
        return invoke("tab_new", { url: t.link, background: true });
      case "link-private":
        return invoke("tab_new", { url: t.link, private: true });
      case "link-private-window":
        return invoke("window_private", { url: t.link });
      case "link-split":
        return invoke("tab_new", { url: t.link, background: true }).then((nid) => invoke("tab_split", { other: nid }));
      case "link-glance":
        return invoke("glance_open", { url: t.link });
      case "link-copy":
        return copy(t.link, "Link copied");
      case "link-tor":
        return invoke("tab_new_tor", { url: t.link }).catch(() => {});
      case "link-qr":
        return qr(t.link);
      case "link-save":
        return invoke("save_url", { url: t.link }).catch(() => {});
      case "src-save":
        return invoke("save_url", { url: t.src }).catch(() => {});
      case "src-qr":
        return qr(t.src);
      case "page-qr":
        return qr(t.page);
      case "shot":
        return invoke("screenshot", { id: tab });
      case "src-tab":
        return invoke("tab_new", { url: t.src, background: true });
      case "src-copy":
        return copy(t.src, "Address copied");
      case "translate":
        return t.translate ? invoke("tab_new", { url: translateUrl(t.page, t.translate) }) : undefined;
      case "copy":
        return t.selection && !t.editable ? copy(t.selection) : invoke("page_key", { id: t.ui ? null : tab, key: "copy", ui: !!t.ui });
      case "cut":
      case "paste":
      case "paste-plain":
      case "all":
      case "undo":
      case "redo":
      case "emoji":
        return invoke("page_key", { id: t.ui ? null : tab, key: id, ui: !!t.ui });
      case "img-copy":
        return invoke("copy_image", { src: t.src }).then(() => {
          copied = "Image copied";
        }).catch((e) => invoke("overlay_open", { panel: { kind: "note", text: String(e) }, x: t.x, y: t.y, w: 300, h: 150 }));
      case "img-lens":
        return invoke("tab_new", { url: `https://lens.google.com/uploadbyurl?url=${encodeURIComponent(t.src)}` });
      case "search":
        return invoke("tab_new", { url: t.selection.trim().slice(0, 300) });
      case "back":
        return invoke("nav", { id: tab, action: "back" });
      case "forward":
        return invoke("nav", { id: tab, action: "forward" });
      case "reload":
        return invoke("nav", { id: tab, action: "reload" });
      case "reader":
        return invoke("reader", { id: tab });
      case "split":
        return invoke("tab_split", {});
      case "print":
        return invoke("nav", { id: tab, action: "print" });
      case "inspect":
        return invoke("nav", { id: tab, action: "devtools" });
    }
  };
  return (
    <div className="p-1.5">
      {items.map((it, i) =>
        it === "sep" ? (
          <div key={i} className="my-1 h-px bg-fg/[0.08]" />
        ) : (
          <button
            key={it.id}
            className="row h-8 w-full text-left text-[13px]"
            onClick={async () => {
              await act(it.id);
              if (copied && st?.copy_toast !== false) toast(copied, t.x, t.y);
              else close();
            }}
          >
            <span className="grid w-4 shrink-0 place-items-center text-fg/60">{icons[it.id]}</span>
            <span className="min-w-0 flex-1 truncate">{it.label}</span>
            {it.keys && <span className="text-[11px] text-fg/35">{it.keys}</span>}
          </button>
        ),
      )}
    </div>
  );
}

/** a page's alert / confirm / prompt, in our look */
function Dialog({ d }: { d: { id: number; kind: string; message: string; value: string; site: string } }) {
  const [v, setV] = useState(d.value);
  const answer = (ok: boolean) => {
    invoke("dialog_answer", { id: d.id, ok, text: d.kind === "prompt" ? v : null });
    close();
  };
  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      if (e.key === "Escape") answer(false);
      if (e.key === "Enter" && d.kind !== "prompt") answer(true);
    };
    window.addEventListener("keydown", f);
    return () => window.removeEventListener("keydown", f);
  });
  const leave = d.kind === "leave";
  return (
    <div className="flex h-full flex-col p-5">
      <p className="text-[13px] font-semibold">{leave ? "Leave this site?" : `${d.site || "This page"} says`}</p>
      <p className="selectable mt-2 min-h-0 flex-1 overflow-y-auto whitespace-pre-wrap break-words text-[13.5px] leading-relaxed text-fg/80">{leave ? "Changes you made may not be saved." : d.message}</p>
      {d.kind === "prompt" && (
        <input
          autoFocus
          className="field mt-3 w-full"
          value={v}
          onChange={(e) => setV(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") answer(true);
          }}
        />
      )}
      <div className="mt-4 flex justify-end gap-2">
        {d.kind !== "alert" && (
          <button className="btn" onClick={() => answer(false)}>
            {leave ? "Stay" : "Cancel"}
          </button>
        )}
        <button className="btn primary" autoFocus={d.kind !== "prompt"} onClick={() => answer(true)}>
          {leave ? "Leave" : "OK"}
        </button>
      </div>
    </div>
  );
}

const PERMISSION_TEXT: Record<string, string> = {
  camera: "use your camera",
  microphone: "use your microphone",
  location: "know your location",
  notifications: "show notifications",
  sensors: "use motion sensors",
  downloads: "download several files",
  files: "edit files on your computer",
  fonts: "use your installed fonts",
  midi: "control MIDI devices",
  windows: "place windows on your screens",
  other: "use a device feature",
};

function Permission({ p }: { p: { id: number; kind: string; site: string } }) {
  const [remember, setRemember] = useState(true);
  const answer = (allow: boolean) => {
    invoke("permission_answer", { id: p.id, allow, remember, site: p.site, kind: p.kind });
    close();
  };
  useEffect(() => {
    const f = (e: KeyboardEvent) => e.key === "Escape" && answer(false);
    window.addEventListener("keydown", f);
    return () => window.removeEventListener("keydown", f);
  });
  return (
    <div className="p-4">
      <p className="text-[13.5px]">
        <b className="font-semibold">{p.site || "This site"}</b> wants to {PERMISSION_TEXT[p.kind] ?? PERMISSION_TEXT.other}.
      </p>
      <label className="mt-3 flex items-center gap-2 text-[12.5px] text-fg/65">
        <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} style={{ accentColor: "var(--accent)" }} />
        Remember for this site
      </label>
      <div className="mt-4 flex justify-end gap-2">
        <button className="btn" onClick={() => answer(false)}>
          Block
        </button>
        <button className="btn primary" onClick={() => answer(true)}>
          Allow
        </button>
      </div>
    </div>
  );
}

const ICON_NAMES = Object.keys(WS_ICONS);

/** zen style workspaces: switch, add, rename, remove */
function Workspaces() {
  const [settings, set] = useSettings();
  const [st, setSt] = useState<TabState | null>(null);
  const [edit, setEdit] = useState<number | null>(null);
  useEffect(() => {
    invoke<TabState>("state").then(setSt).catch(() => {});
    return on<TabState>("tabs", setSt);
  }, []);
  if (!settings) return null;
  const list = settings.workspaces;
  const count = (id: number) => st?.tabs.filter((t) => t.workspace === id && !t.pinned).length ?? 0;
  return (
    <div className="flex h-full flex-col p-1.5">
      <p className="px-2.5 pb-1 pt-2 text-[12px] font-semibold text-fg/50">Workspaces</p>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {list.map((w) =>
          edit === w.id ? (
            <div key={w.id} className="flex items-center gap-1 px-1 py-1">
              <button
                className="ib !h-7 !w-7"
                title="Change icon"
                onClick={() => set({ workspaces: list.map((x) => (x.id === w.id ? { ...x, icon: ICON_NAMES[(ICON_NAMES.indexOf(x.icon) + 1) % ICON_NAMES.length] } : x)) })}
              >
                <WsIcon name={w.icon} size={15} />
              </button>
              <input
                autoFocus
                className="field h-7 min-w-0 flex-1"
                defaultValue={w.name}
                maxLength={24}
                onKeyDown={(e) => {
                  if (e.key === "Enter") (e.target as HTMLInputElement).blur();
                }}
                onBlur={(e) => {
                  const name = e.target.value.trim() || w.name;
                  set({ workspaces: list.map((x) => (x.id === w.id ? { ...x, name } : x)) });
                  setEdit(null);
                }}
              />
            </div>
          ) : (
            <div key={w.id} className={`row group ${st?.workspace === w.id ? "sel" : ""}`}>
              <button
                className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                onClick={() => {
                  invoke("workspace_switch", { id: w.id });
                  close();
                }}
              >
                <WsIcon name={w.icon} size={16} weight={st?.workspace === w.id ? "fill" : "regular"} />
                <span className="truncate text-[13px]">{w.name}</span>
                <span className="text-[11px] text-fg/35">{count(w.id)}</span>
              </button>
              <button className="ib !h-6 !w-6 opacity-0 group-hover:opacity-100" title="Rename" onClick={() => setEdit(w.id)}>
                <PencilSimple size={12} />
              </button>
              {list.length > 1 && (
                <button
                  className="ib !h-6 !w-6 opacity-0 group-hover:opacity-100"
                  title="Remove (its tabs move to the first workspace)"
                  onClick={async () => {
                    const keep = list.find((x) => x.id !== w.id)!;
                    for (const t of st?.tabs.filter((t) => t.workspace === w.id) ?? []) await invoke("tab_workspace", { id: t.id, workspace: keep.id });
                    if (st?.workspace === w.id) await invoke("workspace_switch", { id: keep.id });
                    set({ workspaces: list.filter((x) => x.id !== w.id) });
                  }}
                >
                  <Trash size={12} />
                </button>
              )}
            </div>
          ),
        )}
      </div>
      <button
        className="row mt-1 w-full text-left text-[13px]"
        disabled={list.length >= 10}
        onClick={() => {
          const id = Math.max(...list.map((w) => w.id)) + 1;
          set({ workspaces: [...list, { id, name: `Space ${list.length + 1}`, icon: ICON_NAMES[list.length % ICON_NAMES.length] }] });
          setEdit(id);
        }}
      >
        <Plus size={15} className="text-fg/55" /> New workspace
      </button>
    </div>
  );
}

function TabSearch() {
  const [q, setQ] = useState("");
  const [st, setSt] = useState<TabState | null>(null);
  const [sel, setSel] = useState(0);
  useEffect(() => {
    invoke<TabState>("state").then(setSt).catch(() => {});
    return on<TabState>("tabs", setSt);
  }, []);
  const list = (st?.tabs ?? []).filter((t) => !q || tabTitle(t).toLowerCase().includes(q.toLowerCase()) || t.url.toLowerCase().includes(q.toLowerCase()));
  const pick = (t: Tab) => {
    invoke("tab_activate", { id: t.id });
    close();
  };
  return (
    <div className="flex h-full flex-col">
      <div className="border-b p-2" style={{ borderColor: "var(--line)" }}>
        <input
          autoFocus
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setSel(0);
          }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") setSel((s) => Math.min(s + 1, list.length - 1));
            if (e.key === "ArrowUp") setSel((s) => Math.max(s - 1, 0));
            if (e.key === "Enter" && list[sel]) pick(list[sel]);
          }}
          placeholder="Search tabs"
          className="field w-full"
        />
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto p-1.5">
        <p className="px-2 pb-1 pt-1 text-[11.5px] font-semibold text-fg/45">Open tabs · {list.length}</p>
        {list.map((t, i) => (
          <div key={t.id} className={`row group cursor-default ${i === sel ? "sel" : ""}`} onClick={() => pick(t)}>
            <TabIcon t={t} />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[13px]">{tabTitle(t)}</span>
              <span className="block truncate text-[11.5px] text-fg/40">{t.url.replace(/^https?:\/\//, "")}</span>
            </span>
            <button
              className="ib !h-6 !w-6 opacity-0 group-hover:opacity-100"
              title="Close tab"
              onClick={(e) => {
                e.stopPropagation();
                invoke("tab_close", { id: t.id });
              }}
            >
              <X size={12} />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}

/** a file's kind, from its name: the icon in the downloads list */
function FileIcon({ name }: { name: string }) {
  const ext = name.split(".").pop()?.toLowerCase() ?? "";
  const p = { size: 18, strokeWidth: 1.6 };
  if (["zip", "rar", "7z", "tar", "gz"].includes(ext)) return <L.FileArchive {...p} />;
  if (["png", "jpg", "jpeg", "gif", "webp", "svg", "avif"].includes(ext)) return <L.FileImage {...p} />;
  if (["mp4", "webm", "mov", "mkv"].includes(ext)) return <L.FileVideo {...p} />;
  if (["mp3", "wav", "ogg", "flac", "m4a"].includes(ext)) return <L.FileAudio {...p} />;
  if (["exe", "msi"].includes(ext)) return <L.AppWindow {...p} />;
  if (["pdf", "txt", "doc", "docx", "md"].includes(ext)) return <L.FileText {...p} />;
  return <L.File {...p} />;
}

function DownloadsPanel() {
  const [list, setList] = useState<Download[]>([]);
  useEffect(() => {
    invoke<Download[]>("downloads").then(setList).catch(() => {});
    return on<Download[]>("downloads", setList);
  }, []);
  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center px-4 pb-1 pt-3.5">
        <span className="flex-1 text-[15px] font-semibold">Recent downloads</span>
        <button className="ib !h-7 !w-7" title="Close" onClick={close}>
          <L.X size={15} />
        </button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto p-1.5">
        {list.slice(0, 6).map((d) => (
          <div key={d.id} className="row group items-center">
            <span className={d.state === "failed" ? "text-red-400" : "text-fg/65"}>{d.state === "running" ? <L.LoaderCircle size={18} className="animate-spin" style={{ color: "var(--accent)" }} /> : <FileIcon name={d.name} />}</span>
            <button className="min-w-0 flex-1 text-left disabled:opacity-60" disabled={d.state !== "done"} onClick={() => invoke("download_open", { path: d.path, reveal: false })}>
              <span className="block truncate text-[13px]">{d.name}</span>
              <span className="block text-[11.5px] text-fg/45">{d.state === "running" ? "Downloading…" : d.state === "failed" ? "Failed" : timeAgo(d.at)}</span>
            </button>
            {d.state === "done" && (
              <button className="ib !h-7 !w-7 opacity-0 group-hover:opacity-100" title="Show in folder" onClick={() => invoke("download_open", { path: d.path, reveal: true })}>
                <L.FolderOpen size={15} strokeWidth={1.75} />
              </button>
            )}
          </div>
        ))}
      </div>
      <button
        className="row m-1.5 mt-0 border-t pt-2.5 text-[13px]"
        style={{ borderColor: "var(--line)" }}
        onClick={() => {
          invoke("tab_new", { url: "eywa://downloads" });
          close();
        }}
      >
        <span className="flex-1 text-left">All downloads</span>
        <L.ExternalLink size={14} className="text-fg/45" />
      </button>
    </div>
  );
}

/** the update box: eywa's own (the windows installer runs hidden in the background, eywa comes back by itself) */
function UpdatePanel({ version, notes }: { version: string; notes?: string }) {
  const [busy, setBusy] = useState(false);
  const [pct, setPct] = useState<number | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => on<number>("update-progress", setPct), []);
  const lines = (notes ?? "")
    .split("\n")
    .map((l) => l.replace(/^[-*•]\s*/, "").trim())
    .filter((l) => l && !/^eywa \d/i.test(l))
    .slice(0, 4);
  return (
    <div className="update-box relative flex h-full flex-col overflow-hidden p-5">
      <span className="update-glow" />
      <div className="relative flex items-center gap-3">
        <span className="relative grid h-11 w-11 place-items-center">
          <span className="welcome-halo absolute h-14 w-14 rounded-full" />
          <CometMark size={30} className={busy ? "update-fly relative" : "welcome-float relative"} />
        </span>
        <div className="min-w-0">
          <p className="text-[15px] font-semibold">Eywa {version} is ready</p>
          <p className="text-[12.5px] text-fg/55">Restart and your tabs come right back.</p>
        </div>
      </div>
      {lines.length > 0 && (
        <ul className="relative mt-4 space-y-1.5 text-[12.5px] text-fg/70">
          {lines.map((l, i) => (
            <li key={i} className="flex gap-2">
              <L.Sparkle size={13} className="mt-[3px] shrink-0" style={{ color: "var(--accent)" }} />
              <span className="line-clamp-2">{l}</span>
            </li>
          ))}
        </ul>
      )}
      {busy && (
        <div className="relative mt-4 h-1.5 overflow-hidden rounded-full bg-fg/10">
          <div className="update-bar h-full rounded-full" style={{ width: `${pct ?? 100}%` }} />
        </div>
      )}
      {err && <p className="relative mt-3 text-[12px] text-red-400">{err}</p>}
      <div className="relative mt-auto flex justify-end gap-2 pt-4">
        <button className="btn" onClick={close} disabled={busy}>
          Later
        </button>
        <button
          className="pill !py-1 !pl-1 !pr-4 !text-[13.5px]"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            setErr(null);
            try {
              await invoke("update_install");
            } catch (e) {
              setErr(String(e));
              setBusy(false);
            }
          }}
        >
          <span className="pill-c !h-8 !w-8">{busy ? <L.LoaderCircle size={15} className="animate-spin" /> : <L.RotateCw size={15} />}</span>
          {busy ? (pct != null && pct < 100 ? `Downloading ${pct}%` : "Restarting…") : "Restart now"}
        </button>
      </div>
    </div>
  );
}

function GlanceBar({ url }: { url: string }) {
  return (
    <div className="flex h-full items-center gap-2 px-3">
      <span className="min-w-0 flex-1 truncate text-[12.5px] text-fg/70">{url.replace(/^https?:\/\//, "")}</span>
      <button className="btn !h-7 !px-3 !text-[12px]" onClick={() => invoke("glance_close", { asTab: true })}>
        Open as tab
      </button>
      <button className="ib !h-7 !w-7" title="Close" onClick={() => invoke("glance_close", { asTab: false })}>
        <X size={14} />
      </button>
    </div>
  );
}

const PANEL_SUGGESTIONS: [string, string][] = [
  ["Discord", "https://discord.com/app"],
  ["Spotify", "https://open.spotify.com"],
  ["YouTube Music", "https://music.youtube.com"],
  ["WhatsApp", "https://web.whatsapp.com"],
  ["Twitch", "https://www.twitch.tv"],
  ["eywa.lol", "https://eywa.lol"],
];

/** add a site to the web panel rail */
/** the tor logo (the official one, so people know what it is) */
export function TorMark({ size = 16 }: { size?: number }) {
  return <img src="/tor.png" width={size} height={size} alt="" draggable={false} className="shrink-0 select-none" style={{ width: size, height: size }} />;
}

/** the box behind the lock: is the connection safe, this site's cookies, what it may use, shields */
const PERM_ICON: Record<string, typeof L.Camera> = {
  camera: L.Camera,
  microphone: L.Mic,
  mic: L.Mic,
  location: L.MapPin,
  geolocation: L.MapPin,
  notifications: L.Bell,
  clipboard: L.Clipboard,
  "clipboard-read": L.Clipboard,
  midi: L.Music,
  sensors: L.Activity,
  downloads: L.Download,
  "automatic-downloads": L.Download,
};
const PERM_NAME: Record<string, string> = { "automatic-downloads": "Automatic downloads", "clipboard-read": "Clipboard", geolocation: "Location", mic: "Microphone" };

/** the box behind the lock, chrome / comet style: connection, what the site may do, cookies, shields. pages slide */
function SiteInfo({ url, id }: { url: string; id: number | null }) {
  const [settings, setSettings] = useSettings();
  const [page, setPage] = useState<"main" | "conn" | "cookies">("main");
  const [cleared, setCleared] = useState<"no" | "busy" | "done" | string>("no");
  const [sh, setSh] = useState<{ site: string | null; siteOn: boolean } | null>(null);
  useEffect(() => {
    invoke<{ site: string | null; siteOn: boolean }>("shields_info", { url }).then(setSh).catch(() => {});
    return on<unknown>("settings", () => invoke<{ site: string | null; siteOn: boolean }>("shields_info", { url }).then(setSh).catch(() => {}));
  }, [url]);
  let u: URL | null = null;
  try {
    u = new URL(url);
  } catch {
    /* not a url */
  }
  if (!u) return null;
  const uu = u;
  const host = u.hostname.replace(/^www\./, "");
  const secure = u.protocol === "https:";
  const perms = Object.entries(settings?.permissions ?? {}).filter(([k]) => k.split("|")[0] === host || k.split("|")[0] === uu.hostname);
  const shieldsOff = sh ? !sh.siteOn : false;
  const setPerm = (k: string, v: boolean | null) => {
    const next = { ...(settings?.permissions ?? {}) };
    if (v === null) delete next[k];
    else next[k] = v;
    setSettings({ permissions: next });
  };
  const head = (title: string, back?: boolean) => (
    <div className="flex items-center gap-2 px-2.5 pb-2 pt-1.5">
      {back ? (
        <button className="ib !h-7 !w-7" title="Back" onClick={() => setPage("main")}>
          <L.ArrowLeft size={16} />
        </button>
      ) : (
        <Favicon url={url} size={18} />
      )}
      <p className="min-w-0 flex-1 truncate text-[15px] font-semibold">{title}</p>
      <button className="ib !h-7 !w-7" title="Close" onClick={() => close()}>
        <L.X size={15} />
      </button>
    </div>
  );
  const sep = <div className="mx-2 my-1.5 h-px bg-fg/[0.08]" />;

  if (page === "conn")
    return (
      <div key="conn" className="slide-in flex h-full flex-col p-2">
        {head(secure ? "Connection is secure" : "Connection isn't secure", true)}
        <div className="flex gap-3 px-3 py-2">
          <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-full ${secure ? "bg-emerald-400/15 text-emerald-300" : "bg-amber-400/15 text-amber-300"}`}>{secure ? <L.LockKeyhole size={17} /> : <L.TriangleAlert size={17} />}</span>
          <p className="text-[13px] leading-relaxed text-fg/70">
            {secure ? "What you send to this site (passwords, card numbers, messages) is encrypted on the way, so nobody in between can read it." : "This site doesn't encrypt the connection. Don't type in passwords or card details here: others on the network could read them."}
          </p>
        </div>
        <div className="mx-3 mt-1 rounded-xl bg-fg/[0.04] px-3 py-2.5 text-[12px] text-fg/55 ring-1 ring-fg/[0.06]">
          <p>
            <span className="text-fg/40">Address</span> <span className="break-all text-fg/75">{uu.origin}</span>
          </p>
          <p className="mt-1">
            <span className="text-fg/40">Protocol</span> <span className="text-fg/75">{secure ? "HTTPS (TLS)" : uu.protocol.replace(":", "").toUpperCase()}</span>
          </p>
        </div>
      </div>
    );

  if (page === "cookies")
    return (
      <div key="cookies" className="slide-in flex h-full flex-col p-2">
        {head("Cookies and site data", true)}
        <p className="px-3 pb-2 text-[12.5px] leading-relaxed text-fg/60">Sites use cookies to keep you signed in and remember settings. Clearing them signs you out of {host}.</p>
        <div className="row !cursor-default">
          <L.Cookie size={16} className="text-fg/70" />
          <span className="flex-1 text-[13px]">Third-party cookies</span>
          <span className="text-[12px] text-fg/50">{settings?.third_party_cookies === "block" ? "Blocked" : settings?.third_party_cookies === "allow" ? "Allowed" : "Blocked in private tabs"}</span>
        </div>
        <div className="px-3 pt-2">
          <button
            className="btn w-full justify-center"
            disabled={cleared === "busy"}
            onClick={async () => {
              setCleared("busy");
              try {
                await invoke("site_clear", { id, origin: uu.origin });
                setCleared("done");
              } catch (e) {
                setCleared(String(e));
              }
            }}
          >
            {cleared === "done" ? <L.Check size={15} style={{ color: "var(--accent)" }} /> : <L.Trash2 size={14} />}
            {cleared === "done" ? "Cleared" : cleared === "busy" ? "Clearing…" : `Clear data of ${host}`}
          </button>
          {typeof cleared === "string" && !["no", "busy", "done"].includes(cleared) && <p className="pt-2 text-[11.5px] text-red-300">{cleared}</p>}
        </div>
      </div>
    );

  return (
    <div key="main" className="flex h-full flex-col p-2">
      {head(host)}
      <button className="row w-full text-left" onClick={() => setPage("conn")}>
        {secure ? <L.Lock size={16} className="text-fg/70" /> : <L.TriangleAlert size={16} className="text-amber-300" />}
        <span className="flex-1 text-[13px]">{secure ? "Connection is secure" : "Connection isn't secure"}</span>
        <L.ChevronRight size={15} className="text-fg/40" />
      </button>
      {sep}
      <button className="row w-full text-left" disabled={!sh?.site} onClick={() => sh?.site && invoke("shields_site", { site: sh.site, on: shieldsOff })}>
        <IShield size={16} />
        <span className="flex-1 text-[13px]">Shields for this site</span>
        <Switch on={!shieldsOff} label="Shields" onChange={() => {}} />
      </button>
      {perms.map(([k, allow]) => {
        const kind = k.split("|")[1] ?? "";
        const Icon = PERM_ICON[kind] ?? L.KeyRound;
        return (
          <button key={k} className="row w-full text-left" onClick={() => setPerm(k, !allow)}>
            <Icon size={16} className="text-fg/70" />
            <span className="flex-1 text-[13px] capitalize">{PERM_NAME[kind] ?? kind}</span>
            <Switch on={!!allow} label={kind} onChange={() => {}} />
          </button>
        );
      })}
      {perms.length > 0 && (
        <div className="px-3 pb-1 pt-1.5">
          <button className="pill-outline" onClick={() => perms.forEach(([k]) => setPerm(k, null))}>
            Reset permissions
          </button>
        </div>
      )}
      {sep}
      <button className="row w-full text-left" onClick={() => setPage("cookies")}>
        <L.Cookie size={16} className="text-fg/70" />
        <span className="flex-1 text-[13px]">Cookies and site data</span>
        <L.ChevronRight size={15} className="text-fg/40" />
      </button>
      <button
        className="row w-full text-left"
        onClick={() => {
          invoke("tab_new", { url: "eywa://settings/privacy" });
          close();
        }}
      >
        <L.Settings size={16} className="text-fg/70" />
        <span className="flex-1 text-[13px]">Site settings</span>
        <L.SquareArrowOutUpRight size={14} className="text-fg/40" />
      </button>
    </div>
  );
}

/** the star's box: saved, change the name, or take it away again */
function EditBookmark({ url, title }: { url: string; title: string }) {
  const marks = useBookmarks();
  const b = marks.find((x) => x.url === url);
  const [name, setName] = useState(title);
  const [touched, setTouched] = useState(false);
  useEffect(() => {
    if (b && !touched) setName(b.title || title);
  }, [b?.id]);
  const save = async () => {
    if (b && name.trim() && name !== b.title) await invoke("bookmark_edit", { id: b.id, title: name.trim(), url: b.url });
    close();
  };
  return (
    <div className="flex h-full flex-col p-4">
      <div className="flex items-center gap-2">
        <L.Star size={16} fill="currentColor" style={{ color: "var(--accent)" }} />
        <p className="flex-1 text-[14.5px] font-semibold">{b ? "Bookmark saved" : "Saving…"}</p>
        <button className="ib !h-7 !w-7" title="Close" onClick={() => close()}>
          <L.X size={15} />
        </button>
      </div>
      <div className="mt-3 flex items-center gap-3">
        <span className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl" style={{ background: "rgb(var(--fg) / 0.06)" }}>
          <Favicon url={url} size={26} />
        </span>
        <div className="min-w-0 flex-1">
          <input
            autoFocus
            value={name}
            onChange={(e) => (setName(e.target.value), setTouched(true))}
            onKeyDown={(e) => e.key === "Enter" && save()}
            className="field h-9 w-full text-[13.5px]"
            placeholder="Name"
          />
          <p className="mt-1 truncate px-1 text-[11.5px] text-fg/45">{url.replace(/^https?:\/\/(www\.)?/, "")}</p>
        </div>
      </div>
      <div className="mt-auto flex items-center justify-end gap-2">
        <button
          className="btn"
          disabled={!b}
          onClick={async () => {
            if (b) await invoke("bookmark_delete", { id: b.id });
            close();
          }}
        >
          Remove
        </button>
        <button className="btn primary" onClick={save}>
          Done
        </button>
      </div>
    </div>
  );
}

type ExtAsk = { token: number; name?: string; version?: string; icon?: string | null; perms?: string[]; dev?: boolean };

/** "Add “…” to Eywa?": the extension's icon pops in, what it may do, add or cancel */
function ExtConfirm({ info }: { info: ExtAsk }) {
  const answered = useRef(false);
  const answer = (ok: boolean) => {
    if (answered.current) return;
    answered.current = true;
    invoke("ext_confirm", { token: info.token, ok }).catch(() => {});
    close();
  };
  // closed some other way (click elsewhere, esc): that's a no
  useEffect(() => () => {
    if (!answered.current) invoke("ext_confirm", { token: info.token, ok: false }).catch(() => {});
  }, []);
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && answer(false);
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, []);
  const perms = info.perms ?? [];
  return (
    <div className="ext-ask flex h-full flex-col p-5">
      <div className="flex items-start gap-3.5">
        <span className="ext-ask-ic grid h-12 w-12 shrink-0 place-items-center rounded-2xl">{info.icon ? <img src={info.icon} className="h-8 w-8 object-contain" alt="" /> : <PuzzlePiece size={24} className="text-fg/50" />}</span>
        <div className="min-w-0 flex-1 pt-0.5">
          <p className="text-[15.5px] font-semibold leading-snug">
            Add “{info.name || "this extension"}” to Eywa?
          </p>
          <p className="mt-0.5 text-[12px] text-fg/45">
            {info.dev ? "Loaded from your computer" : "From the extension store"}
            {info.version ? ` · version ${info.version}` : ""}
          </p>
        </div>
      </div>
      <div className="mt-4 min-h-0 flex-1">
        {perms.length > 0 ? (
          <>
            <p className="text-[12.5px] font-semibold text-fg/75">It can:</p>
            <ul className="mt-1.5 space-y-1">
              {perms.slice(0, 6).map((x, i) => (
                <li key={x} className="ext-ask-perm flex items-start gap-2 text-[12.5px] leading-snug text-fg/70" style={{ animationDelay: `${120 + i * 50}ms` }}>
                  <span className="mt-[5px] h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: "var(--accent)" }} />
                  {x}
                </li>
              ))}
            </ul>
          </>
        ) : (
          <p className="text-[12.5px] text-fg/60">It doesn't ask to read anything of yours.</p>
        )}
      </div>
      <div className="mt-3 flex justify-end gap-2">
        <button className="btn" onClick={() => answer(false)}>
          Cancel
        </button>
        <button autoFocus className="btn primary" onClick={() => answer(true)}>
          <L.Plus size={14} /> Add extension
        </button>
      </div>
    </div>
  );
}

function Toast({ text }: { text: string }) {
  useEffect(() => {
    const t = setTimeout(() => close(), 1500);
    return () => clearTimeout(t);
  }, [text]);
  return (
    <div className="flex h-full items-center justify-center gap-2 text-[12.5px] font-medium">
      <L.Check size={14} style={{ color: "var(--accent)" }} />
      {text}
    </div>
  );
}

/** hovering a tab: its title, the site, and how much memory it uses (like brave / chrome) */
function TabCard({ tab }: { tab: Tab }) {
  const [st] = useSettings();
  const showMem = st?.hover_memory ?? true;
  const [mem, setMem] = useState<number | null | undefined>(undefined);
  useEffect(() => {
    setMem(undefined);
    if (!inTauri) return setMem(91.6 * 1024 * 1024);
    invoke<number | null>("tab_memory", { id: tab.id })
      .then(setMem)
      .catch(() => setMem(null));
  }, [tab.id]);
  const internal = tab.url.startsWith("eywa://");
  const host = internal ? "Eywa" : (() => {
    try {
      return new URL(tab.url).host.replace(/^www\./, "");
    } catch {
      return tab.url;
    }
  })();
  const mb = (b: number) => (b >= 1024 * 1024 * 1024 ? `${(b / 1024 / 1024 / 1024).toFixed(2)} GB` : `${(b / 1024 / 1024).toFixed(1)} MB`);
  return (
    <div className="tabcard flex h-full flex-col">
      <div className="min-h-0 flex-1 px-4 pt-3.5">
        <p className="line-clamp-2 text-[13px] font-semibold leading-snug">{tabTitle(tab)}</p>
        <p className="mt-1 flex items-center gap-1.5 truncate text-[12px] text-fg/55">
          {tab.tor ? <TorMark size={12} /> : tab.private ? <L.VenetianMask size={12} /> : null}
          {host}
        </p>
      </div>
      {showMem && <div className="mx-4 h-px bg-fg/[0.08]" />}
      {showMem && <p className="flex h-[38px] shrink-0 items-center gap-2 px-4 text-[12px] text-fg/70">
        <L.Gauge size={14} className="text-fg/50" />
        {tab.asleep ? "Sleeping, memory freed" : mem === undefined ? <span className="tabcard-shimmer h-3 w-24 rounded-full" /> : mem === null ? "Memory usage unknown" : <>Memory usage: <b className="font-semibold">{mb(mem)}</b></>}
      </p>}
    </div>
  );
}

function Note({ text }: { text: string }) {
  return (
    <div className="flex h-full flex-col justify-between p-4">
      <p className="flex gap-2.5 text-[13px] leading-relaxed">
        <L.Info size={17} className="mt-0.5 shrink-0" style={{ color: "var(--accent)" }} />
        <span className="line-clamp-3">{text}</span>
      </p>
      <div className="flex justify-end">
        <button className="btn primary !h-8" onClick={() => close()}>
          OK
        </button>
      </div>
    </div>
  );
}

/** the bookmarks that didn't fit on the bar */
function MoreBookmarks({ items }: { items: { url: string; title: string }[] }) {
  return (
    <div className="flex h-full flex-col p-1.5">
      <div className="min-h-0 flex-1 overflow-y-auto">
        {items.map((b) => (
          <button
            key={b.url}
            className="row w-full text-left text-[13px]"
            title={b.url}
            onClick={(e) => {
              if (e.ctrlKey) invoke("tab_new", { url: b.url, background: true });
              else invoke("go", { input: b.url });
              close();
            }}
            onAuxClick={(e) => e.button === 1 && invoke("tab_new", { url: b.url, background: true })}
          >
            <Favicon url={b.url} size={15} />
            <span className="min-w-0 flex-1 truncate">{b.title || b.url}</span>
          </button>
        ))}
      </div>
      <div className="mx-2 my-1 h-px bg-fg/[0.08]" />
      <button
        className="row w-full text-left text-[13px] text-fg/70"
        onClick={() => {
          invoke("tab_new", { url: "eywa://bookmarks" });
          close();
        }}
      >
        <L.Bookmark size={15} strokeWidth={1.75} /> All bookmarks
      </button>
    </div>
  );
}

/** right-click on a sidebar panel */
function PanelMenu({ url }: { url: string }) {
  const [settings, setSettings] = useSettings();
  let host = url;
  try {
    host = new URL(url).hostname.replace(/^www\./, "");
  } catch {
    /* keep it */
  }
  return (
    <div className="p-1.5">
      <button
        className="row w-full text-left text-[13px]"
        onClick={() => {
          invoke("tab_new", { url });
          close();
        }}
      >
        <L.SquareArrowOutUpRight size={15} strokeWidth={1.75} className="text-fg/55" /> Open in a new tab
      </button>
      <button
        className="row w-full text-left text-[13px] text-red-300"
        onClick={() => {
          setSettings({ panels: (settings?.panels ?? []).filter((x) => x !== url) });
          close();
        }}
      >
        <L.Trash2 size={15} strokeWidth={1.75} /> Remove {host} from the sidebar
      </button>
    </div>
  );
}

function AddPanel({ current }: { current: string | null }) {
  const [settings, set] = useSettings();
  const [url, setUrl] = useState("");
  if (!settings) return null;
  const have = new Set(settings.panels);
  const add = (u: string) => {
    let v = u.trim();
    if (!v) return;
    if (!/^https?:\/\//.test(v)) v = `https://${v}`;
    if (!have.has(v)) set({ panels: [...settings.panels, v].slice(0, 12) });
    close();
  };
  return (
    <div className="flex h-full flex-col p-1.5">
      <p className="px-2.5 pb-1 pt-2 text-[12px] font-semibold text-fg/50">Add a web panel</p>
      {current && !have.has(current) && (
        <button className="row text-left text-[13px]" onClick={() => add(current)}>
          <Plus size={15} className="text-fg/55" /> This page
        </button>
      )}
      {PANEL_SUGGESTIONS.filter(([, u]) => !have.has(u)).map(([n, u]) => (
        <button key={u} className="row text-left text-[13px]" onClick={() => add(u)}>
          <Favicon url={u} size={16} /> {n}
        </button>
      ))}
      <form
        className="mt-auto flex gap-1.5 p-1.5"
        onSubmit={(e) => {
          e.preventDefault();
          add(url);
        }}
      >
        <input className="field !h-8 min-w-0 flex-1" placeholder="any site, e.g. x.com" value={url} onChange={(e) => setUrl(e.target.value)} />
        <button className="btn primary !h-8">Add</button>
      </form>
    </div>
  );
}

/** share a page: a qr code for your phone, copy the link, or as markdown */
function SharePanel({ url, title }: { url: string; title: string }) {
  const [qr, setQr] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  useEffect(() => {
    import("qrcode").then((Q) => Q.toDataURL(url, { margin: 1, width: 360, color: { dark: "#0b0d13", light: "#ffffff" } }).then(setQr)).catch(() => {});
  }, [url]);
  const copy = (what: string, text: string) => {
    navigator.clipboard.writeText(text).then(() => setCopied(what)).catch(() => {});
  };
  let host = url;
  try {
    host = new URL(url).hostname.replace(/^www\./, "");
  } catch {
    /* keep it */
  }
  return (
    <div className="flex h-full flex-col p-4">
      <div className="flex items-center">
        <span className="flex-1 truncate text-[15px] font-semibold">Share {host}</span>
        <button className="ib !h-7 !w-7" title="Close" onClick={close}>
          <L.X size={15} />
        </button>
      </div>
      <div className="mt-3 grid place-items-center rounded-xl bg-white p-3">{qr ? <img src={qr} alt="QR code" className="h-[180px] w-[180px]" /> : <div className="h-[180px] w-[180px]" />}</div>
      <p className="mt-2 text-center text-[11.5px] text-fg/50">Scan it with your phone camera</p>
      <div className="mt-3 space-y-1">
        <button className="row w-full text-left" onClick={() => copy("link", url)}>
          <L.Link size={16} strokeWidth={1.75} className="text-fg/65" />
          <span className="flex-1 text-[13px]">{copied === "link" ? "Copied" : "Copy link"}</span>
        </button>
        <button className="row w-full text-left" title="Without tracking bits like utm_source or si=" onClick={() => invoke<string>("clean_link", { url }).then((u) => copy("clean", u))}>
          <L.Sparkles size={16} strokeWidth={1.75} className="text-fg/65" />
          <span className="flex-1 text-[13px]">{copied === "clean" ? "Copied" : "Copy clean link"}</span>
        </button>
        <button className="row w-full text-left" onClick={() => copy("md", `[${title || host}](${url})`)}>
          <L.FileText size={16} strokeWidth={1.75} className="text-fg/65" />
          <span className="flex-1 text-[13px]">{copied === "md" ? "Copied" : "Copy as Markdown link"}</span>
        </button>
      </div>
    </div>
  );
}
