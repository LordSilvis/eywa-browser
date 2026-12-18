// chromium's side panel (eywa chromium): bookmarks, reading list and history next to the page, picked from the
// combobox in its header like chrome's. comet's grey card, teal for what's open
import { useEffect, useMemo, useState } from "react";
import { hostOf, invoke, on, timeAgo } from "@/lib/api";
import { useBookmarkFolders, useBookmarks, useSettings } from "@/lib/hooks";
import { Favicon } from "@/lib/ui";
import { CrIcon } from "@/lib/crIcons";
import { PICKER, THEMES } from "@/lib/themes";
import { customOf } from "@/lib/custom";
import { Switch } from "@/lib/ui";

export type SideKind = "bookmarks" | "reading" | "history" | "reader" | "customize";
const KINDS: { id: SideKind; name: string; icon: string }[] = [
  { id: "reader", name: "Reading mode", icon: "v:text_analysis" },
  { id: "customize", name: "Customize Eywa", icon: "palette" },
  { id: "bookmarks", name: "Bookmarks", icon: "v:bookmarks" },
  { id: "reading", name: "Reading list", icon: "v:reading_list" },
  { id: "history", name: "History", icon: "v:history" },
];

type Read = { url: string; title: string; at: number; file: string | null; read: boolean; progress?: number };
type Hist = { id: number; url: string; title: string; at: number };

const go = (url: string, bg = false) => (bg ? invoke("tab_new", { url, background: true }) : invoke("go", { input: url }));

export function CrSidePanel({ kind, setKind, onClose, width, radius }: { kind: SideKind; setKind: (k: SideKind) => void; onClose: () => void; width: number; radius: number }) {
  const [pick, setPick] = useState(false);
  const [q, setQ] = useState("");
  const cur = KINDS.find((k) => k.id === kind)!;
  useEffect(() => setQ(""), [kind]);
  return (
    <div className="cr-side page-frame relative flex h-full shrink-0 flex-col overflow-hidden" style={{ width, borderRadius: radius }}>
      <div className="cr-side-head">
        <span className="relative">
          <button className="cr-side-combo" onClick={() => setPick(!pick)} aria-haspopup="listbox" aria-expanded={pick}>
            <CrIcon name={cur.icon} size={18} />
            <span>{cur.name}</span>
            <CrIcon name="arrowDown" size={18} />
          </button>
          {pick && (
            <span className="cr-menu absolute left-0 top-9 z-30 flex w-[220px] flex-col py-1" role="listbox" onMouseLeave={() => setPick(false)}>
              {KINDS.map((k) => (
                <button key={k.id} role="option" aria-selected={k.id === kind} className="flex items-center gap-3" onClick={() => (setKind(k.id), setPick(false))}>
                  <CrIcon name={k.icon} size={18} />
                  <span className="flex-1">{k.name}</span>
                  {k.id === kind && <CrIcon name="check" size={18} />}
                </button>
              ))}
            </span>
          )}
        </span>
        <span className="flex-1" />
        <button className="ib" title="Close side panel" onClick={onClose}>
          <CrIcon name="v:close" size={20} />
        </button>
      </div>
      {kind !== "reader" && kind !== "customize" && (
      <label className="cr-side-search">
        <CrIcon name="v:search" size={18} />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={`Search ${cur.name.toLowerCase()}`} />
      </label>
      )}
      <div className="cr-side-body">
        {kind === "bookmarks" && <Marks q={q} />}
        {kind === "reading" && <Reading q={q} />}
        {kind === "history" && <History q={q} />}
        {kind === "reader" && <ReaderView />}
        {kind === "customize" && <CustomizePanel />}
      </div>
    </div>
  );
}

const match = (q: string, ...s: string[]) => !q.trim() || s.join(" ").toLowerCase().includes(q.trim().toLowerCase());

function Row({ url, title, sub, onRemove, removeTitle }: { url: string; title: string; sub: string; onRemove?: () => void; removeTitle?: string }) {
  return (
    <div className="cr-side-row group">
      <button className="flex min-w-0 flex-1 items-center gap-3 text-left" title={url} onClick={(e) => go(url, e.ctrlKey)} onAuxClick={(e) => e.button === 1 && go(url, true)}>
        <Favicon url={url} size={16} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[13px]">{title || url}</span>
          <span className="block truncate text-[12px] text-fg/55">{sub}</span>
        </span>
      </button>
      {onRemove && (
        <button className="ib opacity-0 group-hover:opacity-100" title={removeTitle} onClick={onRemove}>
          <CrIcon name="v:close" size={18} />
        </button>
      )}
    </div>
  );
}

function Marks({ q }: { q: string }) {
  const all = useBookmarks();
  const folders = useBookmarkFolders();
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const names = new Set(folders.map((f) => f.name));
  const loose = all.filter((b) => (!b.folder || !names.has(b.folder)) && match(q, b.title, b.url));
  if (!all.length) return <p className="cr-side-empty">Bookmarks you star show up here.</p>;
  return (
    <>
      {folders.map((f) => {
        const inside = all.filter((b) => b.folder === f.name && match(q, b.title, b.url));
        if (q.trim() && !inside.length) return null;
        const isOpen = !!open[f.name] || !!q.trim();
        return (
          <div key={f.id}>
            <button className="cr-side-row w-full text-left" onClick={() => setOpen({ ...open, [f.name]: !open[f.name] })}>
              <span className={`grid w-4 place-items-center text-fg/60 transition-transform ${isOpen ? "rotate-90" : ""}`}>
                <CrIcon name="v:chevron_right" size={16} />
              </span>
              <CrIcon name="folderOpen" size={18} />
              <span className="min-w-0 flex-1 truncate text-[13px]">{f.name}</span>
              <span className="text-[12px] text-fg/45">{inside.length}</span>
            </button>
            {isOpen && (
              <div className="pl-6">
                {inside.map((b) => (
                  <Row key={b.id} url={b.url} title={b.title} sub={hostOf(b.url)} />
                ))}
              </div>
            )}
          </div>
        );
      })}
      {loose.map((b) => (
        <Row key={b.id} url={b.url} title={b.title} sub={hostOf(b.url)} onRemove={() => invoke("bookmark_delete", { id: b.id })} removeTitle="Delete bookmark" />
      ))}
    </>
  );
}

function Reading({ q }: { q: string }) {
  const [s] = useSettings();
  const list = (((s?.custom as { readingList?: Read[] } | undefined)?.readingList ?? []) as Read[]).filter((x) => match(q, x.title, x.url));
  const [busy, setBusy] = useState(false);
  const unread = list.filter((x) => !x.read);
  const read = list.filter((x) => x.read);
  const part = (items: Read[]) =>
    items.map((it) => (
      <div key={it.url} className="cr-side-row group">
        <button className="flex min-w-0 flex-1 items-center gap-3 text-left" title={it.url} onClick={() => invoke("reading_open", { url: it.url, offline: false })}>
          <Favicon url={it.url} size={16} />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[13px]">{it.title || it.url}</span>
            <span className="block truncate text-[12px] text-fg/55">
              {hostOf(it.url)} · {!it.read && it.progress ? `${Math.round(it.progress * 100)}% read` : timeAgo(it.at)}
            </span>
            {!it.read && !!it.progress && (
              <span className="cr-read-prog">
                <span style={{ width: `${Math.round(it.progress * 100)}%` }} />
              </span>
            )}
          </span>
        </button>
        {it.file && (
          <button className="ib opacity-0 group-hover:opacity-100" title="Open the saved copy (works offline)" onClick={() => invoke("reading_open", { url: it.url, offline: true })}>
            <CrIcon name="v:download" size={18} />
          </button>
        )}
        <button className="ib opacity-0 group-hover:opacity-100" title="Remove" onClick={() => invoke("reading_remove", { url: it.url })}>
          <CrIcon name="v:close" size={18} />
        </button>
      </div>
    ));
  return (
    <>
      <button
        className="cr-btn mx-3 mb-2 mt-1 w-[calc(100%-24px)]"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          await invoke("reading_add", { id: null }).catch(() => {});
          setBusy(false);
        }}
      >
        <CrIcon name="v:add" size={18} /> Add current tab
      </button>
      {!list.length && <p className="cr-side-empty">Pages you add are kept here, and work offline too.</p>}
      {unread.length > 0 && <p className="cr-side-h">Unread</p>}
      {part(unread)}
      {read.length > 0 && <p className="cr-side-h">Read</p>}
      {part(read)}
    </>
  );
}

function History({ q }: { q: string }) {
  const [items, setItems] = useState<Hist[]>([]);
  useEffect(() => {
    let live = true;
    const load = () =>
      invoke<Hist[]>("history", { q, limit: 200 })
        .then((r) => live && setItems(r))
        .catch(() => {});
    const t = setTimeout(load, q ? 150 : 0);
    // new visits come in while the panel is open
    const off = on("tabs", () => {
      clearTimeout(t2);
      t2 = setTimeout(load, 800);
    });
    let t2: ReturnType<typeof setTimeout> | undefined;
    return () => {
      live = false;
      clearTimeout(t);
      clearTimeout(t2);
      off();
    };
  }, [q]);
  const days = useMemo(() => {
    const out: [string, Hist[]][] = [];
    const today = new Date().toDateString();
    const yest = new Date(Date.now() - 86_400_000).toDateString();
    for (const h of items) {
      const d = new Date(h.at).toDateString();
      const label = d === today ? "Today" : d === yest ? "Yesterday" : new Date(h.at).toLocaleDateString([], { weekday: "long", month: "long", day: "numeric" });
      const last = out[out.length - 1];
      if (last && last[0] === label) last[1].push(h);
      else out.push([label, [h]]);
    }
    return out;
  }, [items]);
  if (!items.length) return <p className="cr-side-empty">{q ? "No search results found" : "Pages you visit show up here."}</p>;
  return (
    <>
      {days.map(([label, list]) => (
        <div key={label}>
          <p className="cr-side-h">{label}</p>
          {list.map((h) => (
            <Row key={h.id} url={h.url} title={h.title} sub={`${hostOf(h.url)} · ${new Date(h.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`} onRemove={() => invoke("history_delete", { id: h.id }).then(() => setItems((x) => x.filter((y) => y.id !== h.id)))} removeTitle="Remove from history" />
          ))}
        </div>
      ))}
      <button className="cr-side-link" onClick={() => invoke("tab_new", { url: "eywa://history" })}>
        <span className="flex-1 text-left">Full history</span>
        <CrIcon name="v:open_in_new" size={18} />
      </button>
    </>
  );
}

type Article = { title: string; byline: string; site: string; blocks: [string, string][] };
/** chromium's reading mode in the side panel: the open page's text, bigger and calmer, a size and a font to pick.
 * follows the tab you're on */
function ReaderView() {
  const [a, setA] = useState<Article | null | undefined>(undefined);
  const [size, setSize] = useState(() => Number(localStorage.getItem("eywa-reader-size")) || 16);
  const [serif, setSerif] = useState(() => localStorage.getItem("eywa-reader-serif") === "1");
  useEffect(() => {
    let alive = true;
    let timer = 0;
    const load = () => {
      clearTimeout(timer);
      timer = window.setTimeout(() => invoke<Article | null>("reader_extract", {}).then((r) => alive && setA(r)).catch(() => alive && setA(null)), 350);
    };
    load();
    const off = on("tabs", load);
    return () => {
      alive = false;
      clearTimeout(timer);
      off();
    };
  }, []);
  // chromium's "read aloud": the system's voices, sentence by sentence, the one being read lit up
  const [speaking, setSpeaking] = useState(false);
  const [at, setAt] = useState(-1);
  const stop = () => {
    speechSynthesis.cancel();
    setSpeaking(false);
    setAt(-1);
  };
  useEffect(() => stop, []);
  useEffect(() => stop(), [a?.title]);
  const speak = (art: Article) => {
    speechSynthesis.cancel();
    setSpeaking(true);
    const lang = document.documentElement.lang || navigator.language;
    const parts: [number, string][] = [[-1, art.title], ...art.blocks.map((b, i) => [i, b[1]] as [number, string])];
    parts.forEach(([i, text], n) => {
      const u = new SpeechSynthesisUtterance(text);
      u.lang = lang;
      u.onstart = () => setAt(i);
      if (n === parts.length - 1) u.onend = () => (setSpeaking(false), setAt(-1));
      speechSynthesis.speak(u);
    });
  };
  const keep = (k: string, v: string) => {
    try {
      localStorage.setItem(k, v);
    } catch {
      /* not kept */
    }
  };
  return (
    <div className="cr-reader">
      <div className="cr-reader-bar">
        <button className={`cr-reader-opt ${!serif ? "on" : ""}`} onClick={() => (setSerif(false), keep("eywa-reader-serif", "0"))}>
          Sans
        </button>
        <button className={`cr-reader-opt ${serif ? "on" : ""}`} style={{ fontFamily: "Georgia, serif" }} onClick={() => (setSerif(true), keep("eywa-reader-serif", "1"))}>
          Serif
        </button>
        <span className="flex-1" />
        {a && a.blocks.length > 0 && typeof speechSynthesis !== "undefined" && (
          <button className="ib" title={speaking ? "Stop reading aloud" : "Read aloud"} onClick={() => (speaking ? stop() : speak(a))}>
            <CrIcon name={speaking ? "v:pause" : "v:play_arrow"} size={18} />
          </button>
        )}
        <button className="ib" title="Smaller text" onClick={() => setSize((x) => (keep("eywa-reader-size", String(Math.max(12, x - 1))), Math.max(12, x - 1)))}>
          <CrIcon name="v:zoom_out" size={18} />
        </button>
        <button className="ib" title="Bigger text" onClick={() => setSize((x) => (keep("eywa-reader-size", String(Math.min(26, x + 1))), Math.min(26, x + 1)))}>
          <CrIcon name="v:zoom_in" size={18} />
        </button>
      </div>
      {a === undefined ? (
        <p className="cr-side-empty">Getting the page ready…</p>
      ) : !a || !a.blocks.length ? (
        <p className="cr-side-empty">Reading mode isn't available on this page. Open an article and it shows up here.</p>
      ) : (
        <article className="cr-reader-text" style={{ fontSize: size, fontFamily: serif ? "Georgia, 'Times New Roman', serif" : undefined }}>
          <h1>{a.title}</h1>
          <p className="cr-reader-by">{[a.byline, a.site].filter(Boolean).join(" · ")}</p>
          {a.blocks.map(([k, v], i) => {
            const cls = at === i ? "cr-reader-now" : undefined;
            return k === "h" ? <h2 key={i} className={cls}>{v}</h2> : k === "li" ? <p key={i} className={`cr-reader-li ${cls ?? ""}`}>{v}</p> : k === "q" ? <blockquote key={i} className={cls}>{v}</blockquote> : <p key={i} className={cls}>{v}</p>;
          })}
        </article>
      )}
    </div>
  );
}

/** chromium's "customize chrome" side panel: the theme (comet's colour chips), the new tab page's cards and
 * shortcuts, and the way to the toolbar's buttons */
function CustomizePanel() {
  const [s, set] = useSettings();
  if (!s) return null;
  const c = customOf(s);
  const nt = c.newtab ?? {};
  const setNt = (k: "shortcuts" | "resume", v: boolean) => set({ custom: { ...c, newtab: { ...nt, [k]: v } } } as never);
  const ids = PICKER.find((g) => g.label === "Comet")?.ids ?? [];
  return (
    <div className="cr-cust">
      <p className="cr-cust-h">Appearance</p>
      <div className="cr-cust-card">
        <div className="cr-ap-chips" role="radiogroup" aria-label="Theme">
          {ids.map((id) => {
            const t = THEMES.find((x) => x.id === id);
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
              </button>
            );
          })}
        </div>
        <button className="cr-cust-row" onClick={() => invoke("tab_new", { url: "eywa://settings/appearance" })}>
          <CrIcon name="palette" size={18} /> <span className="flex-1 text-left">More themes</span> <CrIcon name="v:open_in_new" size={16} />
        </button>
      </div>
      <p className="cr-cust-h">New tab page</p>
      <div className="cr-cust-card">
        <label className="cr-cust-row">
          <span className="flex-1">Shortcuts</span>
          <Switch on={nt.shortcuts ?? true} onChange={(v) => setNt("shortcuts", v)} />
        </label>
        <label className="cr-cust-row">
          <span className="flex-1">Continue where you left off</span>
          <Switch on={nt.resume ?? true} onChange={(v) => setNt("resume", v)} />
        </label>
        <button className="cr-cust-row" onClick={() => invoke("go", { input: "eywa://newtab/customize" })}>
          <CrIcon name="v:image" size={18} /> <span className="flex-1 text-left">Background and layout</span> <CrIcon name="v:submenu_arrow" size={16} />
        </button>
      </div>
      <p className="cr-cust-h">Toolbar</p>
      <div className="cr-cust-card">
        <button className="cr-cust-row" onClick={() => invoke("tab_new", { url: "eywa://settings/make" })}>
          <CrIcon name="v:tune" size={18} /> <span className="flex-1 text-left">Customize your toolbar</span> <CrIcon name="v:open_in_new" size={16} />
        </button>
      </div>
    </div>
  );
}
