// the browser frame. two layouts: tabs in a row on top (default) or tabs on the left.
// the page itself is a native view rust lays over the box we measure here (#content)
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  ArrowClockwise,
  ArrowLeft,
  ArrowRight,
  ArrowCircleUp,
  CaretDown,
  CaretUp,
  Copy as Restore,
  DotsThreeVertical,
  DownloadSimple,
  House,
  MagnifyingGlass,
  Minus,
  PuzzlePiece,
  ShieldCheck,
  ShieldSlash,
  SidebarSimple,
  Square,
  Star,
  X,
} from "@phosphor-icons/react";
import { inTauri, invoke, on, tabTitle, type Download, type Tab } from "@/lib/api";
import { useBookmarks, useSettings, useTabs } from "@/lib/hooks";
import { closePanel, openPanel } from "@/lib/panel";
import { CometMark, Favicon } from "@/lib/ui";
import { Omnibox } from "./Omnibox";
import { TabList } from "./TabList";
import { TabStrip } from "./TabStrip";
import { Overlay } from "@/overlay/Overlay";

export function Shell() {
  const { tabs, active, fullscreen } = useTabs();
  const [settings, setSettings] = useSettings();
  const bookmarks = useBookmarks();
  const tab = tabs.find((t) => t.id === active) ?? null;
  const side = settings?.tabs === "side";
  const collapsed = settings?.sidebar_collapsed ?? false;
  const content = useRef<HTMLDivElement>(null);
  const [maxed, setMaxed] = useState(false);
  const [panel, setPanel] = useState<string | null>(null);
  const [finding, setFinding] = useState(false);
  const [update, setUpdate] = useState<{ version: string } | null>(null);
  const [downloads, setDownloads] = useState<Download[]>([]);
  const omniRef = useRef<{ focus: () => void }>(null);

  // tell rust where the page goes whenever the box moves or resizes
  useLayoutEffect(() => {
    const el = content.current;
    if (!el) return;
    let raf = 0;
    const send = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const r = el.getBoundingClientRect();
        invoke("layout", { x: r.left, y: r.top, w: r.width, h: r.height }).catch(() => {});
      });
    };
    const ro = new ResizeObserver(send);
    ro.observe(el);
    window.addEventListener("resize", send);
    send();
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", send);
    };
  }, [side, collapsed, settings?.show_bookmarks_bar, finding, fullscreen]);

  useEffect(() => on<boolean>("maximized", setMaxed), []);
  useEffect(() => on("overlay-closed", () => setPanel(null)), []);
  useEffect(() => {
    invoke<{ version: string } | null>("update_check").then((u) => u && setUpdate(u)).catch(() => {});
    return on<{ version: string }>("update", setUpdate);
  }, []);
  useEffect(() => {
    invoke<Download[]>("downloads").then(setDownloads).catch(() => {});
    return on<Download[]>("downloads", setDownloads);
  }, []);

  const run = useCallback(
    (name: string) => {
      const id = active ?? undefined;
      switch (name) {
        case "new-tab":
          return invoke("tab_new", {});
        case "new-private":
          return invoke("tab_new", { private: true });
        case "reopen-tab":
          return invoke("tab_reopen");
        case "close-tab":
          return invoke("tab_close", { id });
        case "focus-address":
          return omniRef.current?.focus();
        case "reload":
        case "hard-reload":
          return invoke("nav", { id, action: "reload" });
        case "back":
          return invoke("nav", { id, action: "back" });
        case "forward":
          return invoke("nav", { id, action: "forward" });
        case "bookmark":
          return tab && tab.url.startsWith("http") && invoke("bookmark_toggle", { url: tab.url, title: tab.title });
        case "history":
          return invoke("tab_new", { url: "eywa://history" });
        case "downloads":
          return invoke("tab_new", { url: "eywa://downloads" });
        case "find":
          return setFinding(true);
        case "print":
          return invoke("nav", { id, action: "print" });
        case "next-tab":
          return invoke("tab_cycle", { step: 1 });
        case "prev-tab":
          return invoke("tab_cycle", { step: -1 });
        case "tab-last":
          return invoke("tab_cycle", { index: -1 });
        case "zoom-in":
          return invoke("zoom", { id, step: 1 });
        case "zoom-out":
          return invoke("zoom", { id, step: -1 });
        case "zoom-reset":
          return invoke("zoom", { id, step: 0 });
        case "fullscreen":
          return invoke("window_action", { action: "fullscreen" });
        case "devtools":
          return invoke("nav", { id, action: "devtools" });
        case "toggle-sidebar":
          return side && setSettings({ sidebar_collapsed: !collapsed });
        case "tab-search":
          return openPanel({ kind: "tabsearch" }, document.getElementById("tab-search-btn") ?? new DOMRect(window.innerWidth / 2 + 180, 40, 0, 0), 360, 380);
        default:
          if (name.startsWith("tab-")) return invoke("tab_cycle", { index: Number(name.slice(4)) - 1 });
      }
    },
    [active, tab, collapsed, side, setSettings],
  );

  // shortcuts: from a page (rust catches them there) and from the frame itself
  useEffect(() => on<string>("shortcut", (n) => void run(n)), [run]);
  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      const c = e.ctrlKey || e.metaKey;
      let n: string | null = null;
      if (c && e.shiftKey && k === "n") n = "new-private";
      else if (c && e.shiftKey && k === "a") n = "tab-search";
      else if (c && !e.shiftKey && k === "t") n = "new-tab";
      else if (c && e.shiftKey && k === "t") n = "reopen-tab";
      else if (c && (k === "w" || k === "f4")) n = "close-tab";
      else if ((c && k === "l") || (e.altKey && k === "d")) n = "focus-address";
      else if ((c && k === "r") || k === "f5") n = "reload";
      else if (c && k === "d") n = "bookmark";
      else if (c && k === "h") n = "history";
      else if (c && k === "j") n = "downloads";
      else if (c && k === "f") n = "find";
      else if (c && k === "tab") n = e.shiftKey ? "prev-tab" : "next-tab";
      else if (c && k >= "1" && k <= "8") n = `tab-${k}`;
      else if (c && k === "9") n = "tab-last";
      else if (c && (k === "+" || k === "=")) n = "zoom-in";
      else if (c && k === "-") n = "zoom-out";
      else if (c && k === "0") n = "zoom-reset";
      else if (e.altKey && k === "arrowleft") n = "back";
      else if (e.altKey && k === "arrowright") n = "forward";
      else if (k === "f11") n = "fullscreen";
      else if (c && k === "b") n = "toggle-sidebar";
      if (n) {
        e.preventDefault();
        run(n);
      }
    };
    window.addEventListener("keydown", f);
    return () => window.removeEventListener("keydown", f);
  }, [run]);

  const drag = (e: React.MouseEvent) => {
    if (e.button !== 0 || (e.target as HTMLElement).closest("button,input,a,[data-nodrag]")) return;
    if (e.detail === 2) invoke("window_action", { action: "maximize" }).then((m) => setMaxed(!!m));
    else invoke("window_action", { action: "drag" });
  };

  const toggle = (name: string, w: number, h: number, extra: Record<string, unknown> = {}) => (e: React.MouseEvent) => {
    if (panel === name) {
      closePanel();
      setPanel(null);
      return;
    }
    setPanel(name);
    openPanel({ kind: name, tab, ...extra }, e.currentTarget, w, h);
  };

  const starred = !!tab && bookmarks.some((b) => b.url === tab.url);
  const showBar = (settings?.show_bookmarks_bar ?? true) && bookmarks.length > 0;
  const running = downloads.filter((d) => d.state === "running").length;

  const windowButtons = (
    <div className="flex shrink-0 items-start self-stretch" data-nodrag>
      <button className="grid h-full w-[46px] place-items-center text-fg/80 hover:bg-fg/10" title="Minimize" onClick={() => invoke("window_action", { action: "minimize" })}>
        <Minus size={14} />
      </button>
      <button className="grid h-full w-[46px] place-items-center text-fg/80 hover:bg-fg/10" title={maxed ? "Restore" : "Maximize"} onClick={() => invoke("window_action", { action: "maximize" }).then((m) => setMaxed(!!m))}>
        {maxed ? <Restore size={13} /> : <Square size={12} />}
      </button>
      <button className="grid h-full w-[46px] place-items-center text-fg/80 hover:bg-[#c42b1c] hover:text-white" title="Close" onClick={() => invoke("window_action", { action: "close" })}>
        <X size={14} />
      </button>
    </div>
  );

  const toolbar = (
    <div className="flex h-[42px] shrink-0 items-center gap-0.5 pl-1.5" style={{ background: "var(--toolbar)" }} onMouseDown={side ? drag : undefined}>
      <button className="ib" title="Back (Alt+←)" disabled={!tab?.canBack} onClick={() => run("back")}>
        <ArrowLeft size={17} />
      </button>
      <button className="ib" title="Forward (Alt+→)" disabled={!tab?.canForward} onClick={() => run("forward")}>
        <ArrowRight size={17} />
      </button>
      <button className="ib" title={tab?.loading ? "Stop" : "Reload (Ctrl+R)"} onClick={() => invoke("nav", { id: active, action: tab?.loading ? "stop" : "reload" })}>
        {tab?.loading ? <X size={17} /> : <ArrowClockwise size={17} />}
      </button>
      {settings?.show_home && (
        <button className="ib" title="Home" onClick={() => invoke("go", { input: "eywa://newtab" })}>
          <House size={17} />
        </button>
      )}
      <div className="mx-1.5 min-w-0 flex-1" data-nodrag>
        <Omnibox
          ref={omniRef}
          tab={tab}
          right={
            <>
              {tab && tab.zoom !== 1 && (
                <button className="h-6 rounded-md px-1.5 text-[11.5px] text-fg/65 hover:bg-fg/10" title="Reset zoom (Ctrl+0)" onClick={() => run("zoom-reset")}>
                  {Math.round(tab.zoom * 100)}%
                </button>
              )}
              <button className="ib !h-7 !w-7" title={starred ? "Remove bookmark" : "Bookmark this page (Ctrl+D)"} disabled={!tab?.url.startsWith("http")} onClick={() => run("bookmark")}>
                <Star size={15} weight={starred ? "fill" : "regular"} style={starred ? { color: "var(--accent)" } : undefined} />
              </button>
            </>
          }
        />
      </div>
      <ShieldsButton tab={tab} on={settings?.shields ?? true} offSites={settings?.shields_off ?? []} onClick={toggle("shields", 320, 312)} />
      {downloads.length > 0 && (
        <button className="ib relative" title="Downloads" onClick={toggle("downloads", 340, 300)}>
          <DownloadSimple size={17} />
          {running > 0 && <span className="absolute bottom-1 right-1 h-2 w-2 rounded-full" style={{ background: "var(--accent)" }} />}
        </button>
      )}
      <button className="ib" title="Extensions" onClick={toggle("extensions", 300, 340)}>
        <PuzzlePiece size={17} />
      </button>
      {update && (
        <button className="ml-0.5 flex h-7 items-center gap-1.5 rounded-lg px-2.5 text-[12px] font-semibold" style={{ background: "var(--accent)", color: "var(--page)" }} title={`eywa ${update.version} is ready`} onClick={toggle("update", 300, 170, { update })}>
          <ArrowCircleUp size={15} weight="bold" /> Update
        </button>
      )}
      <button className="ib mr-1.5" title="Menu" onClick={toggle("menu", 270, 488)}>
        <DotsThreeVertical size={19} weight="bold" />
      </button>
      {side && windowButtons}
    </div>
  );

  const extras = (
    <>
      {showBar && (
        <div className="flex h-[30px] shrink-0 items-center gap-0.5 overflow-hidden border-b px-2" style={{ background: "var(--toolbar)", borderColor: "var(--line)" }} data-nodrag>
          {bookmarks.slice(0, 40).map((b) => (
            <button
              key={b.id}
              className="flex h-[24px] max-w-[170px] shrink-0 items-center gap-1.5 rounded-md px-2 text-[12px] text-fg/75 hover:bg-fg/10 hover:text-fg"
              title={b.url}
              onClick={(e) => (e.ctrlKey ? invoke("tab_new", { url: b.url, background: true }) : invoke("go", { input: b.url }))}
              onAuxClick={(e) => e.button === 1 && invoke("tab_new", { url: b.url, background: true })}
            >
              <Favicon url={b.url} size={14} />
              <span className="truncate">{b.title || b.url}</span>
            </button>
          ))}
        </div>
      )}
      {!showBar && <div className="h-px shrink-0" style={{ background: "var(--line)" }} />}
      {finding && <FindBar onClose={() => setFinding(false)} />}
    </>
  );

  const page = (
    <div ref={content} id="content" className="relative min-h-0 flex-1 overflow-hidden" style={{ background: "var(--page)" }}>
      {!inTauri && <DevPreview tab={tab} />}
    </div>
  );

  if (fullscreen) return <div ref={content} className="fixed inset-0 bg-black" />;

  if (side)
    return (
      <div className="flex h-full" style={{ background: "var(--strip)" }}>
        <aside className="flex shrink-0 flex-col pb-2 transition-[width] duration-200" style={{ width: collapsed ? 60 : 240 }}>
          <div className="flex h-[42px] shrink-0 items-center gap-2 px-4" onMouseDown={drag}>
            <CometMark size={18} />
            {!collapsed && <span className="text-[14px] font-semibold">eywa</span>}
            <div className="flex-1" />
            {!collapsed && (
              <button className="ib" title="Small sidebar (Ctrl+B)" onClick={() => setSettings({ sidebar_collapsed: true })}>
                <SidebarSimple size={16} />
              </button>
            )}
          </div>
          {collapsed && (
            <div className="mb-1 flex justify-center">
              <button className="ib" title="Wide sidebar (Ctrl+B)" onClick={() => setSettings({ sidebar_collapsed: false })}>
                <SidebarSimple size={16} weight="fill" />
              </button>
            </div>
          )}
          <TabList tabs={tabs} active={active} collapsed={collapsed} />
        </aside>
        <main className="flex min-w-0 flex-1 flex-col">
          {toolbar}
          {extras}
          {page}
        </main>
        {!inTauri && <Overlay />}
      </div>
    );

  return (
    <div className="flex h-full flex-col" style={{ background: "var(--strip)" }}>
      <div className="flex h-[40px] shrink-0 items-stretch" onMouseDown={drag}>
        <TabStrip tabs={tabs} active={active} onDrag={drag} />
        <button id="tab-search-btn" className="ib mx-1 mt-1.5 shrink-0" title="Search tabs (Ctrl+Shift+A)" data-nodrag onClick={() => run("tab-search")}>
          <CaretDown size={14} weight="bold" />
        </button>
        {windowButtons}
      </div>
      {toolbar}
      {extras}
      {page}
      {!inTauri && <Overlay />}
    </div>
  );
}

function ShieldsButton({ tab, on, offSites, onClick }: { tab: Tab | null; on: boolean; offSites: string[]; onClick: (e: React.MouseEvent) => void }) {
  const host = tab && tab.url.startsWith("http") ? new URL(tab.url).hostname.replace(/^www\./, "") : null;
  const up = on && !(host && offSites.includes(host));
  const n = tab?.blocked ?? 0;
  return (
    <button className="ib relative" title={up ? `Shields up · ${n} blocked on this page` : "Shields are down for this site"} onClick={onClick}>
      {up ? <ShieldCheck size={19} weight={host ? "fill" : "regular"} style={host ? { color: "var(--accent)" } : undefined} /> : <ShieldSlash size={19} className="text-fg/45" />}
      {up && host && n > 0 && (
        <span className="absolute -right-0.5 top-0.5 min-w-[16px] rounded-[5px] px-[3px] text-center text-[9.5px] font-bold leading-[14px]" style={{ background: "var(--accent)", color: "var(--page)" }}>
          {n > 99 ? "99+" : n}
        </span>
      )}
    </button>
  );
}

function FindBar({ onClose }: { onClose: () => void }) {
  const [q, setQ] = useState("");
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => ref.current?.focus(), []);
  const go = (back = false) => q && invoke("find", { text: q, backwards: back });
  const close = () => {
    invoke("find", { text: "", backwards: false });
    onClose();
  };
  return (
    <div className="flex h-9 shrink-0 items-center gap-1 border-b px-3" style={{ background: "var(--toolbar)", borderColor: "var(--line)" }} data-nodrag>
      <MagnifyingGlass size={14} className="text-fg/50" />
      <input
        ref={ref}
        value={q}
        onChange={(e) => {
          setQ(e.target.value);
          if (e.target.value) invoke("find", { text: e.target.value, backwards: false });
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") go(e.shiftKey);
          if (e.key === "Escape") close();
        }}
        placeholder="Find on page"
        className="h-full max-w-[360px] flex-1 bg-transparent px-2 text-[13px] text-fg outline-none placeholder:text-fg/40"
      />
      <button className="ib !h-7 !w-7" title="Previous (Shift+Enter)" onClick={() => go(true)}>
        <CaretUp size={13} />
      </button>
      <button className="ib !h-7 !w-7" title="Next (Enter)" onClick={() => go(false)}>
        <CaretDown size={13} />
      </button>
      <button className="ib !h-7 !w-7" title="Close (Esc)" onClick={close}>
        <X size={13} />
      </button>
    </div>
  );
}

/** in a normal browser (no tauri) the page area shows the tab, so the frame can be worked on without the app */
function DevPreview({ tab }: { tab: Tab | null }) {
  if (!tab) return null;
  if (tab.url.startsWith("eywa://")) return <iframe title="page" src={`#/${tab.url.slice(7)}${tab.private ? "?private" : ""}`} className="h-full w-full border-0" />;
  return (
    <div className="grid h-full place-items-center text-center text-fg/40">
      <div>
        <Favicon url={tab.url} size={28} />
        <p className="mt-3 text-sm">{tabTitle(tab)}</p>
        <p className="text-xs text-fg/25">{tab.url}</p>
      </div>
    </div>
  );
}
