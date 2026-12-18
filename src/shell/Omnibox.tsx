// the address bar. typing shows suggestions (history, bookmarks, search) in the popup layer under it
import { Settings2 } from "lucide-react";
import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";
import { Detective, MagnifyingGlass, Warning } from "@phosphor-icons/react";
import { calc, crLook, invoke, on, SEARCH_ENGINES, type Suggestions, type Tab } from "@/lib/api";
import { customOf } from "@/lib/custom";
import { closePanel, openPanel } from "@/lib/panel";
import { CometMark } from "@/lib/ui";
import { useSettings } from "@/lib/hooks";

export type Item = { kind: "go" | "search" | "past" | "history" | "bookmark" | "calc" | "ai" | "tab" | "action"; label: string; sub?: string; input: string; icon?: string; bot?: string; tab?: number };

/** chromium's actions in the address bar: type what you want to do, the action comes first */
const ACTIONS: { words: string[]; label: string; sub: string; run: string }[] = [
  { words: ["clear", "delete history", "browsing data", "cookies", "verlauf löschen", "cache"], label: "Delete browsing data", sub: "History, cookies, cache and more", run: "go:eywa://settings/privacy#clearBrowserData" },
  { words: ["password", "passwörter", "passwort", "logins"], label: "Manage passwords", sub: "Password manager", run: "go:eywa://passwords" },
  { words: ["incognito", "private", "privat", "inkognito"], label: "Open a private window", sub: "Nothing from it is saved", run: "cmd:window_private" },
  { words: ["tor"], label: "Open a private window with Tor", sub: "Every page through the Tor network", run: "cmd:tab_new_tor" },
  { words: ["update", "aktualisieren", "version"], label: "Update Eywa Chromium", sub: "About Eywa", run: "go:eywa://settings/about" },
  { words: ["history", "verlauf"], label: "Open history", sub: "Ctrl+H", run: "go:eywa://history" },
  { words: ["downloads", "download"], label: "Open downloads", sub: "Ctrl+J", run: "go:eywa://downloads" },
  { words: ["extension", "erweiterung", "addon", "add-on"], label: "Manage extensions", sub: "Extensions", run: "go:eywa://extensions" },
  { words: ["bookmark", "lesezeichen"], label: "Manage bookmarks", sub: "Bookmark manager", run: "go:eywa://bookmarks" },
  { words: ["theme", "design", "dark mode", "appearance", "aussehen"], label: "Change the theme", sub: "Appearance", run: "go:eywa://settings/appearance" },
  { words: ["safety", "sicherheit", "security", "leak"], label: "Run safety check", sub: "Updates, passwords, extensions", run: "go:eywa://settings/privacy" },
  { words: ["translate", "übersetzen"], label: "Translate this page", sub: "Google Translate", run: "cmd:translate_page" },
  { words: ["print", "drucken"], label: "Print this page", sub: "Ctrl+P", run: "nav:print" },
  { words: ["settings", "einstellungen"], label: "Open settings", sub: "Eywa Chromium settings", run: "go:eywa://settings" },
  { words: ["sync"], label: "Set up sync", sub: "Code words, no account", run: "go:eywa://settings/you" },
];
function actionsFor(q: string): Item[] {
  const t = q.toLowerCase().trim();
  if (t.length < 3 || /[./:]/.test(t)) return [];
  // what you typed starts one of the words, or has one of them as a whole word ("tutorial" isn't "tor")
  const has = (w: string) => new RegExp(`(^|\\s)${w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(\\s|$)`).test(t);
  return ACTIONS.filter((a) => a.words.some((w) => (t.length >= 4 && w.startsWith(t)) || has(w)))
    .slice(0, 1)
    .map((a) => ({ kind: "action", label: a.label, sub: a.sub, input: a.run }));
}

/** "5 km in miles", "100 f to c", "3 lb in kg": chromium's unit answers in the address bar */
const UNITS: Record<string, [string, number]> = {
  km: ["length", 1000], m: ["length", 1], cm: ["length", 0.01], mm: ["length", 0.001], mi: ["length", 1609.344], mile: ["length", 1609.344], miles: ["length", 1609.344], ft: ["length", 0.3048], feet: ["length", 0.3048], in: ["length", 0.0254], inch: ["length", 0.0254], inches: ["length", 0.0254], yd: ["length", 0.9144],
  kg: ["mass", 1], g: ["mass", 0.001], lb: ["mass", 0.45359237], lbs: ["mass", 0.45359237], oz: ["mass", 0.028349523], t: ["mass", 1000],
  l: ["vol", 1], ml: ["vol", 0.001], gal: ["vol", 3.785411784], cup: ["vol", 0.2365882365],
  kmh: ["speed", 1], "km/h": ["speed", 1], mph: ["speed", 1.609344], "m/s": ["speed", 3.6], kn: ["speed", 1.852],
  gb: ["data", 1e9], mb: ["data", 1e6], kb: ["data", 1e3], tb: ["data", 1e12],
};
export function convert(q: string): string | null {
  const m = /^\s*(-?[\d.,]+)\s*([a-z/°]+)\s+(?:in|to|into|nach|zu)\s+([a-z/°]+)\s*$/i.exec(q);
  if (!m) return null;
  const n = Number(m[1].replace(",", "."));
  const a = m[2].toLowerCase().replace("°", "");
  const b = m[3].toLowerCase().replace("°", "");
  if (!Number.isFinite(n)) return null;
  const temp: Record<string, (x: number) => number> = { c: (x) => x, f: (x) => ((x - 32) * 5) / 9, k: (x) => x - 273.15 };
  const back: Record<string, (x: number) => number> = { c: (x) => x, f: (x) => (x * 9) / 5 + 32, k: (x) => x + 273.15 };
  if (temp[a] && back[b]) return `${+back[b](temp[a](n)).toFixed(2)} °${b.toUpperCase()}`;
  const ua = UNITS[a];
  const ub = UNITS[b];
  if (!ua || !ub || ua[0] !== ub[0]) return null;
  const r = (n * ua[1]) / ub[1];
  return `${+r.toPrecision(6)} ${m[3]}`;
}

/** the chatbots you can ask straight from the address bar (the one picked for the sidebar, else perplexity),
 * and how each takes a question in its address. the ones without that just open */
const ASK: Record<string, { name: string; url: (q: string) => string }> = {
  "4how": { name: "4how", url: (q) => `https://eywa.lol/ask?q=${encodeURIComponent(q)}` },
  chatgpt: { name: "ChatGPT", url: (q) => `https://chatgpt.com/?q=${encodeURIComponent(q)}` },
  perplexity: { name: "Perplexity", url: (q) => `https://www.perplexity.ai/search?q=${encodeURIComponent(q)}` },
  copilot: { name: "Copilot", url: (q) => `https://copilot.microsoft.com/?q=${encodeURIComponent(q)}` },
  mistral: { name: "Le Chat", url: (q) => `https://chat.mistral.ai/chat?q=${encodeURIComponent(q)}` },
  gemini: { name: "Gemini", url: () => "https://gemini.google.com/app" },
  deepseek: { name: "DeepSeek", url: () => "https://chat.deepseek.com/" },
};

function looksLikeUrl(s: string) {
  return /^[a-z]+:\/\//i.test(s) || (/^[^\s]+\.[a-z]{2,}(\/|:|$)/i.test(s) && !s.includes(" ")) || /^localhost(:\d+)?/.test(s);
}

/** a start page: the address bar stays empty there, ready to type (a new tab, a private tab, a tor tab) */
const isStart = (url?: string) => url === "eywa://newtab" || url === "eywa://tor" || !!url?.startsWith("eywa://newtab?");

function shown(url: string, full = false) {
  if (isStart(url)) return "";
  return full ? url : url.replace(/^https?:\/\//, "").replace(/\/$/, "");
}

export const Omnibox = forwardRef<{ focus: () => void }, { tab: Tab | null; right?: React.ReactNode }>(function Omnibox({ tab, right }, ref) {
  const input = useRef<HTMLInputElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const [settings] = useSettings();
  const [focused, setFocused] = useState(false);
  const typedText = useRef("");
  const [iconBad, setIconBad] = useState(false);
  useEffect(() => setIconBad(false), [tab?.favicon]);
  const [text, setText] = useState("");
  const [items, setItems] = useState<Item[]>([]);
  const [sel, setSel] = useState(0);
  const typed = useRef(false);
  const open = useRef(false);
  const [sgOpen, setSgOpen] = useState(false);
  const seq = useRef(0);

  useImperativeHandle(ref, () => ({
    focus: () => {
      input.current?.focus();
      input.current?.select();
    },
  }));

  // follow the tab while not typing
  useEffect(() => {
    if (!focused) setText(tab ? (isStart(tab.url) ? "" : tab.url) : "");
  }, [tab?.url, tab?.id, focused]);

  // a new tab: straight into the address bar
  useEffect(() => {
    // (not on a tor tab: its own search takes the keys once tor is connected)
    if (isStart(tab?.url) && tab?.url !== "eywa://tor" && !tab?.loading) {
      const t = setTimeout(() => input.current?.focus(), 60);
      return () => clearTimeout(t);
    }
  }, [tab?.id]);

  const selRef = useRef(0);
  selRef.current = sel;
  const show = (list: Item[], s: number) => {
    if (!box.current || !list.length) return hide();
    open.current = true;
    // row height of the list's style (make it yours → address bar list)
    const style = customOf(settings).suggestStyle ?? "brave";
    const rowH = style === "compact" ? 36 : style === "cards" ? 50 : 46;
    // the layer only ever grows while the list is open (the card inside is as tall as its rows, the rest of the
    // layer is see-through). resizing the layer re-lays out every webview: doing that 2-3 times on every key
    // (search row → your history → the engine's suggestions) was what made typing lag and the list jump
    const need = Math.min(list.length, 10) * rowH + (style === "cards" ? 14 : 18);
    const h = Math.max(layerH.current, need, Math.min(6, 10) * rowH + 18);
    layerH.current = h;
    // brave: the list hangs right off the bar, the two one piece (see .omni.sg-open)
    // most browsers' lists grow straight out of their address bar (safari, arc, zen and eywa's own float below it)
    const brave = ["brave", "chrome", "edge", "vivaldi", "duckduckgo", "opera", "firefox", "tor", "librewolf"].includes(customOf(settings).style ?? "");
    if (brave !== sgOpen) setSgOpen(brave);
    openPanel({ kind: "suggest", items: list, sel: s, q: typedText.current, style, flush: brave }, box.current, box.current.offsetWidth, h, "left");
  };
  const layerH = useRef(0);

  const hide = () => {
    if (!open.current) return;
    open.current = false;
    layerH.current = 0;
    setSgOpen(false);
    closePanel();
  };

  const lookup = async (q: string) => {
    const my = ++seq.current;
    typedText.current = q;
    // like brave: "what you typed – Google" first, "what you typed – Ask Perplexity" last
    const engine = SEARCH_ENGINES.find((e) => e.id === settings?.search)?.name ?? "Google";
    const first: Item = looksLikeUrl(q) ? { kind: "go", label: q, input: q } : { kind: "search", label: q, sub: engine, input: q };
    const botId = ASK[customOf(settings).ai ?? ""] ? (customOf(settings).ai as string) : "4how";
    const bot = ASK[botId];
    const src = customOf(settings).suggest ?? {};
    const ask: Item[] = looksLikeUrl(q) || q.length > 400 || src.ai === false ? [] : [{ kind: "ai", label: q, sub: `Ask ${bot.name}`, input: bot.url(q), bot: botId }];
    // quick maths in the address bar ("12*7" → = 84)
    const sum = calc(q);
    const conv = sum == null ? convert(q) : null;
    const head: Item[] = [
      ...actionsFor(q),
      ...(sum != null ? [{ kind: "calc", label: `= ${sum.toLocaleString()}`, sub: q, input: q } as Item] : conv ? [{ kind: "calc", label: `= ${conv}`, sub: q, input: q } as Item] : []),
    ];
    let list: Item[] = [...head, first, ...ask];
    // the first time: show the search row right away. while the list is already open the old rows stay until
    // your own results are there (a few ms), so it doesn't shrink to two rows and grow again on every key
    const wasOpen = open.current;
    const quick = setTimeout(() => {
      if (my !== seq.current) return;
      show(list, 0);
      setItems(list);
      setSel(0);
    }, wasOpen ? 120 : 0);
    // your own things first (fast), the search engine's suggestions join when they come
    const build = (s: Suggestions, web: string[]) =>
      [
        ...head,
        first,
        // what you searched before (a clock, like other browsers), then the sites you open most
        ...(src.history === false ? [] : (s.past ?? []).filter((x) => x.toLowerCase() !== q.toLowerCase()).map((x): Item => ({ kind: "past", label: x, input: x }))),
        // a page that's already open: "switch to this tab" (chromium's tab switch suggestion)
        ...(s.tabs ?? []).map((t): Item => ({ kind: "tab", label: t.title || t.url, sub: t.url.replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/\/$/, ""), input: t.url, tab: t.id, icon: t.icon })),
        ...s.local.filter((l) => (l.kind === "history" ? src.history !== false : src.bookmarks !== false) && !(s.tabs ?? []).some((t) => t.url === l.url)).map((l): Item => ({ kind: l.kind, label: l.title || l.url, sub: l.url.replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/\/$/, ""), input: l.url, icon: l.icon })),
        ...web.filter((x) => x !== q && !(s.past ?? []).some((p) => p.toLowerCase() === x.toLowerCase())).map((x): Item => ({ kind: "search", label: x, input: x })),
      ]
        .slice(0, 9 - ask.length)
        .concat(ask);
    const same = (a: Item[], b: Item[]) => a.length === b.length && a.every((x, i) => x.kind === b[i].kind && x.label === b[i].label && x.input === b[i].input);
    try {
      // a tor tab asks nobody: the suggestion request would leave your pc past tor, with what you typed
      const webP = tab?.tor ? Promise.resolve([] as string[]) : invoke<string[]>("suggest_web", { q }).catch(() => [] as string[]);
      const s = await invoke<Suggestions>("suggest", { q });
      if (my !== seq.current) return;
      clearTimeout(quick);
      const mine = build(s, []);
      list = mine;
      setItems(list);
      setSel(0);
      show(list, 0);
      const web = await webP;
      if (my !== seq.current || !web.length) return;
      const all = build(s, web);
      if (!same(all, list)) {
        list = all;
        setItems(list);
        show(list, 0);
      }
    } catch {
      /* suggestions are optional */
    }
  };

  useEffect(() => {
    if (!focused || !typed.current) return;
    const q = text.trim();
    if (!q) {
      seq.current++;
      setItems([]);
      hide();
      return;
    }
    const t = setTimeout(() => lookup(q), 70);
    return () => clearTimeout(t);
  }, [text, focused]);

  const go = (value: string) => {
    if (!value.trim()) return;
    typed.current = false;
    seq.current++;
    hide();
    invoke("go", { input: value.trim() });
    input.current?.blur();
  };

  // a suggestion picked. "ask your assistant" opens the question in the assistant beside the page (the one
  // you picked for the sidebar); with none picked yet it opens in a tab
  const choose = (it: Item) => {
    if (it.kind === "tab" || it.kind === "action") {
      typed.current = false;
      seq.current++;
      hide();
      input.current?.blur();
      if (it.kind === "tab") return void invoke("tab_activate", { id: it.tab });
      if (it.input.startsWith("go:")) return void invoke("tab_new", { url: it.input.slice(3) });
      if (it.input.startsWith("nav:")) return void invoke("nav", { id: tab?.id, action: it.input.slice(4) }).catch(() => {});
      return void invoke(it.input.slice(4), {}).catch(() => {});
    }
    if (it.kind === "ai" && customOf(settings).ai) {
      typed.current = false;
      seq.current++;
      hide();
      input.current?.blur();
      window.dispatchEvent(new CustomEvent("eywa-ask", { detail: it.input }));
      return;
    }
    go(it.input);
  };
  // a click on a suggestion in the popup layer
  useEffect(
    () =>
      on<{ type: string; index: number }>("overlay-msg", (m) => {
        if (m.type === "pick" && items[m.index]) choose(items[m.index]);
        // the mouse over a row picks it (enter then goes there), like brave; it stays when the mouse leaves
        if (m.type === "hover" && items[m.index] && m.index !== selRef.current) {
          setSel(m.index);
          show(items, m.index);
        }
      }),
    [items, settings],
  );

  const move = (d: number) => {
    if (!items.length) return;
    const n = (sel + d + items.length) % items.length;
    setSel(n);
    show(items, n);
  };

  const secure = tab?.url.startsWith("https://");
  const internal = tab?.url.startsWith("eywa://");

  return (
    <div ref={box} className={`omni flex items-center gap-2 pl-3 pr-1 ${focused ? "focus" : ""} ${sgOpen && focused ? "sg-open" : ""}`} onMouseDown={(e) => !focused && e.target === e.currentTarget && input.current?.focus()}>
      {tab?.tor && !focused && (
        <span className="flex shrink-0 items-center gap-1 rounded-md bg-[#7d4698]/35 px-1.5 py-0.5 text-[11px] font-semibold text-[#e3b8ff]">
          <img src="/tor.png" width={13} height={13} alt="" /> Tor
        </span>
      )}
      {tab?.private && !tab?.tor && !focused && !crLook() && (
        <span className="flex shrink-0 items-center gap-1 rounded-md bg-[#8b5cf6]/25 px-1.5 py-0.5 text-[11px] font-semibold text-[#d8b4ff]">
          <Detective size={12} weight="fill" /> Private
        </span>
      )}
      <span
        className={`grid shrink-0 place-items-center text-fg/45 ${!focused && tab?.url.startsWith("http") ? "-ml-1.5 h-7 w-7 cursor-pointer rounded-full transition-colors hover:bg-fg/10 hover:text-fg/80" : "w-4"}`}
        title={!focused && tab?.url.startsWith("http") ? "About this site" : undefined}
        onMouseDown={(e) => {
          if (focused || !tab?.url.startsWith("http")) return;
          e.preventDefault();
          {
            // taller when the site has permissions (each a row, plus "reset permissions")
            let host = "";
            try {
              host = new URL(tab.url).hostname;
            } catch {
              /* */
            }
            const n = Object.keys(settings?.permissions ?? {}).filter((k) => {
              const h = k.split("|")[0];
              return h === host || h === host.replace(/^www\./, "");
            }).length;
            openPanel({ kind: "siteinfo", url: tab.url, id: tab.id }, e.currentTarget, 340, 330 + n * 44 + (n ? 48 : 0), "left");
          }
        }}
      >
        {focused || !tab || isStart(tab.url) ? (
          <MagnifyingGlass size={15} />
        ) : internal ? (
          <CometMark size={15} />
        ) : secure ? (
          // the site's own icon; on hover it turns into the site settings knobs
          <span className="omni-site">
            {tab.favicon && !iconBad ? <img src={tab.favicon} alt="" width={16} height={16} onError={() => setIconBad(true)} /> : <Settings2 size={15} strokeWidth={2} />}
            <Settings2 size={15} strokeWidth={2} className="omni-knobs" />
          </span>
        ) : (
          <Warning size={15} className="text-amber-300/80" />
        )}
      </span>
      <div className="relative h-full min-w-0 flex-1">
        <input
          ref={input}
          value={focused ? text : ""}
          spellCheck={false}
          placeholder={focused || !tab || isStart(tab.url) ? (tab?.tor ? "Search with Tor or type a web address" : tab?.private ? "Search privately or type a web address" : "Search or type a web address") : ""}
          onChange={(e) => {
            typed.current = true;
            setText(e.target.value);
          }}
          onFocus={(e) => {
            setFocused(true);
            typed.current = false;
            requestAnimationFrame(() => e.target.select());
          }}
          onBlur={() => {
            setFocused(false);
            typed.current = false;
            // a click on a suggestion lands a moment after the blur
            // (and only close our own suggestions, not a menu that was just opened)
            setTimeout(hide, 180);
          }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") {
              e.preventDefault();
              move(1);
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              move(-1);
            } else if (e.key === "Enter") {
              e.preventDefault();
              const it = items[sel];
              if (typed.current && it) choose(it);
              else go(text);
            } else if (e.key === "Escape") {
              setText(tab && !isStart(tab.url) ? tab.url : "");
              typed.current = false;
              hide();
              invoke("nav", { id: tab?.id, action: "focus" });
            }
          }}
          className="h-full w-full bg-transparent text-[13.5px] text-fg outline-none placeholder:text-fg/45"
        />
        {/* not focused: host bright, the rest dim */}
        {!focused && tab && !isStart(tab.url) && (
          <div className="pointer-events-none absolute inset-0 flex items-center truncate text-[13.5px]">
            {cometLook(customOf(settings).style) && !customOf(settings).fullUrl && tab.url.startsWith("http") ? <SiteAndTitle url={tab.url} title={tab.title} /> : <Pretty url={tab.url} full={!!customOf(settings).fullUrl} />}
          </div>
        )}
      </div>
      {/* the buttons stay put while you type, and clicking them (or the space around them) never
          puts the cursor in the address bar */}
      {right && (
        <div
          className="omni-right flex shrink-0 items-center gap-0.5 self-stretch pl-1"
          onMouseDown={(e) => {
            e.preventDefault();
            e.stopPropagation();
          }}
        >
          {right}
        </div>
      )}
    </div>
  );
});

function Pretty({ url, full }: { url: string; full?: boolean }) {
  const s = shown(url, full);
  try {
    const u = new URL(url);
    if (!u.protocol.startsWith("http")) return <span className="text-fg/80">{s}</span>;
    const host = u.host;
    const i = s.indexOf(host);
    return (
      <span className="truncate">
        <span className="text-fg/40">{s.slice(0, i)}</span>
        <span className="text-fg/90">{host}</span>
        <span className="text-fg/40">{s.slice(i + host.length)}</span>
      </span>
    );
  } catch {
    return <span className="text-fg/80">{s}</span>;
  }
}

/** eywa's own look and comet: the address bar is as comet shows it */
export const cometLook = (style?: string | null) => !style || style === "eywa" || style === "comet";

/** like comet when you're not typing: "perplexity.ai / the page's title" */
function SiteAndTitle({ url, title }: { url: string; title: string }) {
  let host = url;
  try {
    host = new URL(url).hostname.replace(/^www\./, "");
  } catch {
    /* */
  }
  const t = (title || "").trim();
  const showT = t && t.toLowerCase() !== host.toLowerCase() && !/^https?:/.test(t);
  return (
    <span className="truncate">
      <span className="text-fg/90">{host}</span>
      {showT && (
        <>
          <span className="mx-1.5 text-fg/35">/</span>
          <span className="text-fg/60">{t}</span>
        </>
      )}
    </span>
  );
}
