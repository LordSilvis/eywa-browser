// the browser frame. tabs in a row on top (default) or on the left (zen style); the page sits in a
// rounded card. the page itself is a native view rust lays over the box we measure here (#content)
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { ASSISTANTS, AiIcon } from "@/lib/assistants";
import {
  CaretDown,
  CaretUp,
  Copy as Restore,
  MagnifyingGlass,
  Minus,
  PlusCircle,
  SidebarSimple,
  Square,
  X,
} from "@phosphor-icons/react";
import { CrIcon } from "@/lib/crIcons";
import { groupHex } from "./groups";
import { crLook, hostOf, inElectron, inTauri, invoke, on, storeExtensionId, tabTitle, type Download, type Extension, type Settings, type Tab, type TabState } from "@/lib/api";
import { useBookmarkFolders, useBookmarks, useSettings, useTabs } from "@/lib/hooks";
import { CrSidePanel, type SideKind } from "./CrSidePanel";
import { closePanel, openPanel } from "@/lib/panel";
import { DevTools, type Dock } from "./DevTools";
import { menuHeight, pageMenu, translateUrl, type PageTarget } from "@/lib/pagemenu";
import { privateWindow, usePrivateWindow, useTorWindow } from "@/lib/privateWindow";
import { CORNER_PX, customOf, FLUSH, showTool, type Custom } from "@/lib/custom";
import { L } from "@/lib/crL";
import { useTheme } from "@/lib/themes";
import { CometMark, Favicon } from "@/lib/ui";
import { Sky } from "@/pages/Welcome";
import { IAmbient, IBack, IDownload, IForward, IHome, IMenu, IPlus, IPuzzle, IReader, IReload, IShield, IShieldOff, ISplit, IStar, IStop, IUpdate, IMedia, ITranslate } from "@/lib/icons";
import { WsIcon } from "@/lib/workspace";
import { cometLook, Omnibox } from "./Omnibox";
import { TabList } from "./TabList";
import { TabStrip } from "./TabStrip";
import { MENU_FLY, MENU_W, Overlay, TorMark } from "@/overlay/Overlay";

const PIN_KEY = "eywa.pinned-extensions";
function loadPins(): string[] {
  try {
    return JSON.parse(localStorage.getItem(PIN_KEY) ?? "[]");
  } catch {
    return [];
  }
}

/** a short message in a small popup under the toolbar (alert() boxes don't work in the frame and got stuck) */
type SpeechRec = { lang: string; onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null; onend: (() => void) | null; onerror: (() => void) | null; start: () => void };
/** a little "Link copied" above a button */
const toastAt = (text: string, x: number, y: number) => invoke("overlay_open", { panel: { kind: "toast", text }, x: Math.max(8, x - 70), y: Math.max(8, y + 34), w: 150, h: 38 }).catch(() => {});

function note(text: string) {
  const w = 360;
  openPanel({ kind: "note", text }, new DOMRect(Math.max(8, window.innerWidth / 2 - w / 2), 44, w, 0), w, 120, "left");
}

/** a notification in the bottom right corner, drawn like windows 11's own (see WinToast in the overlay) */
type ToastAction = { label: string; cmd: string; args?: Record<string, unknown>; primary?: boolean };
export function toast(t: { id: string; title: string; body?: string; hero?: "default" | "download" | "update" | null; file?: string | null; actions?: ToastAction[]; ttl?: number; remember?: string }) {
  const page = document.getElementById("content")?.getBoundingClientRect() ?? new DOMRect(0, 0, window.innerWidth, window.innerHeight);
  const big = t.hero === "default";
  const w = big ? 400 : 364;
  const h = big ? 328 : 82 + (t.body ? 20 : 0) + (t.hero ? 100 : 0) + (t.actions?.length ? 48 : 0);
  openPanel({ kind: "winnote", winnote: t }, new DOMRect(page.right - w - 14, page.bottom - h - 14, 0, 0), w, h, "left");
}

if (import.meta.env.DEV && typeof window !== "undefined") (window as unknown as { __toast: typeof toast }).__toast = toast;

export function Shell() {
  const st = useTabs();
  const { tabs: allTabs, active, fullscreen, split } = st;
  const [settings, setSettings] = useSettings();
  // "translate page" in the right-click menu (the handler below is set up once, so it reads this)
  const trRef = useRef<string | null>(null);
  trRef.current = settings?.translate === false ? null : (settings?.translate_to ?? "en");
  const theme = useTheme();
  const bookmarks = useBookmarks();
  const workspaces = settings?.workspaces ?? [{ id: 1, name: "Home", icon: "house" }];
  const ws = workspaces.find((w) => w.id === st.workspace) ?? workspaces[0];
  // pinned tabs show in every workspace (like zen's essentials)
  const tabs = allTabs.filter((t) => t.pinned || t.workspace === ws.id);
  const tab = allTabs.find((t) => t.id === active) ?? null;
  // eywa chromium in a private tab: the toolbar the way comet has it in incognito
  const crPriv = crLook() && !!tab?.private && !tab?.tor;
  const pwWin = usePrivateWindow();
  const torWin = useTorWindow();
  // tabs that played sound this session: the media button shows while one of them is open (like brave's)
  const heardRef = useRef(new Set<number>());
  for (const t of allTabs) if (t.audible) heardRef.current.add(t.id);
  const heard = allTabs.filter((t) => heardRef.current.has(t.id) && !t.private);
  // for handlers set up once (the right-click "ask 4how"): the tab and assistant right now
  const tabRef = useRef(tab);
  tabRef.current = tab;
  const tabsRef = useRef(allTabs);
  tabsRef.current = allTabs;
  const activeRef = useRef(active);
  activeRef.current = active;
  const layout = settings?.tabs ?? "top";
  // tabs as a list: left (zen) or right
  const side = layout === "side" || layout === "right";
  const right = layout === "right";
  const single = layout === "single";
  const collapsed = settings?.sidebar_collapsed ?? false;
  const compact = settings?.compact ?? false;
  const custom = customOf(settings);
  // brave / chrome / firefox frames: the page sits flush under the toolbar, square
  // eywa chromium's comet frame: the page sits flush in one card with the toolbar (see chromium.css, data-crframe)
  const crFrame = crLook() && !!document.documentElement.dataset.crframe;
  const flush = !theme.skin && (FLUSH.includes(custom.browser ?? "eywa") || crFrame);
  const radius = theme.skin || flush ? 0 : CORNER_PX[custom.corners ?? "soft"];
  const content = useRef<HTMLDivElement>(null);
  const omniBox = useRef<HTMLDivElement>(null);
  const [maxed, setMaxed] = useState(false);
  const [panel, setPanel] = useState<string | null>(null);
  const [finding, setFinding] = useState(false);
  // a page that's gone (404): the wayback machine's copy is offered under the toolbar
  const [missing, setMissing] = useState<{ tab: number; url: string } | null>(null);
  const [update, setUpdate] = useState<{ version: string; ready?: boolean; error?: string } | null>(null);
  const [downloads, setDownloads] = useState<Download[]>([]);
  const [exts, setExts] = useState<Extension[]>([]);
  const [pins, setPins] = useState<string[]>(loadPins);
  const [revealed, setRevealed] = useState(false);
  const hideTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const omniRef = useRef<{ focus: () => void }>(null);
  // the web panel that's open on the right (a url) and the box rust puts it in
  const [openWeb, setOpenWeb] = useState<string | null>(null);
  // eywa chromium: chromium's side panel (bookmarks, reading list, history)
  const [crSide, setCrSide] = useState<SideKind | null>(null);
  const [highMem, setHighMem] = useState<{ id: number; bytes: number } | null>(null);
  useEffect(() => on<{ id: number; bytes: number } | null>("high-memory", setHighMem), []);
  useEffect(
    () =>
      on<{ type?: string; kind?: SideKind }>("overlay-msg", (m) => {
        if (m?.type !== "sidepanel") return;
        setAiOpen(false);
        setOpenWeb(null);
        setCrSide((k) => (k === m.kind ? null : (m.kind ?? "bookmarks")));
      }),
    [],
  );
  // the assistant in the sidebar: a chatbot you pick, in its own panel
  const [aiOpen, setAiOpenRaw] = useState(false);
  // the assistant's width (drag its inner edge), kept for next time
  const [aiW, setAiW] = useState(() => {
    try {
      const v = Number(localStorage.getItem("eywa.ai-w"));
      return v >= 300 && v <= 900 ? v : 380;
    } catch {
      return 380;
    }
  });
  // eywa's own devtools (f12): under the page or next to it
  const [devOpen, setDevOpen] = useState(false);
  const [devDock, setDevDock] = useState<Dock>(() => {
    try {
      return localStorage.getItem("eywa.dt-dock") === "right" ? "right" : "bottom";
    } catch {
      return "bottom";
    }
  });
  const dockDev = (d: Dock) => {
    setDevDock(d);
    try {
      localStorage.setItem("eywa.dt-dock", d);
    } catch {
      /* fine */
    }
  };
  useEffect(() => on("devtools-toggle", () => setDevOpen((o) => !o)), []);
  const [railShown, setRailShown] = useState(false);
  const railTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  // the menu (in the popup layer) can ask the frame to do a shortcut's job
  const runRef = useRef<((name: string) => unknown) | null>(null);
  const aiId = customOf(settings).ai;
  const ai = ASSISTANTS.find((a) => a.id === aiId) ?? null;
  const aiRef = useRef(ai);
  aiRef.current = ai;
  // a question from the address bar ("ask your assistant"): the assistant opens beside the page with it
  const [aiAsk, setAiAsk] = useState<string | null>(null);
  useEffect(() => {
    const f = (e: Event) => {
      setAiAsk((e as CustomEvent<string>).detail);
      setAiOpen(true);
    };
    window.addEventListener("eywa-ask", f);
    return () => window.removeEventListener("eywa-ask", f);
  }, []);
  useEffect(() => {
    if (!aiOpen) setAiAsk(null);
  }, [aiOpen]);
  // 4how gets the page you have open (normal web pages only, never private tabs or eywa:// pages).
  // the panel's address stays the same while you switch tabs, so the chat isn't lost; the page goes in by
  // webpanel_page below. a question from the address bar opens in the small panel version of 4how search
  const share4 = (t: typeof tab) => (t && !t.private && /^https?:\/\//.test(t.url) ? t : null);
  const aiUrl = ai ? (ai.id === "4how" ? (aiAsk ? `${aiAsk}&panel=1` : ai.url) : (aiAsk ?? ai.url)) : null;
  useEffect(() => {
    if (!aiOpen || ai?.id !== "4how") return;
    const t = share4(tab);
    // the address and title right away, then the text the page shows (read by the browser itself, so pages behind a
    // login work too). the page needs a moment to build itself first
    const send = () => {
      invoke("webpanel_page", { url: t?.url ?? "", title: t?.title ?? "" }).catch(() => {});
      if (t) invoke("webpanel_read").catch(() => {});
    };
    send();
    // the panel may still be loading (first open, or a new question from the address bar): tell it again
    const a = setTimeout(send, 1500);
    const b = setTimeout(send, 4000);
    return () => {
      clearTimeout(a);
      clearTimeout(b);
    };
  }, [aiOpen, aiUrl, ai?.id, tab?.id, tab?.url, tab?.title]);
  // a panel that was taken off the sidebar closes too
  useEffect(() => {
    if (openWeb && settings && !openWeb.startsWith("chrome-extension://") && !(settings.panels ?? []).includes(openWeb) && !(aiOpen && aiUrl && openWeb === aiUrl)) setOpenWeb(null);
  }, [settings, openWeb, aiOpen, aiUrl]);
  // eywa chromium: an extension opens its side panel (chrome.sidePanel): its page in the sidebar, again = closed
  useEffect(() => on<{ url: string }>("webpanel-open", (m) => /^chrome-extension:\/\/[a-p]{32}\//.test(m.url) && setOpenWeb((cur) => (cur === m.url ? null : m.url))), []);
  useEffect(() => {
    if (aiOpen && aiUrl) setOpenWeb(aiUrl);
    else if (aiOpen && !ai) setOpenWeb(null);
  }, [aiOpen, aiUrl]);
  // open / close in one step: the panel's address goes with it in the same render
  const aiUrlRef = useRef<string | null>(null);
  aiUrlRef.current = aiUrl;
  const setAiOpen = useCallback((v: boolean | ((o: boolean) => boolean)) => {
    setAiOpenRaw((o) => {
      const next = typeof v === "function" ? v(o) : v;
      if (next && aiUrlRef.current) setOpenWeb(aiUrlRef.current);
      if (!next) setOpenWeb((w) => (w && w === aiUrlRef.current ? null : w));
      return next;
    });
  }, []);
  const aiLeft = customOf(settings).aiPlace === "left";
  const aiCenter = false;
  const setAiPlace = (p: "left" | "right") => {
    const c = customOf(settings);
    setSettings({ custom: { ...c, aiPlace: p } } as Partial<Settings>);
  };
  const pickAi = (id: string | null) => {
    const c = customOf(settings);
    setSettings({ custom: { ...c, ai: id ?? undefined } } as Partial<Settings>);
  };
  const panelBox = useRef<HTMLDivElement>(null);
  const showBars = !compact || revealed;

  // "eywa works best as your default browser" (like comet's bar): only when it isn't, and at most every 2 weeks
  const [askDefault, setAskDefault] = useState(false);
  const [askPin, setAskPin] = useState(false);
  // the menu is taller while sync is off (the "turn on sync" card on top)
  const [syncOff, setSyncOff] = useState(false);
  useEffect(() => {
    const check = () => invoke<{ on: boolean }>("sync_status").then((v) => setSyncOff(!v.on)).catch(() => {});
    check();
    const t = setInterval(check, 20_000);
    return () => clearInterval(t);
  }, []);
  const [pinHow, setPinHow] = useState(false);
  useEffect(() => {
    let last = 0;
    try {
      last = Number(localStorage.getItem("eywa.default-asked") ?? 0);
    } catch {
      /* fine */
    }
    if (Date.now() - last < 14 * 86_400_000) return;
    const t = setTimeout(
      () =>
        privateWindow
          .then((pw) =>
            pw
              ? undefined
              : invoke<boolean>("is_default").then(async (d) => {
                  // comet's bar across the top, not a toast: "default browser and pin it" in one line
                  if (!d) setAskDefault(true);
                  // already the default: maybe offer the taskbar (once)
                  let asked = false;
                  try {
                    asked = !!localStorage.getItem("eywa.pin-asked");
                  } catch {
                    /* fine */
                  }
                  if (d && !asked && !(await invoke<boolean>("is_pinned").catch(() => true))) setAskPin(true);
                }),
          )
          .catch(() => {}),
      4000,
    );
    return () => clearTimeout(t);
  }, []);
  // tell rust where the page goes whenever the box moves or resizes
  useLayoutEffect(() => {
    const el = content.current;
    if (!el) return;
    let raf = 0;
    const send = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const r = el.getBoundingClientRect();
        invoke("layout", { x: r.left, y: r.top, w: r.width, h: r.height, radius }).catch(() => {});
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
  }, [side, collapsed, settings?.show_bookmarks_bar, finding, fullscreen, showBars, radius, askDefault, askPin, aiOpen, aiCenter, railShown, custom.sidebarAuto, openWeb, crSide]);

  // the web panel follows its box. the calls to rust go out strictly one after the other: before, a "show" from one
  // render and a "hide" from the next raced each other, and when the show won the panel stayed open after you
  // closed it (or didn't open). while you drag the panel's edge, at most one move per frame
  useLayoutEffect(() => {
    const el = panelBox.current;
    if (!openWeb || !el) {
      panelCall("webpanel_hide");
      return;
    }
    const r0 = el.getBoundingClientRect();
    panelCall("webpanel_show", { url: openWeb, x: r0.left, y: r0.top, w: r0.width, h: r0.height });
    let raf = 0;
    const ro = new ResizeObserver(() => {
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        const r = el.getBoundingClientRect();
        panelCall("webpanel_layout", { x: r.left, y: r.top, w: r.width, h: r.height });
      });
    });
    ro.observe(el);
    return () => {
      ro.disconnect();
      cancelAnimationFrame(raf);
    };
  }, [openWeb, showBars, aiOpen]);

  // glance: the bar above the floating card
  useEffect(() => {
    const a = on<{ url: string; x: number; y: number; w: number }>("glance", (g) => {
      setPanel("glancebar");
      openPanel({ kind: "glancebar", url: g.url }, new DOMRect(g.x, g.y - 6, 0, 0), g.w, 34, "left");
    });
    const b = on("glance-closed", () => closePanel());
    return () => {
      a();
      b();
    };
  }, []);

  useEffect(() => on<boolean>("maximized", setMaxed), []);
  // tor's state for the pill in tor tabs
  const [torUp, setTorUp] = useState<{ ready: boolean; progress: number } | null>(null);
  useEffect(() => {
    invoke<{ ready: boolean; progress: number }>("tor_status").then(setTorUp).catch(() => {});
    return on<{ ready: boolean; progress: number }>("tor", setTorUp);
  }, []);
  // "add this extension?": eywa's own box, under the extensions button
  useEffect(
    () =>
      on<{ token: number; perms?: string[] }>("ext-confirm", (info) => {
        // under the button, but not tied to it (a button's popup toggles: a second question used to close the first)
        const r = (document.getElementById("ext-btn") ?? document.body).getBoundingClientRect();
        openPanel({ kind: "extconfirm", info }, new DOMRect(r.left, r.top, r.width, r.height), 400, 292 + Math.min(6, info.perms?.length ?? 0) * 26);
      }),
    [],
  );
  // an extension came in through the store's own "Add to Chrome" button: show it
  useEffect(
    () =>
      on<{ ok: boolean; name?: string; error?: string }>("ext-installed", (r) => {
        if (!r.ok) return note(`Couldn't add the extension: ${r.error}`);
        const el = document.getElementById("ext-btn");
        if (el) openPanel({ kind: "extensions" }, el, 320, 420);
      }),
    [],
  );
  useEffect(() => on("overlay-closed", () => setPanel(null)), []);
  // eywa moves to its own chromium: once it's installed in the background, a note to switch now (the next start
  // switches by itself)
  useEffect(
    () =>
      on<{ ready?: boolean }>("migrate", (m) => {
        if (!m?.ready || inElectron) return;
        toast({ id: "migrate", title: "Eywa now runs on its own Chromium", body: "Your tabs, bookmarks, passwords and settings come along. No more Edge engine.", actions: [{ label: "Switch now", cmd: "switch_launch", primary: true }, { label: "Later", cmd: "" }] });
      }),
    [],
  );
  // chromium's "send to your devices": a tab another pc sent here
  useEffect(
    () =>
      on<{ url: string; title: string; from: string }>("tab-received", (t) =>
        toast({ id: `sent-${t.url}`, title: t.from ? `Tab from ${t.from}` : "Tab sent to you", body: t.title || t.url, actions: [{ label: "Open", cmd: "tab_new", args: { url: t.url }, primary: true }, { label: "Dismiss", cmd: "" }], ttl: 30000 }),
      ),
    [],
  );
  useEffect(() => {
    privateWindow.then((pw) => (pw ? undefined : invoke<{ version: string; ready?: boolean } | null>("update_check").then((u) => { if (u) setUpdate(u); }))).catch(() => {});
    return on<{ version: string; ready?: boolean; error?: string }>("update", (u) => {
      setUpdate(u);
      // ready: a note in the corner too, once per version (the button alone was easy to miss)
      if (u?.ready) {
        const k = `eywa.update-told-${u.version}`;
        let told = false;
        try {
          told = !!localStorage.getItem(k);
          localStorage.setItem(k, "1");
        } catch {
          /* fine */
        }
        if (!told) toast({ id: `update-${u.version}`, title: `Eywa ${u.version} is ready`, body: "Restart and your tabs come right back.", actions: [{ label: "Restart now", cmd: "update_install", primary: true }, { label: "Later", cmd: "" }] });
      }
    });
  }, []);
  useEffect(() => {
    // a download that just finished gets a notification with "open" and "show in folder"
    const seen = new Map<number, Download["state"]>();
    const take = (list: Download[], first = false) => {
      for (const d of list) {
        const before = seen.get(d.id);
        if (!first && before === "running" && d.state === "done")
          toast({ id: `dl-${d.id}`, title: "Download finished", body: d.name, hero: "download", file: d.name, actions: [{ label: "Open", cmd: "download_open", args: { path: d.path, reveal: false }, primary: true }, { label: "Show in folder", cmd: "download_open", args: { path: d.path, reveal: true } }] });
        seen.set(d.id, d.state);
      }
      setDownloads(list);
    };
    invoke<Download[]>("downloads").then((l) => take(l, true)).catch(() => {});
    return on<Download[]>("downloads", (l) => take(l));
  }, []);
  useEffect(() => {
    invoke<Extension[]>("ext_list").then(setExts).catch(() => {});
    const a = on<Extension[]>("extensions", setExts);
    const f = () => setPins(loadPins());
    window.addEventListener("storage", f);
    const b = on<{ type: string; id?: string; page?: string | boolean; name?: string; q?: string }>("overlay-msg", (m) => {
      if (m.type === "pins") f();
      if (m.type === "run" && m.name) runRef.current?.(m.name);
      if (m.type === "assistant") setAiOpen((o) => !o);
      // "ask 4how about this" from the right-click menu: 4how opens beside the page with the question
      if (m.type === "ask" && m.q) {
        const q = encodeURIComponent(m.q.slice(0, 400));
        const pg = m.page && tabRef.current && /^https?:\/\//.test(tabRef.current.url) && !tabRef.current.private ? `&url=${encodeURIComponent(tabRef.current.url)}&title=${encodeURIComponent(tabRef.current.title ?? "")}` : "";
        // in the sidebar when 4how is your assistant, otherwise 4how's page in a new tab
        if (aiRef.current?.id === "4how") window.dispatchEvent(new CustomEvent("eywa-ask", { detail: `https://eywa.lol/ask?q=${q}${pg}` }));
        else invoke("tab_new", { url: `https://eywa.lol/ask?q=${q}${pg}` });
      }
      if (m.type === "find") setFinding(true);
      if (m.type === "note" && (m as { text?: string }).text) note(String((m as { text?: string }).text));
      if (m.type === "ext-open" && m.id) {
        const r = document.getElementById("ext-btn")?.getBoundingClientRect() ?? new DOMRect(window.innerWidth - 60, 40, 30, 30);
        invoke("ext_open", { id: m.id, page: m.page ?? "popup", x: r.right, y: r.bottom + 6 }).catch((err) => note(String(err)));
      }
    });
    return () => {
      a();
      b();
      window.removeEventListener("storage", f);
    };
  }, []);

  // ── things a page asks for: our right-click menu, alert / confirm / prompt, permissions ──
  useEffect(() => {
    const a = on<PageTarget>("page-menu", (t0) => {
      const t = { ...t0, translate: trRef.current };
      const items = pageMenu({ ...t, chromium: inElectron });
      setPanel("pagemenu");
      openPanel({ kind: "pagemenu", target: t }, new DOMRect(t.x, t.y - 6, 0, 0), 290, menuHeight(items), "left");
    });
    // right-click in the address bar (or another field of the frame): the edit menu, eywa style
    const edit = (e: Event) => {
      const { x, y } = (e as CustomEvent<{ x: number; y: number }>).detail;
      const el = document.activeElement as HTMLInputElement | null;
      const sel = el && typeof el.selectionStart === "number" ? el.value.slice(el.selectionStart ?? 0, el.selectionEnd ?? 0) : "";
      const t: PageTarget = { ui: true, tab: 0, x, y, kind: "page", link: "", src: "", selection: sel, editable: true, page: "" };
      setPanel("pagemenu");
      openPanel({ kind: "pagemenu", target: t }, new DOMRect(x, y - 6, 0, 0), 290, menuHeight(pageMenu({ ...t, chromium: inElectron })), "left");
    };
    window.addEventListener("eywa-edit-menu", edit);
    // the asking tab's real icon goes along, the popups show it
    const withIcon = <T extends { tab?: number }>(x: T) => {
      const t = tabsRef.current.find((y) => y.id === x.tab);
      return { ...x, icon: t?.favicon ?? null, url: t?.url ?? null };
    };
    const b = on<{ id: number; tab?: number; kind: string; message: string; value: string; site: string }>("page-dialog", (d) => {
      const r = content.current?.getBoundingClientRect();
      if (!r) return;
      const lines = Math.min(10, Math.ceil(d.message.length / 48) + (d.message.match(/\n/g)?.length ?? 0));
      const h = 124 + lines * 21 + (d.kind === "prompt" ? 52 : 0);
      setPanel("dialog");
      openPanel({ kind: "dialog", dialog: withIcon(d) }, new DOMRect(r.left + r.width / 2 - 220, r.top + 10, 0, 0), 440, h, "left");
    });
    const c = on<{ id: number; tab?: number; kind: string; site: string }>("page-permission", (p) => {
      const r = omniBox.current?.getBoundingClientRect() ?? new DOMRect(200, 80, 0, 0);
      setPanel("permission");
      openPanel({ kind: "permission", permission: withIcon(p) }, new DOMRect(r.left, r.bottom, 0, 0), 340, 236, "left");
    });
    const e = on<{ id: number; tab?: number; site: string }>("page-auth", (x) => {
      const r = content.current?.getBoundingClientRect();
      if (!r) return;
      setPanel("auth");
      openPanel({ kind: "auth", auth: withIcon(x) }, new DOMRect(r.left + r.width / 2 - 200, r.top + 10, 0, 0), 400, 276, "left");
    });
    const g = on<{ id: number; tab: number; site: string; title: string; body: string }>("page-note", (x) => {
      const r = content.current?.getBoundingClientRect();
      if (!r) return;
      openPanel({ kind: "sitenote", sitenote: withIcon(x) }, new DOMRect(r.right - 372, r.top + 10, 0, 0), 360, 104, "left");
    });
    // passwords: "save password?" under the address bar, saved logins right under the login field
    const pwOpen = { cur: false, timer: 0 as unknown as ReturnType<typeof setTimeout> };
    const h = on<{ id: number; tab: number; site: string; user: string; update: boolean }>("pw-ask", (x) => {
      const r = omniBox.current?.getBoundingClientRect() ?? new DOMRect(200, 80, 0, 0);
      pwOpen.cur = false;
      setPanel("pwsave");
      openPanel({ kind: "pwsave", pwsave: withIcon(x) }, new DOMRect(r.left, r.bottom, 0, 0), 370, 292, "left");
    });
    const k = on<{ tab: number; site: string; x: number; y: number; w: number; items: { id: number; user: string }[] }>("pw-suggest", (x) => {
      const r = content.current?.getBoundingClientRect();
      if (!r || x.tab !== activeRef.current) return;
      clearTimeout(pwOpen.timer);
      const z = tabsRef.current.find((t) => t.id === x.tab)?.zoom ?? 1;
      const w = Math.max(290, Math.min(420, (x.w ?? 0) * z));
      pwOpen.cur = true;
      openPanel({ kind: "pwfill", pwfill: withIcon(x) }, new DOMRect(r.left + x.x * z, r.top + x.y * z + 2, 0, 0), w, 70 + Math.min(5, x.items.length) * 56, "left");
    });
    const n = on<{ tab: number; site: string; x: number; y: number; w: number; items: { id: string; user: string; display: string }[] }>("pk-suggest", (x) => {
      const r = content.current?.getBoundingClientRect();
      if (!r || x.tab !== activeRef.current) return;
      clearTimeout(pwOpen.timer);
      const z = tabsRef.current.find((t) => t.id === x.tab)?.zoom ?? 1;
      const w = Math.max(300, Math.min(420, (x.w ?? 0) * z));
      pwOpen.cur = true;
      openPanel({ kind: "pkfill", pkfill: withIcon(x) }, new DOMRect(r.left + x.x * z, r.top + x.y * z + 2, 0, 0), w, 70 + Math.min(5, x.items.length) * 56, "left");
    });
    const m = on<{ tab: number }>("pw-blur", () => {
      if (!pwOpen.cur) return;
      clearTimeout(pwOpen.timer);
      pwOpen.timer = setTimeout(() => {
        pwOpen.cur = false;
        invoke<{ kind?: string } | null>("overlay_panel").then((p) => (p?.kind === "pwfill" || p?.kind === "pkfill") && closePanel()).catch(() => {});
      }, 220);
    });
    const d = on<{ id: number; tab: number; site: string; app: string }>("page-external", (x0) => {
      const r = content.current?.getBoundingClientRect();
      if (!r) return;
      // the asking tab's own icon (the site's real favicon)
      const t = tabsRef.current.find((y) => y.id === x0.tab);
      const x = { ...x0, icon: t?.favicon ?? (x0 as { icon?: string }).icon ?? null, url: t?.url ?? (x0 as { url?: string }).url ?? null };
      setPanel("external");
      openPanel({ kind: "external", external: x }, new DOMRect(r.left + r.width / 2 - 190, r.top + 10, 0, 0), 380, 304, "left");
    });
    // a page tried to open a pop-up on its own: ask (under the address bar, like other browsers)
    const pp = on<{ id: number; tab: number; site: string; target: string }>("page-popup", (x) => {
      const r = omniBox.current?.getBoundingClientRect() ?? new DOMRect(200, 80, 0, 0);
      setPanel("popupask");
      openPanel({ kind: "popupask", popupask: withIcon(x) }, new DOMRect(r.left, r.bottom, 0, 0), 370, 300, "left");
    });
    // a page asks to turn the ad blocker off: eywa asks you, under the shield (only for the tab you're looking at)
    const aw = on<{ tab: number; site: string }>("page-adwall", (x) => {
      if (x.tab !== activeRef.current) return;
      const b = document.getElementById("shields-btn")?.getBoundingClientRect();
      const r = b ? new DOMRect(Math.max(8, b.right - 360), b.bottom + 4, 0, 0) : new DOMRect(window.innerWidth - 380, 90, 0, 0);
      setPanel("adwall");
      openPanel({ kind: "adwall", adwall: withIcon(x) }, r, 360, 290, "left");
    });
    const pm = on<{ tab: number; url: string }>("page-missing", (x) => setMissing(x));
    // a page in another language: offer to translate it, once per tab and site
    const offered = new Set<string>();
    const tr = on<{ tab: number; lang: string; url: string; host: string }>("translate-offer", (x) => {
      const key = `${x.tab}|${x.host}`;
      if (offered.has(key) || x.tab !== activeRef.current) return;
      offered.add(key);
      const r = omniBox.current?.getBoundingClientRect() ?? new DOMRect(window.innerWidth - 400, 80, 0, 0);
      setPanel("translate");
      openPanel({ kind: "translate", translate: withIcon(x) }, new DOMRect(r.right - 360, r.bottom, 0, 0), 360, 290, "left");
    });
    return () => {
      pp();
      aw();
      pm();
      tr();
      window.removeEventListener("eywa-edit-menu", edit);
      a();
      b();
      c();
      d();
      e();
      g();
      h();
      k();
      m();
      n();
    };
  }, []);

  const run = useCallback(
    (name: string) => {
      const id = active ?? undefined;
      switch (name) {
        case "new-tab":
          return invoke("tab_new", {});
        case "new-private":
          return invoke("window_private", {}).catch(() => invoke("tab_new", { private: true }));
        case "new-private-tab":
          return invoke("tab_new", { private: true });
        // a new tab group with the open tab in it
        case "new-group":
          return id !== undefined && invoke("group_new", { tabs: [id] });
        case "new-tor":
          return invoke("tab_new_tor").catch((err) => note(String(err)));
        case "reopen-tab":
          return invoke("tab_reopen");
        case "close-tab":
          return invoke("tab_close", { id });
        case "focus-address":
          setRevealed(true);
          return omniRef.current?.focus();
        case "close-window":
          return invoke("window_action", { action: "close" });
        case "reload":
        case "hard-reload":
          return invoke("nav", { id, action: "reload" });
        case "back":
          return invoke("nav", { id, action: "back" });
        case "forward":
          return invoke("nav", { id, action: "forward" });
        case "bookmark": {
          // like other browsers: the star saves it and opens a little "edit bookmark" box (name, remove)
          if (!tab || !tab.url.startsWith("http")) return;
          const star = document.getElementById("star-btn");
          const show = () => star && openPanel({ kind: "bookmark", url: tab.url, title: tab.title }, star, 560, 250);
          return invoke<{ url: string }[]>("bookmarks").then((all) => (all.some((b) => b.url === tab.url) ? show() : invoke("bookmark_toggle", { url: tab.url, title: tab.title }).then(show)));
        }
        case "screenshot":
          return invoke("screenshot", { id });
        case "share":
          if (!tab || !tab.url.startsWith("http")) return;
          return openPanel({ kind: "share", url: tab.url, title: tab.title }, document.querySelector('[title="Share this page"]') ?? new DOMRect(window.innerWidth - 120, 48, 0, 0), 300, 444);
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
        case "zoom-out":
        case "zoom-reset": {
          // chromium's zoom bubble under the address bar: − 110 % + and reset, gone by itself after a moment
          const step = name === "zoom-in" ? 1 : name === "zoom-out" ? -1 : 0;
          return invoke<number>("zoom", { id, step }).then((z) => {
            if (!crLook()) return;
            const omni = document.querySelector(".omni");
            openPanel({ kind: "zoom", id, zoom: z }, omni ? new DOMRect(omni.getBoundingClientRect().right - 8, omni.getBoundingClientRect().top, 0, omni.getBoundingClientRect().height) : new DOMRect(window.innerWidth - 120, 48, 0, 0), 300, 60, "right");
          });
        }
        case "fullscreen":
          return invoke("window_action", { action: "fullscreen" });
        case "devtools":
          return invoke("nav", { id, action: "devtools" });
        case "toggle-sidebar":
          return side && setSettings({ sidebar_collapsed: !collapsed });
        case "split":
          return split && split.includes(active ?? -1) ? invoke("tab_unsplit") : invoke("tab_split", {});
        case "reader":
          return invoke("reader", { id });
        case "view-source":
          return tab && /^https?:/.test(tab.url) ? invoke("tab_new", { url: `view-source:${tab.url}` }) : undefined;
        case "task-manager":
          return invoke("tab_new", { url: "eywa://taskmanager" });
        case "perf":
          // chrome's performance bubble, under the speedometer (or the menu button)
          return openPanel({ kind: "perf" }, document.getElementById("perf-btn") ?? document.querySelector('[title="Menu"]') ?? new DOMRect(window.innerWidth - 60, 48, 0, 0), 340, 330);
        case "shot-edit":
          // the sharing hub's screenshot editor over the page
          return invoke<string | null>("shot_start").then((img) => {
            const c = document.getElementById("content")?.getBoundingClientRect();
            if (img && c) invoke("overlay_open", { panel: { kind: "shotedit", img }, x: Math.round(c.left), y: Math.round(c.top), w: Math.round(c.width), h: Math.round(c.height) });
          });
        case "lens":
          // lens with 4how: a still of the page under a veil, draw a box
          return invoke<string | null>("lens_start").then((img) => {
            const c = document.getElementById("content")?.getBoundingClientRect();
            if (img && c) invoke("overlay_open", { panel: { kind: "lens", img }, x: Math.round(c.left), y: Math.round(c.top), w: Math.round(c.width), h: Math.round(c.height) });
          });
        case "tab-search":
          return openPanel({ kind: "tabsearch" }, document.getElementById("tab-search-btn") ?? new DOMRect(window.innerWidth / 2 + 180, 40, 0, 0), 400, 560);
        case "palette": {
          // the command palette: every action, tab, settings page and bookmark, typed for (like arc and comet)
          const w = Math.min(620, window.innerWidth - 40);
          return openPanel({ kind: "palette" }, new DOMRect(window.innerWidth / 2 - w / 2, 60, w, 0), w, 440);
        }
        default:
          if (name.startsWith("tab-")) return invoke("tab_cycle", { index: Number(name.slice(4)) - 1 });
      }
    },
    [active, tab, collapsed, side, setSettings, split],
  );
  runRef.current = run;

  // shortcuts: from a page (rust catches them there) and from the frame itself
  useEffect(() => on<string>("shortcut", (n) => void run(n)), [run]);
  // an action picked in the command palette
  useEffect(() => on<{ type: string; name?: string }>("overlay-msg", (m) => void (m.type === "run" && m.name && run(m.name))), [run]);
  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      const c = e.ctrlKey || e.metaKey;
      let n: string | null = null;
      if (c && e.shiftKey && k === "n") n = "new-private";
      else if (!c && e.shiftKey && e.altKey && k === "n") n = "new-tor";
      else if (!c && e.shiftKey && e.altKey && k === "p") n = "new-group";
      else if (c && e.shiftKey && k === "a") n = "tab-search";
      else if (c && e.shiftKey && k === "p") n = "palette";
      else if (c && !e.shiftKey && k === "t") n = "new-tab";
      else if (c && e.shiftKey && k === "t") n = "reopen-tab";
      else if (c && (k === "w" || k === "f4")) n = "close-tab";
      else if ((c && k === "l") || (e.altKey && k === "d")) n = "focus-address";
      else if ((c && k === "r") || k === "f5") n = "reload";
      else if (c && k === "d") n = "bookmark";
      else if (c && e.shiftKey && k === "s") n = "screenshot";
      else if (c && k === "h") n = "history";
      else if (c && k === "j") n = "downloads";
      else if (c && k === "f") n = "find";
      else if (c && k === "tab") n = e.shiftKey ? "prev-tab" : "next-tab";
      else if (c && k >= "1" && k <= "8") n = `tab-${k}`;
      else if (c && k === "9") n = "tab-last";
      else if (c && (k === "+" || k === "=")) n = "zoom-in";
      else if (c && k === "-") n = "zoom-out";
      else if (c && k === "0") n = "zoom-reset";
      else if (e.altKey && !c && k === "f4") n = "close-window";
      else if (e.altKey && k === "arrowleft") n = "back";
      else if (e.altKey && k === "arrowright") n = "forward";
      else if (k === "f11") n = "fullscreen";
      else if (e.shiftKey && !c && !e.altKey && k === "escape") n = "task-manager";
      else if (c && k === "b") n = "toggle-sidebar";
      if (n) {
        e.preventDefault();
        run(n);
      }
    };
    window.addEventListener("keydown", f);
    return () => window.removeEventListener("keydown", f);
  }, [run]);

  // any click in the frame closes an open extension popup. pressing its own button again only closes it
  const extOpen = useRef<string | null>(null);
  const extPressed = useRef<{ id: string; at: number } | null>(null);
  useEffect(() => {
    const f = (e: MouseEvent) => {
      const id = extOpen.current;
      extPressed.current = id && (e.target as Element | null)?.closest(`[data-ext="${CSS.escape(id)}"]`) ? { id, at: Date.now() } : null;
      if (!id) return;
      extOpen.current = null;
      invoke("ext_popup_close").catch(() => {});
    };
    window.addEventListener("mousedown", f);
    return () => window.removeEventListener("mousedown", f);
  }, []);

  const drag = (e: React.MouseEvent) => {
    if (e.button !== 0 || (e.target as HTMLElement).closest("button,input,a,[data-nodrag]")) return;
    if (e.detail === 2) invoke("window_action", { action: "maximize" }).then((m) => setMaxed(!!m));
    else invoke("window_action", { action: "drag" });
  };

  // a second click on the same button closes its popup (panel.ts keeps track of that)
  const toggle = (name: string, w: number, h: number, extra: Record<string, unknown> = {}, align: "left" | "right" = "right") => (e: React.MouseEvent) => {
    setPanel(name);
    openPanel({ kind: name, tab, ...extra }, e.currentTarget, w, h, align)
      .then((opened) => !opened && setPanel(null))
      .catch(() => setPanel(null));
  };

  // compact mode: the bars slide in when the mouse reaches the top edge, and away again after
  const reveal = () => {
    clearTimeout(hideTimer.current);
    setRevealed(true);
  };
  const conceal = () => {
    clearTimeout(hideTimer.current);
    hideTimer.current = setTimeout(() => {
      if (!document.activeElement?.closest("input")) setRevealed(false);
    }, 700);
  };

  const starred = !!tab && bookmarks.some((b) => b.url === tab.url);
  // the bookmarks bar: always, or only on the new tab (settings → tabs and layout)
  const showBar = (settings?.show_bookmarks_bar ?? true) && bookmarks.length > 0 && (custom.bmBar !== "newtab" || !tab || tab.url === "eywa://newtab");
  const running = downloads.filter((d) => d.state === "running").length;
  const storeId = tab ? storeExtensionId(tab.url) : null;
  const installed = storeId ? exts.some((e) => e.id === storeId) : false;
  const inSplit = !!split && split.includes(active ?? -1);
  const pinned = exts.filter((e) => e.enabled && pins.includes(e.id));

  const openExt = (e: Extension, el: HTMLElement) => {
    const p = extPressed.current;
    extPressed.current = null;
    if (p && p.id === e.id && Date.now() - p.at < 2500) return;
    const r = el.getBoundingClientRect();
    if (e.popup) extOpen.current = e.id;
    invoke("ext_open", { id: e.id, page: e.popup ? "popup" : "options", x: r.right, y: r.bottom + 6 }).catch((err) => note(String(err)));
  };

  const windowButtons = (
    <div className="win-btns flex shrink-0 items-start self-stretch" data-nodrag>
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

  const eqOn = !!(custom as { eq?: { on?: boolean } }).eq?.on;
  // eywa's own look and comet: comet's toolbar (a mic, the page tools inside the address bar, a labelled Assistant button)
  const cometBar = cometLook(custom.style);
  const web = !!tab?.url.startsWith("http");
  const darkSites = settings?.site_theme === "dark";
  // talking into the address bar (only where windows' speech service is there; hidden otherwise)
  const canTalk = typeof window !== "undefined" && ("SpeechRecognition" in window || "webkitSpeechRecognition" in window);
  const [talking, setTalking] = useState(false);
  const talk = () => {
    if (talking) return;
    const w = window as unknown as { SpeechRecognition?: new () => SpeechRec; webkitSpeechRecognition?: new () => SpeechRec };
    const C = w.SpeechRecognition ?? w.webkitSpeechRecognition;
    if (!C) return;
    const r = new C();
    r.lang = navigator.language || "en-US";
    r.onresult = (e) => {
      const said = e.results[0]?.[0]?.transcript?.trim();
      if (said) invoke("go", { input: said });
    };
    r.onend = () => setTalking(false);
    r.onerror = () => setTalking(false);
    setTalking(true);
    r.start();
  };
  // brave's own toolbar: the bookmark button left of the address bar, the shield inside it on the right
  const braveBar = (custom.style ?? custom.browser) === "brave";
  const starBtn = showTool(custom, "star") && (
    <button id="star-btn" className={braveBar ? "ib" : "ib !h-7 !w-7"} title={starred ? "Edit bookmark" : "Bookmark this page (Ctrl+D)"} disabled={!tab?.url.startsWith("http")} onClick={() => run("bookmark")}>
      <IStar size={braveBar ? 18 : 16} filled={starred} style={starred ? { color: "var(--accent)" } : undefined} />
    </button>
  );
  const shieldsBtn = showTool(custom, "shields") && <ShieldsButton tab={tab} on={settings?.shields ?? true} offSites={settings?.shields_off ?? []} count={custom.shieldCount ?? true} onClick={toggle("shields", 340, 470)} />;
  const omniRight = (
    <>
      {tab?.tor && (
        <span className="mr-1 flex h-[26px] items-center gap-1.5 rounded-full bg-[#7d4698]/30 px-2.5 text-[12px] font-semibold text-[#e3b8ff]" title={torUp?.ready ? "Connected to Tor" : `Tor is connecting… ${torUp?.progress ?? 0}%`}>
          {torUp?.ready ? null : <L.LoaderCircle size={12} strokeWidth={2.6} className="animate-spin" />} Tor
        </span>
      )}
      {tab?.url.startsWith("http") && !cometBar && (
        <button className="ib !h-7 !w-7" title="Share this page" onClick={toggle("share", 300, 444, { url: tab.url, title: tab.title })}>
          <L.Share2 size={15} strokeWidth={1.75} />
        </button>
      )}
      {storeId && (
        <button
          className="add-ext mr-1 flex h-[26px] items-center gap-1.5 rounded-full px-3 text-[12px] font-semibold"
          disabled={installed}
          title="Install this extension in Eywa"
          onClick={async () => {
            try {
              await invoke("ext_install", { input: tab!.url });
            } catch (err) {
              note(String(err));
            }
          }}
        >
          <PlusCircle size={14} weight="bold" /> {installed ? "Added to Eywa" : "Add to Eywa"}
        </button>
      )}
      {tab && tab.zoom !== 1 && (
        <button className="h-6 rounded-md px-1.5 text-[11.5px] text-fg/65 hover:bg-fg/10" title="Reset zoom (Ctrl+0)" onClick={() => run("zoom-reset")}>
          {Math.round(tab.zoom * 100)}%
        </button>
      )}
      {tab?.url.startsWith("http") && showTool(custom, "reader") && (
        <button className="ib !h-7 !w-7" title="Reader mode" onClick={() => run("reader")}>
          <IReader size={16} />
        </button>
      )}
      {cometBar && web && (
        <button className="ib !h-7 !w-7" title="Site settings" onClick={toggle("shields", 340, 470)}>
          <L.SlidersHorizontal size={15} strokeWidth={1.75} />
        </button>
      )}
      {crLook() && tab && highMem?.id === tab.id && (
        // chromium's high memory usage chip
        <button id="perf-btn" className="cr-memchip" title={`This tab uses ${(highMem.bytes / 1024 ** 3).toFixed(1)} GB of memory. Closing tabs you don't need frees it up.`} onClick={() => run("perf")}>
          <CrIcon name="v:speedometer" size={16} /> High memory usage
        </button>
      )}
      {crLook() && tab?.woke && (
        // chromium's memory saver chip: this tab was asleep and freed memory for the others
        <button
          id="perf-btn"
          className="ib !h-7 !w-7"
          title={`Memory Saver freed up ${Math.round(tab.woke / 1024 / 1024)} MB for other tasks while this tab was inactive`}
          onClick={() => run("perf")}
        >
          <CrIcon name="v:speedometer" size={17} className="text-[var(--accent)]" />
        </button>
      )}
      {cometBar && !crPriv && (
        <button className={`ib !h-7 !w-7 ${darkSites ? "on-state" : ""}`} title={darkSites ? "Websites dark: on" : "Make websites dark"} onClick={() => setSettings({ site_theme: darkSites ? "auto" : "dark" })}>
          <L.Moon size={15} strokeWidth={1.75} fill={darkSites ? "currentColor" : "none"} />
        </button>
      )}
      {cometBar && web && !crPriv && (
        <button
          className="ib !h-7 !w-7"
          title="Copy link"
          onClick={(e) => {
            const r = e.currentTarget.getBoundingClientRect();
            void navigator.clipboard.writeText(tab!.url).then(() => toastAt("Link copied", r.left + r.width / 2, r.top));
          }}
        >
          {crLook() ? <CrIcon name="v:link" size={17} /> : <L.Link size={15} strokeWidth={1.75} />}
        </button>
      )}
      {braveBar ? shieldsBtn : starBtn}
    </>
  );

  const toolbar = (
    <div className="toolbar-row toolbar-bg flex h-[50px] shrink-0 items-center gap-1 pl-2" onMouseDown={side ? drag : undefined}>
      <button className="ib" title="Back (Alt+←)" disabled={!tab?.canBack} onClick={() => run("back")}>
        <IBack />
      </button>
      <button className="ib" title="Forward (Alt+→)" disabled={!tab?.canForward} onClick={() => run("forward")}>
        <IForward />
      </button>
      <button className="ib" title={tab?.loading ? "Stop" : "Reload (Ctrl+R)"} onClick={() => invoke("nav", { id: active, action: tab?.loading ? "stop" : "reload" })}>
        {tab?.loading ? <IStop /> : <IReload />}
      </button>
      {cometBar && canTalk && (
        <button className={`ib ${talking ? "on-state" : ""}`} title={talking ? "Listening…" : "Search by voice"} onClick={talk}>
          {crLook() ? <CrIcon name="v:mic" size={18} /> : <L.Mic size={17} strokeWidth={1.8} />}
        </button>
      )}
      {settings?.show_home && (
        <button className="ib" title="Home" onClick={() => invoke("go", { input: "eywa://newtab" })}>
          <IHome />
        </button>
      )}
      {braveBar ? (
        // like brave: the bookmark button sits right against the address bar, the two together in the middle
        <div className="mx-auto flex min-w-0 max-w-[900px] flex-1 items-center gap-1">
          {starBtn}
          <div ref={omniBox} className="omni-slot min-w-0 flex-1" data-nodrag>
            <Omnibox ref={omniRef} tab={tab} right={omniRight} />
          </div>
        </div>
      ) : (
        <div ref={omniBox} className="omni-slot mx-1.5 min-w-0 flex-1" data-nodrag>
          <Omnibox ref={omniRef} tab={tab} right={omniRight} />
        </div>
      )}
      {!braveBar && shieldsBtn}
      {cometBar && web && trRef.current && (
        <button className="ib" title="Translate this page" onClick={() => invoke("go", { input: translateUrl(tab!.url, trRef.current!) })}>
          <ITranslate size={18} />
        </button>
      )}
      {showTool(custom, "assistant") && !cometBar && (
        <button className={`ib ai-btn ${aiOpen ? "on-state" : ""}`} title="Assistant" onClick={() => setAiOpen(!aiOpen)}>
          {braveBar ? <L.Sparkles size={18} strokeWidth={1.75} /> : <CometMark size={19} />}
        </button>
      )}
      {showTool(custom, "ambient") && (
        <button className={`ib ${custom.ambient ? "on-state" : ""}`} title={custom.ambient ? "Ambient mode: on" : "Ambient mode: off"} onClick={() => setSettings({ custom: { ...custom, ambient: !custom.ambient } })}>
          <IAmbient size={19} filled={!!custom.ambient} style={custom.ambient ? { color: "var(--accent)" } : undefined} />
        </button>
      )}
      {(showTool(custom, "split") || inSplit) && (
        <button className={`ib ${inSplit ? "on-state" : ""}`} title={inSplit ? "Close split view" : "Split view"} onClick={() => run("split")}>
          <ISplit filled={inSplit} />
        </button>
      )}
      {!crPriv && pinned.map((e) => (
        <button key={e.id} data-ext={e.id} className="ib" title={e.name} onClick={(ev) => openExt(e, ev.currentTarget)}>
          {e.icon ? <img src={e.icon} alt="" className="h-[17px] w-[17px]" /> : <IPuzzle />}
        </button>
      ))}
      {showTool(custom, "eq") && (
        <button id="eq-btn" className={`ib relative ${eqOn ? "eq-on" : ""}`} title="Equalizer" onClick={toggle("eq", 360, 458)}>
          <L.AudioLines size={17} strokeWidth={1.8} />
        </button>
      )}
      {heard.length > 0 && (
        <button className={`ib relative ${heard.some((t) => t.audible) ? "media-on" : ""}`} title="What's playing" onClick={toggle("media", 420, Math.min(560, 16 + Math.min(3, heard.length) * 176))}>
          <IMedia size={18} />
        </button>
      )}
      {crFrame && !crPriv && <span className="mx-1 h-5 w-px bg-fg/15" />}
      {!crPriv && (
        <button id="ext-btn" className="ib" title="Extensions" onClick={toggle("extensions", 340, Math.min(500, 190 + exts.length * 46))}>
          <IPuzzle />
        </button>
      )}
      {downloads.length > 0 && showTool(custom, "downloads") && (
        <button className="ib relative" title="Downloads" onClick={toggle("downloads", 340, Math.min(430, 118 + Math.max(1, Math.min(6, downloads.length)) * 56))}>
          <IDownload size={running > 0 ? 15 : 18} />
          {running > 0 && <DlRing list={downloads} />}
        </button>
      )}
      {update && (
        <button className="update-btn ml-0.5 flex h-7 items-center gap-1.5 rounded-full px-3 text-[12px] font-semibold" title={update.ready ? `Eywa ${update.version} is downloaded` : `Eywa ${update.version} is out`} onClick={toggle("update", 340, 420, { update })}>
          <IUpdate size={15} /> Update
        </button>
      )}
      {crPriv && (
        // comet / chromium in incognito: the icon and the word at the end of the toolbar, no assistant, no extensions
        <span className="cr-priv-label" title="Private tab: nothing from it is saved">
          <CrIcon name="v:incognito" size={18} /> Private
        </span>
      )}
      {cometBar && showTool(custom, "assistant") && !crPriv && (
        <>
          <span className="mx-1 h-5 w-px bg-fg/15" />
          <button className={`assist-btn ${aiOpen ? "on" : ""}`} title="Assistant (Ctrl+Shift+A)" onClick={() => setAiOpen(!aiOpen)}>
            {aiOpen ? <L.X size={16} strokeWidth={2} /> : <L.MessageCircle size={16} strokeWidth={1.9} />}
            Assistant
          </button>
        </>
      )}
      {crFrame && (
        // comet: the tab search sits at the end of the toolbar, after a thin line
        <>
          <span className="mx-1 h-5 w-px bg-fg/15" />
          <button id="tab-search-btn" className="ib" title="Search tabs (Ctrl+Shift+A)" onClick={() => run("tab-search")}>
            <CrIcon name="arrowDown" size={20} />
          </button>
        </>
      )}
      {inElectron && crLook() && (pwWin ? <IncogButton tor={torWin} /> : <ProfileButton onOpen={toggle("profiles", 320, 420)} />)}
      <button className="ib mr-1.5" title="Menu" onClick={toggle("menu", MENU_W + MENU_FLY, Math.min(892, window.innerHeight - 56))}>
        <IMenu size={19} />
      </button>
      {side && !(right && !collapsed && (!compact || revealed)) && windowButtons}
    </div>
  );

  const extras = (
    <>
      {showBar && (
        <BookmarksBar bookmarks={bookmarks} groups={st.groups?.length ?? 0} st={st} />
      )}
      {finding && <FindBar onClose={() => setFinding(false)} />}
      {missing && missing.tab === active && tab?.url === missing.url && (
        <div className="wb-bar flex h-[40px] shrink-0 items-center gap-3 px-4 text-[13px]" data-nodrag>
          <L.Archive size={16} className="shrink-0 text-fg/60" />
          <span className="min-w-0 flex-1 truncate text-fg/80">{`This page doesn't exist anymore. The Wayback Machine may have a saved copy.`}</span>
          <button className="wb-go h-7 shrink-0 rounded-full px-3.5 text-[12.5px] font-semibold" onClick={() => { invoke("go", { input: `https://web.archive.org/web/2/${missing.url}` }); setMissing(null); }}>
            Show saved copy
          </button>
          <button className="ib !h-7 !w-7 shrink-0" title="Close" onClick={() => setMissing(null)}>
            <L.X size={15} />
          </button>
        </div>
      )}
      {askPin && !askDefault && (
        <div className="default-bar flex h-[42px] shrink-0 items-center justify-center gap-3 px-4 text-[13px]" data-nodrag>
          <CometMark size={17} />
          {pinHow ? (
            <span key="how" className="slide-in text-fg/85">
              Right-click the <b>Eywa</b> icon in your taskbar and pick <b>Pin to taskbar</b>.
            </span>
          ) : (
            <span className="text-fg/85">Pin Eywa to your taskbar to open it in one click</span>
          )}
          {!pinHow && (
            <button className="h-[28px] rounded-full px-4 text-[12.5px] font-semibold" style={{ background: "var(--accent)", color: "var(--page)" }} onClick={() => setPinHow(true)}>
              Show me how
            </button>
          )}
          <button
            className="ib absolute right-3 !h-7 !w-7"
            title={pinHow ? "Done" : "Not now"}
            onClick={() => {
              setAskPin(false);
              try {
                localStorage.setItem("eywa.pin-asked", "1");
              } catch {
                /* fine */
              }
            }}
          >
            <X size={14} />
          </button>
        </div>
      )}
      {askDefault && (
        <div className={`default-bar flex h-[42px] shrink-0 items-center gap-3 px-4 text-[13px] justify-center ${crLook() ? "cr-infobar" : ""}`} data-nodrag>
          <CometMark size={17} />
          <span className="text-fg/85">{crLook() ? "Make Eywa Chromium your default browser and pin it to the taskbar" : "Make Eywa your default browser and pin it to the taskbar"}</span>
          <button
            className={crLook() ? "cr-infobar-go" : "default-go h-[28px] rounded-[8px] px-3.5 text-[12.5px] font-semibold"}
            onClick={() => {
              invoke("make_default").catch(() => {});
              setAskDefault(false);
              // then the taskbar, if it isn't pinned yet
              invoke<boolean>("is_pinned")
                .then((p) => !p && (setPinHow(true), setAskPin(true)))
                .catch(() => {});
              try {
                localStorage.setItem("eywa.default-asked", String(Date.now()));
              } catch {
                /* fine */
              }
            }}
          >
            {crLook() ? "Make Eywa Chromium default" : "Make Eywa default"}
          </button>
          <button
            className="ib absolute right-3 !h-7 !w-7"
            title="Not now"
            onClick={() => {
              setAskDefault(false);
              try {
                localStorage.setItem("eywa.default-asked", String(Date.now()));
              } catch {
                /* fine */
              }
            }}
          >
            <X size={14} />
          </button>
        </div>
      )}
    </>
  );

  // the page card: rust clips the page itself to the same rounded corners
  const panels = settings?.panels ?? [];
  const rail = (settings?.show_sidebar ?? true) && !fullscreen;
  // auto-hide: only a thin edge until the mouse gets there (stays out while a panel or the assistant is open)
  const railOpen = !custom.sidebarAuto || railShown || aiOpen || !!openWeb || !!crSide;
  const page = (
    <div className={`page-wrap toolbar-bg relative flex min-h-0 flex-1 gap-2 ${fullscreen || flush ? "" : "pb-2 pl-2"} ${rail || flush ? "pr-0" : "pr-2"} ${showBar || finding || flush ? "pt-0" : "pt-0.5"} ${flush ? "flush" : ""}`}>
      {aiOpen && aiCenter && (
        <div aria-hidden className="ai-stage page-frame absolute inset-y-0 left-0 overflow-hidden" style={{ borderRadius: radius, right: rail ? 42 : 8 }}>
          <Sky planets />
        </div>
      )}
      <div className={`flex h-full min-w-0 flex-1 ${devOpen && devDock === "bottom" ? "flex-col" : "flex-row"} ${flush ? "" : "gap-2"} ${aiOpen && aiCenter ? "invisible !w-0 !flex-none" : ""}`}>
        <div ref={content} id="content" className="page-frame relative min-h-0 min-w-0 flex-1 overflow-hidden" style={{ background: inSplit && inTauri ? "transparent" : "var(--page)", borderRadius: radius }}>
          {!inTauri && <DevPreview tab={tab} split={inSplit ? split : null} all={allTabs} />}
        </div>
        {devOpen && tab && <DevTools tab={tab.id} url={tab.url} dock={devDock} setDock={dockDev} onClose={() => setDevOpen(false)} />}
      </div>
      {aiOpen && (
        <div className={`ai-panel page-frame relative flex h-full shrink-0 flex-col overflow-hidden ${aiLeft ? "-order-1" : ""}`} style={{ background: "var(--page)", borderRadius: radius, width: aiW }}>
          <PanelEdge side={aiLeft ? "right" : "left"} width={aiW} setWidth={setAiW} store="eywa.ai-w" />
          <div className="flex h-11 shrink-0 items-center gap-2 border-b px-3" style={{ borderColor: "var(--line)" }}>
            {ai ? <AiIcon a={ai} size={15} /> : <CometMark size={16} />}
            <span className="flex-1 truncate text-[13px] font-semibold">{ai ? ai.name : "Assistant"}</span>
            <button className="ib !h-7 !w-7" title={aiLeft ? "Move to the right" : "Move to the left"} onClick={() => setAiPlace(aiLeft ? "right" : "left")}>
              {aiLeft ? <L.PanelRight size={14} /> : <L.PanelLeft size={14} />}
            </button>
            {ai && (
              <button className="h-7 rounded-full px-2.5 text-[12px] text-fg/70 hover:bg-fg/10" onClick={() => pickAi(null)}>
                Change
              </button>
            )}
            <button className="ib !h-7 !w-7" title="Close" onClick={() => setAiOpen(false)}>
              <X size={14} />
            </button>
          </div>
          {ai ? (
            <div ref={panelBox} className={`relative min-h-0 flex-1 ${aiLeft ? "mr-[6px]" : "ml-[6px]"}`}>
              {!inTauri && <div className="grid h-full place-items-center text-fg/40">{ai.url}</div>}
            </div>
          ) : (
            <AssistantPicker onPick={pickAi} onClose={() => setAiOpen(false)} />
          )}
        </div>
      )}
      {openWeb && !aiOpen && (
        <div ref={panelBox} className="page-frame relative h-full w-[400px] shrink-0 overflow-hidden" style={{ background: "var(--page)", borderRadius: radius }}>
          {!inTauri && <div className="grid h-full place-items-center text-fg/40">{openWeb}</div>}
        </div>
      )}
      {crSide && !aiOpen && !openWeb && <CrSidePanel kind={crSide} setKind={setCrSide} onClose={() => setCrSide(null)} width={360} radius={radius} />}
      {rail && !railOpen && <div className="rail-edge w-[6px] shrink-0" data-nodrag onMouseEnter={() => (clearTimeout(railTimer.current), setRailShown(true))} />}
      {rail && railOpen && (
        <div
          className={`flex w-[42px] shrink-0 flex-col items-center gap-1 pr-1.5 ${custom.sidebarAuto ? "rail-in" : ""}`}
          data-nodrag
          onMouseEnter={() => clearTimeout(railTimer.current)}
          onMouseLeave={() => {
            if (!custom.sidebarAuto) return;
            clearTimeout(railTimer.current);
            railTimer.current = setTimeout(() => setRailShown(false), 700);
          }}
        >
          <button className={`ib ai-btn ${aiOpen ? "on-state" : ""}`} title="Assistant" onClick={() => setAiOpen(!aiOpen)}>
            <CometMark size={19} />
          </button>
          {crLook() && (
            <button
              className={`ib ${crSide && !aiOpen && !openWeb ? "on-state" : ""}`}
              title="Bookmarks, reading list and history"
              onClick={() => {
                setAiOpen(false);
                setOpenWeb(null);
                setCrSide(crSide && !aiOpen && !openWeb ? null : (crSide ?? "bookmarks"));
              }}
            >
              <CrIcon name="v:bookmarks" size={18} />
            </button>
          )}
          <span className="my-0.5 h-px w-5 bg-fg/10" />
          {panels.map((u) => (
            <button key={u} className={`ib ${openWeb === u && !aiOpen ? "on-state" : ""}`} title={hostOf(u)} onClick={() => {
              setAiOpen(false);
              setOpenWeb(openWeb === u && !aiOpen ? null : u);
            }} onContextMenu={(e) => {
              // a small menu (a confirm() box has no buttons in the frame and got stuck)
              e.preventDefault();
              openPanel({ kind: "panelmenu", url: u }, new DOMRect(e.clientX, e.clientY, 0, 0), 230, 96, "right");
            }}>
              <Favicon url={u} size={18} />
            </button>
          ))}
          <button className="ib" title="Add a web panel" onClick={toggle("addpanel", 300, 384, { current: tab?.url.startsWith("http") ? tab.url : null }, "right")}>
            <IPlus size={16} />
          </button>
        </div>
      )}
    </div>
  );

  // workspace switcher: a button left of the tabs (top layout) or a row of icons under the tabs (side layout)
  const wsButton = (
    <button className="ws-btn mb-1 ml-2 flex h-[30px] shrink-0 items-center gap-1.5 self-end rounded-lg px-2 text-[12.5px] text-fg/80 hover:bg-fg/10" title="Workspaces" data-nodrag onClick={toggle("workspaces", 260, 92 + workspaces.length * 38, {}, "left")}>
      <WsIcon name={ws.icon} size={15} weight="fill" />
      <span className="max-w-[110px] truncate">{ws.name}</span>
      <CaretDown size={11} weight="bold" className="text-fg/50" />
    </button>
  );

  if (fullscreen) return <div ref={content} className="fixed inset-0 bg-black" />;

  if (side)
    return (
      <div className={`strip-bg relative isolate flex h-full ${right ? "flex-row-reverse" : ""}`}>
        {custom.spaceBar && !theme.skin && <SpaceBar />}
        {custom.ambient && <AmbientGlow tab={tab} c={custom} />}
        {(!compact || revealed) && (
          <aside className="flex shrink-0 flex-col pb-2 transition-[width] duration-200" style={{ width: collapsed ? 60 : 248 }} onMouseLeave={compact ? conceal : undefined} onMouseEnter={compact ? reveal : undefined}>
            <div className={`flex h-[44px] shrink-0 items-center gap-2 ${right && !collapsed ? "pl-3" : "px-4"}`} onMouseDown={drag}>
              <CometMark size={18} />
              {!collapsed && <span className="brand text-[14px] font-semibold">Eywa</span>}
              <div className="flex-1" />
              {!collapsed && (
                <button className="ib" title="Small sidebar (Ctrl+B)" onClick={() => setSettings({ sidebar_collapsed: true })}>
                  <SidebarSimple size={16} mirrored={right} />
                </button>
              )}
              {right && !collapsed && windowButtons}
            </div>
            {collapsed && (
              <div className="mb-1 flex justify-center">
                <button className="ib" title="Wide sidebar (Ctrl+B)" onClick={() => setSettings({ sidebar_collapsed: false })}>
                  <SidebarSimple size={16} weight="fill" />
                </button>
              </div>
            )}
            <TabList tabs={tabs} active={active} collapsed={collapsed} split={split} workspaces={workspaces.length} groups={st.groups ?? []} />
            {/* zen style: the workspaces at the bottom of the sidebar */}
            <div className={`mt-1 flex items-center gap-1 px-3 ${collapsed ? "flex-col" : ""}`}>
              {workspaces.map((w) => (
                <button key={w.id} className={`ib ${w.id === ws.id ? "on-state" : ""}`} title={w.name} onClick={() => invoke("workspace_switch", { id: w.id })}>
                  <WsIcon name={w.icon} size={16} weight={w.id === ws.id ? "fill" : "regular"} />
                </button>
              ))}
              <button className="ib" title="Workspaces" onClick={toggle("workspaces", 260, 92 + workspaces.length * 38, {}, "left")}>
                <CaretUp size={13} />
              </button>
            </div>
          </aside>
        )}
        {compact && !revealed && <div className="w-2 shrink-0" onMouseEnter={reveal} />}
        <main className="flex min-w-0 flex-1 flex-col">
          {compact && !revealed && <div className="h-2 shrink-0" onMouseEnter={reveal} />}
          {(!compact || revealed) && (
            <div onMouseEnter={compact ? reveal : undefined} onMouseLeave={compact ? conceal : undefined}>
              {toolbar}
              {extras}
            </div>
          )}
          {page}
        </main>
        {!inTauri && <Overlay />}
      </div>
    );

  // one row: address bar, then the tabs as pills (safari / comet compact style)
  if (single)
    return (
      <div className="strip-bg single relative isolate flex h-full flex-col">
        {custom.spaceBar && !theme.skin && <SpaceBar />}
        {custom.ambient && <AmbientGlow tab={tab} c={custom} />}
        {compact && !revealed ? (
          <div className="h-2 shrink-0" onMouseEnter={reveal} />
        ) : (
          <div onMouseEnter={compact ? reveal : undefined} onMouseLeave={compact ? conceal : undefined}>
            <div className="toolbar-bg flex h-[50px] shrink-0 items-center gap-1 pl-2" onMouseDown={drag}>
              {workspaces.length > 1 && (
                <button className="ib" title={`Workspace: ${ws.name}`} data-nodrag onClick={toggle("workspaces", 260, 92 + workspaces.length * 38, {}, "left")}>
                  <WsIcon name={ws.icon} size={16} weight="fill" />
                </button>
              )}
              <button className="ib" title="Back (Alt+←)" disabled={!tab?.canBack} onClick={() => run("back")}>
                <IBack />
              </button>
              <button className="ib" title="Forward (Alt+→)" disabled={!tab?.canForward} onClick={() => run("forward")}>
                <IForward />
              </button>
              <button className="ib" title={tab?.loading ? "Stop" : "Reload (Ctrl+R)"} onClick={() => invoke("nav", { id: active, action: tab?.loading ? "stop" : "reload" })}>
                {tab?.loading ? <IStop /> : <IReload />}
              </button>
              <div ref={omniBox} className="mx-1.5 w-[30%] min-w-[220px] max-w-[440px] shrink-0" data-nodrag>
                <Omnibox ref={omniRef} tab={tab} right={omniRight} />
              </div>
              <TabStrip tabs={tabs} active={active} onDrag={drag} split={split} workspaces={workspaces.length} groups={st.groups ?? []} groupsBtn={!showBar} />
              <ShieldsButton tab={tab} on={settings?.shields ?? true} offSites={settings?.shields_off ?? []} count={custom.shieldCount ?? true} onClick={toggle("shields", 340, 470)} />
              {showTool(custom, "ambient") && (
                <button className={`ib ${custom.ambient ? "on-state" : ""}`} title={custom.ambient ? "Ambient mode: on" : "Ambient mode: off"} onClick={() => setSettings({ custom: { ...custom, ambient: !custom.ambient } })}>
                  <IAmbient size={18} filled={!!custom.ambient} style={custom.ambient ? { color: "var(--accent)" } : undefined} />
                </button>
              )}
              {showTool(custom, "eq") && (
                <button className={`ib relative ${eqOn ? "eq-on" : ""}`} title="Equalizer" onClick={toggle("eq", 360, 458)}>
                  <L.AudioLines size={17} strokeWidth={1.8} />
                </button>
              )}
              <button className="ib" title="Extensions" onClick={toggle("extensions", 340, Math.min(500, 190 + exts.length * 46))}>
                <IPuzzle />
              </button>
              {update && (
                <button className="update-btn ml-0.5 flex h-7 items-center gap-1.5 rounded-full px-3 text-[12px] font-semibold" onClick={toggle("update", 340, 420, { update })}>
                  <IUpdate size={15} /> Update
                </button>
              )}
              <button className="ib" title="Menu" onClick={toggle("menu", MENU_W + MENU_FLY, Math.min(892, window.innerHeight - 56))}>
                <IMenu size={19} />
              </button>
              {windowButtons}
            </div>
            {extras}
          </div>
        )}
        {page}
        {!inTauri && <Overlay />}
      </div>
    );

  return (
    <div className="strip-bg relative isolate flex h-full flex-col">
      {custom.spaceBar && !theme.skin && <SpaceBar />}
        {custom.ambient && <AmbientGlow tab={tab} c={custom} />}
      {compact && !revealed ? (
        <div className="h-2 shrink-0" onMouseEnter={reveal} />
      ) : (
        <div onMouseEnter={compact ? reveal : undefined} onMouseLeave={compact ? conceal : undefined}>
          <div className="tabrow flex h-[46px] shrink-0 items-stretch" onMouseDown={drag}>
            {workspaces.length > 1 && wsButton}
            <TabStrip tabs={tabs} active={active} onDrag={drag} split={split} workspaces={workspaces.length} groups={st.groups ?? []} groupsBtn={!showBar} />
            {!crFrame && (
              <button id="tab-search-btn" className="ib mx-1 shrink-0 self-center" title="Search tabs (Ctrl+Shift+A)" data-nodrag onClick={() => run("tab-search")}>
                <CaretDown size={14} weight="bold" />
              </button>
            )}
            {windowButtons}
          </div>
          {toolbar}
          {extras}
        </div>
      )}
      {page}
      {!inTauri && <Overlay />}
    </div>
  );
}

/** ambient mode's glow behind the frame, as set in settings → make it yours → ambient mode */
/** ambient mode's glow behind the frame. two layers that cross-fade (only their opacity moves, the graphics card
 * does that for free): a new colour is painted once into the hidden one, which then fades in. before, the colour
 * itself was animated, which redrew the whole window's gradients on every frame for half a second, every time the
 * video's colour changed (about every second while a video plays): that was the lag */
function AmbientGlow({ tab, c }: { tab: Tab | null; c: Custom }) {
  const col = tab?.vtint ?? (c.ambientSites === false ? null : tab?.tint) ?? "transparent";
  const [layers, setLayers] = useState<{ a: string; b: string; front: 0 | 1 }>({ a: col, b: col, front: 0 });
  useEffect(() => {
    setLayers((l) => {
      const shown = l.front === 0 ? l.a : l.b;
      if (shown === col) return l;
      return l.front === 0 ? { a: l.a, b: col, front: 1 } : { a: col, b: l.b, front: 0 };
    });
  }, [col]);
  const cls = `ambient-glow amb-${c.ambientLevel ?? "normal"} ${tab?.vtint ? "video" : ""}`;
  return (
    <div aria-hidden className={`ambient-wrap amb-${c.ambientLevel ?? "normal"} ${tab?.vtint ? "video" : ""} ${c.ambientBreathe === false ? "still" : ""}`}>
      <div className={cls} style={{ "--amb": layers.a, opacity: layers.front === 0 ? 1 : 0 } as React.CSSProperties} />
      <div className={cls} style={{ "--amb": layers.b, opacity: layers.front === 1 ? 1 : 0 } as React.CSSProperties} />
    </div>
  );
}

/** the comet look for the bars: stars and the planets' light behind the tabs and the toolbar */
function SpaceBar() {
  return (
    <div aria-hidden className="space-bar">
      <span className="space-bar-planet a" />
      <span className="space-bar-planet b" />
    </div>
  );
}

/** a ring around the downloads button while files come in: how far along they are together */
function DlRing({ list }: { list: Download[] }) {
  const run = list.filter((d) => d.state === "running");
  const total = run.reduce((a, d) => a + (d.total ?? 0), 0);
  const got = run.reduce((a, d) => a + Math.min(d.got ?? 0, d.total ?? 0), 0);
  const known = run.every((d) => !!d.total);
  const p = known && total ? got / total : 0.25;
  const c = 2 * Math.PI * 12;
  return (
    <svg className={`dl-ring ${known ? "" : "spin"}`} viewBox="0 0 28 28" style={{ transform: known ? "rotate(-90deg)" : undefined }}>
      <circle className="bg" cx="14" cy="14" r="12" />
      <circle className="fg" cx="14" cy="14" r="12" strokeDasharray={c} strokeDashoffset={c * (1 - p)} />
    </svg>
  );
}

const braveLook = () => document.documentElement.dataset.browser === "brave";
function ShieldsButton({ tab, on, offSites, count = true, onClick }: { tab: Tab | null; on: boolean; offSites: string[]; count?: boolean; onClick: (e: React.MouseEvent) => void }) {
  const host = tab && tab.url.startsWith("http") ? new URL(tab.url).hostname.replace(/^www\./, "") : null;
  const up = on && !(host && offSites.includes(host));
  const n = tab?.blocked ?? 0;
  return (
    <button id="shields-btn" className="ib relative" title={up ? `Shields up · ${n} blocked on this page` : "Shields are down for this site"} onClick={onClick}>
      {up && braveLook() ? (
        // brave's shield: filled orange, the comet star in white
        <svg width={19} height={19} viewBox="0 0 24 24" aria-hidden>
          <defs>
            <linearGradient id="bs-g" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#ff7a45" />
              <stop offset="1" stopColor="#f0391d" />
            </linearGradient>
          </defs>
          <path d="M12 2.4c2.6 1.5 5 2.1 7.6 2.3.4 0 .7.4.7.8v5.2c0 5-3.3 8.8-7.9 10.6a1 1 0 0 1-.8 0C7 19.5 3.7 15.7 3.7 10.7V5.5c0-.4.3-.8.7-.8 2.6-.2 5-.8 7.6-2.3z" fill={host ? "url(#bs-g)" : "rgb(var(--fg) / 0.55)"} />
          <path d="M12 7.2c.36 2.3 1.2 3.14 3.5 3.5-2.3.36-3.14 1.2-3.5 3.5-.36-2.3-1.2-3.14-3.5-3.5 2.3-.36 3.14-1.2 3.5-3.5z" fill="#fff" />
        </svg>
      ) : up ? (
        <IShield size={19} filled={!!host} style={host ? { color: "var(--accent)" } : undefined} />
      ) : (
        <IShieldOff size={19} className="text-fg/45" />
      )}
      {up && host && n > 0 && count && (
        <span className={braveLook() ? "absolute -right-0.5 top-0 min-w-[14px] rounded-full bg-[#5a5a60] px-[3px] text-center text-[9px] font-semibold leading-[14px] text-white" : "badge absolute -right-0.5 top-0.5 min-w-[16px] rounded-[5px] px-[3px] text-center text-[9.5px] font-bold leading-[14px]"}>{n > 99 ? "99+" : n}</span>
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
    <div className="toolbar-bg flex h-9 shrink-0 items-center gap-1 px-3" data-nodrag>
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
        className="field h-7 max-w-[360px] flex-1 px-2 text-[13px]"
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
function DevPreview({ tab, split, all }: { tab: Tab | null; split: [number, number] | null; all: Tab[] }) {
  if (!tab) return null;
  const one = (t: Tab) =>
    t.url.startsWith("eywa://") ? (
      <iframe title="page" src={`#/${t.url.slice(7)}${t.private ? "?private" : ""}`} className="h-full w-full border-0" />
    ) : (
      <div className="grid h-full place-items-center text-center text-fg/40">
        <div>
          <Favicon url={t.url} size={28} />
          <p className="mt-3 text-sm">{tabTitle(t)}</p>
          <p className="text-xs text-fg/25">{t.url}</p>
        </div>
      </div>
    );
  if (split) {
    const [l, r] = split.map((id) => all.find((t) => t.id === id)).filter(Boolean) as Tab[];
    return (
      <div className="flex h-full gap-1.5" style={{ background: "var(--toolbar)" }}>
        <div className="flex-1 overflow-hidden rounded-[10px]" style={{ background: "var(--page)" }}>{l && one(l)}</div>
        <div className="flex-1 overflow-hidden rounded-[10px]" style={{ background: "var(--page)" }}>{r && one(r)}</div>
      </div>
    );
  }
  return one(tab);
}


/** the bookmarks bar: as many as fit, the rest behind » at the end (like chrome) */
/** a tab group kept on the bookmarks bar (chromium's saved tab groups). gid: the open group it belongs to */
export type SavedGroup = { key: string; gid?: number | null; name: string; color: string; urls: { url: string; title: string }[] };
const savedOf = (s: unknown): SavedGroup[] => ((s as { custom?: { savedGroups?: SavedGroup[] } })?.custom?.savedGroups ?? []) as SavedGroup[];

/** open a saved group: jump to it when it's open, else bring its tabs back as that group */
async function openSaved(g: SavedGroup, st: TabState, save: (next: SavedGroup) => void) {
  const open = (st.groups ?? []).find((x) => x.id === g.gid) ?? (st.groups ?? []).find((x) => x.name === g.name && x.color === g.color && g.name);
  if (open) {
    const first = st.tabs.find((t) => t.group === open.id);
    if (open.collapsed) await invoke("group_set", { id: open.id, collapsed: false });
    if (first) invoke("tab_activate", { id: first.id });
    return;
  }
  const ids: number[] = [];
  for (const [i, u] of g.urls.entries()) ids.push(await invoke<number>("tab_new", { url: u.url, background: i > 0 }));
  if (!ids.length) return;
  const gid = await invoke<number>("group_new", { tabs: ids });
  await invoke("group_set", { id: gid, name: g.name, color: g.color });
  save({ ...g, gid });
}

function BookmarksBar({ bookmarks: all, groups, st }: { bookmarks: { id: number; url: string; title: string; folder?: string }[]; groups: number; st: TabState }) {
  const box = useRef<HTMLDivElement>(null);
  // eywa chromium's folders sit first on the bar, like chrome's; the bar shows the bookmarks that aren't in one
  const folders = useBookmarkFolders();
  const bookmarks = all.filter((b) => !b.folder || !folders.some((f) => f.name === b.folder));
  const inFolder = (name: string) => all.filter((b) => b.folder === name).map((b) => ({ url: b.url, title: b.title }));
  const [settings, setSettings] = useSettings();
  const saved = crLook() ? savedOf(settings) : [];
  const putSaved = (next: SavedGroup) => {
    const c = customOf(settings);
    const list = savedOf(settings).map((x) => (x.key === next.key ? next : x));
    setSettings({ custom: { ...c, savedGroups: list } } as unknown as Partial<Settings>);
  };
  // an open saved group keeps its tabs, name and colour up to date (like chromium's saved groups)
  useEffect(() => {
    if (!saved.length) return;
    const t = setTimeout(() => {
      let changed = false;
      const list = saved.map((g) => {
        const open = (st.groups ?? []).find((x) => x.id === g.gid);
        if (!open) return g;
        const urls = st.tabs.filter((t) => t.group === open.id && /^https?:/.test(t.url)).map((t) => ({ url: t.url, title: t.title }));
        const next = { ...g, name: open.name, color: open.color, urls: urls.length ? urls : g.urls };
        if (JSON.stringify(next) !== JSON.stringify(g)) changed = true;
        return next;
      });
      if (changed) setSettings({ custom: { ...customOf(settings), savedGroups: list } } as unknown as Partial<Settings>);
    }, 1200);
    return () => clearTimeout(t);
  }, [st, JSON.stringify(saved)]);
  const [fit, setFit] = useState(bookmarks.length);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const measure = () => {
      const items = Array.from(el.querySelectorAll<HTMLElement>("[data-bm]"));
      const end = (it: HTMLElement) => it.offsetLeft + it.offsetWidth;
      // all of them fit: no » needed
      if (!items.length || end(items[items.length - 1]) <= el.clientWidth - 8) return setFit(items.length);
      const room = el.clientWidth - 40; // leave space for »
      let n = 0;
      while (n < items.length && end(items[n]) <= room) n++;
      setFit(n);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [all, folders]);
  const hidden = bookmarks.slice(fit);
  const open = (b: { url: string }, e: React.MouseEvent) => (e.ctrlKey ? invoke("tab_new", { url: b.url, background: true }) : invoke("go", { input: b.url }));
  return (
    <div ref={box} className="toolbar-bg relative flex h-[34px] shrink-0 items-center gap-1 overflow-hidden px-2.5" data-nodrag>
      {/* tab groups, at the start of the bar like brave and chrome */}
      <button
        className="ib bm-groups mr-0.5 shrink-0 !h-[28px] !w-[30px] !rounded-lg"
        title="Tab groups"
        onClick={(e) => openPanel({ kind: "groups" }, e.currentTarget, 300, 120 + groups * 44, "left")}
      >
        {crLook() ? <CrIcon name="v:tab_groups" size={17} /> : <L.LayoutGrid size={15} />}
      </button>
      <span className="mr-1 h-4 w-px shrink-0 bg-fg/10" />
      {saved.map((g) => (
        <button
          key={g.key}
          className="cr-saved-grp"
          style={{ ["--grp" as string]: groupHex(g.color) }}
          title={`${g.name || "Saved group"} · ${g.urls.length} tab${g.urls.length === 1 ? "" : "s"}`}
          onClick={() => void openSaved(g, st, putSaved)}
          onContextMenu={(e) => {
            e.preventDefault();
            openPanel({ kind: "sgmenu", saved: g }, new DOMRect(e.clientX, e.clientY - 6, 0, 0), 260, 120, "left");
          }}
        >
          {g.name || `${g.urls.length} tabs`}
        </button>
      ))}
      {saved.length > 0 && <span className="mx-1 h-4 w-px shrink-0 bg-fg/10" />}
      {folders.map((f) => {
        const items = inFolder(f.name);
        return (
          <button
            key={`f${f.id}`}
            className="bm bm-folder flex h-[28px] max-w-[210px] shrink-0 items-center gap-2 rounded-lg px-2.5 text-[12.5px] text-fg/80 transition-colors hover:bg-fg/10 hover:text-fg"
            title={`${f.name} · ${items.length} bookmark${items.length === 1 ? "" : "s"}`}
            onClick={(e) => openPanel({ kind: "bookmarks", items, folder: f.name }, e.currentTarget, 280, Math.min(460, 24 + Math.max(1, items.length) * 32 + (items.length ? 80 : 44)), "left")}
          >
            <CrIcon name="folderOpen" size={16} />
            <span className="truncate">{f.name}</span>
          </button>
        );
      })}
      {bookmarks.map((b, i) => (
        <button
          key={b.id}
          data-bm
          className="bm flex h-[28px] max-w-[210px] shrink-0 items-center gap-2 rounded-lg px-2.5 text-[12.5px] text-fg/80 transition-colors hover:bg-fg/10 hover:text-fg"
          style={i >= fit ? { visibility: "hidden" } : undefined}
          title={`${b.title || b.url}\n${b.url}`}
          onClick={(e) => open(b, e)}
          onAuxClick={(e) => e.button === 1 && invoke("tab_new", { url: b.url, background: true })}
          onContextMenu={(e) => {
            if (!crLook()) return;
            e.preventDefault();
            openPanel({ kind: "bmmenu", bm: b }, new DOMRect(e.clientX, e.clientY - 6, 0, 0), 280, 300, "left");
          }}
        >
          <Favicon url={b.url} size={16} />
          <span className="truncate">{b.title || b.url}</span>
        </button>
      ))}
      {hidden.length > 0 && (
        <button
          className="ib toolbar-bg absolute right-1.5 top-[3px] !h-[28px] !w-[30px] !rounded-lg"
          title={`${hidden.length} more bookmarks`}
          onClick={(e) => openPanel({ kind: "bookmarks", items: hidden.map((b) => ({ url: b.url, title: b.title })) }, e.currentTarget, 280, Math.min(460, 16 + hidden.length * 32 + 40), "right")}
        >
          <L.ChevronsRight size={15} />
        </button>
      )}
    </div>
  );
}

/** eywa chromium: chrome's avatar button (the profile this window is) */
export type Profile = { id: string; name: string; color: string };
/** chromium's incognito button in place of the profile avatar: the window is private (or private with tor) */
function IncogButton({ tor }: { tor: boolean }) {
  return (
    <span className="cr-incog-btn" title={tor ? "Private window with Tor: every page goes through Tor, nothing is saved" : "Private window: nothing from it is saved"}>
      {tor ? <TorMark size={16} /> : <CrIcon name="v:incognito" size={17} />} {tor ? "Tor" : "Private"}
    </span>
  );
}

function ProfileButton({ onOpen }: { onOpen: (e: React.MouseEvent) => void }) {
  const [p, setP] = useState<{ current: string; list: Profile[] } | null>(null);
  useEffect(() => {
    invoke<{ current: string; list: Profile[] }>("profiles_list").then(setP).catch(() => {});
    return on<{ current: string; list: Profile[] }>("profiles", setP);
  }, []);
  const me = p?.list.find((x) => x.id === p.current);
  if (!me) return null;
  return (
    <button className="cr-avatar-btn" title={`${me.name} · profiles`} onClick={onOpen}>
      <span className="cr-avatar" style={{ background: me.color }}>
        {me.name.trim().charAt(0).toUpperCase()}
      </span>
    </button>
  );
}

/** first time: pick which chatbot lives in the sidebar (like firefox's, comet style: a comet in orbit, stars) */
function AssistantPicker({ onPick, onClose }: { onPick: (id: string) => void; onClose: () => void }) {
  const [sel, setSel] = useState<string | null>(null);
  return (
    <div className="ai-pick relative flex min-h-0 flex-1 flex-col overflow-y-auto px-5 pb-5 pt-8">
      <div className="ai-pick-sky pointer-events-none absolute inset-0" />
      <div className="ai-hero relative mx-auto h-[104px] w-[150px] shrink-0">
        <span className="ai-hero-glow absolute inset-0" />
        {[
          [8, 18, 0],
          [132, 12, 0.8],
          [118, 78, 1.6],
          [22, 84, 2.2],
          [70, 4, 1.2],
        ].map(([x, y, d], i) => (
          <span key={i} className="ai-star absolute" style={{ left: x, top: y, animationDelay: `${d}s` }} />
        ))}
        <img src="/appicons/comet.png" alt="" draggable={false} className="ai-comet absolute left-1/2 top-1/2 h-[96px] w-[96px] -translate-x-1/2 -translate-y-1/2" />
      </div>
      <h2 className="serif relative mt-5 text-center text-[30px] leading-none">Your assistant</h2>
      <p className="relative mx-auto mt-2.5 max-w-[290px] text-center text-[12.5px] leading-relaxed text-fg/55">Pick one. It opens right here next to any page, you sign in on its own site, and you can change it any time.</p>
      <div className="relative mt-6 space-y-1.5">
        {ASSISTANTS.map((a, i) => (
          <button key={a.id} onClick={() => setSel(a.id)} onDoubleClick={() => onPick(a.id)} className={`ai-row stagger flex h-[56px] w-full items-center gap-3 rounded-2xl px-3 text-left ${sel === a.id ? "on" : ""}`} style={{ animationDelay: `${120 + i * 45}ms` }}>
            <span className="ai-row-ic grid h-9 w-9 shrink-0 place-items-center">
              <AiIcon a={a} size={22} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-[13.5px] font-medium">{a.name}</span>
              <span className="block text-[11.5px] text-fg/45">{a.by}</span>
            </span>
            <span className="ai-check grid h-5 w-5 place-items-center rounded-full">{sel === a.id && <L.Check size={12} strokeWidth={3} />}</span>
          </button>
        ))}
      </div>
      <button className="ai-go relative mt-6 h-11 w-full rounded-full text-[14px] font-semibold" disabled={!sel} onClick={() => sel && onPick(sel)}>
        Continue
      </button>
      <button className="relative mx-auto mt-3 text-[12.5px] text-fg/50 transition-colors hover:text-fg/85" onClick={onClose}>
        Not now
      </button>
    </div>
  );
}

/** the side panel's calls to rust, one after the other (see "the web panel follows its box") */
let panelQ: Promise<unknown> = Promise.resolve();
function panelCall(cmd: string, args?: Record<string, unknown>) {
  panelQ = panelQ.then(() => invoke(cmd, args).catch(() => {}));
}

/** the inner edge of a side panel: drag it to make the panel wider or narrower (300px up to half the window) */
function PanelEdge({ side, width, setWidth, store }: { side: "left" | "right"; width: number; setWidth: (w: number) => void; store: string }) {
  const start = useRef<{ x: number; w: number } | null>(null);
  const [drag, setDrag] = useState(false);
  return (
    <div
      className={`panel-edge absolute inset-y-0 z-20 w-[7px] cursor-col-resize ${side === "left" ? "left-0" : "right-0"} ${drag ? "on" : ""}`}
      data-nodrag
      title="Drag to resize"
      onPointerDown={(e) => {
        e.preventDefault();
        (e.target as HTMLElement).setPointerCapture(e.pointerId);
        start.current = { x: e.clientX, w: width };
        setDrag(true);
      }}
      onPointerMove={(e) => {
        const s = start.current;
        if (!s) return;
        const d = side === "left" ? s.x - e.clientX : e.clientX - s.x;
        setWidth(Math.round(Math.max(300, Math.min(window.innerWidth * 0.5, 900, s.w + d))));
      }}
      onPointerUp={(e) => {
        (e.target as HTMLElement).releasePointerCapture(e.pointerId);
        start.current = null;
        setDrag(false);
        try {
          localStorage.setItem(store, String(width));
        } catch {
          /* fine */
        }
      }}
      onDoubleClick={() => setWidth(380)}
    />
  );
}
