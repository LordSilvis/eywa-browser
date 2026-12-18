// the popup layer: a small see-through view rust places exactly where a popup should be, above the page.
// the frame says what to draw ({kind: …}); clicks go back to the frame as "overlay-msg"
import { CrIcon } from "../lib/crIcons";
import { IPuzzle, IShield } from "@/lib/icons";
import { ASSISTANTS, AiIcon, FourhowMark } from "@/lib/assistants";
import { FileIcon } from "@/lib/fileicon";
import { PanelSpace, isNativeStyle, lookClass, useLooks } from "@/lib/space";
import { Avatar } from "@/pages/Account";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { L } from "@/lib/crL";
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
import { bytes, crLook, inElectron, inTauri, invoke, on, tabTitle, timeAgo, type Bookmark, type Download, type Extension, type Settings, type ShieldsInfo, type Tab, type TabGroup, type TabState } from "@/lib/api";
import { customOf } from "@/lib/custom";
import { uiZoom } from "@/lib/uiscale";
import { GROUP_COLORS, groupHex } from "@/shell/groups";
import { TabIcon } from "@/shell/TabStrip";
import { useBookmarkFolders, useBookmarks, useSettings } from "@/lib/hooks";
import { highlightUrl, LANGUAGES, pageMenu, translateUrl, type PageTarget } from "@/lib/pagemenu";
import { WS_ICONS, WsIcon } from "@/lib/workspace";
import { CometMark, Favicon, Switch } from "@/lib/ui";
import type { Item } from "@/shell/Omnibox";

type Panel = {
  kind: string;
  tab?: Tab | null;
  items?: Item[];
  sel?: number;
  q?: string;
  target?: PageTarget;
  dialog?: PageDialog;
  permission?: { id: number; kind: string; site: string; icon?: string | null; url?: string | null };
  external?: ExternalAsk;
  auth?: { id: number; site: string; icon?: string | null; url?: string | null };
  pwsave?: { id: number; tab: number; site: string; user: string; update: boolean; icon?: string | null; url?: string | null };
  pkfill?: { tab: number; site: string; items: { id: string; user: string; display: string }[]; icon?: string | null; url?: string | null };
  pwfill?: { tab: number; site: string; items: { id: number; user: string }[]; icon?: string | null; url?: string | null };
  group?: TabGroup;
  popupask?: { id: number; tab: number; site: string; target: string; icon?: string | null; url?: string | null };
  translate?: { tab: number; lang: string; url: string; host: string; icon?: string | null };
  adwall?: { tab: number; site: string; icon?: string | null; url?: string | null };
  sitenote?: { id: number; tab: number; site: string; title: string; body: string; icon?: string | null; url?: string | null };
  __rect?: { x: number; y: number; w: number; h: number };
} | null;

const close = () => invoke("overlay_close");
/** popups that draw their own card(s) on a see-through layer (the menu and its side submenus) */
const OWN_CARDS = new Set(["menu"]);
/** popups that measure themselves: the card is as tall as its content, so it never shows a gap while the layer catches up */
const FIT = new Set(["profiles", "sgmenu", "perf", "bmmenu", "stripmenu", "siteinfo", "update", "groupmenu", "groups", "tabmenu", "extconfirm", "pwfill", "pkfill", "translate", "popupask", "shields", "adwall"]);
/** a little "copied" pill near the spot, gone by itself */
export const toast = (text: string, x: number, y: number) => invoke("overlay_open", { panel: { kind: "toast", text }, x: Math.max(8, x - 70), y: Math.max(8, y - 44), w: 150 * uiZoom(), h: 38 * uiZoom() });

export function Overlay() {
  const [p, setP] = useState<Panel>(null);
  // the prompts' look (css: html[data-look] .ext-launch)
  const looks = useLooks();
  const promptLook = looks.prompt;
  useEffect(() => {
    document.documentElement.dataset.look = promptLook;
    // the ⋮ menu and the address bar's list take the panels' look (css: html[data-panellook])
    document.documentElement.dataset.panellook = looks.panel;
  }, [promptLook, looks.panel]);
  // like another browser: titles in its plain font too (css: html[data-native])
  const [ovSettings] = useSettings();
  const nativeLook = isNativeStyle(customOf(ovSettings).style);
  useEffect(() => {
    document.documentElement.toggleAttribute("data-native", nativeLook);
  }, [nativeLook]);
  useEffect(() => {
    if (inTauri) invoke<Panel>("overlay_panel").then(setP).catch(() => {});
    const a = on<Panel>("panel", setP);
    const b = on("overlay-closed", () => setP(null));
    return () => {
      a();
      b();
    };
  }, []);
  // the new popup is drawn: now the layer may show (it stays hidden until then, so no old popup flashes up).
  // two frames: the first lays it out, the second has it on screen
  const seq = (p as { __seq?: number } | null)?.__seq ?? 0;
  useLayoutEffect(() => {
    if (!inTauri || !seq) return;
    let a = 0;
    const done = () => invoke("overlay_ready", { seq }).catch(() => {});
    a = requestAnimationFrame(() => (a = requestAnimationFrame(done)));
    // a hidden webview may not run frames: the message channel still does
    const t = setTimeout(done, 30);
    return () => {
      cancelAnimationFrame(a);
      clearTimeout(t);
    };
  }, [seq]);
  // clicking anywhere else (the page, the frame) closes popups that took the focus
  useEffect(() => {
    // a page's question (alert / permission) has to be answered, it doesn't close on its own
    // "add this extension?" and "this site wants a pop-up" wait too: the store page or a download taking the focus
    // back closed them, and that counted as "no"
    if (!inTauri || !p || p.kind === "suggest" || p.kind === "dialog" || p.kind === "permission" || p.kind === "external" || p.kind === "auth" || p.kind === "sitenote" || p.kind === "winnote" || p.kind === "pwsave" || p.kind === "pwfill" || p.kind === "pkfill" || p.kind === "glancebar" || p.kind === "extconfirm" || p.kind === "popupask" || p.kind === "adwall") return;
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
        return <Suggest items={p.items ?? []} sel={p.sel ?? 0} q={p.q} style={(p as { style?: string }).style} />;
      case "shields":
        return <Shields tab={p.tab ?? null} />;
      case "menu":
        return <Menu tab={p.tab ?? null} />;
      case "extensions":
        return crLook() ? <CrExtensions /> : <Extensions />;
      case "tabmenu":
        return p.tab ? <TabMenu tab={p.tab} /> : null;
      case "groupmenu":
        return p.group ? <GroupMenu g={p.group} /> : null;
      case "groups":
        return <GroupsPanel />;
      case "stripmenu":
        return <StripMenu />;
      case "perf":
        return <PerfPanel />;
      case "sgmenu":
        return (p as { saved?: unknown }).saved ? <SavedGroupMenu g={(p as unknown as { saved: { key: string; name: string; color: string; urls: { url: string; title: string }[] } }).saved} /> : null;
      case "bmmenu":
        return (p as { bm?: { id: number; url: string; title: string } }).bm ? <BookmarkMenu b={(p as unknown as { bm: { id: number; url: string; title: string } }).bm} /> : null;
      case "tabsearch":
        return <TabSearch />;
      case "palette":
        return <Palette />;
      case "downloads":
        return crLook() ? <CrDownloads /> : <DownloadsPanel />;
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
      case "media":
        return <MediaHub />;
      case "tip":
        return <Tip text={String((p as { text?: string }).text ?? "")} />;
      case "tabcard":
        return p.tab ? <TabCard tab={p.tab} /> : null;
      case "note":
        return <Note text={String((p as { text?: string }).text ?? "")} />;
      case "bookmarks":
        return <MoreBookmarks items={(p as { items?: { url: string; title: string }[] }).items ?? []} folder={(p as { folder?: string }).folder} />;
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
      case "auth":
        return p.auth ? <Auth a={p.auth} /> : null;
      case "pwsave":
        return p.pwsave ? <PwSave a={p.pwsave} /> : null;
      case "pwfill":
        return p.pwfill ? <PwFill f={p.pwfill} /> : null;
      case "pkfill":
        return p.pkfill ? <PkFill f={p.pkfill} /> : null;
      case "sitenote":
        return p.sitenote ? <SiteNote n={p.sitenote} /> : null;
      case "winnote": {
        const tt = (p as unknown as { winnote?: ToastData }).winnote;
        return tt ? <WinToast t={tt} /> : null;
      }
      case "external":
        return p.external ? <External x={p.external} /> : null;
      case "popupask":
        return p.popupask ? <PopupAsk x={p.popupask} /> : null;
      case "adwall":
        return p.adwall ? <AdWall x={p.adwall} /> : null;
      case "translate":
        return p.translate ? <TranslateOffer x={p.translate} /> : null;
      case "eq":
        return <Equalizer />;
      case "profiles":
        return <ProfilesMenu />;
      case "workspaces":
        return <Workspaces />;
      case "zoom":
        return <ZoomBubble id={(p as { id?: number }).id ?? null} zoom0={(p as { zoom?: number }).zoom ?? 1} />;
      case "groupcard": {
        const gc = p as unknown as { group: { name: string; color: string }; tabs: { id: number; title: string; url: string }[] };
        return (
          <div className="cr-gcard">
            <p className="cr-gcard-h">
              <span className="grp-dot" style={{ ["--grp" as string]: groupHex(gc.group.color) }} /> {gc.group.name || "Unnamed group"}
            </p>
            {gc.tabs.map((t) => (
              <p key={t.id} className="cr-gcard-row">
                <Favicon url={t.url} size={16} /> <span className="truncate">{t.title}</span>
              </p>
            ))}
          </div>
        );
      }
      case "tabswitch": {
        const ts = p as unknown as { tabs: { id: number; title: string; url: string; thumb: string | null }[]; sel: number };
        return <TabSwitch tabs={ts.tabs ?? []} sel0={ts.sel ?? 1} />;
      }
      case "shotedit":
        return <ShotEdit img={(p as { img?: string }).img ?? ""} />;
      case "lens":
        return <Lens img={(p as { img?: string }).img ?? ""} />;
      case "share":
        return <SharePanel url={(p as { url?: string }).url ?? ""} title={(p as { title?: string }).title ?? ""} />;
      case "update":
        return <UpdatePanel {...((p as { update?: { version: string; notes?: string; ready?: boolean; error?: string } }).update ?? { version: "" })} />;
      default:
        return null;
    }
  })();

  // in tauri this view is exactly the popup's size. in the dev preview it's drawn at the spot instead
  const style = !inTauri && p.__rect ? { position: "fixed" as const, left: p.__rect.x, top: p.__rect.y, width: p.__rect.w, height: p.__rect.h, zIndex: 60 } : { position: "fixed" as const, inset: 0 };
  return (
    <div style={style}>
      {OWN_CARDS.has(p.kind) ? (
        <div key={`${p.kind}-${(p as { __seq?: number }).__seq ?? 0}`} className="h-full">
          {body}
        </div>
      ) : (
        <div key={`${p.kind}-${(p as { __seq?: number }).__seq ?? 0}`} data-kind={p.kind} className={`pop overflow-hidden ${p.kind === "suggest" ? "max-h-full" : FIT.has(p.kind) || (crLook() && ["extensions", "downloads", "share", "external"].includes(p.kind)) ? "pop-fit max-h-full" : "h-full"}`}>
          {body}
        </div>
      )}
    </div>
  );
}

/** the typed part in bold, like other browsers */
function Hl({ text, q }: { text: string; q?: string }) {
  const i = q ? text.toLowerCase().indexOf(q.toLowerCase()) : -1;
  if (!q || i < 0) return <>{text}</>;
  return (
    <>
      {text.slice(0, i)}
      <b className="font-semibold text-fg">{text.slice(i, i + q.length)}</b>
      {text.slice(i + q.length)}
    </>
  );
}

/** chromium's radio buttons (cr-radio-group) */
function CrRadios({ value, set, options }: { value: string; set: (v: string) => void; options: [string, string][] }) {
  return (
    <div className="mt-3 flex flex-col gap-1">
      {options.map(([v, label]) => (
        <button key={v} className={`cr-radio-row ${value === v ? "on" : ""}`} onClick={() => set(v)}>
          <span className="cr-radio-dot" />
          <span className="text-left">{label}</span>
        </button>
      ))}
    </div>
  );
}

/** chromium's omnibox: what you typed stays normal, the rest of a match is bold */
function CrHl({ text, q }: { text: string; q?: string }) {
  const t = (q ?? "").trim();
  const i = t ? text.toLowerCase().indexOf(t.toLowerCase()) : -1;
  if (i < 0) return <>{text}</>;
  return (
    <>
      {text.slice(0, i)}
      <b>{text.slice(i, i + t.length)}</b>
      {text.slice(i + t.length)}
    </>
  );
}

function SuggestIcon({ it }: { it: Item }) {
  const [bad, setBad] = useState(false);
  if (it.kind === "calc") return <span className="sg-ic text-[15px] font-semibold">=</span>;
  if (it.kind === "search" || it.kind === "go") return <span className="sg-ic">{it.kind === "go" ? <Globe size={16} /> : <MagnifyingGlass size={16} />}</span>;
  if (it.kind === "past") return <span className="sg-ic"><L.History size={16} strokeWidth={1.9} /></span>;
  // the assistant you ask, with its own mark (perplexity's, chatgpt's …), not eywa's
  if (it.kind === "ai") {
    const a = ASSISTANTS.find((x) => x.id === it.bot) ?? ASSISTANTS.find((x) => x.id === "perplexity")!;
    return (
      <span className="sg-ic">
        <AiIcon a={a} size={17} />
      </span>
    );
  }
  return <span className="sg-ic">{it.icon && !bad ? <img src={it.icon} alt="" width={16} height={16} onError={() => setBad(true)} /> : <Favicon url={it.input} size={16} />}</span>;
}

/** the list under the address bar, brave's way: the search first, your history and bookmarks with their icons
 * ("title – address", what you typed in bold), search suggestions, and asking the assistant last */
function Suggest({ items, sel, q, style = "brave" }: { items: Item[]; sel: number; q?: string; style?: string }) {
  // the marker follows the mouse like in brave: hovering a row selects it (in the address bar too, so enter goes
  // there), and it stays on that row when the mouse leaves the list
  const on = sel;
  const last = useRef(-1);
  useEffect(() => {
    last.current = sel;
  }, [sel]);
  // the layer takes the list's real height: the address bar guessed it from a row height, and in the styles with
  // taller rows (or the line above "ask perplexity") the last row got cut off at the bottom
  const box = useRef<HTMLDivElement>(null);
  useFit(box, `${items.length}-${style}-${items.map((x) => x.kind).join("")}`);
  if (crLook())
    // eywa chromium: chromium's omnibox list as comet draws it. "query - source" with the source grey, what you
    // typed bold in your history, a teal action on the right (ask the assistant, search with the engine) or an arrow
    return (
      <div ref={box} className="cr-sg">
        {items.map((it, i) => {
          const action = it.kind === "ai" ? it.sub ?? "Ask" : it.kind === "tab" ? "Switch to this tab" : it.kind === "action" ? "Go" : it.kind === "search" && it.sub ? `Search ${it.sub.replace(/\s*\(.*\)\s*$/, "")}` : it.kind === "calc" ? "" : null;
          return (
            <button
              key={i}
              onMouseDown={(e) => e.preventDefault()}
              onMouseMove={(e) => {
                if (e.movementX === 0 && e.movementY === 0) return;
                if (i === sel || last.current === i) return;
                last.current = i;
                invoke("overlay_msg", { msg: { type: "hover", index: i } });
              }}
              onClick={() => invoke("overlay_msg", { msg: { type: "pick", index: i } })}
              className={`cr-sg-row ${i === on ? "sel" : ""}`}
            >
              <span className="cr-sg-ic">
                {it.kind === "action" ? (
                  <CrIcon name="v:settings" size={18} />
                ) : it.kind === "tab" ? (
                  <Favicon url={it.input} size={16} />
                ) : it.kind === "search" || it.kind === "past" ? (
                  <CrIcon name={it.kind === "past" ? "v:history" : "v:search"} size={18} />
                ) : it.kind === "go" ? (
                  <Favicon url={/^[a-z]+:\/\//i.test(it.input) ? it.input : `https://${it.input}`} size={16} />
                ) : (
                  <SuggestIcon it={it} />
                )}
              </span>
              <span className="cr-sg-text">
                {it.kind === "calc" ? (
                  <b>{it.label}</b>
                ) : it.kind === "history" || it.kind === "bookmark" || it.kind === "tab" || it.kind === "action" ? (
                  <span className="cr-sg-title">
                    <CrHl text={it.label} q={q} />
                  </span>
                ) : (
                  <span className="cr-sg-q">{it.label}</span>
                )}
                {it.sub && it.kind !== "calc" && it.kind !== "ai" && (
                  <span className="cr-sg-sub">
                    {" - "}
                    {it.kind === "history" || it.kind === "bookmark" ? <CrHl text={it.sub} q={q} /> : it.sub}
                  </span>
                )}
                {it.kind === "ai" && <span className="cr-sg-sub"> - {it.sub?.replace(/^Ask /, "") ?? ""}</span>}
              </span>
              {action ? (
                <span className="cr-sg-action">
                  {action} <CrIcon name="v:arrow_forward" size={16} />
                </span>
              ) : action === null ? (
                <span className="cr-sg-arrow">
                  <CrIcon name="v:arrow_forward" size={16} />
                </span>
              ) : (
                <span className="text-[12px] text-fg/40">calculator</span>
              )}
            </button>
          );
        })}
      </div>
    );
  return (
    <div ref={box} className={`sg sg-${style} py-1.5`}>
      {items.map((it, i) => (
        <button
          key={i}
          onMouseDown={(e) => e.preventDefault()}
          onMouseMove={(e) => {
            // the list growing under a mouse that stands still fires mousemove too: that made the marker jump
            // to whatever row slid under the pointer while you were typing
            if (e.movementX === 0 && e.movementY === 0) return;
            if (i === sel || last.current === i) return;
            last.current = i;
            invoke("overlay_msg", { msg: { type: "hover", index: i } });
          }}
          onClick={() => invoke("overlay_msg", { msg: { type: "pick", index: i } })}
          className={`sg-row flex h-[46px] w-full items-center gap-3.5 px-4 text-left ${i === on ? "sel" : ""} ${it.kind === "ai" ? "ai" : ""}`}
        >
          <SuggestIcon it={it} />
          <span className="min-w-0 flex-1 truncate text-[14px] text-fg/85">
            {it.kind === "calc" ? (
              <b className="text-[15px] font-semibold text-fg">{it.label}</b>
            ) : (
              <span className={it.kind === "history" || it.kind === "bookmark" ? "" : ""}>
                <Hl text={it.label} q={q} />
              </span>
            )}
            {it.sub && it.kind !== "calc" && (
              <span className={it.kind === "history" || it.kind === "bookmark" ? "sg-url" : "sg-what"}>
                {" – "}
                {it.kind === "history" || it.kind === "bookmark" ? <Hl text={it.sub} q={q} /> : it.sub}
              </span>
            )}
          </span>
          {it.kind === "calc" && <span className="shrink-0 text-[11.5px] text-fg/35">calculator</span>}
          {it.kind === "ai" && i !== on && <span className="sg-hint">Press ↑ to pick</span>}
          {i === on && <span className="sg-enter">↵</span>}
        </button>
      ))}
    </div>
  );
}

function Shields({ tab }: { tab: Tab | null }) {
  const look = useLooks().panel;
  const [info, setInfo] = useState<ShieldsInfo | null>(null);
  const [settings, setSettings] = useSettings();
  const [busy, setBusy] = useState(false);
  const [global, setGlobal] = useState(false);
  // as tall as what's in it (german, "for every site" open …)
  const fitRef = useRef<HTMLDivElement>(null);
  useFit(fitRef, `${global}-${!!info}`);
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
  const c = customOf(settings);
  // this site only: scripts (its site setting) and "forget me" (a list rust works through when eywa closes)
  const perms = settings.permissions ?? {};
  const jsKey = `${site}|javascript`;
  const jsOff = site ? (jsKey in perms ? perms[jsKey] === false : !!c.noJs) : false;
  const setJs = (block: boolean) => {
    if (!site) return;
    const next = { ...perms };
    if (block === !!c.noJs) delete next[jsKey];
    else next[jsKey] = !block;
    setSettings({ permissions: next });
    // the new rule counts from the next load
    window.setTimeout(() => invoke("nav", { id: tab?.id ?? null, action: "reload" }).catch(() => {}), 250);
  };
  const forget = site ? (c.forgetSites ?? []).includes(site) : false;
  const setForget = (v: boolean) => site && setSettings({ custom: { ...c, forgetSites: v ? [...(c.forgetSites ?? []), site] : (c.forgetSites ?? []).filter((x) => x !== site) } } as Partial<Settings>);
  return (
    <div ref={fitRef} className={`${look === "space" ? "cpanel" : look === "glow" ? "eq-glow" : ""} relative flex max-h-full flex-col overflow-y-auto`}>
      {/* its look follows make it yours → panels and pop-ups, like the equalizer and downloads */}
      {look === "space" && <PanelSpace />}
      {look === "glow" && <PopStars />}
      <div className="relative flex min-h-0 flex-1 flex-col">
      {/* brave style: the site, one big switch, the count */}
      <div className="flex items-center gap-3 px-4 pb-3 pt-4">
        {tab ? <TabIcon t={tab} size={30} /> : <L.Globe size={28} />}
        <div className="min-w-0 flex-1">
          <p className="truncate text-[16px] font-semibold">{site ?? "Shields"}</p>
          <p className="text-[12.5px] text-fg/60">{site ? (info.siteOn ? `Shields are up for this site` : `Shields are down for this site`) : `Nothing to block on this page`}</p>
        </div>
        {site && <Switch on={info.siteOn} label="Shields for this site" onChange={(v) => invoke("shields_site", { site, on: v })} />}
      </div>
      <div className="mx-4 rounded-xl px-4 py-3" style={{ background: "rgb(var(--fg) / 0.06)" }}>
        <span className="mr-2 text-[22px] font-semibold tabular-nums" style={up ? { color: "var(--accent)" } : undefined}>
          {up ? info.blocked : 0}
        </span>
        <span className="text-[13px] text-fg/70">{`trackers, ads and more blocked`}</span>
      </div>

      {site && (
        <>
          <p className="mt-4 flex items-center gap-2 px-4 text-[12.5px] font-medium" style={{ color: "var(--accent)" }}>
            <L.Settings2 size={15} /> {`Only for ${site}`}
          </p>
          <div className="mx-3 mt-1 divide-y divide-fg/[0.06] px-1">
            {opt(<L.Braces {...ic} />, "Block scripts", jsOff, setJs, "Reloads the page. Many sites need them.")}
            {opt(<L.Eraser {...ic} />, "Forget this site when Eywa closes", forget, setForget, "Its history, cookies and data")}
          </div>
        </>
      )}
      {/* the same for every site, folded away like brave's "global" */}
      <button className="mt-3 flex items-center gap-2 px-4 text-[12.5px] font-medium text-fg/60 hover:text-fg" onClick={() => setGlobal(!global)}>
        <L.Globe size={15} /> For every site
        <L.ChevronDown size={14} className={`transition-transform ${global ? "rotate-180" : ""}`} />
      </button>
      {global && (
        <div className="mx-3 mt-1 divide-y divide-fg/[0.06] px-1">
          {opt(<L.Hand {...ic} />, "Block trackers & ads", info.enabled, (v) => setSettings({ shields: v }))}
          {opt(<L.Cookie {...ic} />, "Close cookie banners", settings.block_cookie_banners, (v) => setSettings({ block_cookie_banners: v }))}
          {opt(<L.Braces {...ic} />, "Block JavaScript", !!c.noJs, (v) => setSettings({ custom: { ...c, noJs: v } } as Partial<Settings>))}
          {opt(<L.Eraser {...ic} />, "Clear data when Eywa closes", settings.clear_on_exit, (v) => setSettings({ clear_on_exit: v }), "History, cookies and cache of every site")}
        </div>
      )}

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
          <L.RefreshCw size={14} className={busy ? "animate-spin" : ""} /> <span>{busy ? `Updating…` : `Filter lists`}</span>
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
        <span>{`Site looks broken? Try it with shields down.`}</span>
        {info.filters ? <span>{` ${Math.round(info.filters / 1000)}k · `}</span> : null}
        {info.filters && info.updated ? <span>{timeAgo(info.updated * 1000)}</span> : null}
      </p>
      </div>
    </div>
  );
}

/** the main menu, laid out like brave's / chrome's */
/** the popup layer takes exactly the height of what's inside (german texts, a bigger font … never cut off) */
function useFit(ref: React.RefObject<HTMLElement | null>, key: unknown) {
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    // scrollHeight is in css px: the popup window is in screen px (× the interface size)
    // a box that was swapped for another one (its look loaded a moment later) must not shrink the layer to nothing
    const send = () => {
      if (!el.isConnected || el.scrollHeight < 24) return;
      invoke("overlay_fit", { h: Math.ceil(el.scrollHeight * uiZoom()) + 2 }).catch(() => {});
    };
    send();
    const ro = new ResizeObserver(send);
    ro.observe(el);
    return () => ro.disconnect();
  }, [key]);
}

type MenuSub = null | "history" | "profile" | "profiles" | "passwords" | "bookmarks" | "extensions" | "edit" | "save" | "tools" | "help";

/** the ⋮ menu: comet's look (you on top, big tiles) with brave's list (submenus for history, bookmarks, tools …) */
/** how wide the ⋮ menu is, and the room to its left for a submenu (like brave: submenus fly out to the side) */
export const MENU_W = 320;
export const MENU_FLY = 300;

/** the ⋮ menu: comet's look (you on top, big tiles) with brave's list. submenus open beside it on hover */
function Menu({ tab }: { tab: Tab | null }) {
  const [settings, setSettings] = useSettings();
  // the zoom shown here follows every click (the tab we got when the menu opened doesn't change)
  const [zoom, setZoom] = useState(tab?.zoom ?? 1);
  const zoomBy = (step: number) => invoke<number>("zoom", { id: tab?.id ?? null, step }).then(setZoom).catch(() => {});
  const go = (fn: () => unknown) => () => {
    fn();
    close();
  };
  const run = (name: string) => invoke("overlay_msg", { msg: { type: "run", name } });
  const sep = <div className="menu-sep" />;
  const id = tab?.id;
  const ic = { size: 16, strokeWidth: 1.75 };
  const [sub, setSub] = useState<MenuSub>(null);
  const [subY, setSubY] = useState(0);
  const hover = useRef<number | undefined>(undefined);
  const later = (fn: () => void, ms: number) => {
    window.clearTimeout(hover.current);
    hover.current = window.setTimeout(fn, ms);
  };
  useEffect(() => () => window.clearTimeout(hover.current), []);
  const layerRef = useRef<HTMLDivElement>(null);
  const openSub = (to: MenuSub, el: HTMLElement) => {
    window.clearTimeout(hover.current);
    setSubY(el.getBoundingClientRect().top - (layerRef.current?.getBoundingClientRect().top ?? 0));
    setSub(to);
  };
  // plain rows: resting on one closes an open submenu (after a moment, so a diagonal move doesn't)
  const row = (icon: React.ReactNode, label: string, keys: string, fn: () => unknown) => (
    <button className="row menu-row w-full text-left" onClick={go(fn)} onMouseEnter={() => sub && later(() => setSub(null), 280)}>
      <span className="menu-ic">{icon}</span>
      <span className="flex-1 truncate text-[13px]">{label}</span>
      {keys && <kbd className="menu-kbd">{keys}</kbd>}
    </button>
  );
  const subRow = (icon: React.ReactNode, label: string, to: MenuSub, keys = "") => (
    <button
      className={`row menu-row w-full text-left ${sub === to ? "sub-open" : ""}`}
      onClick={(e) => openSub(to, e.currentTarget)}
      onMouseEnter={(e) => {
        const el = e.currentTarget;
        later(() => openSub(to, el), sub ? 120 : 180);
      }}
    >
      <span className="menu-ic">{icon}</span>
      <span className="flex-1 text-[13px]">{label}</span>
      {keys && <kbd className="menu-kbd">{keys}</kbd>}
      {crLook() ? <CrIcon name="v:submenu_arrow" size={16} className="menu-chev text-fg/60" /> : <L.ChevronRight size={14} className="menu-chev text-fg/40" />}
    </button>
  );
  // rows inside a submenu (they don't close it on hover)
  const fly = (icon: React.ReactNode, label: string, keys: string, fn: () => unknown, title?: string) => (
    <button className="row menu-row w-full text-left" title={title} onClick={go(fn)}>
      <span className="menu-ic">{icon}</span>
      <span className="min-w-0 flex-1 truncate text-[13px]">{label}</span>
      {keys && <kbd className="menu-kbd">{keys}</kbd>}
    </button>
  );
  const panelsOn = settings?.show_sidebar ?? true;
  const autoHide = !!customOf(settings).sidebarAuto;
  const sidebar = (m: "on" | "auto" | "off") => {
    const c = customOf(settings);
    setSettings({ show_sidebar: m !== "off", custom: { ...c, sidebarAuto: m === "auto" } } as Partial<Settings>);
  };
  const barOn = settings?.show_bookmarks_bar ?? true;
  const [syncOn, setSyncOn] = useState<boolean | null>(null);
  const [acct, setAcct] = useState<{ name: string; email: string; avatar: string | null } | null>(null);
  useEffect(() => {
    invoke<{ on: boolean }>("sync_status").then((v) => setSyncOn(v.on)).catch(() => {});
    invoke<{ name: string; email: string; avatar: string | null } | null>("account_get").then(setAcct).catch(() => {});
  }, []);
  const [closedTabs, setClosedTabs] = useState<{ url: string; title: string }[]>([]);
  const [lastWin, setLastWin] = useState<{ count: number; at: number } | null>(null);
  const [exts, setExts] = useState<Extension[]>([]);
  const marks = useBookmarks();
  useEffect(() => {
    if (sub === "history") invoke<{ url: string; title: string }[]>("tabs_closed").then(setClosedTabs).catch(() => {});
    if (sub === "history" && inElectron) invoke<{ count: number; at: number } | null>("last_window").then(setLastWin).catch(() => {});
    if (sub === "extensions") invoke<Extension[]>("ext_list").then(setExts).catch(() => {});
  }, [sub]);
  const prof = settings?.profile ?? {};
  const pageUrl = tab?.url && tab.url.startsWith("http") ? tab.url : null;
  const copy = (text: string) => navigator.clipboard.writeText(text).catch(() => {});
  const side = settings?.tabs === "side" || settings?.tabs === "right";

  const flyBody = (() => {
    switch (sub) {
      case "profile":
        return (
          <>
            {fly(<L.RefreshCw {...ic} />, acct ? "Your Eywa account" : syncOn ? "Sync is on" : "Sign in to sync", "", () => invoke("tab_new", { url: "eywa://settings/you" }))}
            {fly(<L.Pencil {...ic} />, "Customize profile", "", () => invoke("tab_new", { url: "eywa://settings/you" }))}
            {sep}
            {fly(<L.VenetianMask {...ic} />, "Open a guest tab", "", () => invoke("tab_new", { private: true }))}
            {fly(<L.FolderInput {...ic} />, "Import from another browser", "", () => invoke("tab_new", { url: "eywa://settings/you" }))}
          </>
        );
      case "passwords":
        return (
          <>
            {fly(<L.KeyRound {...ic} />, "Password manager", "", () => invoke("tab_new", { url: "eywa://settings/autofill" }))}
            {fly(<L.Fingerprint {...ic} />, "Passkeys", "", () => invoke("tab_new", { url: "eywa://settings/autofill" }))}
            {fly(<L.MapPinHouse {...ic} />, "Addresses and more", "", () => invoke("tab_new", { url: "eywa://settings/autofill" }))}
            {sep}
            <div className="row menu-row" onClick={() => setSettings({ save_passwords: !(settings?.save_passwords ?? true) })}>
              <span className="menu-ic">
                <L.Save {...ic} />
              </span>
              <span className="flex-1 text-[13px]">Offer to save passwords</span>
              <Switch on={settings?.save_passwords ?? true} label="Save passwords" onChange={() => {}} />
            </div>
          </>
        );
      case "history":
        return (
          <>
            {fly(<L.History {...ic} />, "Open history", "Ctrl+H", () => invoke("tab_new", { url: "eywa://history" }))}
            {inElectron && fly(<CrIcon name="v:history" size={18} />, "Show history in side panel", "", () => invoke("overlay_msg", { msg: { type: "sidepanel", kind: "history" } }))}
            {fly(<L.RotateCcw {...ic} />, "Reopen closed tab", "Ctrl+Shift+T", () => invoke("tab_reopen"))}
            {fly(<CrIcon name="v:devices" size={18} />, "Tabs from other devices", "", () => invoke("tab_new", { url: "eywa://history/synced-tabs" }))}
            {fly(<L.Trash2 {...ic} />, "Clear browsing data", "Ctrl+Shift+Del", () => invoke("tab_new", { url: "eywa://settings/privacy" }))}
            {sep}
            <p className="menu-head">Recently closed</p>
            {lastWin && <span>{fly(<CrIcon name="v:new_window" size={18} />, `Window (${lastWin.count} tab${lastWin.count === 1 ? "" : "s"})`, timeAgo(lastWin.at), () => invoke("last_window_open"))}</span>}
            {closedTabs.length === 0 && !lastWin && <p className="px-3 py-2 text-[12.5px] text-fg/40">Nothing closed yet.</p>}
            {closedTabs.slice(0, 10).map((t, i) => (
              <span key={i}>{fly(<Favicon url={t.url} size={16} />, t.title || t.url, "", () => invoke("tab_reopen", { index: i }), t.url)}</span>
            ))}
          </>
        );
      case "bookmarks":
        return (
          <>
            {fly(<L.Star {...ic} />, "Bookmark this tab", "Ctrl+D", () => run("bookmark"))}
            {fly(<L.LibraryBig {...ic} />, "Bookmark manager", "Ctrl+Shift+O", () => invoke("tab_new", { url: "eywa://bookmarks" }))}
            {fly(<L.FolderInput {...ic} />, "Import bookmarks and settings", "", () => invoke("tab_new", { url: "eywa://settings/you" }))}
            {inElectron && fly(<CrIcon name="v:bookmarks" size={18} />, "Show all bookmarks", "", () => invoke("overlay_msg", { msg: { type: "sidepanel", kind: "bookmarks" } }))}
            {inElectron && fly(<CrIcon name="v:reading_list" size={18} />, "Reading list", "", () => invoke("overlay_msg", { msg: { type: "sidepanel", kind: "reading" } }))}
            <div className="row menu-row" onClick={() => setSettings({ show_bookmarks_bar: !barOn })}>
              <span className="menu-ic">
                <L.PanelTop {...ic} />
              </span>
              <span className="flex-1 text-[13px]">Show bookmarks bar</span>
              <Switch on={barOn} label="Bookmarks bar" onChange={() => {}} />
            </div>
            {marks.length > 0 && sep}
            {marks.length > 0 && <p className="menu-head">Bookmarks</p>}
            {marks.slice(0, 16).map((m) => (
              <span key={m.id}>{fly(<Favicon url={m.url} size={16} />, m.title || m.url, "", () => invoke("tab_new", { url: m.url }), m.url)}</span>
            ))}
          </>
        );
      case "extensions":
        return (
          <>
            {fly(<IPuzzle size={16} />, "Manage extensions", "", () => invoke("tab_new", { url: "eywa://extensions" }))}
            {fly(<L.Store {...ic} />, "Visit the Web Store", "", () => invoke("tab_new", { url: "https://chromewebstore.google.com/" }))}
            {exts.some((e) => e.enabled) && sep}
            {exts
              .filter((e) => e.enabled)
              .slice(0, 8)
              .map((e) => (
                <span key={e.id}>{fly(e.icon ? <img src={e.icon} className="h-4 w-4" alt="" /> : <IPuzzle size={16} />, e.name, "", () => invoke("overlay_msg", { msg: { type: "ext-open", id: e.id, page: e.popup ? "popup" : "options" } }))}</span>
              ))}
          </>
        );
      case "edit":
        return (
          <>
            {fly(<L.Search {...ic} />, "Find on page", "Ctrl+F", () => invoke("overlay_msg", { msg: { type: "find" } }))}
            {fly(<L.TextCursorInput {...ic} />, "Search the web", "Ctrl+L", () => run("focus-address"))}
            {sep}
            {fly(<L.Link {...ic} />, "Copy link", "", () => pageUrl && copy(pageUrl))}
            {fly(<L.Sparkles {...ic} />, "Copy clean link", "", () => pageUrl && invoke<string>("clean_link", { url: pageUrl }).then(copy))}
          </>
        );
      case "save":
        return (
          <>
            {fly(<L.FileDown {...ic} />, "Save page as…", "Ctrl+S", () => pageUrl && invoke("save_url", { url: pageUrl }))}
            {inElectron && fly(<CrIcon name="print" size={16} />, "Save page as PDF", "", () => invoke("save_pdf", { id }))}
            {inElectron && fly(<CrIcon name="install" size={16} />, "Install page as app…", "", () => invoke("app_install", { id }))}
            {inElectron && fly(<CrIcon name="star" size={16} />, "Add to reading list", "", () => invoke("reading_add", { id }))}
            {fly(<L.Camera {...ic} />, "Screenshot page", "Ctrl+Shift+S", () => invoke("screenshot", { id }))}
            {inElectron && fly(<CrIcon name="v:edit" size={16} />, "Screenshot and draw", "", () => run("shot-edit"))}
            {sep}
            {fly(<L.Link {...ic} />, "Copy link", "", () => pageUrl && copy(pageUrl))}
            {fly(<L.QrCode {...ic} />, "QR code for this page", "", () => run("share"))}
            {fly(<L.Star {...ic} />, "Bookmark this tab", "Ctrl+D", () => run("bookmark"))}
          </>
        );
      case "tools":
        return (
          <>
            {fly(<L.UserPlus {...ic} />, "Open a guest tab", "", () => invoke("tab_new", { private: true }))}
            {fly(<L.RefreshCw {...ic} />, "Sync", "", () => invoke("tab_new", { url: "eywa://settings/you" }))}
            {sep}
            {fly(<L.LayoutPanelTop {...ic} />, "Search tabs", "Ctrl+Shift+A", () => run("tab-search"))}
            {inElectron && fly(<FourhowMark size={16} />, "Search an area with 4how", "", () => run("lens"))}
            {inElectron && fly(<CrIcon name="v:speedometer" size={16} />, "Performance", "", () => run("perf"))}
            {fly(<L.Columns2 {...ic} />, "Split view", "", () => invoke("tab_split", {}))}
            {inElectron && crLook()
              ? fly(<CrIcon name="v:text_analysis" size={16} />, "Reading mode", "", () => invoke("overlay_msg", { msg: { type: "sidepanel", kind: "reader" } }))
              : fly(<L.BookOpenText {...ic} />, "Reader mode", "", () => invoke("reader", { id }))}
            {fly(<L.PanelLeft {...ic} />, side ? "Show tabs on top" : "Show tabs on the side", "", () => setSettings({ tabs: side ? "top" : "side" }))}
            {sep}
            {fly(<L.Gauge {...ic} />, "Performance", "", () => invoke("tab_new", { url: "eywa://settings/performance" }))}
            {fly(<L.ShieldCheck {...ic} />, "Shields", "", () => invoke("tab_new", { url: "eywa://settings/privacy" }))}
            {fly(<L.Activity {...ic} />, "Task manager", "Shift+Esc", () => invoke("tab_new", { url: "eywa://taskmanager" }))}
            {inElectron && fly(<CrIcon name="desktop" size={16} />, "Graphics (GPU) status", "", () => invoke("tab_new", { url: "eywa://gpu" }))}
            {inElectron && fly(<L.Network {...ic} />, "Record network log…", "", () => invoke("netlog_toggle"))}
            {fly(<L.CodeXml {...ic} />, "Developer tools", "F12", () => invoke("nav", { id, action: "devtools" }))}
          </>
        );
      case "help":
        return (
          <>
            {fly(<L.Gift {...ic} />, "What's new", "", () => invoke("tab_new", { url: "eywa://whats-new" }))}
            {fly(<L.Info {...ic} />, "Get started", "", () => invoke("tab_new", { url: "eywa://welcome" }))}
            {fly(<L.TriangleAlert {...ic} />, "Report a problem", "", () => invoke("tab_new", { url: "https://eywa.lol/browser/help#report" }))}
            {fly(<L.CircleHelp {...ic} />, "Help center", "", () => invoke("tab_new", { url: "https://eywa.lol/browser/help" }))}
            {fly(<L.Keyboard {...ic} />, "Keyboard shortcuts", "", () => invoke("tab_new", { url: "eywa://settings/shortcuts" }))}
            {sep}
            {fly(<CometMark size={16} />, "About Eywa", "", () => invoke("tab_new", { url: "eywa://settings/about" }))}
          </>
        );
      default:
        return null;
    }
  })();

  // the submenu sits next to its row, pushed up when it would run past the bottom
  const flyRef = useRef<HTMLDivElement>(null);
  const [flyTop, setFlyTop] = useState(0);
  useLayoutEffect(() => {
    const el = flyRef.current;
    if (!el) return;
    const h = el.offsetHeight;
    const room = layerRef.current?.clientHeight ?? window.innerHeight;
    setFlyTop(Math.max(4, Math.min(subY - 7, room - h - 6)));
  }, [sub, subY, closedTabs.length, exts.length, marks.length]);

  const tile = (icon: React.ReactNode, label: string, title: string, fn: () => unknown) => (
    <button className="menu-tile" title={title} onClick={go(fn)} onMouseEnter={() => sub && later(() => setSub(null), 280)}>
      <span className="menu-tile-ic">{icon}</span>
      <span className="text-[11px] leading-tight text-fg/75">{label}</span>
    </button>
  );
  const who = acct?.name || prof.name?.trim() || "Your profile";
  // the browser styles that copy a real browser get its plain menu: no profile card, no tiles, the real one's
  // rows and names (brave / chrome / edge … all have this list); eywa and comet keep eywa's own menu
  const style = customOf(settings).style ?? "eywa";
  // eywa chromium: chromium's own app menu (this one), with chromium's icons, in comet's colours
  const cr = crLook();
  const native = cr || isNativeStyle(style);
  const ci = (name: string, other: React.ReactNode) => (cr ? <CrIcon name={name} size={18} /> : other);
  const fox = ["firefox", "tor", "librewolf"].includes(style);
  if (native)
    return (
      <div
        ref={layerRef}
        className="menu-layer"
        onMouseDown={(e) => e.target === e.currentTarget && close()}
        onKeyDown={(e) => {
          if (e.key === "ArrowLeft" || (e.key === "Escape" && sub)) {
            e.stopPropagation();
            setSub(null);
          }
        }}
      >
        {sub && flyBody && (
          <div key={sub} ref={flyRef} className="pop menu-fly menu-root menu-native p-1.5" style={{ top: flyTop, right: MENU_W + 6, width: MENU_FLY - 10 }} onMouseEnter={() => window.clearTimeout(hover.current)}>
            {flyBody}
          </div>
        )}
        <div className="pop menu-main menu-root menu-native p-1.5" style={{ width: MENU_W }}>
          {!fox && subRow(acct?.avatar ? <img src={acct.avatar} alt="" className="h-4 w-4 rounded-full object-cover" /> : ci("person", <L.CircleUserRound {...ic} />), acct || syncOn ? who : "Not signed in", "profile")}
          {!fox && sep}
          {row(ci("v:tab", <L.SquarePlus {...ic} />), "New tab", "Ctrl+T", () => invoke("tab_new", {}))}
          {row(ci("v:new_window", <L.AppWindow {...ic} />), "New window", "Ctrl+N", () => invoke("tab_new", {}))}
          {row(ci("v:incognito", <L.VenetianMask {...ic} />), fox ? "New private window" : style === "edge" ? "New InPrivate window" : style === "chrome" ? "New Incognito window" : "New private window", "Ctrl+Shift+N", () => invoke("window_private", {}))}
          {row(<TorMark size={16} />, "New private window with Tor", "Alt+Shift+N", () => invoke("window_private", { tor: true }))}
          {sep}
          {fox ? row(ci("v:star", <L.Bookmark {...ic} />), "Bookmarks", "", () => invoke("tab_new", { url: "eywa://bookmarks" })) : subRow(ci("v:bookmarks", <L.Bookmark {...ic} />), "Bookmarks and lists", "bookmarks")}
          {subRow(ci("v:history", <L.History {...ic} />), "History", "history")}
          {row(ci("v:download", <L.Download {...ic} />), "Downloads", "Ctrl+J", () => invoke("tab_new", { url: "eywa://downloads" }))}
          {fox ? row(<L.KeyRound {...ic} />, "Passwords", "", () => invoke("tab_new", { url: "eywa://settings/autofill" })) : subRow(ci("v:password_manager", <L.KeyRound {...ic} />), "Passwords and autofill", "passwords")}
          {fox ? row(<IPuzzle size={16} />, "Add-ons and themes", "Ctrl+Shift+A", () => invoke("tab_new", { url: "eywa://extensions" })) : subRow(ci("v:extension", <IPuzzle size={16} />), "Extensions", "extensions")}
          {row(ci("delete", <L.Trash2 {...ic} />), fox ? "Clear recent history…" : "Delete browsing data", "Ctrl+Shift+Del", () => invoke("tab_new", { url: "eywa://settings/privacy" }))}
          {sep}
          <div className="row menu-row !cursor-default" onMouseEnter={() => sub && later(() => setSub(null), 280)}>
            <span className="menu-ic">
              {ci("v:zoom_in", <L.ZoomIn {...ic} />)}
            </span>
            <span className="flex-1 text-[13px]">Zoom</span>
            <span className="menu-zoom flex items-center">
              <button className="ib !h-7 !w-7" title="Zoom out" onClick={() => zoomBy(-1)}>
                {cr ? <span className="text-[18px] leading-none">−</span> : <L.Minus size={14} />}
              </button>
              <button className="w-12 text-center text-[12.5px] tabular-nums text-fg/80" title="Back to 100 %" onClick={() => zoomBy(0)}>
                {Math.round(zoom * 100)}%
              </button>
              <button className="ib !h-7 !w-7" title="Zoom in" onClick={() => zoomBy(1)}>
                {cr ? <CrIcon name="v:add" size={16} /> : <L.Plus size={14} />}
              </button>
            </span>
            <button className="ib !h-7 !w-7" title="Full screen (F11)" onClick={go(() => invoke("window_action", { action: "fullscreen" }))}>
              {cr ? <CrIcon name="fullscreen" size={18} /> : <L.Maximize size={14} />}
            </button>
          </div>
          {sep}
          {row(ci("v:print", <L.Printer {...ic} />), "Print…", "Ctrl+P", () => invoke("nav", { id, action: "print" }))}
          {subRow(ci("v:search", <L.Search {...ic} />), fox ? "Find in page…" : "Find and edit", "edit")}
          {subRow(ci("v:screen_share", <L.Share2 {...ic} />), fox ? "Save page as…" : "Cast, save and share", "save")}
          {subRow(ci("build", <L.Wrench {...ic} />), "More tools", "tools")}
          {sep}
          <div className="row menu-row" onClick={() => sidebar(panelsOn ? "off" : "on")} onMouseEnter={() => sub && later(() => setSub(null), 280)}>
            <span className="menu-ic">
              {ci("webAsset", <L.PanelRight {...ic} />)}
            </span>
            <span className="flex-1 text-[13px]">Show sidebar</span>
            <Switch on={panelsOn} label="Sidebar" onChange={() => {}} />
          </div>
          {row(<CometMark size={16} />, "Assistant", "", () => invoke("overlay_msg", { msg: { type: "assistant" } }))}
          {sep}
          {subRow(ci("help", <L.CircleHelp {...ic} />), "Help", "help")}
          {row(ci("v:settings", <L.Settings {...ic} />), "Settings", "", () => invoke("tab_new", { url: "eywa://settings" }))}
          {row(ci("logout", <L.LogOut {...ic} />), fox ? "Quit" : "Exit", fox ? "Ctrl+Shift+Q" : "", () => invoke("window_action", { action: "close" }))}
        </div>
      </div>
    );
  return (
    <div
      ref={layerRef}
      className="menu-layer"
      onMouseDown={(e) => e.target === e.currentTarget && close()}
      onKeyDown={(e) => {
        if (e.key === "ArrowLeft" || (e.key === "Escape" && sub)) {
          e.stopPropagation();
          setSub(null);
        }
      }}
    >
      {sub && flyBody && (
        <div key={sub} ref={flyRef} className="pop menu-fly menu-root p-1.5" style={{ top: flyTop, right: MENU_W + 6, width: MENU_FLY - 10 }} onMouseEnter={() => window.clearTimeout(hover.current)}>
          {flyBody}
        </div>
      )}
      <div className="pop menu-main menu-root p-1.5" style={{ width: MENU_W }}>
        {/* you, like comet's menu: your picture and name, sync state, on a soft glow */}
        <button
          className={`menu-me flex w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-left ${sub === "profile" ? "sub-open" : ""}`}
          onClick={(e) => openSub("profile", e.currentTarget)}
          onMouseEnter={(e) => {
            const el = e.currentTarget;
            later(() => openSub("profile", el), 220);
          }}
        >
          {acct?.avatar ? <img src={acct.avatar} alt="" className="h-[34px] w-[34px] rounded-full object-cover" /> : <Avatar p={prof} size={34} />}
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[14px] font-semibold">{who}</span>
            <span className="mt-0.5 flex items-center gap-1.5 text-[11.5px] text-fg/55">
              {syncOn ? "Synced" : acct ? "Sync starting" : "Not signed in"}
            </span>
          </span>
          {!acct && !syncOn ? (
            <span className="menu-signin" onClick={(e) => (e.stopPropagation(), invoke("tab_new", { url: "eywa://settings/you" }), close())}>
              Sign in
            </span>
          ) : (
            <L.ChevronRight size={15} className="text-fg/40" />
          )}
        </button>
        {sep}
        {/* chrome's order, comet's look: new tabs and windows, then your stuff, then the page, then help */}
        {row(<CrIcon name="tab" size={18} />, "New tab", "Ctrl+T", () => invoke("tab_new", {}))}
        {row(<CrIcon name="incognito" size={18} />, "New private window", "Ctrl+Shift+N", () => invoke("window_private", {}))}
        {row(<TorMark size={16} />, "New private window with Tor", "Shift+Alt+N", () => invoke("window_private", { tor: true }))}
        {row(<CrIcon name="restart" size={18} />, "Reopen closed tab", "Ctrl+Shift+T", () => invoke("tab_reopen"))}
        {sep}
        {subRow(<CrIcon name="password" size={18} />, "Passwords and autofill", "passwords")}
        {subRow(<CrIcon name="history" size={18} />, "History", "history")}
        {row(<CrIcon name="download" size={18} />, "Downloads", "Ctrl+J", () => invoke("tab_new", { url: "eywa://downloads" }))}
        {subRow(<CrIcon name="star" size={18} />, "Bookmarks and lists", "bookmarks")}
        {subRow(<CrIcon name="extension" size={18} />, "Extensions", "extensions")}
        {row(<CrIcon name="delete" size={18} />, "Delete browsing data", "Ctrl+Shift+Del", () => invoke("tab_new", { url: "eywa://settings/clearBrowserData" }))}
        {sep}
        <div className="row menu-row !cursor-default" onMouseEnter={() => sub && later(() => setSub(null), 280)}>
          <span className="menu-ic">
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
        {row(<CrIcon name="print" size={18} />, "Print…", "Ctrl+P", () => invoke("nav", { id, action: "print" }))}
        {subRow(<CrIcon name="search" size={18} />, "Find and edit", "edit")}
        {subRow(<CrIcon name="devices" size={18} />, "Cast, save and share", "save")}
        {subRow(<CrIcon name="build" size={18} />, "More tools", "tools")}
        {sep}
        {row(<CometMark size={16} />, "Assistant", "", () => invoke("overlay_msg", { msg: { type: "assistant" } }))}
        <div className="row menu-row !cursor-default" onMouseEnter={() => sub && later(() => setSub(null), 280)}>
          <span className="menu-ic">
            <L.PanelRight {...ic} />
          </span>
          <span className="flex-1 text-[13px]">Sidebar</span>
          <span className="menu-seg">
            <button className={panelsOn && !autoHide ? "on" : ""} onClick={() => sidebar("on")}>
              On
            </button>
            <button className={panelsOn && autoHide ? "on" : ""} onClick={() => sidebar("auto")}>
              Auto-hide
            </button>
            <button className={!panelsOn ? "on" : ""} onClick={() => sidebar("off")}>
              Off
            </button>
          </span>
        </div>
        {sep}
        {subRow(<CrIcon name="help" size={18} />, "Help", "help")}
        {row(<CrIcon name="settings" size={18} />, "Settings", "", () => invoke("tab_new", { url: "eywa://settings" }))}
        {row(<CrIcon name="logout" size={18} />, "Exit", "", () => invoke("window_action", { action: "close" }))}
      </div>
    </div>
  );
}

/** eywa chromium: chromium's extensions menu (the puzzle button), like comet's: the title and ✕, which extensions may
 * read this site, every extension with pin and ⋮, then "manage extensions" */
function CrExtensions() {
  const [list, setList] = useState<Extension[] | null>(null);
  const [menu, setMenu] = useState<string | null>(null);
  const [pins, setPins] = useState<string[]>(() => {
    try {
      return JSON.parse(localStorage.getItem("eywa.pinned-extensions") ?? "[]");
    } catch {
      return [];
    }
  });
  const box = useRef<HTMLDivElement>(null);
  useFit(box, list?.length ?? -1);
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
    invoke("overlay_msg", { msg: { type: "pins" } });
  };
  const on = (list ?? []).filter((e) => e.enabled);
  return (
    <div ref={box} className="cr-bubble">
      <div className="cr-bubble-head">
        <p>Extensions</p>
        <button className="ib" title="Close" onClick={close}>
          <CrIcon name="v:close" size={20} />
        </button>
      </div>
      {on.length === 0 ? (
        <p className="cr-bubble-text">No extensions yet. Open one in the Chrome Web Store and click “Add to Eywa”.</p>
      ) : (
        <>
          <p className="cr-bubble-text">
            <b>No access needed</b>
            <br />
            These extensions don't need to see and change information on this site.
          </p>
          {on.map((e) => (
            <div key={e.id} className="cr-ext-row">
              <button className="flex min-w-0 flex-1 items-center gap-3 text-left" onClick={() => (invoke("overlay_msg", { msg: { type: "ext-open", id: e.id, page: e.popup ? "popup" : "options" } }), close())}>
                {e.icon ? <img src={e.icon} alt="" className="h-4 w-4" /> : <CrIcon name="extension" size={16} />}
                <span className="truncate">{e.name}</span>
              </button>
              <button className="ib" title={pins.includes(e.id) ? "Unpin" : "Pin"} onClick={() => pin(e.id)}>
                <CrIcon name={pins.includes(e.id) ? "v:keep_filled" : "v:keep"} size={20} />
              </button>
              <span className="relative">
                <button className="ib" title="More actions" onClick={() => setMenu(menu === e.id ? null : e.id)}>
                  <CrIcon name="v:more_vert" size={20} />
                </button>
                {menu === e.id && (
                  <span className="cr-menu absolute right-0 top-9 z-30 flex w-[220px] flex-col py-1" onMouseLeave={() => setMenu(null)}>
                    {e.options && <button onClick={() => (invoke("overlay_msg", { msg: { type: "ext-open", id: e.id, page: "options" } }), close())}>Options</button>}
                    <button onClick={() => (setMenu(null), invoke("ext_set", { id: e.id, on: false }).then((l) => setList(l as Extension[])))}>Turn off</button>
                    <button onClick={() => (setMenu(null), invoke("ext_set", { id: e.id, on: null }).then((l) => setList(l as Extension[])))}>Remove from Eywa…</button>
                    <button onClick={() => (invoke("tab_new", { url: "eywa://extensions" }), close())}>Manage extension</button>
                  </span>
                )}
              </span>
            </div>
          ))}
        </>
      )}
      <div className="cr-bubble-sep" />
      <button className="cr-bubble-link" onClick={() => (invoke("tab_new", { url: "eywa://extensions" }), close())}>
        <CrIcon name="v:settings" size={20} /> Manage extensions
      </button>
    </div>
  );
}

/** eywa chromium: chromium's download bubble, like comet's: "recent download history", each file with its state
 * (size · how long ago, canceled), then "full download history" */
function CrDownloads() {
  const [list, setList] = useState<Download[]>([]);
  const box = useRef<HTMLDivElement>(null);
  useFit(box, list.length);
  useEffect(() => {
    invoke<Download[]>("downloads").then(setList).catch(() => {});
    return on<Download[]>("downloads", setList);
  }, []);
  return (
    <div ref={box} className="cr-bubble">
      <div className="cr-bubble-head">
        <p>Recent download history</p>
        <button className="ib" title="Close" onClick={close}>
          <CrIcon name="v:close" size={20} />
        </button>
      </div>
      {list.length === 0 && <p className="cr-bubble-text">Files you download appear here.</p>}
      {list.slice(0, 5).map((d) => {
        const pct = d.total ? Math.min(100, (100 * (d.got ?? 0)) / d.total) : null;
        return (
          d.state === "dangerous" ? (
            // chromium's dangerous download: the warning, then delete (first) or keep
            <div key={d.id} className="cr-dl-row cr-dl-danger">
              <span className="cr-dl-ic cr-dl-warn">
                <CrIcon name="v:warning" size={20} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[14px] font-medium">{d.name}</span>
                <span className="block text-[13px] leading-snug cr-dl-warntext">{d.danger ?? "This file can harm your device"}</span>
                <DlScan id={d.id} />
                <span className="mt-2 flex gap-2">
                  <button className="cr-btn primary !h-8" onClick={() => invoke("download_discard", { id: d.id })}>
                    Delete
                  </button>
                  <button className="cr-btn !h-8" onClick={() => invoke("download_keep", { id: d.id })}>
                    Keep
                  </button>
                </span>
              </span>
            </div>
          ) : (
          <button key={d.id} className="cr-dl-row" disabled={d.state !== "done"} onClick={() => invoke("download_open", { path: d.path, reveal: false })}>
            <span className="cr-dl-ic">{d.state === "failed" ? <CrIcon name="v:file_download_off" size={20} /> : <FileIcon name={d.name} path={d.path} />}</span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[14px] font-medium">{d.name}</span>
              <span className="block truncate text-[13px] text-fg/65">
                {d.state === "failed" ? (d.deleted ? "Deleted" : "Canceled") : d.state === "running" ? (d.total ? `${bytes(d.got ?? 0)} of ${bytes(d.total)}` : "Starting…") : `${d.total ? `${bytes(d.total)} • ` : ""}${timeAgo(d.at)}`}
              </span>
              {d.state === "running" && (
                <span className="cr-progress">
                  <span className={pct == null ? "indet" : ""} style={pct == null ? undefined : { width: `${pct}%` }} />
                </span>
              )}
            </span>
          </button>
          )
        );
      })}
      <div className="cr-bubble-sep" />
      <button className="cr-bubble-link" onClick={() => (invoke("tab_new", { url: "eywa://downloads" }), close())}>
        <span className="flex-1 text-left">Full download history</span>
        <CrIcon name="v:open_in_new" size={20} />
      </button>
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
    <div key={e.id} className="ext-row group relative rounded-xl" style={{ animationDelay: `${i * 30}ms` }}>
      <div className="flex items-center gap-3 px-2.5 py-2">
        <span className="grid h-6 w-6 shrink-0 place-items-center">{e.icon ? <img src={e.icon} className={`h-5 w-5 ${e.enabled ? "" : "opacity-40 grayscale"}`} alt="" /> : <PuzzlePiece size={18} className="text-fg/45" />}</span>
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
          <button className={`ib !h-7 !w-7 ${pins.includes(e.id) ? "" : "opacity-0 group-hover:opacity-100"}`} title={pins.includes(e.id) ? "Unpin from toolbar" : "Pin to toolbar"} onClick={() => pin(e.id)}>
            {pins.includes(e.id) ? <L.Pin size={15} fill="currentColor" style={{ color: "var(--accent)" }} /> : <L.Pin size={15} strokeWidth={1.75} />}
          </button>
        )}
        <button className={`ib !h-7 !w-7 ${menu === e.id ? "on-state" : ""}`} title="More" onClick={() => setMenu(menu === e.id ? null : e.id)}>
          <L.EllipsisVertical size={15} />
        </button>
      </div>
      {menu === e.id && (
        <div className="ext-acts flex flex-wrap gap-1 px-2 pb-2 pl-[44px]">
          {e.enabled && e.popup && (
            <button className="ext-act" onClick={() => openExt(e, "popup")}>
              <L.SquareArrowOutUpRight size={13} /> Open
            </button>
          )}
          {e.enabled && e.options && (
            <button className="ext-act" onClick={() => openExt(e, "options")}>
              <GearSix size={13} /> Options
            </button>
          )}
          <button className="ext-act" onClick={() => set(e, !e.enabled)}>
            {e.enabled ? <L.PowerOff size={13} /> : <L.Power size={13} />} {e.enabled ? "Turn off" : "Turn on"}
          </button>
          <button className="ext-act danger" onClick={() => set(e, null)}>
            <L.Trash2 size={13} /> Remove
          </button>
        </div>
      )}
    </div>
  );
  const look = useLooks().panel;
  // like another browser: its own way, a plain bold title and normal labels (no serif, no capitals)
  const [st] = useSettings();
  const native = isNativeStyle(customOf(st).style);
  return (
    <div className={`${lookClass(look)} ${native ? "ext-native" : ""} relative flex h-full flex-col overflow-hidden`}>
      {look === "space" && <PanelSpace />}
      <div className="relative flex items-end gap-2 px-4 pb-2 pt-4">
        <div className="min-w-0 flex-1">
          <p className="text-[15px] font-semibold leading-none">Extensions</p>
          {list && list.length > 0 && (
            <p className="mt-1.5 text-[11.5px] text-fg/50">
              <span>{`${on.length} on, ${off.length} off`}</span>
              <span>{` · `}</span>
              <span>{`Pin one for a toolbar button.`}</span>
            </p>
          )}
        </div>
        <button className="ib !h-7 !w-7" title="Close" onClick={close}>
          <L.X size={15} />
        </button>
      </div>
      <div className="relative min-h-0 flex-1 overflow-y-auto px-1.5 pb-1">
        {list && list.length === 0 && (
          <div className="flex flex-col items-center px-6 py-6 text-center">
            <L.Puzzle size={26} className="text-fg/50" />
            <p className="mt-3 text-[13.5px] font-medium">No extensions yet</p>
            <p className="mt-1 text-[12px] leading-relaxed text-fg/50">Open one in the Chrome Web Store and click “Add to Eywa”.</p>
          </div>
        )}
        {on.map(row)}
        {off.length > 0 && (
          <>
            <p className="px-3 pb-1 pt-3 text-[12px] font-medium text-fg/50">Turned off</p>
            {off.map((e, i) => row(e, on.length + i))}
          </>
        )}
      </div>
      <div className="cpanel-sep relative" />
      <div className="relative p-1.5">
        <button
          className="cpanel-link flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left"
          onClick={() => {
            invoke("tab_new", { url: "eywa://extensions" });
            close();
          }}
        >
          <L.Settings size={15} strokeWidth={1.75} className="text-fg/60" />
          <span className="flex-1 text-[13px]">Manage extensions</span>
        </button>
        <button
          className="cpanel-link flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left"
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
  const fitRef = useRef<HTMLDivElement>(null);
  const [groupsOpen, setGroupsOpen] = useState(false);
  useFit(fitRef, `${st?.groups?.length ?? -1}-${groupsOpen}`);
  if (crLook()) {
    // chromium's tab menu: new tab to the right, add tab to group (opens its list right here), the tab itself,
    // closing. the groups carry their colour on chromium's group icon (no dots)
    const r = (icon: string, label: string, fn: () => unknown, keys?: string) => (
      <button
        className="cr-menu-row"
        onClick={() => {
          fn();
          close();
        }}
      >
        <CrIcon name={icon} size={20} /> <span className="flex-1">{label}</span>
        {keys && <span className="text-[12px] text-[#9b9e9d]">{keys}</span>}
      </button>
    );
    const groups = (st?.groups ?? []).filter((g) => g.id !== tab.group);
    return (
      <div ref={fitRef} className="cr-share">
        {r("v:add", "New tab to the right", () => invoke("tab_new", {}), "Ctrl+T")}
        {!tab.pinned && (
          <button className="cr-menu-row" onClick={() => setGroupsOpen(!groupsOpen)}>
            <CrIcon name="v:new_group" size={20} /> <span className="flex-1">Add tab to group</span>
            <CrIcon name={groupsOpen ? "arrowUp" : "v:submenu_arrow"} size={18} />
          </button>
        )}
        {groupsOpen && (
          <div className="cr-menu-sub">
            {r("v:new_group", "New group", () => invoke("group_new", { tabs: [tab.id] }))}
            {groups.map((g) => (
              <button
                key={g.id}
                className="cr-menu-row"
                onClick={() => {
                  invoke("tab_group", { id: tab.id, group: g.id });
                  close();
                }}
              >
                <span style={{ color: groupHex(g.color) }}>
                  <CrIcon name="v:tab_groups" size={20} />
                </span>
                <span className="flex-1 truncate">{g.name || "Unnamed group"}</span>
              </button>
            ))}
          </div>
        )}
        {!tab.pinned && tab.group ? r("v:ungroup", "Remove from group", () => invoke("tab_group", { id: tab.id, group: null })) : null}
        {others.map((w) => (
          <span key={w.id}>{r("v:move_group", `Move tab to ${w.name}`, () => invoke("tab_workspace", { id: tab.id, workspace: w.id }))}</span>
        ))}
        <div className="cr-menu-sep" />
        {r("v:refresh", "Reload", () => invoke("nav", { id: tab.id, action: "reload" }), "Ctrl+R")}
        {r("v:tab", "Duplicate", () => invoke("tab_duplicate", { id: tab.id }))}
        {r(tab.pinned ? "v:keep_off" : "v:keep", tab.pinned ? "Unpin" : "Pin", () => invoke("tab_pin", { id: tab.id }))}
        {r("v:volume_up", tab.muted ? "Unmute site" : "Mute site", () => invoke("tab_mute", { id: tab.id, muted: !tab.muted }))}
        {canSplit && r("v:split_scene", "Split view with the open tab", () => invoke("tab_split", { other: tab.id }))}
        {(() => {
          // chromium's "compare" (tab compare), done by 4how: the tabs of this group, or this tab and the one you're on
          const pages = (tab.group ? (st?.tabs ?? []).filter((t) => t.group === tab.group) : (st?.tabs ?? []).filter((t) => t.id === tab.id || t.id === st?.active)).filter((t) => /^https?:/.test(t.url)).slice(0, 6);
          if (pages.length < 2) return null;
          return r("v:text_analysis", tab.group ? `Compare the ${pages.length} tabs with 4how` : "Compare with the open tab (4how)", () =>
            invoke("overlay_msg", { msg: { type: "ask", q: `Compare these in a table (price, key specs, pros and cons) and say which fits whom:\n${pages.map((t) => `- ${t.title.slice(0, 80)}: ${t.url.slice(0, 300)}`).join("\n")}` } }),
          );
        })()}
        <div className="cr-menu-sep" />
        {r("v:close", "Close", () => invoke("tab_close", { id: tab.id }), "Ctrl+W")}
        {r("v:close_group", "Close other tabs", () => invoke("tab_close_others", { id: tab.id }))}
        {r("v:arrow_forward", "Close tabs to the right", () => invoke("tab_close_right", { id: tab.id }))}
      </div>
    );
  }
  return (
    <div ref={fitRef} className="p-1.5">
      {/* chrome's tab menu order: new tab + groups, then the tab itself, then closing. eywa's workspaces and split
          view where chrome has its own */}
      {item(<Plus size={15} />, "New tab", () => invoke("tab_new", {}))}
      {!tab.pinned && item(<L.SquarePlus size={15} />, "Add tab to new group", () => invoke("group_new", { tabs: [tab.id] }))}
      {!tab.pinned &&
        (st?.groups ?? [])
          .filter((g) => g.id !== tab.group)
          .slice(0, 4)
          .map((g) => <span key={g.id}>{item(<span className="grp-dot inline-block" style={{ ["--grp" as string]: groupHex(g.color) }} />, `Add to ${g.name || "group"}`, () => invoke("tab_group", { id: tab.id, group: g.id }))}</span>)}
      {!tab.pinned && tab.group ? item(<L.SquareMinus size={15} />, "Remove from group", () => invoke("tab_group", { id: tab.id, group: null })) : null}
      {others.map((w) => (
        <span key={w.id}>{item(<WsIcon name={w.icon} size={15} />, `Move tab to ${w.name}`, () => invoke("tab_workspace", { id: tab.id, workspace: w.id }))}</span>
      ))}
      <div className="my-1 h-px bg-fg/[0.07]" />
      {item(<ArrowCounterClockwise size={15} />, "Reload", () => invoke("nav", { id: tab.id, action: "reload" }))}
      {item(<Copy size={15} />, "Duplicate", () => invoke("tab_duplicate", { id: tab.id }))}
      {item(tab.pinned ? <PushPinSlash size={15} /> : <PushPin size={15} />, tab.pinned ? "Unpin" : "Pin", () => invoke("tab_pin", { id: tab.id }))}
      {item(tab.muted ? <SpeakerHigh size={15} /> : <SpeakerSlash size={15} />, tab.muted ? "Unmute site" : "Mute site", () => invoke("tab_mute", { id: tab.id, muted: !tab.muted }))}
      {canSplit && item(<SquareSplitHorizontal size={15} />, "Split view with the open tab", () => invoke("tab_split", { other: tab.id }))}
      <div className="my-1 h-px bg-fg/[0.07]" />
      {item(<X size={15} />, "Close", () => invoke("tab_close", { id: tab.id }))}
      {item(<Broom size={15} />, "Close other tabs", () => invoke("tab_close_others", { id: tab.id }))}
      {item(<ArrowLineRight size={15} />, "Close tabs to the right", () => invoke("tab_close_right", { id: tab.id }))}
    </div>
  );
}

/** a tab group's own menu (right-click on its label): name, colour, and what to do with it */
function GroupMenu({ g }: { g: TabGroup }) {
  const [gs, setGs] = useSettings();
  const savedList = (((gs as unknown as { custom?: { savedGroups?: { key: string; gid?: number | null; name: string; color: string; urls: { url: string; title: string }[] }[] } })?.custom?.savedGroups) ?? []);
  const isSaved = savedList.some((x) => x.gid === g.id);
  // chromium's "save group": the group stays on the bookmarks bar, also after its tabs are closed
  const toggleSaved = async () => {
    const c = customOf(gs);
    if (isSaved) return setGs({ custom: { ...c, savedGroups: savedList.filter((x) => x.gid !== g.id) } } as unknown as Partial<Settings>);
    const st = await invoke<TabState>("state");
    const urls = st.tabs.filter((t) => t.group === g.id && /^https?:/.test(t.url)).map((t) => ({ url: t.url, title: t.title }));
    setGs({ custom: { ...c, savedGroups: [...savedList, { key: String(Date.now()), gid: g.id, name: g.name, color: g.color, urls }] } } as unknown as Partial<Settings>);
  };
  const [name, setName] = useState(g.name);
  const [color, setColor] = useState(g.color);
  const [count, setCount] = useState<number | null>(null);
  const fitRef = useRef<HTMLDivElement>(null);
  useFit(fitRef, g.id);
  useEffect(() => {
    invoke<TabState>("state")
      .then((st) => setCount(st.tabs.filter((t) => t.group === g.id).length))
      .catch(() => {});
  }, [g.id]);
  const save = (patch: { name?: string; color?: string }) => invoke("group_set", { id: g.id, ...patch }).catch(() => {});
  const act = (fn: () => unknown) => () => {
    fn();
    close();
  };
  const row = (icon: React.ReactNode, label: string, fn: () => unknown, hint?: string, danger?: boolean) => (
    <button className={`row menu-row w-full text-left ${danger ? "text-red-300" : ""}`} onClick={act(fn)}>
      <span className={`menu-ic ${danger ? "!text-red-300" : ""}`}>{icon}</span>
      <span className="flex-1 text-[13px]">{label}</span>
      {hint && <span className="text-[11.5px] text-fg/35">{hint}</span>}
    </button>
  );
  if (crLook())
    // chromium's tab group editor: the name field, the nine colours, then new tab / ungroup / close group
    return (
      <div ref={fitRef} className="cr-grp" style={{ ["--grp" as string]: groupHex(color) }}>
        <div className="px-4 pt-3">
          <label className="cr-field !mt-0">
            <input
              autoFocus
              value={name}
              placeholder="Name this group"
              maxLength={40}
              onChange={(e) => {
                setName(e.target.value);
                save({ name: e.target.value });
              }}
              onKeyDown={(e) => e.key === "Enter" && close()}
            />
          </label>
          <div className="mt-3 flex justify-between">
            {Object.keys(GROUP_COLORS).map((c) => (
              <button
                key={c}
                title={c}
                className={`cr-grp-swatch ${c === color ? "on" : ""}`}
                style={{ ["--grp" as string]: groupHex(c) }}
                onClick={() => {
                  setColor(c);
                  save({ color: c });
                }}
              />
            ))}
          </div>
        </div>
        <div className="cr-menu-sep !mt-3" />
        <button className="cr-menu-row" onClick={() => toggleSaved()}>
          <CrIcon name="v:bookmarks" size={20} /> <span className="flex-1">Save group</span>
          <Switch on={isSaved} label="Save group" onChange={() => {}} />
        </button>
        <button className="cr-menu-row" onClick={act(() => invoke("group_tab_new", { id: g.id }))}>
          <CrIcon name="v:new_tab_in_group" size={20} /> New tab in group
        </button>
        <button className="cr-menu-row" onClick={act(() => invoke("group_set", { id: g.id, collapsed: !g.collapsed }))}>
          <CrIcon name={g.collapsed ? "arrowDown" : "arrowUp"} size={20} /> {g.collapsed ? "Expand group" : "Collapse group"}
        </button>
        <button className="cr-menu-row" onClick={act(() => invoke("group_ungroup", { id: g.id }))}>
          <CrIcon name="v:ungroup" size={20} /> Ungroup
        </button>
        <button className="cr-menu-row" onClick={act(() => invoke("group_close", { id: g.id }))}>
          <CrIcon name="v:close_group" size={20} /> Close group
          {count ? <span className="ml-auto text-[12px] text-[#9b9e9d]">{`${count} tab${count === 1 ? "" : "s"}`}</span> : null}
        </button>
      </div>
    );
  return (
    <div ref={fitRef} className="grp-menu p-3" style={{ ["--grp" as string]: groupHex(color) }}>
      <div className="grp-head">
        Tab group
        <span className="ml-auto font-medium normal-case tracking-normal text-fg/40">{count != null ? `${count} tab${count === 1 ? "" : "s"}` : ""}</span>
      </div>
      <label className="cfield !h-10">
        <input
          autoFocus
          value={name}
          placeholder="Name this group"
          maxLength={40}
          onChange={(e) => {
            setName(e.target.value);
            save({ name: e.target.value });
          }}
          onKeyDown={(e) => e.key === "Enter" && close()}
        />
      </label>
      <div className="mt-3 flex justify-between px-0.5">
        {Object.keys(GROUP_COLORS).map((c) => (
          <button
            key={c}
            title={c}
            className={`grp-swatch ${c === color ? "on" : ""}`}
            style={{ ["--grp" as string]: groupHex(c) }}
            onClick={() => {
              setColor(c);
              save({ color: c });
            }}
          >
            {c === color && <L.Check size={12} strokeWidth={3.2} />}
          </button>
        ))}
      </div>
      <div className="menu-sep !mx-0 !my-2.5" />
      {row(<L.SquarePlus size={16} />, "New tab in group", () => invoke("group_tab_new", { id: g.id }))}
      {row(g.collapsed ? <L.ChevronsLeftRight size={16} /> : <L.ChevronsRightLeft size={16} />, g.collapsed ? "Open group" : "Fold group", () => invoke("group_set", { id: g.id, collapsed: !g.collapsed }), "click the label")}
      <div className="menu-sep !mx-0 !my-1.5" />
      {row(<L.Ungroup size={16} />, "Ungroup", () => invoke("group_ungroup", { id: g.id }))}
      {row(<L.Trash2 size={16} />, "Close group", () => invoke("group_close", { id: g.id }), count ? `${count} tab${count === 1 ? "" : "s"}` : undefined, true)}
    </div>
  );
}

/** right-click on a saved group on the bookmarks bar: its tabs, open them, or forget the group */
function SavedGroupMenu({ g }: { g: { key: string; name: string; color: string; urls: { url: string; title: string }[] } }) {
  const [settings, setSettings] = useSettings();
  const box = useRef<HTMLDivElement>(null);
  useFit(box, g.key);
  const del = () => {
    const c = customOf(settings);
    const list = ((c as unknown as { savedGroups?: { key: string }[] }).savedGroups ?? []).filter((x) => x.key !== g.key);
    setSettings({ custom: { ...c, savedGroups: list } } as unknown as Partial<Settings>);
    close();
  };
  return (
    <div ref={box} className="cr-share">
      {g.urls.slice(0, 8).map((u) => (
        <button key={u.url} className="cr-menu-row" onClick={() => (invoke("tab_new", { url: u.url }), close())}>
          <Favicon url={u.url} size={16} /> <span className="truncate">{u.title || u.url}</span>
        </button>
      ))}
      <div className="cr-menu-sep" />
      <button className="cr-menu-row" onClick={() => (g.urls.forEach((u, i) => invoke("tab_new", { url: u.url, background: i > 0 })), close())}>
        <CrIcon name="v:new_tab_in_group" size={20} /> Open all tabs
      </button>
      <button className="cr-menu-row" onClick={del}>
        <CrIcon name="delete" size={20} /> Delete group
      </button>
    </div>
  );
}

/** chrome's performance bubble: this tab's memory and cpu, what the memory saver freed, keep this site active,
 * the memory saver itself, and sleeping the other tabs now */
function PerfPanel() {
  type Perf = { memory: number | null; cpu: number | null; asleep: number; freed: number; total: number; host: string; keep: boolean; saver: boolean };
  const [p, setP] = useState<Perf | null>(null);
  const [settings, setSettings] = useSettings();
  const [slept, setSlept] = useState<number | null>(null);
  const box = useRef<HTMLDivElement>(null);
  useFit(box, `${!!p}-${slept}`);
  const load = () => invoke<Perf>("perf_info", { id: null }).then(setP).catch(() => {});
  useEffect(() => {
    load();
    const t = setInterval(load, 2000);
    return () => clearInterval(t);
  }, []);
  const mb = (b: number) => (b >= 1024 ** 3 ? `${(b / 1024 ** 3).toFixed(2)} GB` : `${Math.round(b / 1024 / 1024)} MB`);
  const setKeep = (on: boolean) => {
    if (!p?.host) return;
    const list = new Set(settings?.keep_active ?? []);
    on ? list.add(p.host) : list.delete(p.host);
    setSettings({ keep_active: [...list] } as Partial<Settings>);
    setP({ ...p, keep: on });
  };
  return (
    <div ref={box} className="cr-dlg !h-auto">
      <div className="cr-dlg-head">
        <CrIcon name="v:speedometer" size={22} className="text-[var(--accent)]" />
        <p className="cr-dlg-title flex-1">Performance</p>
        <button className="cr-dlg-x" title="Close" onClick={close}>
          <CrIcon name="v:close" size={18} />
        </button>
      </div>
      <div className="cr-perf-grid">
        <div>
          <p className="cr-perf-num">{p?.memory != null ? mb(p.memory) : "…"}</p>
          <p className="cr-perf-label">This tab's memory</p>
        </div>
        <div>
          <p className="cr-perf-num">{p?.cpu != null ? `${p.cpu} %` : "…"}</p>
          <p className="cr-perf-label">This tab's CPU</p>
        </div>
        <div>
          <p className="cr-perf-num">{p ? mb(p.freed) : "…"}</p>
          <p className="cr-perf-label">{p ? `Freed by ${p.asleep} inactive tab${p.asleep === 1 ? "" : "s"}` : "Freed"}</p>
        </div>
        <div>
          <p className="cr-perf-num">{p ? mb(p.total) : "…"}</p>
          <p className="cr-perf-label">Eywa Chromium in total</p>
        </div>
      </div>
      <button className="cr-perf-row" onClick={() => setSettings({ memory_saver: !(settings?.memory_saver ?? false) } as Partial<Settings>)}>
        <span className="flex-1 text-left">
          <span className="block text-[13.5px] text-white">Memory Saver</span>
          <span className="block text-[12px] text-[#9b9e9d]">Inactive tabs go to sleep and free memory</span>
        </span>
        <Switch on={!!settings?.memory_saver} label="Memory Saver" onChange={() => {}} />
      </button>
      {p?.host && (
        <button className="cr-perf-row" onClick={() => setKeep(!p.keep)}>
          <span className="flex-1 text-left">
            <span className="block text-[13.5px] text-white">Always keep {p.host} active</span>
            <span className="block text-[12px] text-[#9b9e9d]">It never goes to sleep</span>
          </span>
          <Switch on={p.keep} label="Keep active" onChange={() => {}} />
        </button>
      )}
      <div className="cr-dlg-buttons !mt-4">
        <button className="cr-btn" onClick={() => (invoke("tab_new", { url: "eywa://settings/performance" }), close())}>
          Settings
        </button>
        <button className="cr-btn primary" onClick={() => invoke<number>("sleep_others").then((n) => (setSlept(n), load()))}>
          {slept != null ? `${slept} tab${slept === 1 ? "" : "s"} put to sleep` : "Sleep other tabs now"}
        </button>
      </div>
    </div>
  );
}

/** chromium's right-click menu for a bookmark on the bookmarks bar */
function BookmarkMenu({ b }: { b: { id: number; url: string; title: string } }) {
  const box = useRef<HTMLDivElement>(null);
  useFit(box, b.id);
  const [settings, setSettings] = useSettings();
  const act = (fn: () => unknown) => () => {
    fn();
    close();
  };
  return (
    <div ref={box} className="cr-share">
      <button className="cr-menu-row" onClick={act(() => invoke("tab_new", { url: b.url }))}>
        <CrIcon name="v:tab" size={20} /> Open in new tab
      </button>
      <button className="cr-menu-row" onClick={act(() => invoke("tab_new", { url: b.url, private: true }))}>
        <CrIcon name="v:incognito" size={20} /> Open in private tab
      </button>
      <div className="cr-menu-sep" />
      <button className="cr-menu-row" onClick={() => invoke("overlay_open", { panel: { kind: "bookmark", url: b.url, title: b.title }, x: 240, y: 96, w: 560, h: 250 })}>
        <CrIcon name="v:edit" size={20} /> Edit…
      </button>
      <button className="cr-menu-row" onClick={act(() => navigator.clipboard.writeText(b.url).catch(() => {}))}>
        <CrIcon name="v:link" size={20} /> Copy link
      </button>
      <button className="cr-menu-row" onClick={act(() => invoke("bookmark_delete", { id: b.id }))}>
        <CrIcon name="delete" size={20} /> Delete
      </button>
      <div className="cr-menu-sep" />
      <button className="cr-menu-row" onClick={act(() => invoke("tab_new", { url: "eywa://bookmarks" }))}>
        <CrIcon name="v:bookmarks" size={20} /> Bookmark manager
      </button>
      <button className="cr-menu-row" onClick={act(() => setSettings({ show_bookmarks_bar: !(settings?.show_bookmarks_bar ?? true) }))}>
        <CrIcon name="v:check_circle" size={20} /> Show bookmarks bar
      </button>
    </div>
  );
}

/** chromium's menu for the free part of the tab bar */
function StripMenu() {
  const box = useRef<HTMLDivElement>(null);
  useFit(box, "strip");
  const run = (name: string) => () => {
    invoke("overlay_msg", { msg: { type: "run", name } });
    close();
  };
  const bookmarkAll = async () => {
    close();
    const [st, marks] = await Promise.all([invoke<TabState>("state"), invoke<{ url: string }[]>("bookmarks").catch(() => [])]);
    const have = new Set(marks.map((m) => m.url));
    for (const t of st.tabs) if (/^https?:/.test(t.url) && !have.has(t.url) && !t.private) await invoke("bookmark_toggle", { url: t.url, title: t.title }).catch(() => {});
  };
  return (
    <div ref={box} className="cr-share">
      <button className="cr-menu-row" onClick={run("new-tab")}>
        <CrIcon name="v:add" size={20} /> New tab <span className="ml-auto text-[12px] text-[#9b9e9d]">Ctrl+T</span>
      </button>
      <button className="cr-menu-row" onClick={run("reopen-tab")}>
        <CrIcon name="v:history" size={20} /> Reopen closed tab <span className="ml-auto text-[12px] text-[#9b9e9d]">Ctrl+Shift+T</span>
      </button>
      <div className="cr-menu-sep" />
      <button className="cr-menu-row" onClick={bookmarkAll}>
        <CrIcon name="v:bookmark_all" size={20} /> Bookmark all tabs…
      </button>
      <button className="cr-menu-row" onClick={run("tab-search")}>
        <CrIcon name="v:tab_search" size={20} /> Search tabs <span className="ml-auto text-[12px] text-[#9b9e9d]">Ctrl+Shift+A</span>
      </button>
    </div>
  );
}

/** the tab groups button left of the tabs: make one, or jump to one */
function GroupsPanel() {
  const [st, setSt] = useState<TabState | null>(null);
  const fitRef = useRef<HTMLDivElement>(null);
  useFit(fitRef, st?.groups?.length ?? 0);
  useEffect(() => {
    invoke<TabState>("state").then(setSt).catch(() => {});
  }, []);
  const groups = st?.groups ?? [];
  const [gs, setGs] = useSettings();
  if (crLook()) {
    // chromium's tab groups menu: create one, the open groups, then saved groups that are closed. each group on
    // chromium's group icon in its own colour
    type Saved = { key: string; gid?: number | null; name: string; color: string; urls: { url: string; title: string }[] };
    const saved = (((gs as unknown as { custom?: { savedGroups?: Saved[] } })?.custom?.savedGroups) ?? []) as Saved[];
    const closed = saved.filter((x) => !groups.some((g) => g.id === x.gid || (x.name && g.name === x.name && g.color === x.color)));
    const reopen = async (x: Saved) => {
      close();
      const ids: number[] = [];
      for (const [i, u] of x.urls.entries()) ids.push(await invoke<number>("tab_new", { url: u.url, background: i > 0 }));
      if (!ids.length) return;
      const gid = await invoke<number>("group_new", { tabs: ids });
      await invoke("group_set", { id: gid, name: x.name, color: x.color });
      const c = customOf(gs);
      setGs({ custom: { ...c, savedGroups: saved.map((y) => (y.key === x.key ? { ...y, gid } : y)) } } as unknown as Partial<Settings>);
    };
    const groupRow = (key: string | number, color: string, name: string, sub: string, onClick: () => void) => (
      <button key={key} className="cr-menu-row !h-[48px]" onClick={onClick}>
        <span style={{ color: groupHex(color) }}>
          <CrIcon name="v:tab_groups" size={20} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[13.5px]">{name}</span>
          <span className="block text-[12px] text-[#9b9e9d]">{sub}</span>
        </span>
      </button>
    );
    return (
      <div ref={fitRef} className="cr-share">
        <button
          className="cr-menu-row"
          onClick={() => {
            if (st?.active != null) invoke("group_new", { tabs: [st.active] });
            close();
          }}
        >
          <CrIcon name="v:new_group" size={20} /> <span className="flex-1">Create new tab group</span>
          <span className="text-[12px] text-[#9b9e9d]">Shift+Alt+P</span>
        </button>
        {(groups.length > 0 || closed.length > 0) && <div className="cr-menu-sep" />}
        {groups.map((g) => {
          const tabs = (st?.tabs ?? []).filter((t) => t.group === g.id);
          return groupRow(g.id, g.color, g.name || "Unnamed group", `${tabs.length} tab${tabs.length === 1 ? "" : "s"} · open`, () => {
            invoke("group_set", { id: g.id, collapsed: false });
            if (tabs[0]) invoke("tab_activate", { id: tabs[0].id });
            close();
          });
        })}
        {closed.map((x) => groupRow(x.key, x.color, x.name || "Saved group", `${x.urls.length} tab${x.urls.length === 1 ? "" : "s"} · saved`, () => void reopen(x)))}
        {groups.length === 0 && closed.length === 0 && <p className="px-4 pb-2 pt-1 text-[12.5px] leading-relaxed text-[#9b9e9d]">Groups keep tabs together under a coloured label. Right-click a tab, or press Shift+Alt+P.</p>}
      </div>
    );
  }
  return (
    <div ref={fitRef} className="menu-root p-1.5">
      <button
        className="row menu-row w-full text-left"
        onClick={() => {
          if (st?.active != null) invoke("group_new", { tabs: [st.active] });
          close();
        }}
      >
        <span className="menu-ic">
          <L.SquarePlus size={16} />
        </span>
        <span className="flex-1 text-[13px]">Create new tab group</span>
        <kbd className="menu-kbd">Shift+Alt+P</kbd>
      </button>
      {groups.length > 0 && <div className="menu-sep" />}
      {groups.map((g) => {
        const tabs = (st?.tabs ?? []).filter((t) => t.group === g.id);
        return (
          <button
            key={g.id}
            className="row menu-row w-full text-left"
            onClick={() => {
              invoke("group_set", { id: g.id, collapsed: false });
              if (tabs[0]) invoke("tab_activate", { id: tabs[0].id });
              close();
            }}
          >
            <span className="menu-ic">
              <span className="grp-dot" style={{ ["--grp" as string]: groupHex(g.color) }} />
            </span>
            <span className="min-w-0 flex-1 truncate text-[13px]">{g.name || "Unnamed group"}</span>
            <span className="text-[11.5px] text-fg/45">{tabs.length}</span>
          </button>
        );
      })}
      {groups.length === 0 && <p className="px-3 pb-2 pt-1 text-[12px] leading-relaxed text-fg/45">Groups keep tabs together under a coloured label. Right-click a tab, or press Shift+Alt+P.</p>}
    </div>
  );
}

/** our right-click menu on a page */
function PageMenu({ t: t0 }: { t: PageTarget }) {
  const t = { ...t0, chromium: inElectron };
  const items = pageMenu(t);
  const [st] = useSettings();
  let copied = "";
  const copy = (text: string, what = "") => {
    copied = what;
    return navigator.clipboard.writeText(text).catch(() => {});
  };
  // the share box with the qr code, right where the menu was
  const qr = (url: string) => invoke("overlay_open", { panel: { kind: "share", url, title: "" }, x: t.x, y: t.y, w: 300 * uiZoom(), h: 444 * uiZoom() });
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
    "copy-highlight": <L.Link size={15} />,
    "translate-sel": <L.Languages size={15} />,
    "ask-link": <FourhowMark size={15} />,
    "ask-img": <FourhowMark size={15} />,
    "ask-sel": <FourhowMark size={15} />,
    "ask-explain": <L.Lightbulb size={15} />,
    "ask-page": <FourhowMark size={15} />,
    "src-tab": <L.ImageUp size={15} />,
    "src-save": <L.Download size={15} />,
    "src-copy": <L.Link size={15} />,
    "src-qr": <L.QrCode size={15} />,
    "page-qr": <L.QrCode size={15} />,
    "page-save": <L.FileDown size={15} />,
    pip: <L.PictureInPicture2 size={15} />,
    "spell-add": <L.BookPlus size={15} />,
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
    if (id.startsWith("spell:")) return invoke("spell_replace", { tab, word: id.slice(6) }).catch(() => {});
    if (id.startsWith("ext:")) return invoke("ext_menu_click", { key: id.slice(4) }).catch(() => {});
    if (id === "translate-para")
      return invoke<string | null>("para_text", { tab, x: t.px, y: t.py })
        .then((txt) => txt && invoke("tab_new", { url: `https://translate.google.com/?sl=auto&tl=${encodeURIComponent(t.translate ?? "en")}&op=translate&text=${encodeURIComponent(txt.slice(0, 4000))}` }))
        .catch(() => {});
    if (id === "read-aloud") return invoke("read_aloud", { tab }).catch(() => {});
    if (id === "qr-read")
      return invoke<string | null>("qr_read", { src: t.src })
        .then((txt) => (txt ? (/^https?:\/\//.test(txt) ? invoke("tab_new", { url: txt }) : copy(txt, "Text from the QR code copied")) : invoke("overlay_msg", { msg: { type: "note", text: "No QR code found in this picture" } })))
        .catch(() => {});
    if (id === "pw-generate") return invoke("pw_generate_fill", { tab }).catch(() => {});
    if (id.startsWith("addr:")) return invoke("addr_fill", { tab, id: Number(id.slice(5)) }).catch(() => {});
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
      case "copy-highlight":
        return copy(highlightUrl(t.page, t.selection), "Link to highlight copied");
      case "translate-sel":
        return invoke("tab_new", { url: `https://translate.google.com/?sl=auto&tl=${encodeURIComponent(t.translate ?? "en")}&op=translate&text=${encodeURIComponent(t.selection.slice(0, 4000))}` });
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
      case "pip":
        return invoke("pip", { tab, x: t.px ?? null, y: t.py ?? null }).catch(() => {});
      case "spell-add":
        return invoke("spell_add", { word: t.misspelled ?? "" }).catch(() => {});
      case "view-source":
        return invoke("tab_new", { url: `view-source:${t.page}` });
      case "page-save":
        return /^https?:/.test(t.page) ? invoke("save_url", { url: t.page }).catch(() => {}) : undefined;
      case "shot":
        return invoke("screenshot", { id: tab });
      case "src-tab":
        return invoke("tab_new", { url: t.src, background: true });
      case "src-copy":
        return copy(t.src, "Address copied");
      case "translate":
        // eywa chromium translates right in the page (google's page translator); the other way through a new tab
        if (!t.translate) return undefined;
        return (inElectron ? invoke<boolean>("translate_page", { id: tab, to: t.translate }).catch(() => false) : Promise.resolve(false)).then((ok) => {
          if (!ok) invoke("tab_new", { url: translateUrl(t.page, t.translate!) });
        });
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
        }).catch((e) => invoke("overlay_open", { panel: { kind: "note", text: String(e) }, x: t.x, y: t.y, w: 300 * uiZoom(), h: 150 * uiZoom() }));
      case "img-lens":
        return invoke("tab_new", { url: `https://lens.google.com/uploadbyurl?url=${encodeURIComponent(t.src)}` });
      case "search":
        return invoke("tab_new", { url: t.selection.trim().slice(0, 300) });
      // 4how in the sidebar, with the question already asked
      case "ask-sel":
      case "ask-explain": {
        const sel = t.selection.trim().slice(0, 300);
        return invoke("overlay_msg", { msg: { type: "ask", q: id === "ask-explain" ? `Explain this simply: "${sel}"` : `What is "${sel}"?` } });
      }
      case "ask-img":
        return invoke("overlay_msg", { msg: { type: "ask", q: `What's in this picture, and where is it from? ${t.src.slice(0, 500)}` } });
      case "ask-link":
        return invoke("overlay_msg", { msg: { type: "ask", q: `Summarize what's on ${t.link.slice(0, 300)}` } });
      case "ask-page":
        return invoke("overlay_msg", { msg: { type: "ask", q: "Summarize this page in a few short points", page: true } });
      case "back":
        return invoke("nav", { id: tab, action: "back" });
      case "forward":
        return invoke("nav", { id: tab, action: "forward" });
      case "reload":
        return invoke("nav", { id: tab, action: "reload" });
      case "reader":
        // eywa chromium: chromium's reading mode in the side panel
        return inElectron && crLook() ? invoke("overlay_msg", { msg: { type: "sidepanel", kind: "reader" } }) : invoke("reader", { id: tab });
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
            disabled={it.off}
            className="row cr-mi h-8 w-full text-left text-[13px] disabled:opacity-45"
            onClick={async () => {
              await act(it.id);
              if (copied && st?.copy_toast !== false) toast(copied, t.x, t.y);
              else close();
            }}
          >
            <span className="grid w-4 shrink-0 place-items-center text-fg/60" style={it.depth ? { marginLeft: it.depth * 16 } : undefined}>
              {it.icon ? <img src={it.icon} alt="" className="size-4" /> : it.checked ? <CrIcon name="check" size={15} /> : icons[it.id]}
            </span>
            <span className="min-w-0 flex-1 truncate">{it.label}</span>
            {it.keys && <span className="text-[11px] text-fg/35">{it.keys}</span>}
          </button>
        ),
      )}
    </div>
  );
}

/** a page's alert / confirm / prompt, in our look */
type PageDialog = { id: number; kind: string; message: string; value: string; site: string; icon?: string | null; url?: string | null };

/** a few stars behind comet popups */
function PopStars() {
  return (
    <div aria-hidden className="pop-stars pointer-events-none absolute inset-0">
      {[
        [9, 18, 0],
        [22, 64, 1.1],
        [80, 14, 2],
        [90, 58, 0.5],
        [64, 30, 1.6],
        [38, 10, 2.6],
      ].map(([l, t, d], i) => (
        <span key={i} className="ai-star" style={{ left: `${l}%`, top: `${t}%`, animationDelay: `${d}s` }} />
      ))}
    </div>
  );
}

/** the site's icon on a turning comet ring, optionally with a small badge (what it wants) */
function SiteOrb({ site, icon, url, badge, size = 52 }: { site: string; icon?: string | null; url?: string | null; badge?: React.ReactNode; size?: number }) {
  return (
    <span className="ext-launch-orb relative" style={{ width: size, height: size, borderRadius: size / 3 }}>
      <span className="ext-launch-tile" style={{ borderRadius: size / 3 - 1.5 }}>
        <Favicon url={url ?? `https://${site}/`} src={icon} size={Math.round(size * 0.42)} />
      </span>
      {badge && <span className="pop-badge">{badge}</span>}
    </span>
  );
}

/** a page tried to open a pop-up by itself: open it, or keep it blocked (and remember that) */
function PopupAsk({ x }: { x: { id: number; tab: number; site: string; target: string; icon?: string | null; url?: string | null } }) {
  const answered = useRef(false);
  const [popAlways, setPopAlways] = useState(false);
  const fitRef = useRef<HTMLDivElement>(null);
  useFit(fitRef, x.id);
  // block (this time), allow once, or always allow on this site
  const answer = (open: boolean, always = false) => {
    if (answered.current) return;
    answered.current = true;
    invoke("popup_answer", { id: x.id, open, always }).catch(() => {});
    close();
  };
  // going away without a click isn't "block": rust drops an unanswered question when the next one comes
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && answer(false);
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, []);
  let where = x.target;
  try {
    const u = new URL(x.target);
    where = u.host + (u.pathname.length > 1 ? u.pathname : "");
  } catch {
    /* */
  }
  if (crLook())
    // chromium's "pop-ups blocked" bubble: the blocked window as a link, allow always / keep blocking, done
    return (
      <div ref={fitRef} className="cr-dlg !h-auto">
        <div className="cr-dlg-head">
          <p className="cr-dlg-title">Pop-ups blocked</p>
          <button className="cr-dlg-x" title="Close" onClick={() => answer(false)}>
            <CrIcon name="v:close" size={18} />
          </button>
        </div>
        <p className="cr-dlg-sub">The following pop-up was blocked on this page:</p>
        <button className="cr-link-row" title={x.target} onClick={() => answer(true)}>
          <CrIcon name="v:open_in_new" size={16} />
          <span className="truncate">{where}</span>
        </button>
        <CrRadios
          value={popAlways ? "allow" : "block"}
          set={(v) => setPopAlways(v === "allow")}
          options={[
            ["allow", `Always allow pop-ups and redirects from ${x.site}`],
            ["block", "Continue blocking"],
          ]}
        />
        <div className="cr-dlg-buttons">
          <button className="cr-btn" onClick={() => (invoke("tab_new", { url: `eywa://settings/site?host=${encodeURIComponent(x.site)}` }), answer(false))}>
            Manage
          </button>
          <button className="cr-btn primary" autoFocus onClick={() => (popAlways ? answer(true, true) : answer(false))}>
            Done
          </button>
        </div>
      </div>
    );
  return (
    <div ref={fitRef} className="ext-launch relative flex flex-col overflow-hidden px-5 pb-4 pt-5">
      <PopStars />
      <div className="relative flex items-center gap-3.5">
        <SiteOrb site={x.site} icon={x.icon} url={x.url} size={46} badge={<L.AppWindow size={11} strokeWidth={2.4} />} />
        <div className="min-w-0 flex-1">
          <p className="font-serif text-[20px] leading-tight text-white">Pop-up blocked</p>
          <p className="mt-0.5 truncate text-[12.5px] text-white/55">
            <span className="font-medium text-white/85">{x.site}</span> tried to open a window by itself.
          </p>
        </div>
      </div>
      <div className="relative mt-3.5 flex items-center gap-2.5 rounded-xl bg-white/[0.05] px-3 py-2 ring-1 ring-white/[0.08]">
        <L.Link2 size={14} className="shrink-0 text-white/45" />
        <span className="min-w-0 flex-1 truncate text-[12px] text-white/70" title={x.target} data-no-tr>
          {where}
        </span>
      </div>
      <div className="relative mt-4 grid grid-cols-3 gap-2">
        <button className="ext-launch-no !px-2 !text-[12.5px]" onClick={() => answer(false)}>
          Block
        </button>
        <button className="ext-launch-no !px-2 !text-[12.5px]" autoFocus onClick={() => answer(true)}>
          Allow once
        </button>
        <button className="ext-launch-go !px-2 !text-[12.5px]" onClick={() => answer(true, true)}>
          Always allow
        </button>
      </div>
      <p className="relative mt-2.5 text-center text-[11.5px] text-white/40">{`Change it later in the site settings of ${x.site}.`}</p>
    </div>
  );
}

/** the page says "turn off your ad blocker": shields down for this site (it reloads), keep them, or never ask here */
function AdWall({ x }: { x: { tab: number; site: string; icon?: string | null; url?: string | null } }) {
  const fitRef = useRef<HTMLDivElement>(null);
  useFit(fitRef, x.site);
  const [never, setNever] = useState(false);
  const done = (off: boolean) => {
    if (off) invoke("shields_site", { site: x.site, on: false }).catch(() => {});
    else if (never) invoke("adwall_never", { site: x.site }).catch(() => {});
    close();
  };
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, []);
  return (
    <div ref={fitRef} className="ext-launch relative flex flex-col overflow-hidden px-5 pb-4 pt-5">
      <PopStars />
      <div className="relative flex items-center gap-3.5">
        <SiteOrb site={x.site} icon={x.icon} url={x.url} size={46} badge={<IShield size={11} />} />
        <div className="min-w-0 flex-1">
          <p className="font-serif text-[20px] leading-tight text-white">Ad blocker spotted</p>
          <p className="mt-0.5 text-[12.5px] leading-snug text-white/55">
            <span className="font-medium text-white/85">{x.site}</span> asks you to turn it off.
          </p>
        </div>
      </div>
      <p className="relative mt-3.5 text-[12.5px] leading-relaxed text-white/65">Lower the shields for this site and the page reloads with its ads. Every other site stays protected.</p>
      <label className="relative mt-3 flex cursor-pointer items-center gap-2.5 rounded-xl bg-white/[0.05] px-3 py-2 text-[12.5px] text-white/75 ring-1 ring-white/[0.08]">
        <span className="flex-1">Don't ask again on this site</span>
        <Switch on={never} onChange={setNever} />
      </label>
      <div className="relative mt-4 grid grid-cols-2 gap-2">
        <button className="ext-launch-no !px-2 !text-[12.5px]" onClick={() => done(false)}>
          Keep shields up
        </button>
        <button className="ext-launch-go !px-2 !text-[12.5px]" autoFocus onClick={() => done(true)}>
          Turn off here
        </button>
      </div>
    </div>
  );
}

/** this page is in another language: translate it (through google translate), every time we ask */
function TranslateOffer({ x }: { x: { tab: number; lang: string; url: string; host: string; icon?: string | null } }) {
  return crLook() ? <CrTranslate x={x} /> : <OwnTranslate x={x} />;
}

/** chromium's translate bubble (eywa chromium): the two languages as tabs, ⋮ with the "never" choices, × */
function CrTranslate({ x }: { x: { tab: number; lang: string; url: string; host: string; icon?: string | null } }) {
  const [settings, setSettings] = useSettings();
  const fitRef = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<"ask" | "busy" | "done" | "error">("ask");
  const [menu, setMenu] = useState(false);
  const [picking, setPicking] = useState(false);
  useFit(fitRef, `${x.url}${state}${picking}${menu}`);
  const ui = document.documentElement.lang || "en";
  const name = (code: string) => {
    try {
      return new Intl.DisplayNames([ui], { type: "language" }).of(code) ?? code;
    } catch {
      return code;
    }
  };
  const [to, setTo] = useState(settings?.translate_to || "en");
  const answered = useRef(false);
  const never = (kind: "lang" | "site" | "later", v: string) => {
    answered.current = true;
    invoke("translate_never", { kind, value: v }).catch(() => {});
    close();
  };
  useEffect(
    () => () => {
      if (!answered.current) invoke("translate_never", { kind: "later", value: x.host }).catch(() => {});
    },
    [x.host],
  );
  const go = async (lang: string) => {
    answered.current = true;
    setTo(lang);
    setState("busy");
    const ok = await (inElectron ? invoke<boolean>("translate_page", { id: x.tab, to: lang }).catch(() => false) : Promise.resolve(false));
    if (!ok) {
      invoke("go", { input: translateUrl(x.url, lang) });
      return close();
    }
    setState("done");
  };
  return (
    <div ref={fitRef} className="cr-dlg cr-tr">
      <div className="cr-dlg-head">
        <span className="cr-tr-ic">
          <CrIcon name="v:translate" size={20} />
        </span>
        <div className="cr-tr-tabs" role="tablist">
          <button role="tab" aria-selected={state !== "done"} className={state !== "done" ? "on" : ""} onClick={() => state === "done" && (invoke("nav", { id: x.tab, action: "reload" }), close())}>
            {name(x.lang)}
          </button>
          <button role="tab" aria-selected={state === "done"} className={state === "done" ? "on" : ""} disabled={state === "busy"} onClick={() => state !== "done" && go(to)}>
            {name(to)}
          </button>
        </div>
        <span className="relative">
          <button className="cr-dlg-x" title="Options" onClick={() => setMenu(!menu)}>
            <CrIcon name="v:more_vert" size={20} />
          </button>
          {menu && (
            <span className="cr-menu absolute right-0 top-8 z-30 flex w-[250px] flex-col py-1" onMouseLeave={() => setMenu(false)}>
              <button onClick={() => (setMenu(false), setPicking(true))}>Choose another language</button>
              <button onClick={() => never("lang", x.lang)}>{`Never translate ${name(x.lang)}`}</button>
              <button onClick={() => never("site", x.host)}>Never translate this site</button>
              <button onClick={() => (setMenu(false), invoke("tab_new", { url: "eywa://settings/languages" }), close())}>Language settings</button>
            </span>
          )}
        </span>
        <button className="cr-dlg-x" title="Close" onClick={() => never("later", x.host)}>
          <CrIcon name="v:close" size={20} />
        </button>
      </div>
      {state === "busy" && <p className="cr-tr-line">Translating…</p>}
      {state === "done" && (
        <div className="cr-tr-line flex items-center gap-2">
          <span className="flex-1">{`Page translated to ${name(to)}`}</span>
          <button className="cr-btn !h-8" onClick={() => (invoke("nav", { id: x.tab, action: "reload" }), close())}>
            Show original
          </button>
        </div>
      )}
      {picking && (
        <div className="mt-3 flex items-center gap-2">
          <span className="text-[13px] text-fg/70">Translate to</span>
          <select
            className="cr-input flex-1 !h-8"
            value={to}
            onChange={(e) => {
              setPicking(false);
              setSettings({ translate_to: e.target.value } as Partial<Settings>);
              void go(e.target.value);
            }}
          >
            {LANGUAGES.filter(([c]) => !c.includes("-")).map(([c, en]) => (
              <option key={c} value={c}>
                {en}
              </option>
            ))}
          </select>
        </div>
      )}
    </div>
  );
}

function OwnTranslate({ x }: { x: { tab: number; lang: string; url: string; host: string; icon?: string | null } }) {
  const [settings] = useSettings();
  const fitRef = useRef<HTMLDivElement>(null);
  useFit(fitRef, x.url);
  const ui = document.documentElement.lang || "en";
  const name = (code: string) => {
    try {
      return new Intl.DisplayNames([ui], { type: "language" }).of(code) ?? code;
    } catch {
      return code;
    }
  };
  const to = settings?.translate_to || "en";
  // saved by eywa itself (translate_never), so it sticks: "not here" = never on this site, the language row =
  // never that language, closing it any other way = not again on this site until eywa restarts
  const answered = useRef(false);
  const never = (kind: "lang" | "site" | "later", v: string) => {
    answered.current = true;
    invoke("translate_never", { kind, value: v }).catch(() => {});
    close();
  };
  useEffect(
    () => () => {
      if (!answered.current) invoke("translate_never", { kind: "later", value: x.host }).catch(() => {});
    },
    [x.host]
  );
  return (
    <div ref={fitRef} className="ext-launch relative flex flex-col overflow-hidden px-5 pb-4 pt-5">
      <PopStars />
      <div className="relative flex items-center gap-3.5">
        <span className="tr-orb">
          <L.Languages size={20} strokeWidth={1.8} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="font-serif text-[20px] leading-tight text-white">Translate this page?</p>
          <p className="mt-0.5 truncate text-[12.5px] text-white/55">
            <span className="font-medium text-white/85">{name(x.lang)}</span>
            {" → "}
            <span className="font-medium text-white/85">{name(to)}</span>
          </p>
        </div>
      </div>
      <div className="relative mt-3.5 overflow-hidden rounded-2xl bg-white/[0.04] ring-1 ring-white/[0.08]">
        <button className="tr-row" onClick={() => never("lang", x.lang)}>
          <L.Ban size={14} />
          <span className="min-w-0 flex-1 truncate">{`Never translate ${name(x.lang)}`}</span>
        </button>
        <button className="tr-row" onClick={() => never("site", x.host)}>
          <L.Globe size={14} />
          <span className="min-w-0 flex-1 truncate">{`Never translate ${x.host.replace(/^www\./, "")}`}</span>
        </button>
      </div>
      <div className="relative mt-4 grid grid-cols-2 gap-2.5">
        <button className="ext-launch-no" onClick={() => never("later", x.host)}>
          Not now
        </button>
        <button
          className="ext-launch-go"
          autoFocus
          onClick={() => {
            answered.current = true;
            (inElectron ? invoke<boolean>("translate_page", { to }).catch(() => false) : Promise.resolve(false)).then((ok) => {
              if (!ok) invoke("go", { input: translateUrl(x.url, to) });
            });
            close();
          }}
        >
          Translate
        </button>
      </div>
    </div>
  );
}

const EQ_BANDS = ["32", "64", "125", "250", "500", "1k", "2k", "4k", "8k", "16k"];
const EQ_PRESETS: [string, number[]][] = [
  ["Flat", [0, 0, 0, 0, 0, 0, 0, 0, 0, 0]],
  ["Bass boost", [7, 6, 4, 2, 0, 0, 0, 0, 0, 0]],
  ["Vocals", [-2, -1, 0, 2, 4, 4, 3, 1, 0, -1]],
  ["Treble", [0, 0, 0, 0, 0, 1, 3, 5, 6, 7]],
  ["Rock", [5, 4, 2, -1, -2, -1, 2, 3, 4, 4]],
  ["Loud", [5, 4, 1, 0, -1, 0, 1, 3, 4, 5]],
  ["Lo-fi", [3, 2, 1, 0, -2, -3, -4, -6, -9, -12]],
];
type EqCfg = { on: boolean; bands: number[]; gain: number };

/** eywa's own equalizer, like an extension: ten bands, presets, and a volume boost for every tab */
function Equalizer() {
  const [settings] = useSettings();
  // its look follows make it yours → panels and pop-ups, like downloads and extensions
  const look = useLooks().panel;
  const saved = (customOf(settings) as { eq?: Partial<EqCfg> }).eq;
  const [cfg, setCfg] = useState<EqCfg>({ on: saved?.on ?? false, bands: saved?.bands ?? Array(10).fill(0), gain: saved?.gain ?? 1 });
  const loaded = useRef(false);
  useEffect(() => {
    if (!loaded.current && saved) {
      loaded.current = true;
      setCfg({ on: saved.on ?? false, bands: saved.bands ?? Array(10).fill(0), gain: saved.gain ?? 1 });
    }
  }, [saved]);
  const frame = useRef(0);
  const put = (next: EqCfg) => {
    setCfg(next);
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(() => invoke("eq_apply", { cfg: next }).catch(() => {}));
  };
  const preset = EQ_PRESETS.find(([, b]) => b.every((v, i) => v === Math.round(cfg.bands[i])))?.[0];
  // the curve through the ten bands, drawn behind the sliders
  const W = 316,
    H = 150;
  const pts = cfg.bands.map((v, i) => [((i + 0.5) * W) / 10, H * (0.5 - (v / 12) * 0.4)]);
  let d = `M ${pts[0][0]} ${pts[0][1]}`;
  for (let i = 1; i < pts.length; i++) {
    const [x0, y0] = pts[i - 1];
    const [x1, y1] = pts[i];
    const mx = (x0 + x1) / 2;
    d += ` C ${mx} ${y0}, ${mx} ${y1}, ${x1} ${y1}`;
  }
  const drag = (i: number) => (e: React.PointerEvent<HTMLDivElement>) => {
    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    const set = (y: number) => {
      const r = el.getBoundingClientRect();
      const v = Math.round(((r.top + r.height / 2 - y) / (r.height / 2)) * 12);
      const bands = [...cfg.bands];
      bands[i] = Math.max(-12, Math.min(12, v));
      cfg.bands = bands;
      put({ ...cfg, on: true, bands });
    };
    set(e.clientY);
    const move = (ev: PointerEvent) => set(ev.clientY);
    const up = () => {
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
    };
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
  };
  // presets: step through them with the arrows (no wall of buttons)
  const pi = preset ? EQ_PRESETS.findIndex(([n]) => n === preset) : -1;
  const step = (d: number) => {
    const n = ((pi < 0 ? (d > 0 ? -1 : 0) : pi) + d + EQ_PRESETS.length) % EQ_PRESETS.length;
    put({ ...cfg, on: true, bands: [...EQ_PRESETS[n][1]] });
  };
  return (
    <div className={`eqp ${look === "space" ? "cpanel" : look === "glow" ? "eq-glow" : "eq-plain"} relative flex h-full flex-col overflow-hidden ${cfg.on ? "on" : ""}`}>
      {look === "space" && <PanelSpace />}
      {look === "glow" && <PopStars />}
      <div className="relative flex items-center gap-3 px-4 pb-3 pt-4">
        <L.AudioLines size={22} strokeWidth={2} className="eq-ic" />
        <div className="min-w-0 flex-1">
          <p className="font-serif text-[23px] leading-none text-white">Equalizer</p>
          <p className="mt-1 text-[12px] text-white/50">{cfg.on ? "On for every tab" : "Off"}</p>
        </div>
        <Switch on={cfg.on} label="Equalizer" onChange={(v) => put({ ...cfg, on: v })} />
      </div>
      <div className="eq-sep" />
      <div className="px-4 pt-3">
        <div className="eq-preset flex items-center rounded-xl">
          <button className="eq-arrow" title="Previous preset" onClick={() => step(-1)}>
            <L.ChevronLeft size={16} />
          </button>
          <div className="min-w-0 flex-1 text-center">
            <p key={preset ?? "custom"} className="eq-preset-name truncate font-serif text-[18px] leading-tight text-white">{preset ?? "Custom"}</p>
            <div className="mt-1 flex justify-center gap-1">
              {EQ_PRESETS.map(([n], i) => (
                <span key={n} className={`eq-pip ${i === pi ? "on" : ""}`} />
              ))}
            </div>
          </div>
          <button className="eq-arrow" title="Next preset" onClick={() => step(1)}>
            <L.ChevronRight size={16} />
          </button>
        </div>
        <div className="eq-board relative mt-3 rounded-xl">
          <div className="pointer-events-none absolute left-2 top-0 flex h-[150px] flex-col justify-between py-2 text-[9px] tabular-nums text-white/30" data-no-tr>
            <span>+12</span>
            <span>0</span>
            <span>−12</span>
          </div>
          <svg className="pointer-events-none absolute right-0 top-0" style={{ left: 20, width: "calc(100% - 20px)" }} height={H} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none">
            <defs>
              <linearGradient id="eqfill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor="var(--accent)" stopOpacity="0.3" />
                <stop offset="1" stopColor="var(--accent)" stopOpacity="0" />
              </linearGradient>
            </defs>
            <line x1="0" x2={W} y1={H / 2} y2={H / 2} stroke="rgba(255,255,255,0.07)" />
            <path d={`${d} L ${pts[9][0]} ${H} L ${pts[0][0]} ${H} Z`} fill="url(#eqfill)" opacity={cfg.on ? 1 : 0.25} />
            <defs>
              <linearGradient id="eqline" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0" stopColor="var(--accent)" />
                <stop offset="0.6" stopColor="#bfefff" />
                <stop offset="1" stopColor="#c9a8ff" />
              </linearGradient>
            </defs>
            <path d={d} fill="none" stroke="url(#eqline)" strokeWidth="2" opacity={cfg.on ? 1 : 0.3} style={cfg.on ? { filter: "drop-shadow(0 0 5px rgba(150,220,255,0.7))" } : undefined} />
          </svg>
          <div className="relative ml-5 grid grid-cols-10" style={{ height: H }}>
            {cfg.bands.map((v, i) => (
              <div key={i} className="eq-band" onPointerDown={drag(i)} title={`${EQ_BANDS[i]} Hz: ${v > 0 ? "+" : ""}${v} dB`}>
                <span className="eq-track" />
                <span className="eq-knob" style={{ top: `${50 - (v / 12) * 40}%` }} />
              </div>
            ))}
          </div>
          <div className="ml-5 grid grid-cols-10 pb-2 pt-0.5 text-center text-[9.5px] tabular-nums text-white/35" data-no-tr>
            {EQ_BANDS.map((b) => (
              <span key={b}>{b}</span>
            ))}
          </div>
        </div>
        <div className="mt-3.5 flex items-center gap-3">
          <span className="w-[58px] text-[12.5px] text-white/60">Volume</span>
          <input type="range" min={0} max={400} step={5} value={Math.round(cfg.gain * 100)} onChange={(e) => put({ ...cfg, on: true, gain: Number(e.target.value) / 100 })} className="eq-vol flex-1" style={{ ["--p" as string]: `${(cfg.gain / 4) * 100}%` }} />
          <span className="w-11 text-right text-[12.5px] font-semibold tabular-nums text-white">{Math.round(cfg.gain * 100)}%</span>
        </div>
      </div>
      <div className="mt-auto flex items-end gap-3 px-4 pb-4 pt-3">
        <p className="flex-1 text-[11px] leading-snug text-white/35">Works on YouTube, SoundCloud and most players. Copy-protected music (like Spotify) plays as it is.</p>
        <button className="eq-reset" onClick={() => put({ on: cfg.on, bands: Array(10).fill(0), gain: 1 })}>
          Reset
        </button>
      </div>
    </div>
  );
}

/** alert / confirm / prompt / "leave this site?", comet style */
function Dialog({ d }: { d: PageDialog }) {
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
  // chrome's layout ("site says", the text, the buttons on the right), comet's glass and colours
  return (
    <div className="ext-launch cdlg relative flex h-full flex-col overflow-hidden px-5 pb-4 pt-4">
      <PopStars />
      <div className="relative flex items-center gap-2.5">
        <Favicon url={d.url ?? `https://${d.site}/`} src={d.icon} size={16} />
        <p className="min-w-0 truncate text-[14.5px] font-semibold text-white">{leave ? "Leave site?" : `${d.site || "This page"} says`}</p>
      </div>
      <p className="selectable relative mt-2.5 min-h-0 flex-1 overflow-y-auto whitespace-pre-wrap break-words text-[13.5px] leading-relaxed text-white/80">{leave ? "Changes you made may not be saved." : d.message}</p>
      {d.kind === "prompt" && (
        <label className="cfield relative mt-3">
          <input
            autoFocus
            value={v}
            onChange={(e) => setV(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") answer(true);
            }}
          />
        </label>
      )}
      <div className="relative mt-4 flex justify-end gap-2">
        <button className="cdlg-go" autoFocus={d.kind !== "prompt"} onClick={() => answer(true)}>
          {leave ? "Leave" : "OK"}
        </button>
        {d.kind !== "alert" && (
          <button className="cdlg-no" onClick={() => answer(false)}>
            {leave ? "Cancel" : "Cancel"}
          </button>
        )}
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

type ExternalAsk = { id: number; site: string; app: string; icon?: string | null; url?: string | null };

/** "open roblox player?": a site wants to start an app on your pc. eywa's question instead of edge's */
function External({ x }: { x: ExternalAsk }) {
  const [always, setAlways] = useState(true);
  const extBox = useRef<HTMLDivElement>(null);
  useFit(extBox, x.id);
  const answered = useRef(false);
  const answer = (open: boolean) => {
    if (answered.current) return;
    answered.current = true;
    invoke("external_answer", { id: x.id, open, always: open && always }).catch(() => {});
    close();
  };
  useEffect(() => () => void (answered.current || invoke("external_answer", { id: x.id, open: false, always: false }).catch(() => {})), []);
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === "Escape") answer(false);
      if (e.key === "Enter") answer(true);
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [always]);
  if (crLook())
    // chromium's external protocol dialog: open the app?, who asks, always allow, cancel / open
    return (
      <div ref={extBox} className="cr-dlg !h-auto">
        <div className="cr-dlg-head">
          <p className="cr-dlg-title">Open {x.app}?</p>
          <button className="cr-dlg-x" title="Close" onClick={() => answer(false)}>
            <CrIcon name="v:close" size={18} />
          </button>
        </div>
        <p className="cr-dlg-sub !text-[13px]">{x.site || "This site"} wants to open this application.</p>
        <label className="cr-checkrow">
          <input type="checkbox" checked={always} onChange={(e) => setAlways(e.target.checked)} />
          <span>Always allow {x.site || "this site"} to open links of this type in the associated app</span>
        </label>
        <div className="cr-dlg-buttons">
          <button className="cr-btn" onClick={() => answer(false)}>
            Cancel
          </button>
          <button className="cr-btn primary" autoFocus onClick={() => answer(true)}>
            Open {x.app}
          </button>
        </div>
      </div>
    );
  return (
    <div className="ext-launch relative flex h-full flex-col overflow-hidden px-6 pb-5 pt-6">
      <div aria-hidden className="pointer-events-none absolute inset-0">
        {[
          [9, 18, 0],
          [22, 64, 1.1],
          [80, 14, 2],
          [90, 58, 0.5],
          [64, 30, 1.6],
          [38, 10, 2.6],
        ].map(([l, t, d], i) => (
          <span key={i} className="ai-star" style={{ left: `${l}%`, top: `${t}%`, animationDelay: `${d}s` }} />
        ))}
      </div>
      {/* the site (its real icon), a comet flying over to the app (a little window with the same icon) */}
      <div className="relative flex items-center justify-center gap-3">
        <span className="ext-launch-orb">
          <span className="ext-launch-tile">
            <Favicon url={x.url ?? `https://${x.site}/`} src={x.icon} size={26} />
          </span>
        </span>
        <span className="ext-launch-path">
          <span className="ext-launch-comet" />
        </span>
        <span className="ext-launch-win">
          <span className="ext-launch-bar">
            <i />
            <i />
            <i />
          </span>
          <span className="grid flex-1 place-items-center">
            <Favicon url={x.url ?? `https://${x.site}/`} src={x.icon} size={20} />
          </span>
        </span>
      </div>
      <p className="relative mt-4 text-center font-serif text-[23px] leading-tight text-white">Open {x.app}?</p>
      <p className="relative mt-1 text-center text-[12.5px] text-white/55">
        <span className="font-medium text-white/85">{x.site || "This site"}</span> wants to open an app on your PC.
      </p>
      <button className="ext-launch-always relative mt-4 flex items-center gap-3 rounded-2xl px-3.5 py-2.5 text-left" onClick={() => setAlways(!always)}>
        <span className="min-w-0 flex-1 text-[12.5px] text-white/75">Always allow for {x.site || "this site"}</span>
        <Switch on={always} label="Always allow" onChange={() => {}} />
      </button>
      <div className="relative mt-auto grid grid-cols-2 gap-2.5 pt-4">
        <button className="ext-launch-no" onClick={() => answer(false)}>
          Cancel
        </button>
        <button className="ext-launch-go" autoFocus onClick={() => answer(true)}>
          Open
        </button>
      </div>
    </div>
  );
}

const PERM_BADGE: Record<string, typeof L.Camera> = { camera: L.Video, microphone: L.Mic, location: L.MapPin, notifications: L.Bell, sensors: L.Activity, downloads: L.Download, files: L.FilePen, fonts: L.Type, midi: L.Piano, windows: L.AppWindow };

const PERM_WHAT: Record<string, string> = {
  camera: "Use your cameras",
  microphone: "Use your microphones",
  location: "Know your location",
  notifications: "Show notifications",
  sensors: "Use your motion sensors",
  downloads: "Download multiple files",
  files: "Edit files on your device",
  fonts: "Use your computer's fonts",
  midi: "Control and reprogram your MIDI devices",
  windows: "Manage windows on all your displays",
  other: "Use a feature of your device",
};

/** "camera?", "location?" …: chrome's question (site wants to …, three answers), comet's look */
function Permission({ p }: { p: { id: number; kind: string; site: string; icon?: string | null; url?: string | null } }) {
  const answered = useRef(false);
  const answer = (allow: boolean, remember: boolean) => {
    if (answered.current) return;
    answered.current = true;
    invoke("permission_answer", { id: p.id, allow, remember, site: p.site, kind: p.kind });
    close();
  };
  useEffect(() => () => void (answered.current || invoke("permission_answer", { id: p.id, allow: false, remember: false, site: p.site, kind: p.kind }).catch(() => {})), []);
  useEffect(() => {
    const f = (e: KeyboardEvent) => e.key === "Escape" && answer(false, false);
    window.addEventListener("keydown", f);
    return () => window.removeEventListener("keydown", f);
  });
  const Badge = PERM_BADGE[p.kind] ?? L.KeyRound;
  if (crLook())
    // chromium's permission prompt: "<site> wants to", what, then its three buttons stacked
    return (
      <div className="cr-perm">
        <div className="flex items-start gap-2">
          <p className="min-w-0 flex-1 text-[14px] leading-snug">
            <b className="font-medium">{p.site || "This site"}</b> wants to
          </p>
          <button className="ib !h-7 !w-7 -mr-1 -mt-1" title="Close" onClick={() => answer(false, false)}>
            <CrIcon name="v:close" size={16} />
          </button>
        </div>
        <p className="mt-3 flex items-center gap-3 text-[13px] text-[#c7c7c7]">
          <Badge size={18} /> {PERM_WHAT[p.kind] ?? PERM_WHAT.other}
        </p>
        <div className="mt-auto flex flex-col gap-2 pt-4">
          <button className="cr-btn !h-9 w-full justify-center" onClick={() => answer(true, true)}>
            Allow while visiting the site
          </button>
          <button className="cr-btn !h-9 w-full justify-center" onClick={() => answer(true, false)}>
            Allow this time
          </button>
          <button className="cr-btn !h-9 w-full justify-center" onClick={() => answer(false, true)}>
            Never allow
          </button>
        </div>
      </div>
    );
  return (
    <div className="ext-launch cperm relative flex h-full flex-col overflow-hidden px-4 pb-4 pt-4">
      <PopStars />
      <div className="relative flex items-start gap-2">
        <p className="min-w-0 flex-1 text-[14px] leading-snug text-white">
          <b className="font-semibold">{p.site || "This site"}</b> wants to
        </p>
        <button className="ib !h-6 !w-6 -mr-1 -mt-0.5" title="Close" onClick={() => answer(false, false)}>
          <L.X size={14} />
        </button>
      </div>
      <div className="relative mt-3 flex items-center gap-3 text-[13px] text-white/80">
        <span className="cperm-ic">
          <Badge size={16} />
        </span>
        {PERM_WHAT[p.kind] ?? PERM_WHAT.other}
      </div>
      <div className="relative mt-auto flex flex-col gap-2 pt-4">
        <button className="cperm-btn" onClick={() => answer(true, true)}>
          Allow while visiting the site
        </button>
        <button className="cperm-btn" onClick={() => answer(true, false)}>
          Allow this time
        </button>
        <button className="cperm-btn" onClick={() => answer(false, true)}>
          Never allow
        </button>
      </div>
    </div>
  );
}

/** a site's own sign-in box (http basic auth) */
function Auth({ a }: { a: { id: number; site: string; icon?: string | null; url?: string | null } }) {
  const [user, setUser] = useState("");
  const [pw, setPw] = useState("");
  const answered = useRef(false);
  const answer = (ok: boolean) => {
    if (answered.current) return;
    answered.current = true;
    invoke("auth_answer", { id: a.id, ok, user, password: pw });
    close();
  };
  useEffect(() => () => void (answered.current || invoke("auth_answer", { id: a.id, ok: false, user: "", password: "" }).catch(() => {})), []);
  useEffect(() => {
    const f = (e: KeyboardEvent) => e.key === "Escape" && answer(false);
    window.addEventListener("keydown", f);
    return () => window.removeEventListener("keydown", f);
  });
  if (crLook())
    return (
      // chromium's http sign-in dialog: the title, the site, two outlined fields, cancel / sign in on the right
      <form
        className="cr-dlg"
        onSubmit={(e) => {
          e.preventDefault();
          answer(true);
        }}
      >
        <div className="cr-dlg-head">
          <p className="cr-dlg-title">Sign in</p>
          <button type="button" className="cr-dlg-x" title="Close" onClick={() => answer(false)}>
            <CrIcon name="v:close" size={18} />
          </button>
        </div>
        <p className="cr-dlg-sub">{a.url ?? a.site}</p>
        {a.url?.startsWith("http:") && <p className="cr-dlg-sub !mt-1">Your connection to this site isn't private</p>}
        <label className="cr-field">
          <span>Username</span>
          <input autoFocus value={user} onChange={(e) => setUser(e.target.value)} autoComplete="username" spellCheck={false} />
        </label>
        <label className="cr-field">
          <span>Password</span>
          <input type="password" value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="current-password" />
        </label>
        <div className="cr-dlg-buttons">
          <button type="button" className="cr-btn" onClick={() => answer(false)}>
            Cancel
          </button>
          <button type="submit" className="cr-btn primary">
            Sign in
          </button>
        </div>
      </form>
    );
  return (
    <form
      className="ext-launch relative flex h-full flex-col overflow-hidden px-6 pb-5 pt-5"
      onSubmit={(e) => {
        e.preventDefault();
        answer(true);
      }}
    >
      <PopStars />
      <div className="relative flex items-center gap-3.5">
        <SiteOrb site={a.site} icon={a.icon} url={a.url} size={46} badge={<L.Lock size={11} />} />
        <div className="min-w-0">
          <p className="truncate font-serif text-[20px] leading-tight text-white">Sign in</p>
          <p className="mt-0.5 truncate text-[12px] text-white/50">{a.site} asks for a username and password</p>
        </div>
      </div>
      <div className="relative mt-4 flex flex-col gap-2">
        <label className="cfield">
          <L.User size={15} />
          <input autoFocus placeholder="Username" value={user} onChange={(e) => setUser(e.target.value)} autoComplete="username" spellCheck={false} />
        </label>
        <label className="cfield">
          <L.Lock size={15} />
          <input type="password" placeholder="Password" value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="current-password" />
        </label>
      </div>
      <div className="relative mt-auto grid grid-cols-2 gap-2.5 pt-4">
        <button type="button" className="ext-launch-no" onClick={() => answer(false)}>
          Cancel
        </button>
        <button type="submit" className="ext-launch-go">
          Sign in
        </button>
      </div>
    </form>
  );
}

/** "save password?" after you signed in: the name can still be changed, the password stays hidden */
function PwSave({ a }: { a: { id: number; tab: number; site: string; user: string; update: boolean; icon?: string | null; url?: string | null } }) {
  const [user, setUser] = useState(a.user);
  const answered = useRef(false);
  const answer = (save: boolean, never = false) => {
    if (answered.current) return;
    answered.current = true;
    invoke("pw_answer", { id: a.id, save, never, user }).catch(() => {});
    close();
  };
  useEffect(() => () => void (answered.current || invoke("pw_answer", { id: a.id, save: false, never: false, user: null }).catch(() => {})), []);
  useEffect(() => {
    const f = (e: KeyboardEvent) => e.key === "Escape" && answer(false);
    window.addEventListener("keydown", f);
    return () => window.removeEventListener("keydown", f);
  });
  if (crLook())
    return (
      // chromium's "save password?" bubble: title with the key and close, username and password fields, where it's
      // kept, then never / save
      <div className="cr-dlg">
        <div className="cr-dlg-head">
          <CrIcon name="v:password_manager" size={20} className="text-[var(--accent)]" />
          <p className="cr-dlg-title flex-1">{a.update ? "Update password?" : "Save password?"}</p>
          <button className="cr-dlg-x" title="Close" onClick={() => answer(false)}>
            <CrIcon name="v:close" size={18} />
          </button>
        </div>
        <label className="cr-field">
          <span>Username</span>
          <input value={user} onChange={(e) => setUser(e.target.value)} spellCheck={false} disabled={a.update} />
        </label>
        <label className="cr-field">
          <span>Password</span>
          <input value="••••••••••" readOnly tabIndex={-1} />
        </label>
        <p className="cr-dlg-sub !mt-3">Passwords are saved to Eywa's password manager on this device, encrypted, only for you.</p>
        <div className="cr-dlg-buttons">
          <button className="cr-btn" onClick={() => answer(false, true)}>
            Never
          </button>
          <button className="cr-btn primary" onClick={() => answer(true)}>
            {a.update ? "Update" : "Save"}
          </button>
        </div>
      </div>
    );
  return (
    <div className="ext-launch relative flex h-full flex-col overflow-hidden px-5 pb-4 pt-5">
      <PopStars />
      <div className="relative flex items-center gap-3.5">
        <SiteOrb site={a.site} icon={a.icon} url={a.url} size={46} badge={<L.KeyRound size={11} />} />
        <div className="min-w-0">
          <p className="font-serif text-[20px] leading-tight text-white">{a.update ? "Update password?" : "Save password?"}</p>
          <p className="mt-0.5 truncate text-[12px] text-white/50">{a.site}</p>
        </div>
      </div>
      <div className="relative mt-4 flex flex-col gap-2">
        <label className="cfield">
          <L.User size={15} />
          <input value={user} onChange={(e) => setUser(e.target.value)} placeholder="Username" spellCheck={false} disabled={a.update} />
        </label>
        <label className="cfield">
          <L.Lock size={15} />
          <input value="••••••••••" readOnly tabIndex={-1} />
          <L.ShieldCheck size={15} className="text-emerald-300/80" />
        </label>
      </div>
      <p className="relative mt-2 text-[11px] text-white/40">Encrypted on this PC, only for you. It never leaves this PC.</p>
      <div className="relative mt-auto grid grid-cols-[auto_1fr_1fr] items-center gap-2 pt-3">
        <button className="px-2 text-[12px] text-white/45 hover:text-white/80" onClick={() => answer(false, true)}>
          Never
        </button>
        <button className="ext-launch-no" onClick={() => answer(false)}>
          Not now
        </button>
        <button className="ext-launch-go" onClick={() => answer(true)}>
          {a.update ? "Update" : "Save"}
        </button>
      </div>
    </div>
  );
}

/** under a login field: your saved logins for the site. one click fills them in */
function PwFill({ f }: { f: { tab: number; site: string; items: { id: number; user: string }[]; icon?: string | null; url?: string | null } }) {
  const fitRef = useRef<HTMLDivElement>(null);
  useFit(fitRef, f.items.length);
  // chromium's password autofill dropdown under the field: one row per saved login (the site's icon, the name,
  // the dots), then "manage passwords". comet's grey card, teal when a row is picked
  return (
    <div ref={fitRef} className="cr-af" role="listbox" aria-label="Saved passwords">
      <div className="cr-af-list">
        {f.items.map((it, i) => (
          <button
            key={it.id}
            role="option"
            aria-selected={i === 0}
            className={`cr-af-row ${i === 0 ? "first" : ""}`}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              invoke("pw_fill", { tab: f.tab, id: it.id }).catch(() => {});
              close();
            }}
          >
            <span className="cr-af-ic">
              <Favicon url={f.url ?? `https://${f.site}/`} src={f.icon} size={20} />
            </span>
            <span className="min-w-0 flex-1 text-left">
              <span className="cr-af-main" data-no-tr>
                {it.user || "(no username)"}
              </span>
              <span className="cr-af-sub">••••••••••</span>
            </span>
          </button>
        ))}
      </div>
      <div className="cr-af-sep" />
      <button
        className="cr-af-foot"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => {
          invoke("tab_new", { url: inElectron ? "eywa://passwords" : "eywa://settings/autofill" });
          close();
        }}
      >
        <CrIcon name="v:password_manager" size={20} /> <span>Manage passwords</span>
      </button>
    </div>
  );
}

/** under a login field: the passkeys windows keeps for this site. picking one asks windows hello for just that one
 * (chromium's passkey dropdown: fingerprint, the account, "passkey · windows hello") */
function PkFill({ f }: { f: { tab: number; site: string; items: { id: string; user: string; display: string }[]; icon?: string | null; url?: string | null } }) {
  const fitRef = useRef<HTMLDivElement>(null);
  useFit(fitRef, f.items.length);
  return (
    <div ref={fitRef} className="cr-af" role="listbox" aria-label="Passkeys">
      <div className="cr-af-list">
        {f.items.map((it, i) => (
          <button
            key={it.id}
            role="option"
            aria-selected={i === 0}
            className={`cr-af-row ${i === 0 ? "first" : ""}`}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              invoke("pk_use", { tab: f.tab, id: it.id }).catch(() => {});
              close();
            }}
          >
            <span className="cr-af-ic">
              <CrIcon name="v:fingerprint" size={20} />
            </span>
            <span className="min-w-0 flex-1 text-left">
              <span className="cr-af-main" data-no-tr>
                {it.user || it.display || f.site}
              </span>
              <span className="cr-af-sub">Passkey · Windows Hello</span>
            </span>
          </button>
        ))}
      </div>
      <div className="cr-af-sep" />
      <button
        className="cr-af-foot"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => {
          invoke("tab_new", { url: inElectron ? "eywa://passwords" : "eywa://settings/autofill" });
          close();
        }}
      >
        <CrIcon name="v:password_manager" size={20} /> <span>Manage passwords and passkeys</span>
      </button>
    </div>
  );
}

/** a site's notification, while eywa is in front: a little comet card top right, gone after a few seconds */
function SiteNote({ n }: { n: { id: number; tab: number; site: string; title: string; body: string; icon?: string | null; url?: string | null } }) {
  const done = useRef(false);
  const finish = (clicked: boolean) => {
    if (done.current) return;
    done.current = true;
    invoke("note_answer", { id: n.id, clicked, tab: n.tab }).catch(() => {});
    close();
  };
  useEffect(() => {
    const t = setTimeout(() => finish(false), 7000);
    return () => {
      clearTimeout(t);
      if (!done.current) invoke("note_answer", { id: n.id, clicked: false, tab: null }).catch(() => {});
    };
  }, []);
  return (
    <div className="note-card win-toast relative flex h-full cursor-pointer flex-col overflow-hidden" onClick={() => finish(true)}>
      <div className="win-toast-head">
        <SiteOrb site={n.site} icon={n.icon} url={n.url} size={16} />
        <span className="min-w-0 flex-1 truncate">{n.site}</span>
        <button className="win-toast-x" title="Close" onClick={(e) => { e.stopPropagation(); finish(false); }}>
          <L.X size={14} />
        </button>
      </div>
      <div className="min-w-0 px-4 pb-3.5">
        <p className="truncate text-[14px] font-semibold">{n.title || n.site}</p>
        {n.body && <p className="mt-0.5 line-clamp-2 text-[13px] leading-snug opacity-75">{n.body}</p>}
      </div>
      <span className="note-time" />
    </div>
  );
}

/** a notification like windows 11 draws its own (the app's icon and name on top, ⋯ and ×, the title, the text, a
 *  picture, buttons). eywa's own news: be the default browser, a download is ready, an update is in */
export type ToastData = { id: string; title: string; body?: string; hero?: "default" | "download" | "update" | null; file?: string | null; actions?: { label: string; cmd: string; args?: Record<string, unknown>; primary?: boolean; remember?: string }[]; ttl?: number; remember?: string };
function WinToast({ t }: { t: ToastData }) {
  const done = useRef(false);
  const finish = () => {
    if (done.current) return;
    done.current = true;
    if (t.remember) {
      try {
        localStorage.setItem(t.remember, String(Date.now()));
      } catch {
        /* fine */
      }
    }
    close();
  };
  useEffect(() => {
    const x = setTimeout(finish, t.ttl ?? 9000);
    return () => clearTimeout(x);
  }, []);
  if (t.hero === "default") return <DefaultToast t={t} finish={finish} />;
  return (
    <div className="note-card win-toast relative flex h-full flex-col overflow-hidden">
      <div className="win-toast-head">
        <CometMark size={15} />
        <span className="min-w-0 flex-1 truncate">Eywa</span>
        <button className="win-toast-x" title="More">
          <L.Ellipsis size={15} />
        </button>
        <button className="win-toast-x" title="Close" onClick={finish}>
          <L.X size={14} />
        </button>
      </div>
      <div className="min-w-0 px-4">
        <p className="text-[14px] font-semibold leading-snug">{t.title}</p>
        {t.body && <p className="mt-0.5 text-[13px] leading-snug opacity-75">{t.body}</p>}
      </div>
      {t.hero && <ToastHero kind={t.hero} file={t.file} />}
      {t.actions?.length ? (
        <div className="mt-auto flex gap-2 px-4 pb-4 pt-3">
          {t.actions.map((a) => (
            <button
              key={a.label}
              className={a.primary ? "win-toast-btn win-toast-btn-main" : "win-toast-btn"}
              onClick={() => {
                if (a.cmd) invoke(a.cmd, a.args ?? {}).catch(() => {});
                finish();
              }}
            >
              {a.label}
            </button>
          ))}
        </div>
      ) : (
        <div className="pb-4" />
      )}
      <span className="note-time" style={{ animationDuration: `${t.ttl ?? 9000}ms` }} />
    </div>
  );
}
/** "open your links with eywa", in the comet look: the teal sky with its orbits, links from other apps
 *  flying into the comet, a teal button. the ⋯ has "don't ask again" */
function DefaultToast({ t, finish }: { t: ToastData; finish: () => void }) {
  const [more, setMore] = useState(false);
  const never = () => {
    try {
      localStorage.setItem(t.remember ?? "eywa.default-asked", String(Date.now() + 3650 * 86_400_000));
    } catch {
      /* fine */
    }
    close();
  };
  return (
    <div className="dt relative flex h-full flex-col overflow-hidden">
      <div className="dt-sky relative h-[142px] shrink-0 overflow-hidden">
        <svg className="absolute inset-0 h-full w-full" viewBox="0 0 380 132" preserveAspectRatio="none" fill="none" aria-hidden>
          <defs>
            <linearGradient id="dt-o1" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="#3fc6d6" stopOpacity="0" /><stop offset=".4" stopColor="#3fc6d6" stopOpacity=".55" /><stop offset="1" stopColor="#3fc6d6" stopOpacity="0" /></linearGradient>
            <linearGradient id="dt-o2" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#e8c86a" stopOpacity="0" /><stop offset=".5" stopColor="#e8c86a" stopOpacity=".5" /><stop offset="1" stopColor="#e8c86a" stopOpacity="0" /></linearGradient>
          </defs>
          <ellipse className="dt-orbit" cx="190" cy="80" rx="260" ry="40" stroke="url(#dt-o1)" strokeWidth="1.2" transform="rotate(-6 190 80)" />
          <ellipse className="dt-orbit" cx="300" cy="110" rx="150" ry="58" stroke="url(#dt-o2)" strokeWidth="1.2" transform="rotate(-18 300 110)" style={{ animationDelay: ".25s" }} />
        </svg>
        <span className="dt-grain absolute inset-0" />
        {/* like comet's "make it your default" step: a little copy of windows' default apps page */}
        <div className="dt-win absolute inset-x-0 top-[38px] mx-auto w-[300px]">
          <p className="px-4 pb-2 pt-3 text-[15px] font-light text-black/50">
            Apps <span className="mx-1 text-black/35">›</span> Default apps <span className="mx-1 text-black/35">›</span> <span className="text-black">Eywa</span>
          </p>
          <div className="mx-3 mb-3 flex items-center justify-between gap-2 rounded-md bg-white px-3 py-2.5">
            <span className="min-w-0 truncate text-[11.5px] text-black/80">Make Eywa your default browser</span>
            <span className="dt-set relative shrink-0 rounded-md border border-black/15 px-2.5 py-1 text-[11px] text-black">
              Set default
              <svg className="dt-cursor absolute -bottom-4 right-0 h-5 w-5" viewBox="0 0 24 24" aria-hidden>
                <path d="M5 3l14 8-6 1.5L10.5 19z" fill="#fff" stroke="#123" strokeWidth="1.5" strokeLinejoin="round" />
              </svg>
            </span>
          </div>
        </div>
        <div className="absolute right-1.5 top-1.5 flex items-center gap-0.5">
          <button className="dt-x" title="More" onClick={() => setMore(!more)}>
            <L.Ellipsis size={15} />
          </button>
          <button className="dt-x" title="Close" onClick={finish}>
            <L.X size={14} />
          </button>
        </div>
        {more && (
          <button className="dt-more absolute right-2 top-10 z-10 flex items-center gap-2 rounded-lg px-3 py-2 text-[12.5px]" onClick={never}>
            <L.BellOff size={14} /> Don't ask again
          </button>
        )}
      </div>
      <div className="px-5 pt-4">
        <p className="dt-title">{t.title}</p>
        {t.body && <p className="mt-1 text-[13px] leading-snug text-fg/60">{t.body}</p>}
      </div>
      <div className="mt-auto flex gap-2 px-5 pb-5">
        {t.actions?.map((a) => (
          <button
            key={a.label}
            className={a.primary ? "dt-btn dt-btn-main" : "dt-btn"}
            onClick={() => {
              if (a.cmd) invoke(a.cmd, a.args ?? {}).catch(() => {});
              finish();
            }}
          >
            {a.label}
          </button>
        ))}
      </div>
      <span className="note-time" style={{ animationDuration: `${t.ttl ?? 9000}ms` }} />
    </div>
  );
}

/** the picture in the middle of a notification: a little eywa window with the comet (like firefox's fox one) */
function ToastHero({ kind, file }: { kind: "default" | "download" | "update"; file?: string | null }) {
  return (
    <div className="win-toast-hero mx-4 mt-3">
      <div className="win-toast-hero-win">
        <div className="flex items-center gap-1.5 px-2.5 py-1.5">
          <span className="h-1.5 w-6 rounded-full bg-current opacity-25" />
          <L.ChevronRight size={10} className="opacity-40" />
          <span className="h-1.5 w-10 rounded-full bg-current opacity-25" />
          <L.ChevronRight size={10} className="opacity-40" />
          <span className="text-[11px] font-semibold">{kind === "default" ? "Eywa" : kind === "update" ? "Up to date" : "Downloads"}</span>
          <span className="ml-auto"><CometMark size={16} /></span>
        </div>
        <div className="flex gap-2 px-2.5 pb-2.5">
          <div className="w-1/4 space-y-1.5 pt-1">
            {[0, 1, 2, 3].map((i) => <span key={i} className="block h-1 rounded-full bg-current opacity-15" style={{ width: `${90 - i * 12}%` }} />)}
          </div>
          <div className="flex flex-1 items-center gap-2 rounded-md px-2.5 py-2" style={{ background: "rgb(var(--fg) / 0.06)" }}>
            {kind === "download" ? <FileIcon name={file ?? "file"} size={22} /> : kind === "update" ? <L.CircleCheck size={18} style={{ color: "var(--accent)" }} /> : <L.Link size={16} style={{ color: "var(--accent)" }} />}
            <span className="min-w-0 flex-1 truncate text-[11.5px] opacity-80">{kind === "download" ? file : kind === "update" ? "New version installed" : "Open links with Eywa"}</span>
            <span className="rounded px-1.5 py-0.5 text-[10px] font-semibold" style={{ background: "var(--accent)", color: "var(--page)" }}>{kind === "download" ? "Open" : "On"}</span>
          </div>
        </div>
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
                    // all its tabs move over in one call (rust), not one call per tab
                    await invoke("workspace_merge", { from: w.id, into: keep.id });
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

/** the tab list (the ⌄ next to the tabs, ctrl+shift+a): search your open tabs, reopen closed ones. it looks like
 * the one of the browser your style copies: brave's (search / organize, big icon tiles), chrome's (edge, vivaldi,
 * opera, duckduckgo, arc, safari: a round search, plain rows), firefox's "list all tabs" (librewolf, tor, zen), and
 * a comet one for eywa and comet */
function TabSearch() {
  return crLook() ? <CrTabSearch /> : <TabSearchEywa />;
}

/** "4 hours ago", "5 s ago": how chromium's tab search says when a tab was last open */
function ago(at?: number) {
  if (!at) return "";
  const s = Math.max(1, Math.round((Date.now() - at) / 1000));
  if (s < 60) return `${s} s ago`;
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} hour${h === 1 ? "" : "s"} ago`;
  const d = Math.round(h / 24);
  return `${d} day${d === 1 ? "" : "s"} ago`;
}

/** eywa chromium: chromium's tab search bubble as comet draws it. "Search" and "Organize" on top, the search field,
 * open tabs (most recent first) and recently closed, each with its icon on a dark tile, "site • time ago" */
function CrTabSearch() {
  const [mode, setMode] = useState<"search" | "organize">("search");
  const [q, setQ] = useState("");
  const [st, setSt] = useState<TabState | null>(null);
  const [closed, setClosed] = useState<{ url: string; title: string; at?: number }[]>([]);
  const [showClosed, setShowClosed] = useState(true);
  const [sel, setSel] = useState(0);
  useEffect(() => {
    invoke<TabState>("state").then(setSt).catch(() => {});
    invoke<{ url: string; title: string; at?: number }[]>("tabs_closed").then(setClosed).catch(() => {});
    return on<TabState>("tabs", setSt);
  }, []);
  const host = (u: string) => (u.startsWith("eywa://") ? "eywa" : u.replace(/^https?:\/\//, "").split("/")[0]);
  const match = (title: string, url: string) => !q || `${title} ${url}`.toLowerCase().includes(q.toLowerCase());
  const tabs = [...(st?.tabs ?? [])].sort((a, b) => ((b as Tab & { seen?: number }).seen ?? 0) - ((a as Tab & { seen?: number }).seen ?? 0)).filter((t) => match(tabTitle(t), t.url));
  const shut = closed.map((c, i) => ({ ...c, i })).filter((c) => match(c.title, c.url)).slice(0, 8);
  const pick = (t: Tab) => {
    invoke("tab_activate", { id: t.id });
    close();
  };
  const sites = Object.entries((st?.tabs ?? []).filter((t) => t.url.startsWith("http") && !t.group).reduce<Record<string, Tab[]>>((m, t) => ((m[host(t.url).replace(/^www\./, "")] ??= []).push(t), m), {})).filter(([, ts]) => ts.length > 1);
  const row = (key: string, active: boolean, icon: React.ReactNode, title: string, sub: string, onPick: () => void, onX?: () => void) => (
    <div key={key} className={`cr-ts-row ${active ? "sel" : ""}`} onClick={onPick}>
      <span className="cr-ts-tile">{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="cr-ts-title">{title}</span>
        <span className="cr-ts-sub">{sub}</span>
      </span>
      {onX && (
        <button
          className="cr-ts-x"
          title="Close tab"
          onClick={(e) => {
            e.stopPropagation();
            onX();
          }}
        >
          <CrIcon name="v:close" size={16} />
        </button>
      )}
    </div>
  );
  return (
    <div className="cr-ts">
      <div className="cr-ts-tabs">
        {(["search", "organize"] as const).map((m) => (
          <button key={m} className={mode === m ? "on" : ""} onClick={() => setMode(m)}>
            {m === "search" ? "Search" : "Organize"}
          </button>
        ))}
      </div>
      {mode === "search" ? (
        <>
          <label className="cr-ts-search">
            <CrIcon name="v:search" size={20} />
            <input
              autoFocus
              value={q}
              placeholder="Search tabs"
              onChange={(e) => (setQ(e.target.value), setSel(0))}
              onKeyDown={(e) => {
                if (e.key === "ArrowDown") setSel((x) => Math.min(x + 1, tabs.length - 1));
                if (e.key === "ArrowUp") setSel((x) => Math.max(x - 1, 0));
                if (e.key === "Enter" && tabs[sel]) pick(tabs[sel]);
              }}
            />
            <span className="cr-ts-key">Ctrl+Shift+A</span>
          </label>
          <div className="cr-ts-list">
            <p className="cr-ts-head">Open tabs</p>
            {tabs.length === 0 && <p className="cr-ts-empty">No results found</p>}
            {tabs.map((t, i) => row(`t${t.id}`, i === sel, <TabIcon t={t} size={18} />, tabTitle(t), [host(t.url), ago((t as Tab & { seen?: number }).seen)].filter(Boolean).join(" • "), () => pick(t), () => invoke("tab_close", { id: t.id })))}
            {shut.length > 0 && (
              <>
                <button className="cr-ts-head cr-ts-fold" onClick={() => setShowClosed((v) => !v)}>
                  <span className="flex-1 text-left">Recently closed</span>
                  <CrIcon name={showClosed ? "arrowUp" : "arrowDown"} size={20} />
                </button>
                {showClosed &&
                  shut.map((c) =>
                    row(`c${c.i}`, false, <Favicon url={c.url} size={18} />, c.title || host(c.url), [host(c.url), ago(c.at)].filter(Boolean).join(" • "), () => {
                      invoke("tab_reopen", { index: c.i });
                      close();
                    }),
                  )}
              </>
            )}
          </div>
        </>
      ) : (
        <div className="cr-ts-list">
          {(() => {
            // chromium's tab declutter: tabs you haven't looked at in a week
            const WEEK = 7 * 86_400_000;
            const stale = (st?.tabs ?? []).filter((t) => !t.pinned && t.id !== st?.active && (t as Tab & { seen?: number }).seen && Date.now() - ((t as Tab & { seen?: number }).seen ?? 0) > WEEK);
            if (!stale.length) return null;
            return (
              <>
                <div className="cr-ts-head flex items-center">
                  <span className="flex-1">{`Declutter · ${stale.length} tab${stale.length === 1 ? "" : "s"} unused for a week`}</span>
                  <button className="cr-btn !h-7 !px-3 !text-[12px]" onClick={() => stale.forEach((t) => invoke("tab_close", { id: t.id }))}>
                    Close all
                  </button>
                </div>
                {stale.slice(0, 8).map((t) => row(`d${t.id}`, false, <TabIcon t={t} size={18} />, tabTitle(t), [host(t.url), ago((t as Tab & { seen?: number }).seen)].filter(Boolean).join(" • "), () => pick(t), () => invoke("tab_close", { id: t.id })))}
              </>
            );
          })()}
          <p className="cr-ts-head">Group tabs by site</p>
          {sites.length === 0 && <p className="cr-ts-empty">No site has more than one tab open outside a group.</p>}
          {sites.map(([h, ts]) =>
            row(`g${h}`, false, <Favicon url={ts[0].url} size={18} />, h, `${ts.length} tabs`, () =>
              invoke<number>("group_new", { tabs: ts.map((t) => t.id) })
                .then((id) => invoke("group_set", { id, name: h.split(".")[0] }))
                .catch(() => {}),
            ),
          )}
        </div>
      )}
    </div>
  );
}

function TabSearchEywa() {
  const [settings] = useSettings();
  const style = customOf(settings).style ?? "eywa";
  const kind = crLook() ? "chrome" : style === "brave" ? "brave" : ["firefox", "librewolf", "tor", "zen"].includes(style) ? "fox" : isNativeStyle(style) ? "chrome" : "comet";
  const [q, setQ] = useState("");
  const [st, setSt] = useState<TabState | null>(null);
  const [closed, setClosed] = useState<{ url: string; title: string }[]>([]);
  const [showClosed, setShowClosed] = useState(true);
  const [sel, setSel] = useState(0);
  const [mode, setMode] = useState<"search" | "organize">("search");
  useEffect(() => {
    invoke<TabState>("state").then(setSt).catch(() => {});
    invoke<{ url: string; title: string }[]>("tabs_closed").then(setClosed).catch(() => {});
    return on<TabState>("tabs", setSt);
  }, []);
  const host = (u: string) => (u.startsWith("eywa://") ? "Eywa" : u.replace(/^https?:\/\//, "").replace(/^www\./, "").split("/")[0]);
  const match = (title: string, url: string) => !q || title.toLowerCase().includes(q.toLowerCase()) || url.toLowerCase().includes(q.toLowerCase());
  const list = (st?.tabs ?? []).filter((t) => match(tabTitle(t), t.url));
  const shut = closed.map((c, i) => ({ ...c, i })).filter((c) => match(c.title, c.url)).slice(0, 8);
  const pick = (t: Tab) => {
    invoke("tab_activate", { id: t.id });
    close();
  };
  const reopen = (i: number) => {
    invoke("tab_reopen", { index: i });
    close();
  };
  // organize: sites with 2+ tabs that aren't in a group yet, one click puts them in one
  const sites = Object.entries(
    (st?.tabs ?? []).filter((t) => t.url.startsWith("http") && !t.group).reduce<Record<string, Tab[]>>((m, t) => ((m[host(t.url)] ??= []).push(t), m), {}),
  ).filter(([, ts]) => ts.length > 1);
  const icon = (url: string, t?: Tab) => (t ? <TabIcon t={t} size={kind === "fox" ? 16 : 18} /> : <Favicon url={url} size={kind === "fox" ? 16 : 18} />);
  const row = (key: string, active: boolean, ic: React.ReactNode, title: string, sub: string, onPick: () => void, onX?: () => void) => (
    <div key={key} className={`ts-row group ${active ? "sel" : ""}`} onClick={onPick}>
      <span className="ts-ic">{ic}</span>
      <span className="min-w-0 flex-1">
        <span className="ts-title block truncate">{title}</span>
        {kind !== "fox" && <span className="ts-sub block truncate">{sub}</span>}
      </span>
      {onX && (
        <button
          className="ts-x"
          title="Close tab"
          onClick={(e) => {
            e.stopPropagation();
            onX();
          }}
        >
          {crLook() ? <CrIcon name="v:close" size={16} /> : <X size={13} />}
        </button>
      )}
    </div>
  );
  return (
    <div className={`ts ts-${kind} flex h-full flex-col`}>
      {kind === "brave" && (
        <div className="ts-tabs flex">
          {(["search", "organize"] as const).map((m) => (
            <button key={m} className={mode === m ? "on" : ""} onClick={() => setMode(m)}>
              {m === "search" ? "Search" : "Organize"}
            </button>
          ))}
        </div>
      )}
      {kind === "comet" && (
        <div aria-hidden className="ts-sky pointer-events-none">
          <PopStars />
        </div>
      )}
      {mode === "search" ? (
        <>
          <label className="ts-search flex items-center gap-2.5">
            {crLook() ? <CrIcon name="v:search" size={18} className="shrink-0 opacity-70" /> : <L.Search size={kind === "brave" ? 18 : 15} className="shrink-0 opacity-60" />}
            <input
              autoFocus
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                setSel(0);
              }}
              onKeyDown={(e) => {
                if (e.key === "ArrowDown") setSel((x) => Math.min(x + 1, list.length - 1));
                if (e.key === "ArrowUp") setSel((x) => Math.max(x - 1, 0));
                if (e.key === "Enter" && list[sel]) pick(list[sel]);
              }}
              placeholder="Search tabs"
              className="min-w-0 flex-1 bg-transparent outline-none"
            />
            {kind !== "fox" && <span className="ts-key shrink-0">Ctrl+Shift+A</span>}
          </label>
          <div className="min-h-0 flex-1 overflow-y-auto">
            <p className="ts-head">{kind === "comet" ? `Open tabs · ${list.length}` : "Open tabs"}</p>
            {list.length === 0 && <p className="ts-empty">No tab matches.</p>}
            {list.map((t, i) => row(`t${t.id}`, i === sel, icon(t.url, t), tabTitle(t), host(t.url) || t.url, () => pick(t), () => invoke("tab_close", { id: t.id })))}
            {shut.length > 0 && (
              <>
                <button className="ts-head ts-fold flex w-full items-center" onClick={() => setShowClosed((v) => !v)}>
                  <span className="flex-1 text-left">Recently closed</span>
                  {crLook() ? <CrIcon name={showClosed ? "arrowUp" : "arrowDown"} size={18} /> : <L.ChevronDown size={15} className={`transition ${showClosed ? "rotate-180" : ""}`} />}
                </button>
                {showClosed && shut.map((c) => row(`c${c.i}`, false, icon(c.url), c.title || host(c.url), host(c.url), () => reopen(c.i)))}
              </>
            )}
          </div>
        </>
      ) : (
        <div className="min-h-0 flex-1 overflow-y-auto pb-2">
          <p className="ts-head">Group tabs by site</p>
          {sites.length === 0 && <p className="ts-empty">No site has more than one tab open outside a group.</p>}
          {sites.map(([h, ts]) => (
            <div key={h} className="ts-row">
              <span className="ts-ic">
                <Favicon url={ts[0].url} size={18} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="ts-title block truncate">{h}</span>
                <span className="ts-sub block truncate">{ts.length} tabs</span>
              </span>
              <button
                className="ts-group"
                onClick={() =>
                  invoke<number>("group_new", { tabs: ts.map((t) => t.id) })
                    .then((id) => invoke("group_set", { id, name: h.split(".")[0] }))
                    .catch(() => {})
                }
              >
                Group
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/** the command palette (ctrl+shift+p): actions, open tabs, settings pages and bookmarks in one list, typed for.
 * enter runs the first one, arrows pick another */
type PItem = { group: string; label: string; hint?: string; icon: React.ReactNode; run: () => void };
function Palette() {
  const [q, setQ] = useState("");
  const [sel, setSel] = useState(0);
  const [st, setSt] = useState<TabState | null>(null);
  const [marks, setMarks] = useState<{ url: string; title: string }[]>([]);
  const listRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    invoke<TabState>("state").then(setSt).catch(() => {});
    invoke<{ url: string; title: string }[]>("bookmarks").then(setMarks).catch(() => {});
  }, []);
  const ic = { size: 16, strokeWidth: 1.75 };
  const act = (name: string) => () => {
    invoke("overlay_msg", { msg: { type: "run", name } });
    close();
  };
  const open = (url: string) => () => {
    invoke("tab_new", { url });
    close();
  };
  const actions: PItem[] = [
    { group: `Actions`, label: `New tab`, hint: "Ctrl+T", icon: <L.Plus {...ic} />, run: act("new-tab") },
    { group: `Actions`, label: `New private window`, hint: "Ctrl+Shift+N", icon: <L.VenetianMask {...ic} />, run: act("new-private") },
    { group: `Actions`, label: `New private window with Tor`, hint: "Shift+Alt+N", icon: <L.Globe {...ic} />, run: act("new-tor") },
    { group: `Actions`, label: `Reopen closed tab`, hint: "Ctrl+Shift+T", icon: <L.RotateCcw {...ic} />, run: act("reopen-tab") },
    { group: `Actions`, label: `Search tabs`, hint: "Ctrl+Shift+A", icon: <L.Search {...ic} />, run: act("tab-search") },
    { group: `Actions`, label: `Split view`, icon: <L.Columns2 {...ic} />, run: act("split") },
    { group: `Actions`, label: `Reader mode`, icon: <L.BookOpen {...ic} />, run: act("reader") },
    { group: `Actions`, label: `Screenshot of the whole page`, hint: "Ctrl+Shift+S", icon: <L.Camera {...ic} />, run: act("screenshot") },
    { group: `Actions`, label: `Find on page`, hint: "Ctrl+F", icon: <L.TextSearch {...ic} />, run: act("find") },
    { group: `Actions`, label: `Bookmark this page`, hint: "Ctrl+D", icon: <L.Star {...ic} />, run: act("bookmark") },
    { group: `Actions`, label: `Share this page`, icon: <L.Share2 {...ic} />, run: act("share") },
    { group: `Actions`, label: `Print`, hint: "Ctrl+P", icon: <L.Printer {...ic} />, run: act("print") },
    { group: `Actions`, label: `Full screen`, hint: "F11", icon: <L.Maximize {...ic} />, run: act("fullscreen") },
    { group: `Actions`, label: `Zoom in`, icon: <L.ZoomIn {...ic} />, run: act("zoom-in") },
    { group: `Actions`, label: `Zoom out`, icon: <L.ZoomOut {...ic} />, run: act("zoom-out") },
    { group: `Actions`, label: `Developer tools`, hint: "F12", icon: <L.Code {...ic} />, run: act("devtools") },
    { group: `Pages`, label: `History`, hint: "Ctrl+H", icon: <L.History {...ic} />, run: open("eywa://history") },
    { group: `Pages`, label: `Downloads`, hint: "Ctrl+J", icon: <L.Download {...ic} />, run: open("eywa://downloads") },
    { group: `Pages`, label: `Bookmarks`, icon: <L.Bookmark {...ic} />, run: open("eywa://bookmarks") },
    { group: `Pages`, label: `Extensions`, icon: <L.Puzzle {...ic} />, run: open("eywa://extensions") },
    { group: `Pages`, label: `What's new`, icon: <L.Sparkles {...ic} />, run: open("eywa://whats-new") },
    ...(
      [
        ["you", "You and Eywa", L.UserRound],
        ["customize", "Make it yours", L.SlidersHorizontal],
        ["appearance", "Appearance", L.Palette],
        ["tabs", "Tabs and layout", L.PanelTop],
        ["privacy", "Privacy and security", L.ShieldCheck],
        ["search", "Search engine", L.Search],
        ["autofill", "Autofill and passwords", L.KeyRound],
        ["languages", "Languages", L.Languages],
        ["shortcuts", "Keyboard shortcuts", L.Keyboard],
        ["system", "System", L.Cpu],
        ["about", "About Eywa", L.Info],
      ] as const
    ).map(([id, name, I]): PItem => ({ group: `Settings`, label: name, icon: <I {...ic} />, run: open(`eywa://settings/${id}`) })),
  ];
  const tabs: PItem[] = (st?.tabs ?? []).map((t) => ({
    group: `Open tabs`,
    label: tabTitle(t),
    hint: t.url.replace(/^https?:\/\//, "").slice(0, 40),
    icon: <TabIcon t={t} />,
    run: () => {
      invoke("tab_activate", { id: t.id });
      close();
    },
  }));
  const bms: PItem[] = marks.map((m) => ({ group: `Bookmarks`, label: m.title || m.url, hint: m.url.replace(/^https?:\/\//, "").slice(0, 40), icon: <Favicon url={m.url} size={16} />, run: open(m.url) }));
  const t = q.trim().toLowerCase();
  // every word typed has to be in it (title, address or group)
  const hit = (x: PItem) => t.split(/\s+/).every((w) => `${x.label} ${x.hint ?? ""} ${x.group}`.toLowerCase().includes(w));
  const list = t ? [...actions, ...tabs, ...bms].filter(hit).slice(0, 40) : [...actions.slice(0, 6), ...tabs.slice(0, 6), ...actions.slice(6)];
  useEffect(() => setSel(0), [q]);
  useEffect(() => {
    listRef.current?.querySelector(".row.sel")?.scrollIntoView({ block: "nearest" });
  }, [sel]);
  let last = "";
  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-2.5 border-b px-4 py-3" style={{ borderColor: "var(--line)" }}>
        <L.Command size={17} className="shrink-0 text-fg/50" />
        <input
          autoFocus
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") (e.preventDefault(), setSel((s) => Math.min(s + 1, list.length - 1)));
            if (e.key === "ArrowUp") (e.preventDefault(), setSel((s) => Math.max(s - 1, 0)));
            if (e.key === "Enter" && list[sel]) list[sel].run();
            if (e.key === "Escape") close();
          }}
          placeholder="Type a command, a tab or a setting"
          className="min-w-0 flex-1 bg-transparent text-[15px] outline-none placeholder:text-fg/40"
        />
        <kbd className="rounded-md px-1.5 py-0.5 text-[11px] text-fg/45 ring-1 ring-fg/15">Esc</kbd>
      </div>
      <div ref={listRef} className="min-h-0 flex-1 overflow-y-auto p-1.5">
        {list.length === 0 && <p className="px-3 py-6 text-center text-[13px] text-fg/45">{`Nothing found.`}</p>}
        {list.map((x, i) => {
          const head = x.group !== last ? x.group : null;
          last = x.group;
          return (
            <div key={`${x.group}-${i}`}>
              {head && <p className="px-2.5 pb-1 pt-2.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-fg/40">{head}</p>}
              <div className={`row cursor-default ${i === sel ? "sel" : ""}`} onMouseMove={() => i !== sel && setSel(i)} onClick={x.run}>
                <span className="grid w-5 shrink-0 place-items-center text-fg/65">{x.icon}</span>
                <span className="min-w-0 flex-1 truncate text-[13.5px]">{x.label}</span>
                {x.hint && <span className="shrink-0 truncate text-[11.5px] text-fg/40" data-no-tr>{x.hint}</span>}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** a file's kind, from its name: the icon in the downloads list */
/** brave's downloads bubble, comet look: each file with its icon, a thin bar while it comes in (how much, how
 * fast, how long still), open / show in folder when it's done */
function DownloadsPanel() {
  const [list, setList] = useState<Download[]>([]);
  // speed per download, from how much arrived since the last update
  const seen = useRef(new Map<number, { got: number; t: number; rate: number }>());
  useEffect(() => {
    const take = (l: Download[]) => {
      const now = Date.now();
      for (const d of l) {
        if (d.state !== "running" || d.got == null) continue;
        const p = seen.current.get(d.id);
        if (p && now > p.t && d.got >= p.got) {
          const r = ((d.got - p.got) * 1000) / (now - p.t);
          seen.current.set(d.id, { got: d.got, t: now, rate: p.rate ? p.rate * 0.6 + r * 0.4 : r });
        } else if (!p) seen.current.set(d.id, { got: d.got, t: now, rate: 0 });
      }
      setList(l);
    };
    invoke<Download[]>("downloads").then(take).catch(() => {});
    return on<Download[]>("downloads", take);
  }, []);
  const left = (d: Download) => {
    const r = seen.current.get(d.id)?.rate ?? 0;
    if (!d.total || !d.got || r < 1) return "";
    const s = Math.max(1, Math.round((d.total - d.got) / r));
    return s < 60 ? `${s} s left` : s < 3600 ? `${Math.round(s / 60)} min left` : `${Math.round(s / 3600)} h left`;
  };
  const look = useLooks().panel;
  return (
    <div className={`${lookClass(look)} relative flex h-full flex-col overflow-hidden`}>
      {look === "space" && <PanelSpace />}
      <div className="relative flex items-center px-4 pb-1.5 pt-4">
        <span className="flex-1 text-[15px] font-semibold leading-none">Recent downloads</span>
        <button className="ib !h-7 !w-7" title="Close" onClick={close}>
          <L.X size={15} />
        </button>
      </div>
      <div className="relative min-h-0 flex-1 overflow-y-auto px-1.5 pb-1">
        {list.length === 0 && <p className="px-3 py-6 text-center text-[13px] text-fg/45">{`Nothing downloaded yet.`}</p>}
        {list.slice(0, 6).map((d) => {
          const pct = d.total ? Math.min(100, (100 * (d.got ?? 0)) / d.total) : null;
          const tl = left(d);
          return (
            <div key={d.id} className="dl-row group relative flex items-center gap-3.5 rounded-xl px-3 py-2.5">
              <span className={`shrink-0 ${d.state === "failed" ? "opacity-50 grayscale" : ""}`}>
                <FileIcon name={d.name} path={d.path} />
              </span>
              <button className="min-w-0 flex-1 text-left disabled:cursor-default" disabled={d.state !== "done"} onClick={() => invoke("download_open", { path: d.path, reveal: false })}>
                <span className="line-clamp-2 break-all text-[13.5px] font-semibold leading-snug">{d.name}</span>
                {d.state === "running" ? (
                  <>
                    <span className="dl-track mt-1.5 block h-[3px] overflow-hidden rounded-full">
                      <span className={`dl-fill block h-full rounded-full ${pct == null ? "dl-indef" : ""}`} style={pct == null ? undefined : { width: `${pct}%` }} />
                    </span>
                    <span className="mt-1 block truncate text-[11.5px] text-fg/50">
                      {d.got != null && d.total ? <span>{`${bytes(d.got)} of ${bytes(d.total)}`}</span> : <span>{d.got ? bytes(d.got) : `Starting…`}</span>}
                      {tl && <span>{` · `}</span>}
                      {tl && <span>{tl}</span>}
                    </span>
                  </>
                ) : (
                  <span className="block truncate text-[11.5px] text-fg/45">
                    {d.state === "failed" ? <span>{`Failed`}</span> : d.total ? <span>{`${bytes(d.total)} · `}</span> : null}
                    {d.state !== "failed" && <span>{timeAgo(d.at)}</span>}
                  </span>
                )}
              </button>
              {d.state === "done" && (
                <button className="ib !h-7 !w-7 shrink-0 opacity-0 transition-opacity group-hover:opacity-100" title="Show in folder" onClick={() => invoke("download_open", { path: d.path, reveal: true })}>
                  <L.FolderOpen size={15} strokeWidth={1.75} />
                </button>
              )}
            </div>
          );
        })}
      </div>
      <div className="cpanel-sep relative" />
      <button
        className="cpanel-link relative m-1.5 flex items-center gap-2 rounded-xl px-3 py-2.5 text-[13px]"
        onClick={() => {
          invoke("tab_new", { url: "eywa://downloads" });
          close();
        }}
      >
        <L.History size={15} strokeWidth={1.75} className="text-fg/60" />
        <span className="flex-1 text-left">Full download history</span>
        <ArrowSquareOut size={14} className="text-fg/45" />
      </button>
    </div>
  );
}

/** the update box: eywa's own (the windows installer runs hidden in the background, eywa comes back by itself) */
/** the update box in a browser style that copies a real browser: that browser's own "relaunch to update" box,
 * its words, buttons and corners (colours from the style's theme) */
const UPD_NATIVE: Record<string, { title: (v: string) => string; body: string; go: string; later: string; btn: "pill" | "rect" | "sharp"; radius: number; layout: "chrome" | "fox" | "mac"; font?: string; upper?: boolean }> = {
  chrome: { title: () => "Almost up to date", body: "Relaunch Eywa to finish updating. Your tabs reopen.", go: "Relaunch", later: "Not now", btn: "pill", radius: 16, layout: "chrome", font: "Roboto, 'Segoe UI', system-ui, sans-serif" },
  vivaldi: { title: (v) => `Eywa ${v} is ready`, body: "Restart to finish the update. Your tabs and panels come back.", go: "Restart", later: "Later", btn: "rect", radius: 10, layout: "chrome" },
  edge: { title: () => "Restart to finish updating", body: "Eywa needs to restart to finish the update. Your tabs reopen.", go: "Restart now", later: "Not now", btn: "rect", radius: 8, layout: "chrome", font: "'Segoe UI Variable Text', 'Segoe UI', system-ui, sans-serif" },
  brave: { title: () => "Relaunch to update Eywa", body: "An update is ready. Relaunch and your tabs come right back.", go: "Relaunch", later: "Not now", btn: "pill", radius: 12, layout: "chrome", font: "Poppins, Inter, system-ui, sans-serif" },
  opera: { title: (v) => `Update ready · ${v}`, body: "Restart Eywa to finish installing the update.", go: "Restart", later: "Later", btn: "sharp", radius: 4, layout: "chrome", upper: true },
  duckduckgo: { title: () => "A new version of Eywa is ready", body: "Restart to update. Your tabs will be right where you left them.", go: "Restart to update", later: "Not now", btn: "pill", radius: 14, layout: "chrome" },
  arc: { title: (v) => `Eywa ${v} is ready`, body: "Restart whenever you like, your tabs and spaces stay.", go: "Restart", later: "Later", btn: "pill", radius: 18, layout: "mac" },
  safari: { title: () => "Software Update", body: "A new version of Eywa is ready. Restart to install it.", go: "Restart", later: "Later", btn: "rect", radius: 12, layout: "mac", font: "-apple-system, 'SF Pro Text', 'Segoe UI', system-ui, sans-serif" },
  firefox: { title: () => "Restart to update Eywa", body: "A new version of Eywa is ready. Your tabs reopen after the restart.", go: "Restart to update", later: "Not now", btn: "rect", radius: 4, layout: "fox" },
  librewolf: { title: () => "Restart to update Eywa", body: "A new version is ready. Your tabs reopen after the restart.", go: "Restart to update", later: "Not now", btn: "rect", radius: 4, layout: "fox" },
  tor: { title: () => "Restart to update Eywa", body: "A new version is ready. Your tabs reopen after the restart.", go: "Restart to update", later: "Not now", btn: "rect", radius: 4, layout: "fox" },
  zen: { title: (v) => `Eywa ${v} is ready`, body: "Restart to update, calm and quick. Your tabs stay.", go: "Restart", later: "Later", btn: "pill", radius: 14, layout: "fox" },
};

function NativeUpdate({ style, version, lines, ready, busy, pct, err, go, box }: { style: string; version: string; lines: string[]; ready: boolean; busy: boolean; pct: number | null; err: string | null; go: () => void; box: React.RefObject<HTMLDivElement | null> }) {
  const c = UPD_NATIVE[style] ?? UPD_NATIVE.chrome;
  const r = c.btn === "pill" ? 999 : c.btn === "sharp" ? 2 : 6;
  const label = busy ? (pct != null && pct < 100 ? `${pct}%` : "…") : ready ? c.go : err ? "Try again" : c.go.replace(/Relaunch|Restart/, "Update");
  const goBtn = (
    <button className="h-9 px-4 text-[13px] font-semibold transition hover:brightness-110 disabled:opacity-70" style={{ borderRadius: r, background: "var(--accent)", color: "var(--on-accent, #0c0d10)", letterSpacing: c.upper ? "0.06em" : undefined, textTransform: c.upper ? "uppercase" : undefined }} disabled={busy} onClick={go}>
      {label}
    </button>
  );
  const laterBtn = (
    <button className="h-9 px-4 text-[13px] font-medium transition hover:bg-fg/[0.08]" style={{ borderRadius: r, border: c.btn === "pill" ? "none" : "1px solid rgb(var(--fg) / 0.16)", color: c.layout === "chrome" && c.btn === "pill" ? "var(--accent)" : undefined, textTransform: c.upper ? "uppercase" : undefined }} disabled={busy} onClick={close}>
      {c.later}
    </button>
  );
  const notes = lines.length > 0 && (
    <ul className="mt-3 space-y-1 text-[12.5px] text-fg/65">
      {lines.map((l, i) => (
        <li key={i} className="flex gap-2">
          <span className="mt-[7px] h-1 w-1 shrink-0 rounded-full bg-fg/40" />
          <span className="line-clamp-2">{l}</span>
        </li>
      ))}
    </ul>
  );
  return (
    <div ref={box} className="relative flex max-h-screen flex-col overflow-y-auto overflow-x-hidden p-5" style={{ background: "var(--panel)", borderRadius: c.radius, fontFamily: c.font }}>
      {c.layout === "mac" ? (
        <div className="flex flex-col items-center text-center">
          <CometMark size={44} />
          <p className="mt-3 text-[15px] font-semibold">{c.title(version)}</p>
          <p className="mt-1 text-[12.5px] text-fg/60">{c.body}</p>
          {notes}
        </div>
      ) : (
        <div className="flex items-start gap-3">
          <span className="grid h-9 w-9 shrink-0 place-items-center" style={{ borderRadius: c.layout === "fox" ? 8 : 999, background: "color-mix(in srgb, var(--accent) 16%, transparent)", color: "var(--accent)" }}>
            {c.layout === "fox" ? <L.ArrowDownToLine size={18} /> : <L.ArrowUp size={18} />}
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[15px] font-semibold" style={{ textTransform: c.upper ? "uppercase" : undefined, letterSpacing: c.upper ? "0.04em" : undefined }}>
              {c.title(version)}
            </p>
            <p className="mt-1 text-[12.5px] leading-relaxed text-fg/60">{c.body}</p>
            {notes}
          </div>
        </div>
      )}
      {busy && (
        <div className="mt-4 h-1 overflow-hidden" style={{ borderRadius: r, background: "rgb(var(--fg) / 0.1)" }}>
          <div className="h-full" style={{ width: `${pct ?? 100}%`, background: "var(--accent)" }} />
        </div>
      )}
      {err && (
        <p className="mt-3 text-[12px] text-red-400">
          {err}{" "}
          <button className="underline underline-offset-2" onClick={() => { invoke("tab_new", { url: "https://eywa.lol/browser" }).catch(() => {}); close(); }}>
            eywa.lol/browser
          </button>
        </p>
      )}
      <div className={`mt-4 flex gap-2 ${c.layout === "mac" ? "justify-center [&>button]:flex-1" : "justify-end"}`}>
        {laterBtn}
        {goBtn}
      </div>
    </div>
  );
}

function UpdatePanel({ version, notes, ready: ready0 = true, error }: { version: string; notes?: string; ready?: boolean; error?: string }) {
  const [updSettings] = useSettings();
  const [busy, setBusy] = useState(false);
  const [pct, setPct] = useState<number | null>(null);
  const [err, setErr] = useState<string | null>(error ?? null);
  const [ready, setReady] = useState(ready0);
  useEffect(() => on<number>("update-progress", setPct), []);
  // it can finish downloading while the box is open
  useEffect(() => on<{ ready?: boolean; error?: string }>("update", (u) => {
    if (u?.ready) setReady(true);
    if (u?.error) setErr(u.error);
  }), []);
  // the box takes the height of what's in it: long notes pushed "Restart now" out of the bottom (you couldn't update)
  const box = useRef<HTMLDivElement>(null);
  const style = customOf(updSettings).style ?? "eywa";
  // the look decides which box is drawn: measure again when it changes (the settings come in a moment later)
  useFit(box, `${busy}-${err}-${ready}-${notes?.length ?? 0}-${updSettings ? style : "-"}`);
  const lines = (notes ?? "")
    .split("\n")
    .map((l) => l.replace(/^[-*•]\s*/, "").trim())
    .filter((l) => l && !/^eywa \d/i.test(l))
    .slice(0, 4);
  const go = async () => {
    setBusy(true);
    setErr(null);
    try {
      await invoke("update_install");
    } catch (e) {
      setErr(String(e));
      setBusy(false);
    }
  };
  if (!updSettings) return null;
  if (crLook())
    // chromium's relaunch-to-update bubble in comet's colours: the state, the version, what's new as a list, later /
    // relaunch. as tall as what's in it, nothing cut off
    return (
      <div ref={box} className="cr-dlg !h-auto">
        <div className="cr-dlg-head">
          <CrIcon name={err ? "v:warning" : ready ? "v:check_circle" : "v:download"} size={22} className={err ? "text-amber-300" : "text-[var(--accent)]"} />
          <p className="cr-dlg-title flex-1">{err ? "Update couldn't be installed" : ready ? "Relaunch to update" : `Downloading the update${pct != null ? ` · ${pct}%` : "…"}`}</p>
          <button className="cr-dlg-x" title="Close" onClick={close}>
            <CrIcon name="v:close" size={18} />
          </button>
        </div>
        <p className="cr-dlg-sub !text-[13px]">
          Eywa Chromium {version} {ready ? "is ready. Your tabs come right back after the relaunch." : "is on its way."}
        </p>
        {!ready && !err && (
          <span className="cr-progress mt-3 block">
            <span className={pct == null ? "indet" : ""} style={pct == null ? undefined : { width: `${pct}%` }} />
          </span>
        )}
        {lines.length > 0 && (
          <>
            <p className="mt-4 text-[13px] font-medium text-white">What's new</p>
            <ul className="cr-ul">
              {lines.map((l) => (
                <li key={l}>{l}</li>
              ))}
            </ul>
          </>
        )}
        {err && <p className="mt-3 break-words text-[12.5px] text-[#f28b82]">{err}</p>}
        <div className="cr-dlg-buttons !mt-5">
          <button className="cr-btn" onClick={close}>
            Later
          </button>
          <button className="cr-btn primary" disabled={busy || (!ready && !err)} onClick={go}>
            {busy ? "Relaunching…" : err ? "Try again" : "Relaunch"}
          </button>
        </div>
      </div>
    );
  if (isNativeStyle(style)) return <NativeUpdate style={style} version={version} lines={lines} ready={ready} busy={busy} pct={pct} err={err} go={go} box={box} />;
  // comet look: a little sky at the top (stars, a comet passing, the lit rim of a planet, eywa's comet in a glass
  // orb), then the title, what's new in an inset panel like passkeys, and the white pill. colours from your theme
  return (
    <div ref={box} className="upd relative flex max-h-screen flex-col overflow-y-auto overflow-x-hidden">
      <div aria-hidden className="upd-sky pointer-events-none relative h-[118px] overflow-hidden">
        <PopStars />
        {/* two small grainy planets, whole (not cut off by the edges) */}
        <span className="upd-p upd-p1 absolute left-[30px] top-[34px] h-[30px] w-[30px] rounded-full" />
        <span className="upd-p upd-p2 absolute right-[40px] top-[60px] h-[16px] w-[16px] rounded-full" />
        {/* the comet, top right, clear of everything */}
        <span className="upd-comet absolute right-[22px] top-[40px] h-px w-[64px]">
          <span className="absolute -right-[2px] -top-[2px] h-[5px] w-[5px] rounded-full bg-white" />
        </span>
        {/* the big planet's lit rim along the bottom */}
        <span className="upd-rim absolute left-1/2 top-[92px] h-[560px] w-[560px] -translate-x-1/2 rounded-full" />
        <span className="upd-planet absolute left-1/2 top-[96px] h-[552px] w-[552px] -translate-x-1/2 rounded-full" />
        <span className="upd-fade absolute inset-x-0 bottom-0 h-5" />
        {/* eywa's comet in a glass orb, with its own ring around it */}
        <span className="absolute left-1/2 top-[24px] grid h-[56px] w-[56px] -translate-x-1/2 place-items-center">
          <svg className="absolute left-1/2 top-1/2 h-[40px] w-[120px] -translate-x-1/2 -translate-y-1/2" viewBox="0 0 120 40" fill="none">
            <ellipse cx="60" cy="20" rx="56" ry="11" stroke="rgba(255,255,255,0.22)" strokeWidth="1" transform="rotate(-8 60 20)" />
          </svg>
          <span className="upd-orb absolute inset-0 rounded-full" />
          <CometMark size={28} className={busy ? "update-fly relative" : "relative"} />
        </span>
        <span className="absolute left-3.5 top-3 font-mono text-[10px] uppercase tracking-[0.2em] text-fg/45">update</span>
        <span className="upd-chip absolute right-3 top-2.5 flex items-center gap-1 rounded-full py-[3px] pl-1.5 pr-2.5 text-[11px] font-semibold">
          <L.ArrowUp size={11} strokeWidth={2.8} className="upd-chip-ic" />
          {version}
        </span>
      </div>
      <div className="relative px-5 pt-2 text-center">
        <p className="serif text-[26px] leading-tight">
          Eywa {version} <em style={{ color: "color-mix(in srgb, var(--accent) 55%, white)" }}>{ready ? "is ready" : "is out"}</em>
        </p>
        <p className="mt-0.5 text-[12.5px] text-fg/55">{ready ? "Restart and your tabs come right back." : !err && pct != null && !busy ? `Downloading · ${pct}%` : "Update now and your tabs come right back."}</p>
      </div>
      {lines.length > 0 && (
        <div className="upd-list relative mx-4 mt-4 overflow-hidden rounded-[14px]">
          <p className="flex items-center gap-1.5 px-3.5 pb-1.5 pt-2.5 text-[10.5px] font-semibold uppercase tracking-[0.1em] text-fg/45">
            <CometMark size={11} /> What&apos;s new
          </p>
          {lines.map((l, i) => (
            <div key={i} className="upd-row flex items-center gap-2.5 px-3.5 py-2 text-[12.5px] text-fg/85">
              <span className="upd-tick grid h-[20px] w-[20px] shrink-0 place-items-center rounded-full">
                <L.Sparkle size={10} strokeWidth={2.4} fill="currentColor" />
              </span>
              <span className="line-clamp-2">{l}</span>
            </div>
          ))}
        </div>
      )}
      {busy && (
        <div className="relative mx-4 mt-3 h-1 overflow-hidden rounded-full bg-fg/10">
          <div className="update-bar h-full rounded-full" style={{ width: `${pct ?? 100}%` }} />
        </div>
      )}
      {err && (
        <p className="relative mx-5 mt-3 text-[12px] text-red-400">
          {err}{" "}
          <button className="underline underline-offset-2" onClick={() => { invoke("tab_new", { url: "https://eywa.lol/browser" }).catch(() => {}); close(); }}>
            eywa.lol/browser
          </button>
        </p>
      )}
      <div className="relative flex items-center justify-between gap-2 px-4 pb-4 pt-4">
        <button className="h-9 rounded-full px-3.5 text-[13px] text-fg/60 transition hover:bg-fg/[0.07] hover:text-fg" onClick={close} disabled={busy}>
          Later
        </button>
        <button
          className="upd-go group flex h-10 items-center gap-2.5 rounded-full py-1 pl-1 pr-4 text-[13.5px] font-semibold transition active:scale-[0.97] disabled:opacity-70"
          disabled={busy}
          onClick={go}
        >
          <span className="grid h-8 w-8 place-items-center rounded-full bg-[#0e0f12] text-white transition group-hover:rotate-45">{busy ? <L.LoaderCircle size={15} className="animate-spin" /> : <L.ArrowUpRight size={16} strokeWidth={2.4} />}</span>
          {busy ? (pct != null && pct < 100 ? `Downloading ${pct}%` : "Restarting…") : ready ? "Restart now" : err ? "Try again" : "Update now"}
        </button>
      </div>
    </div>
  );
}

function GlanceBar({ url }: { url: string }) {
  // chromium's look in eywa chromium: the site's icon and address, "open as tab" as chromium's tonal button
  return (
    <div className="cr-glance flex h-full items-center gap-2 px-2">
      <Favicon url={url} size={16} />
      <span className="min-w-0 flex-1 truncate text-[12.5px]">{url.replace(/^https?:\/\//, "")}</span>
      <button className="cr-btn !h-7 !px-3 !text-[12px]" onClick={() => invoke("glance_close", { asTab: true })}>
        <CrIcon name="v:open_in_new" size={15} /> Open as tab
      </button>
      <button className="ib !h-7 !w-7" title="Close (Esc)" onClick={() => invoke("glance_close", { asTab: false })}>
        <CrIcon name="v:close" size={16} />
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
  const cr = crLook();
  const [page, setPageRaw] = useState<"main" | "conn" | "cookies" | "about">("main");
  // like brave: a detail slides in from the right, going back slides the list in from the left
  const [dir, setDir] = useState<"in" | "back" | "">("");
  const setPage = (to: "main" | "conn" | "cookies" | "about") => {
    setDir(to === "main" ? "back" : "in");
    setPageRaw(to);
  };
  const [cleared, setCleared] = useState<"no" | "busy" | "done" | string>("no");
  // each page tells the popup layer how tall it is: the details are longer than the list and were cut off
  const box = useRef<HTMLDivElement>(null);
  useFit(box, page);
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
    <div className="flex items-center gap-2.5 px-2.5 pb-2 pt-1.5">
      {back ? (
        <button className="site-back !h-8 !w-8" title="Back" onClick={() => setPage("main")}>
          {cr ? <CrIcon name="v:arrow_back" size={18} /> : <L.ArrowLeft size={15} />}
        </button>
      ) : (
        <Favicon url={url} size={18} />
      )}
      <p className="min-w-0 flex-1 truncate text-[15px] font-semibold">{title}</p>
      <button className="ib !h-7 !w-7" title="Close" onClick={() => close()}>
        {cr ? <CrIcon name="v:close" size={18} /> : <L.X size={15} />}
      </button>
    </div>
  );
  const sep = <div className="mx-2 my-1.5 h-px bg-fg/[0.08]" />;
  const openSite = () => {
    invoke("tab_new", { url: `eywa://settings/site?host=${encodeURIComponent(host)}` });
    close();
  };

  if (page === "conn")
    return (
      <div ref={box} key="conn" className="page-in flex flex-col p-2">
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
        {secure && (
          <div className="row mt-2 !cursor-default">
            <L.BadgeCheck size={16} className="text-emerald-300" />
            <span className="flex-1">
              <span className="block text-[13px]">Certificate is valid</span>
              <span className="block text-[11.5px] text-fg/45">Checked by Windows when the page loaded</span>
            </span>
          </div>
        )}
      </div>
    );

  if (page === "cookies")
    return (
      <div ref={box} key="cookies" className="page-in flex flex-col p-2">
        {head("Cookies and site data", true)}
        <p className="px-3 pb-2 text-[12.5px] leading-relaxed text-fg/60">Sites use cookies to keep you signed in and remember settings. Clearing them signs you out of {host}.</p>
        <button className="row w-full text-left" onClick={openSite}>
          <L.Database size={16} className="text-fg/70" />
          <span className="flex-1">
            <span className="block text-[13px]">Manage site data on this PC</span>
            <span className="block text-[11.5px] text-fg/45">{perms.length ? `${perms.length} permission${perms.length === 1 ? "" : "s"} set` : "Permissions, shields and stored data"}</span>
          </span>
          {cr ? <CrIcon name="v:open_in_new" size={18} className="text-fg/60" /> : <L.SquareArrowOutUpRight size={14} className="text-fg/40" />}
        </button>
        <div className="row !cursor-default">
          {cr ? <CrIcon name="v:cookie" size={18} className="text-fg/80" /> : <L.Cookie size={16} className="text-fg/70" />}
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

  if (page === "about")
    return (
      <div ref={box} key="about" className="page-in flex flex-col p-2">
        {head("About this page", true)}
        <AboutSite url={url} />
      </div>
    );

  return (
    <div ref={box} key="main" className={`${dir === "back" ? "page-back" : ""} flex flex-col p-2`}>
      {head(host)}
      <button className="row w-full text-left" onClick={() => setPage("conn")}>
        {secure ? (cr ? <CrIcon name="v:lock" size={18} className="text-fg/80" /> : <L.Lock size={16} className="text-fg/70" />) : cr ? <CrIcon name="v:warning" size={18} className="text-amber-300" /> : <L.TriangleAlert size={16} className="text-amber-300" />}
        <span className="flex-1 text-[13px]">{secure ? "Connection is secure" : "Connection isn't secure"}</span>
        {cr ? <CrIcon name="v:submenu_arrow" size={16} className="text-fg/60" /> : <L.ChevronRight size={15} className="text-fg/40" />}
      </button>
      {/^https?:$/.test(uu.protocol) && (
        <button className="row w-full text-left" onClick={() => setPage("about")}>
          {cr ? <CrIcon name="v:info" size={18} className="text-fg/80" /> : <L.Info size={16} className="text-fg/70" />}
          <span className="flex-1 text-[13px]">About this page</span>
          {cr ? <CrIcon name="v:submenu_arrow" size={16} className="text-fg/60" /> : <L.ChevronRight size={15} className="text-fg/40" />}
        </button>
      )}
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
        {cr ? <CrIcon name="v:cookie" size={18} className="text-fg/80" /> : <L.Cookie size={16} className="text-fg/70" />}
        <span className="flex-1 text-[13px]">Cookies and site data</span>
        {cr ? <CrIcon name="v:submenu_arrow" size={16} className="text-fg/60" /> : <L.ChevronRight size={15} className="text-fg/40" />}
      </button>
      <button
        className="row w-full text-left"
        onClick={openSite}
      >
        {cr ? <CrIcon name="v:settings" size={18} className="text-fg/80" /> : <L.Settings2 size={16} className="text-fg/70" />}
        <span className="flex-1 text-[13px]">Site settings</span>
        {cr ? <CrIcon name="v:open_in_new" size={18} className="text-fg/60" /> : <L.SquareArrowOutUpRight size={14} className="text-fg/40" />}
      </button>
    </div>
  );
}

/** chromium's "about this page": who registered the domain and since when (the public rdap registry, asked only when
 * you open this), when you first came here, and the connection */
function AboutSite({ url }: { url: string }) {
  type Info = { domain: string; registered: number | null; registrar: string | null; country: string | null; firstVisit: number | null; visits: number; error?: string };
  const [i, setI] = useState<Info | null>(null);
  useEffect(() => {
    invoke<Info>("site_about", { url }).then(setI).catch((e) => setI({ domain: "", registered: null, registrar: null, country: null, firstVisit: null, visits: 0, error: String(e?.message ?? e) }));
  }, [url]);
  const years = i?.registered ? Math.floor((Date.now() - i.registered) / (365.25 * 86_400_000)) : null;
  const line = (icon: string, title: string, sub: string) => (
    <div className="row !cursor-default">
      <CrIcon name={icon} size={18} className="text-fg/80" />
      <span className="min-w-0 flex-1">
        <span className="block text-[13px]">{title}</span>
        <span className="block text-[11.5px] text-fg/50">{sub}</span>
      </span>
    </div>
  );
  if (!i) return <p className="px-3 py-4 text-[12.5px] text-fg/55">Looking it up…</p>;
  return (
    <>
      {line("v:history", i.registered ? (years ? `Around for ${years} year${years === 1 ? "" : "s"}` : "A new site") : "Registration date unknown", i.registered ? `${i.domain} was registered on ${new Date(i.registered).toLocaleDateString()}` : (i.error ?? `The registry doesn't say for ${i.domain || "this site"}`))}
      {i.registrar && line("v:info", "Registered through", `${i.registrar}${i.country ? ` · ${i.country}` : ""}`)}
      {line("v:person_filled", i.firstVisit ? `You first visited ${timeAgo(i.firstVisit)}` : "Your first visit", i.visits ? `${i.visits} visit${i.visits === 1 ? "" : "s"} in your history` : "Not in your history yet")}
      <p className="px-3 pb-1 pt-2 text-[11.5px] leading-relaxed text-fg/45">From the public domain registry (RDAP). Sites can be new and fine, or old and not: check before you pay or sign in.</p>
    </>
  );
}

/** chromium's deep scan, local: "check file" shows what the file really is and its sha-256 */
function DlScan({ id }: { id: number }) {
  const [r, setR] = useState<{ sha256: string; found: string[]; safe: boolean } | "busy" | string | null>(null);
  if (r === null)
    return (
      <button className="cr-dl-scan" onClick={() => (setR("busy"), invoke<{ sha256: string; found: string[]; safe: boolean }>("download_scan", { id }).then(setR).catch((e) => setR(String(e?.message ?? e))))}>
        <CrIcon name="v:search" size={15} /> Check this file
      </button>
    );
  if (r === "busy") return <span className="cr-dl-scan">Checking…</span>;
  if (typeof r === "string") return <span className="cr-dl-scan">{r}</span>;
  return (
    <span className="mt-1.5 block text-[12px] leading-snug">
      {r.found.map((f) => (
        <span key={f} className="flex gap-1.5 text-[#f28b82]">
          <CrIcon name="v:warning" size={14} className="mt-px shrink-0" /> {f}
        </span>
      ))}
      <span className="mt-1 block select-text break-all font-mono text-[10.5px] text-fg/45" title="SHA-256: search it on a malware database like VirusTotal">
        SHA-256 {r.sha256}
      </span>
    </span>
  );
}

/** chromium's zoom bubble: − the page's zoom + and reset; closes itself a few seconds after the last change */
function ZoomBubble({ id, zoom0 }: { id: number | null; zoom0: number }) {
  const [z, setZ] = useState(zoom0);
  const timer = useRef(0);
  const arm = () => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(close, 2600);
  };
  useEffect(() => (setZ(zoom0), arm()), [zoom0]);
  const step = (n: number) => invoke<number>("zoom", { id, step: n }).then((v) => (setZ(v), arm()));
  return (
    <div className="cr-zoom" onMouseEnter={() => window.clearTimeout(timer.current)} onMouseLeave={arm}>
      <span className="flex-1 text-[13px]">Zoom: {Math.round(z * 100)} %</span>
      <button className="ib" title="Zoom out" onClick={() => step(-1)}>
        <CrIcon name="v:remove" size={18} />
      </button>
      <button className="ib" title="Zoom in" onClick={() => step(1)}>
        <CrIcon name="v:add" size={18} />
      </button>
      <button className="cr-btn !h-8" onClick={() => step(0)}>
        Reset
      </button>
    </div>
  );
}

/** ctrl+tab with pictures: your tabs by when you last used them, the picked one lit in teal */
function TabSwitch({ tabs, sel0 }: { tabs: { id: number; title: string; url: string; thumb: string | null }[]; sel0: number }) {
  const [sel, setSel] = useState(sel0);
  useEffect(() => setSel(sel0), [sel0, tabs]);
  useEffect(() => on<number>("tabswitch-sel", setSel), []);
  return (
    <div className="cr-tsw">
      {tabs.map((t, i) => (
        <button key={t.id} className={`cr-tsw-item ${i === sel ? "on" : ""}`} onMouseDown={() => (invoke("tab_activate", { id: t.id }), close())}>
          <span className="cr-tsw-pic">{t.thumb ? <img src={t.thumb} alt="" /> : <Favicon url={t.url} size={32} />}</span>
          <span className="cr-tsw-name">
            <Favicon url={t.url} size={14} /> <span className="truncate">{t.title}</span>
          </span>
        </button>
      ))}
    </div>
  );
}

/** chromium's sharing hub screenshot editor: pen, highlighter, box, undo, then copy or save. comet's grey bar */
function ShotEdit({ img }: { img: string }) {
  type Tool = "pen" | "mark" | "box";
  const cv = useRef<HTMLCanvasElement>(null);
  const [tool, setTool] = useState<Tool>("pen");
  const [color, setColor] = useState("#f28b82");
  const [done, setDone] = useState("");
  const strokes = useRef<{ tool: Tool; color: string; pts: [number, number][] }[]>([]);
  const base = useRef<HTMLImageElement | null>(null);
  const draw = () => {
    const c = cv.current;
    const im = base.current;
    if (!c || !im) return;
    const g = c.getContext("2d")!;
    g.drawImage(im, 0, 0, c.width, c.height);
    for (const s of strokes.current) {
      g.save();
      g.strokeStyle = s.color;
      g.lineCap = g.lineJoin = "round";
      g.lineWidth = s.tool === "mark" ? 22 * (c.width / 1600) + 10 : 4 * (c.width / 1600) + 2;
      g.globalAlpha = s.tool === "mark" ? 0.35 : 1;
      g.beginPath();
      if (s.tool === "box" && s.pts.length > 1) {
        const [a, b] = [s.pts[0], s.pts[s.pts.length - 1]];
        g.roundRect(Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]), 8);
      } else s.pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
      g.stroke();
      g.restore();
    }
  };
  useEffect(() => {
    const im = new Image();
    im.onload = () => {
      base.current = im;
      if (cv.current) {
        cv.current.width = im.naturalWidth;
        cv.current.height = im.naturalHeight;
      }
      draw();
    };
    im.src = img;
    const esc = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [img]);
  const at = (e: React.MouseEvent): [number, number] => {
    const c = cv.current!;
    const r = c.getBoundingClientRect();
    return [((e.clientX - r.left) * c.width) / r.width, ((e.clientY - r.top) * c.height) / r.height];
  };
  const out = (copy: boolean) =>
    invoke("shot_save", { data: cv.current!.toDataURL("image/png"), copy })
      .then(() => setDone(copy ? "Copied" : "Saved to Downloads"))
      .catch(() => {});
  const COLORS = ["#f28b82", "#fdd663", "#81c995", "#20b8cd", "#ffffff"];
  return (
    <div className="cr-shot">
      <canvas
        ref={cv}
        onMouseDown={(e) => (strokes.current.push({ tool, color, pts: [at(e)] }), draw())}
        onMouseMove={(e) => {
          if (e.buttons !== 1 || !strokes.current.length) return;
          strokes.current[strokes.current.length - 1].pts.push(at(e));
          draw();
        }}
      />
      <div className="cr-shot-bar">
        {(
          [
            ["pen", "v:edit", "Pen"],
            ["mark", "v:text_analysis", "Highlighter"],
            ["box", "web", "Box"],
          ] as [Tool, string, string][]
        ).map(([t, ic, name]) => (
          <button key={t} className={`ib ${tool === t ? "on-state" : ""}`} title={name} onClick={() => setTool(t)}>
            <CrIcon name={ic} size={18} />
          </button>
        ))}
        <span className="cr-shot-sep" />
        {COLORS.map((c) => (
          <button key={c} className={`cr-shot-color ${color === c ? "on" : ""}`} style={{ background: c }} title={c} onClick={() => setColor(c)} />
        ))}
        <span className="cr-shot-sep" />
        <button className="ib" title="Undo" onClick={() => (strokes.current.pop(), draw())}>
          <CrIcon name="v:undo" size={18} />
        </button>
        <button className="cr-btn !h-8" onClick={() => out(true)}>
          <CrIcon name="v:content_copy" size={16} /> Copy
        </button>
        <button className="cr-btn primary !h-8" onClick={() => out(false)}>
          <CrIcon name="v:download" size={16} /> Save
        </button>
        {done && <span className="px-1 text-[12px] text-[var(--accent)]">{done}</span>}
        <button className="ib" title="Close (Esc)" onClick={close}>
          <CrIcon name="v:close" size={18} />
        </button>
      </div>
    </div>
  );
}

/** lens with 4how: the page frozen under a dark veil, drag a box; the box is copied as a picture and 4how gets its text */
function Lens({ img }: { img: string }) {
  const [a, setA] = useState<{ x: number; y: number } | null>(null);
  const [b, setB] = useState<{ x: number; y: number } | null>(null);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, []);
  const r = a && b ? { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y) } : null;
  return (
    <div
      className="cr-lens"
      onMouseDown={(e) => (setA({ x: e.clientX, y: e.clientY }), setB({ x: e.clientX, y: e.clientY }))}
      onMouseMove={(e) => a && e.buttons === 1 && setB({ x: e.clientX, y: e.clientY })}
      onMouseUp={() => {
        if (!r || r.w < 12 || r.h < 12) return (setA(null), setB(null));
        const z = uiZoom();
        invoke("lens_area", { x: r.x / z, y: r.y / z, w: r.w / z, h: r.h / z }).finally(close);
      }}
    >
      <img src={img} alt="" draggable={false} />
      <div className="cr-lens-veil" style={r ? { clipPath: `polygon(0 0, 100% 0, 100% 100%, 0 100%, 0 0, ${r.x}px ${r.y}px, ${r.x}px ${r.y + r.h}px, ${r.x + r.w}px ${r.y + r.h}px, ${r.x + r.w}px ${r.y}px, ${r.x}px ${r.y}px)` } : undefined} />
      {r && <div className="cr-lens-box" style={{ left: r.x, top: r.y, width: r.w, height: r.h }} />}
      {!r && (
        <div className="cr-lens-hint">
          <FourhowMark size={18} /> Drag over anything on the page to search it with 4how
          <button className="ib !h-7 !w-7" title="Close (Esc)" onMouseDown={(e) => e.stopPropagation()} onClick={close}>
            <CrIcon name="v:close" size={16} />
          </button>
        </div>
      )}
    </div>
  );
}

/** the star's box: saved, change the name, or take it away again */
function EditBookmark({ url, title }: { url: string; title: string }) {
  const marks = useBookmarks();
  const [activeUrl, setActiveUrl] = useState<string | null>(null);
  const [readSaved, setReadSaved] = useState(false);
  useEffect(() => {
    invoke<TabState>("state")
      .then((st) => setActiveUrl(st.tabs.find((t) => t.id === st.active)?.url ?? null))
      .catch(() => {});
  }, []);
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
  // like comet's: the site's icon on a black square, name and folder, done (teal) and remove
  return (
    <div className="bm-edit flex h-full items-stretch gap-6 px-6 py-6">
      <span className="bm-thumb grid shrink-0 place-items-center">
        <Favicon url={url} size={26} />
      </span>
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex items-center gap-2">
          <p className="min-w-0 flex-1 truncate text-[19px] font-semibold leading-tight">{b ? "Bookmark added" : "Saving…"}</p>
          <button className="bm-x" title="Close" onClick={() => close()}>
            <L.X size={20} />
          </button>
        </div>
        <div className="bm-grid mt-4">
          <span className="bm-label">Name</span>
          <input autoFocus value={name} onChange={(e) => (setName(e.target.value), setTouched(true))} onKeyDown={(e) => e.key === "Enter" && save()} className="bm-field" placeholder="Name" />
          <span className="bm-label">Folder</span>
          {inElectron ? (
            <FolderPick bm={b} />
          ) : (
            <span className="bm-field bm-select">
              Bookmarks bar <L.ChevronDown size={16} className="text-fg/60" />
            </span>
          )}
        </div>
        <div className="mt-auto flex items-center justify-end gap-3 pt-5">
          <button className="bm-done" onClick={save}>
            Done
          </button>
          <button
            className="bm-remove"
            disabled={!b}
            onClick={async () => {
              if (b) await invoke("bookmark_delete", { id: b.id });
              close();
            }}
          >
            Remove
          </button>
          {/* eywa chromium: chromium's "add to reading list" right from the star (the open page, kept offline) */}
          {crLook() && activeUrl === url && (
            <button
              className="bm-remove mr-auto -order-1 inline-flex items-center gap-1.5 whitespace-nowrap !text-[13px]"
              disabled={readSaved}
              onClick={async () => {
                setReadSaved(true);
                await invoke("reading_add", { id: null }).catch(() => setReadSaved(false));
              }}
            >
              <CrIcon name="v:reading_list" size={18} /> {readSaved ? "Added to reading list" : "Add to reading list"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

/** chromium's folder dropdown in the bookmark bubble: the bar, the folders, a new one */
function FolderPick({ bm }: { bm?: Bookmark }) {
  const folders = useBookmarkFolders();
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState("");
  if (naming)
    return (
      <input
        autoFocus
        className="bm-field"
        placeholder="Folder name"
        value={name}
        onChange={(e) => setName(e.target.value)}
        onBlur={() => setNaming(false)}
        onKeyDown={async (e) => {
          if (e.key === "Escape") return setNaming(false);
          if (e.key !== "Enter" || !bm) return;
          e.stopPropagation();
          await invoke("bookmark_folder_new", { name: name.trim() || "New folder", ids: [bm.id] }).catch(() => {});
          setNaming(false);
        }}
      />
    );
  return (
    <span className="bm-field bm-select relative">
      <select
        className="absolute inset-0 cursor-pointer opacity-0"
        aria-label="Folder"
        disabled={!bm}
        value={bm?.folder ?? ""}
        onChange={(e) => {
          if (!bm) return;
          if (e.target.value === "\u0000new") return (setName(""), setNaming(true));
          invoke("bookmark_move", { id: bm.id, folder: e.target.value }).catch(() => {});
        }}
      >
        <option value="">Bookmarks bar</option>
        {folders.map((f) => (
          <option key={f.id} value={f.name}>
            {f.name}
          </option>
        ))}
        <option value={"\u0000new"}>New folder…</option>
      </select>
      <span className="pointer-events-none flex min-w-0 flex-1 items-center gap-2 truncate">
        {bm?.folder ? <CrIcon name="folderOpen" size={16} /> : null}
        {bm?.folder || "Bookmarks bar"}
      </span>
      <L.ChevronDown size={16} className="pointer-events-none text-fg/60" />
    </span>
  );
}

type Profile = { id: string; name: string; color: string };
/** chrome's profile menu (eywa chromium): this profile on top (name and colour can change right there), the other
 * profiles (each opens in its own window), add one */
function ProfilesMenu() {
  const [p, setP] = useState<{ current: string; list: Profile[]; colors: string[] } | null>(null);
  const [editing, setEditing] = useState(false);
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [sure, setSure] = useState<string | null>(null);
  const [err, setErr] = useState("");
  const fitRef = useRef<HTMLDivElement>(null);
  useFit(fitRef, `${p?.list.length}${editing}${adding}${sure}${err}`);
  useEffect(() => {
    invoke<{ current: string; list: Profile[]; colors: string[] }>("profiles_list").then(setP).catch(() => {});
    return on<{ current: string; list: Profile[] }>("profiles", (x) => setP((o) => (o ? { ...o, ...x } : null)));
  }, []);
  if (!p) return null;
  const me = p.list.find((x) => x.id === p.current)!;
  const others = p.list.filter((x) => x.id !== p.current);
  const fail = (e: unknown) => setErr(String(e).replace(/^Error:\s*/, ""));
  const avatar = (x: Profile, size: number) => (
    <span className="cr-avatar" style={{ background: x.color, width: size, height: size, fontSize: size * 0.45 }}>
      {x.name.trim().charAt(0).toUpperCase()}
    </span>
  );
  return (
    <div ref={fitRef} className="cr-prof">
      <div className="cr-prof-head" style={{ ["--pc" as string]: me.color }}>
        {avatar(me, 56)}
        {editing ? (
          <input
            autoFocus
            className="cr-input mt-3 w-[220px] text-center"
            defaultValue={me.name}
            onKeyDown={(e) => {
              if (e.key === "Enter") invoke("profile_edit", { id: me.id, name: (e.target as HTMLInputElement).value }).then(() => setEditing(false), fail);
              if (e.key === "Escape") setEditing(false);
            }}
            onBlur={(e) => invoke("profile_edit", { id: me.id, name: e.target.value }).then(() => setEditing(false), fail)}
          />
        ) : (
          <p className="mt-3 text-[15px] font-medium">{me.name}</p>
        )}
        <p className="text-[12.5px] text-fg/60">This window&apos;s profile</p>
        <div className="mt-3 flex gap-1.5">
          {p.colors.map((c) => (
            <button key={c} className={`cr-prof-dot ${c === me.color ? "on" : ""}`} style={{ background: c }} title="Profile colour" onClick={() => invoke("profile_edit", { id: me.id, color: c }).catch(fail)} />
          ))}
        </div>
      </div>
      <button className="cr-menu-row" onClick={() => setEditing(true)}>
        <CrIcon name="v:edit" size={18} /> <span className="flex-1">Customize profile</span>
      </button>
      <div className="cr-menu-sep" />
      <p className="cr-prof-h">Other profiles</p>
      {!others.length && <p className="px-4 pb-1 text-[12.5px] text-fg/50">Keep work and home apart: each profile has its own history, passwords, extensions and logins.</p>}
      {others.map((x) => (
        <div key={x.id} className="cr-menu-row group">
          <button className="flex min-w-0 flex-1 items-center gap-3 text-left" onClick={() => (invoke("profile_open", { id: x.id }).catch(fail), close())}>
            {avatar(x, 24)}
            <span className="min-w-0 flex-1 truncate">{x.name}</span>
          </button>
          {x.id !== "default" &&
            (sure === x.id ? (
              <button className="cr-btn !h-7 !px-2.5 text-[12px]" onClick={() => invoke("profile_delete", { id: x.id }).then(() => setSure(null), fail)}>
                Remove with its data
              </button>
            ) : (
              <button className="ib opacity-0 group-hover:opacity-100" title="Remove this profile" onClick={() => setSure(x.id)}>
                <CrIcon name="v:close" size={18} />
              </button>
            ))}
        </div>
      ))}
      {adding ? (
        <form
          className="flex items-center gap-2 px-4 py-2"
          onSubmit={(e) => {
            e.preventDefault();
            invoke("profile_new", { name }).then(() => close(), fail);
          }}
        >
          <input autoFocus className="cr-input flex-1 !h-8" placeholder="Name" value={name} onChange={(e) => setName(e.target.value)} />
          <button className="cr-btn primary !h-8" type="submit">
            Add
          </button>
        </form>
      ) : (
        <button className="cr-menu-row" onClick={() => setAdding(true)}>
          <CrIcon name="v:add" size={18} /> <span className="flex-1">Add</span>
        </button>
      )}
      <button className="cr-menu-row" onClick={() => (invoke("picker_open"), close())}>
        <CrIcon name="v:person_filled" size={18} /> <span className="flex-1">Manage profiles</span>
      </button>
      {err && <p className="px-4 pb-2 text-[12.5px] text-[#f28b82]">{err}</p>}
    </div>
  );
}

type ExtAsk = { token: number; name?: string; version?: string; icon?: string | null; perms?: string[]; dev?: boolean };

/** "Add “…” to Eywa?": the extension's icon pops in, what it may do, add or cancel */
function ExtConfirm({ info }: { info: ExtAsk }) {
  const answered = useRef(false);
  const fitRef = useRef<HTMLDivElement>(null);
  useFit(fitRef, info.token);
  const answer = (ok: boolean) => {
    if (answered.current) return;
    answered.current = true;
    // the answer first, then the box closes (closing first would count as a no)
    invoke("ext_confirm", { token: info.token, ok })
      .catch(() => {})
      .finally(() => close());
  };
  // no "no" when this box goes away without a click: it could be redrawn (and then the real click went nowhere,
  // the install was already cancelled). rust says no for it when the layer really closes unanswered
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && answer(false);
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, []);
  const perms = info.perms ?? [];
  if (crLook())
    // chromium's install dialog: the extension's icon beside "add …?", what it can do, cancel / add extension
    return (
      <div ref={fitRef} className="cr-dlg !h-auto">
        <div className="cr-dlg-head !items-start">
          {info.icon ? <img src={info.icon} className="h-8 w-8 shrink-0 object-contain" alt="" /> : <CrIcon name="v:extension" size={28} />}
          <p className="cr-dlg-title flex-1 pt-1" title={info.name}>{`Add “${info.name || "this extension"}”?`}</p>
        </div>
        {perms.length > 0 ? (
          <>
            <p className="mt-4 text-[13px] text-[#d6d8d7]">It can:</p>
            <ul className="cr-ul">
              {perms.map((x) => (
                <li key={x}>{x}</li>
              ))}
            </ul>
          </>
        ) : (
          <p className="cr-dlg-sub !mt-4 !text-[13px]">This extension doesn't ask to read or change any of your data.</p>
        )}
        <p className="cr-dlg-sub !mt-3">
          {info.dev ? "Loaded from your computer" : "From the Chrome Web Store"}
          {info.version ? ` · version ${info.version}` : ""}
        </p>
        <div className="cr-dlg-buttons !mt-5">
          <button className="cr-btn" onClick={() => answer(false)}>
            Cancel
          </button>
          <button autoFocus className="cr-btn primary" onClick={() => answer(true)}>
            Add extension
          </button>
        </div>
      </div>
    );
  return (
    <div ref={fitRef} className="ext-launch relative flex flex-col overflow-hidden px-6 pb-5 pt-6">
      <PopStars />
      {/* the extension's own icon, a comet's trail, eywa's comet: no tiles round them */}
      <div className="relative flex items-center justify-center gap-4">
        {info.icon ? <img src={info.icon} className="h-11 w-11 object-contain" alt="" /> : <PuzzlePiece size={34} className="text-white/60" />}
        <span className="ext-launch-path">
          <span className="ext-launch-comet" />
        </span>
        <CometMark size={36} />
      </div>
      <p className="relative mt-4 line-clamp-2 text-center font-serif text-[20px] leading-tight text-white" title={info.name}>
        {`Add “${info.name || "this extension"}” to Eywa?`}
      </p>
      <p className="relative mt-1 text-center text-[12px] text-white/45">
        <span>{info.dev ? `Loaded from your computer` : `From the extension store`}</span>
        {info.version ? <span data-no-tr>{` · v${info.version}`}</span> : null}
      </p>
      <div className="ext-launch-always relative mt-4 max-h-[200px] overflow-y-auto rounded-2xl px-4 py-3">
        {perms.length > 0 ? (
          <>
            <p className="text-[12px] font-semibold uppercase tracking-wider text-white/45">It can:</p>
            <ul className="mt-2 space-y-1.5">
              {perms.map((x, i) => (
                <li key={x} className="ext-ask-perm flex items-start gap-2.5 text-[12.5px] leading-snug text-white/75" style={{ animationDelay: `${120 + i * 50}ms` }}>
                  <L.Check size={13} className="mt-[2px] shrink-0" style={{ color: "var(--accent)" }} />
                  {x}
                </li>
              ))}
            </ul>
          </>
        ) : (
          <p className="flex items-center gap-2 text-[12.5px] text-white/70">
            <L.ShieldCheck size={15} className="text-emerald-300" /> It doesn't ask to read anything of yours.
          </p>
        )}
      </div>
      <div className="relative mt-4 grid grid-cols-2 gap-2.5">
        <button className="ext-launch-no" onClick={() => answer(false)}>
          Cancel
        </button>
        <button autoFocus className="ext-launch-go inline-flex items-center justify-center gap-1.5 whitespace-nowrap px-3" onClick={() => answer(true)}>
          <L.Plus size={15} className="shrink-0" /> <span className="truncate">Add extension</span>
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

type MediaItem = { tab: number; host: string; tabTitle: string; favicon: string | null; muted: boolean; audible: boolean; boost: number; info: { title: string; artist: string; art: string; playing: boolean; t: number; d: number; next: boolean; prev: boolean; video: boolean } };
const mmss = (s: number) => (Number.isFinite(s) && s > 0 ? `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}` : "0:00");

/** the media button's popup (like brave's, in comet's look): what each tab plays, with its cover, play / pause,
 *  ten seconds back and forward, previous / next, where it is in the song, and a volume boost up to 300% */
function MediaHub() {
  const [list, setList] = useState<MediaItem[] | null>(null);
  // when the last answer came: the time runs on from there until the next one
  const [at, setAt] = useState(0);
  const load = useCallback(() => {
    invoke<MediaItem[]>("media_list")
      .then((l) => (setList(l ?? []), setAt(Date.now())))
      .catch(() => setList([]));
  }, []);
  useEffect(() => {
    load();
    const t = setInterval(load, 1000);
    return () => clearInterval(t);
  }, [load]);
  // the time keeps running between two answers
  const [, tick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => tick((n) => n + 1), 250);
    return () => clearInterval(t);
  }, []);
  const act = (tab: number, action: string, value?: number) => {
    invoke("media_act", { tab, action, value }).catch(() => {});
    setTimeout(load, 150);
  };
  if (list === null) return <div className="grid h-full place-items-center text-[12.5px] text-fg/50">…</div>;
  if (!list.length)
    return (
      <div className="flex h-full flex-col items-center justify-center gap-2 px-6 text-center">
        <L.Music2 size={22} className="text-fg/40" />
        <p className="text-[13px] text-fg/60">Nothing is playing right now.</p>
      </div>
    );
  return (
    <div className="media-hub flex h-full flex-col gap-2 overflow-y-auto p-2">
      {list.map((m) => (
        <MediaCard key={m.tab} m={m} act={act} at={at} />
      ))}
    </div>
  );
}

function MediaCard({ m, act, at }: { m: MediaItem; act: (tab: number, a: string, v?: number) => void; at: number }) {
  const i = m.info;
  // eywa chromium: chromium's media controls icons
  const cr = crLook();
  const [boost, setBoost] = useState(m.boost);
  const t = i.playing && i.d ? Math.min(i.d, i.t + (Date.now() - at) / 1000) : i.t;
  const pct = i.d ? Math.min(100, (t / i.d) * 100) : 0;
  return (
    <div className="media-card rounded-[14px] p-3">
      <div className="flex items-center gap-3">
        <button className="media-art relative h-[72px] w-[72px] shrink-0 overflow-hidden rounded-[10px]" title="Go to the tab" onClick={() => (invoke("tab_activate", { id: m.tab }).catch(() => {}), close())}>
          {i.art ? <img src={i.art} alt="" className="h-full w-full object-cover" /> : <span className="grid h-full w-full place-items-center">{m.favicon ? <img src={m.favicon} alt="" className="h-7 w-7" /> : <L.Music2 size={24} className="text-fg/60" />}</span>}
        </button>
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-1.5 text-[11.5px] text-fg/55">
            {m.favicon && <img src={m.favicon} alt="" className="h-3.5 w-3.5 rounded-[3px]" />}
            <span className="truncate">{m.host}</span>
          </p>
          <p className="mt-0.5 truncate text-[14px] font-semibold">{i.title || m.tabTitle}</p>
          {i.artist && <p className="truncate text-[12.5px] text-fg/60">{i.artist}</p>}
        </div>
        <button className="media-play grid h-11 w-11 shrink-0 place-items-center rounded-full" title={i.playing ? "Pause" : "Play"} onClick={() => act(m.tab, "toggle")}>
          {cr ? <CrIcon name={i.playing ? "v:pause" : "v:play_arrow"} size={22} /> : i.playing ? <L.Pause size={18} fill="currentColor" strokeWidth={0} /> : <L.Play size={18} fill="currentColor" strokeWidth={0} className="ml-0.5" />}
        </button>
      </div>
      <div className="mt-3 flex items-center gap-1.5">
        <button className="ib !h-7 !w-7" disabled={!i.prev} title="Previous" onClick={() => act(m.tab, "previoustrack")}>
          {cr ? <CrIcon name="v:skip_previous" size={18} /> : <L.SkipBack size={14} />}
        </button>
        <button className="ib !h-7 !w-7" title="10 seconds back" onClick={() => act(m.tab, "seek", -10)}>
          {cr ? <CrIcon name="v:replay_10" size={18} /> : <L.RotateCcw size={14} />}
        </button>
        {i.d ? (
          <div
            className="media-bar relative mx-1 h-[4px] flex-1 cursor-pointer rounded-full"
            title={`${mmss(t)} / ${mmss(i.d)}`}
            onClick={(e) => {
              const r = e.currentTarget.getBoundingClientRect();
              act(m.tab, "to", (e.clientX - r.left) / r.width);
            }}
          >
            <span className="absolute inset-y-0 left-0 rounded-full" style={{ width: `${pct}%`, background: "var(--accent)" }} />
          </div>
        ) : (
          <span className="mx-1 flex-1 text-center text-[11.5px] text-fg/45">{i.video ? "Live" : ""}</span>
        )}
        <button className="ib !h-7 !w-7" title="10 seconds forward" onClick={() => act(m.tab, "seek", 10)}>
          {cr ? <CrIcon name="v:forward_10" size={18} /> : <L.RotateCw size={14} />}
        </button>
        <button className="ib !h-7 !w-7" disabled={!i.next} title="Next" onClick={() => act(m.tab, "nexttrack")}>
          {cr ? <CrIcon name="v:skip_next" size={18} /> : <L.SkipForward size={14} />}
        </button>
        {cr && i.video && (
          <button className="ib !h-7 !w-7" title="Picture in picture" onClick={() => (invoke("pip", { tab: m.tab, x: null, y: null }).catch(() => {}), close())}>
            <CrIcon name="v:picture_in_picture_alt" size={18} />
          </button>
        )}
      </div>
      {/* louder than the page goes: up to 300%, like the sound booster extensions */}
      <div className="mt-2 flex items-center gap-2.5 px-1">
        <button className="ib !h-7 !w-7" title={m.muted ? "Unmute" : "Mute"} onClick={() => invoke("tab_mute", { id: m.tab, muted: !m.muted }).catch(() => {})}>
          {cr ? <CrIcon name={m.muted ? "v:volume_off" : "v:volume_up"} size={18} /> : m.muted ? <L.VolumeX size={14} /> : <L.Volume2 size={14} />}
        </button>
        <input
          type="range"
          min={100}
          max={300}
          step={10}
          value={Math.round(boost * 100)}
          className="media-boost flex-1"
          aria-label="Volume boost"
          onChange={(e) => {
            const g = Number(e.target.value) / 100;
            setBoost(g);
            invoke("media_boost", { tab: m.tab, gain: g }).catch(() => {});
          }}
        />
        <span className={`w-11 text-right text-[12px] tabular-nums ${boost > 1.01 ? "text-[var(--accent)]" : "text-fg/55"}`}>{Math.round(boost * 100)}%</span>
      </div>
    </div>
  );
}

/** comet's tooltip: the name of the button, the shortcut on a second line (see shell/tips.ts) */
function Tip({ text }: { text: string }) {
  const [a, b] = text.split("\n");
  return (
    <div className="tip-pop flex h-full flex-col items-center justify-center px-3 text-center leading-tight">
      <span className="text-[12.5px] font-medium">{a}</span>
      {b && <span className="mt-1 text-[11.5px] text-fg/55">{b}</span>}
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
  // eywa chromium: a picture of the tab from when you last looked at it (chromium's tab hover preview)
  const [thumb, setThumb] = useState<string | null>(null);
  useEffect(() => {
    setThumb(null);
    if (inElectron) invoke<string | null>("tab_thumb", { id: tab.id }).then(setThumb).catch(() => {});
  }, [tab.id]);
  // with a picture the card grows to fit it
  const box = useRef<HTMLDivElement>(null);
  const [grow, setGrow] = useState(false);
  useEffect(() => setGrow(!!thumb), [thumb]);
  // eywa chromium: always as tall as what's in it (a sleeping tab has no picture: no empty space then)
  useFit(box, inElectron ? `t${tab.id}-${!!thumb}` : grow ? `t${tab.id}` : null);
  return (
    <div ref={box} className={`tabcard flex flex-col ${grow || inElectron ? "" : "h-full"}`}>
      {thumb && <img src={thumb} alt="" className="tabcard-thumb" />}
      <div className={`min-h-0 flex-1 px-4 pt-3.5 ${inElectron ? "pb-3" : ""}`}>
        <p className="line-clamp-2 text-[13px] font-semibold leading-snug">{tabTitle(tab)}</p>
        <p className="mt-1 flex items-center gap-1.5 truncate text-[12px] text-fg/55">
          {tab.tor ? <TorMark size={12} /> : tab.private ? <L.VenetianMask size={12} /> : null}
          {host}
        </p>
      </div>
      {showMem && <div className="mx-4 h-px bg-fg/[0.08]" />}
      {showMem && <p className="flex h-[38px] shrink-0 items-center gap-2 px-4 text-[12px] text-fg/70">
        {crLook() ? <CrIcon name="v:speedometer" size={16} className="text-fg/60" /> : <L.Gauge size={14} className="text-fg/50" />}
        {tab.asleep ? (tab.freed ? <>Inactive tab · freed up <b className="font-semibold">{mb(tab.freed)}</b></> : "Sleeping, memory freed") : mem === undefined ? <span className="tabcard-shimmer h-3 w-24 rounded-full" /> : mem === null ? "Memory usage unknown" : <>Memory usage: <b className="font-semibold">{mb(mem)}</b></>}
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
function MoreBookmarks({ items, folder }: { items: { url: string; title: string }[]; folder?: string }) {
  return (
    <div className="flex h-full flex-col p-1.5">
      <div className="min-h-0 flex-1 overflow-y-auto">
        {/* a folder from the bar, like chromium's folder menu: (empty) when there's nothing in it */}
        {folder != null && !items.length && <p className="row text-[13px] text-fg/45">(empty)</p>}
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
      {folder != null && items.length > 0 && (
        <button
          className="row w-full text-left text-[13px] text-fg/70"
          onClick={() => {
            for (const b of items.slice(0, 30)) invoke("tab_new", { url: b.url, background: true });
            close();
          }}
        >
          <CrIcon name="v:open_in_new" size={16} /> Open all ({items.length})
        </button>
      )}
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
  const [showQr, setShowQr] = useState(false);
  const shareBox = useRef<HTMLDivElement>(null);
  const [copied, setCopied] = useState<string | null>(null);
  // chromium's "send to your devices": the other pcs in your sync chain
  const [devs, setDevs] = useState<{ id: string; name: string; at: number }[]>([]);
  const [sent, setSent] = useState<string | null>(null);
  useEffect(() => {
    if (inElectron && /^https?:/.test(url)) invoke<{ id: string; name: string; at: number }[]>("sync_devices").then(setDevs).catch(() => {});
  }, [url]);
  useFit(shareBox, `${showQr}-${!!qr}-${devs.length}-${sent}`);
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
  if (crLook())
    // chromium's share menu: the page on top, then copy link, qr code (opens below), the other copies, save page
    return (
      <div ref={shareBox} className="cr-share">
        <div className="cr-share-head">
          <Favicon url={url} size={20} />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[13.5px] font-medium text-white">{title || host}</span>
            <span className="block truncate text-[12px] text-[#9b9e9d]">{host}</span>
          </span>
        </div>
        <button className="cr-menu-row" onClick={() => copy("link", url)}>
          <CrIcon name="v:link" size={20} /> {copied === "link" ? "Link copied" : "Copy link"}
        </button>
        <button className="cr-menu-row" onClick={() => invoke<string>("clean_link", { url }).then((u) => copy("clean", u))}>
          <CrIcon name="v:link" size={20} /> {copied === "clean" ? "Link copied" : "Copy link without tracking"}
        </button>
        <button className="cr-menu-row" onClick={() => copy("md", `[${title || host}](${url})`)}>
          <CrIcon name="v:edit" size={20} /> {copied === "md" ? "Copied" : "Copy as Markdown link"}
        </button>
        <button className="cr-menu-row" onClick={() => setShowQr(!showQr)}>
          <CrIcon name="v:qr_code" size={20} /> Create QR code
        </button>
        {devs.length > 0 && (
          <>
            <div className="cr-menu-sep" />
            <p className="px-4 pb-1 pt-1.5 text-[12px] text-[#9b9e9d]">Send to your devices</p>
            {devs.slice(0, 5).map((d) => (
              <button key={d.id} className="cr-menu-row" disabled={sent === d.id} onClick={() => invoke("sync_send_tab", { to: d.id, url, title }).then(() => setSent(d.id)).catch(() => {})}>
                <CrIcon name="v:devices" size={20} />
                <span className="min-w-0 flex-1 truncate">{d.name}</span>
                <span className="text-[11.5px] text-[#9b9e9d]">{sent === d.id ? "Sent" : timeAgo(d.at)}</span>
              </button>
            ))}
          </>
        )}
        {showQr && <div className="mx-4 my-2 grid place-items-center rounded-lg bg-white p-2">{qr ? <img src={qr} alt="QR code" className="h-[150px] w-[150px]" /> : <div className="h-[150px] w-[150px]" />}</div>}
        <div className="cr-menu-sep" />
        <button className="cr-menu-row" disabled={!/^https?:/.test(url)} onClick={() => (invoke("save_url", { url }).catch(() => {}), close())}>
          <CrIcon name="v:download" size={20} /> Save page as…
        </button>
      </div>
    );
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
