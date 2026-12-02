// new tab pages like the real browsers draw theirs:
//  photo   – brave: a new photo every tab (from the internet), your sites on top, a small search, the shields stats
//            card and the photographer's name at the bottom
//  chrome  – a big name in the middle, the round search pill, round shortcuts in rows, "customize" at the bottom
//  firefox – the logo and name top left, a wide search, square tiles
//  edge    – a photo, the search bar on it, square quick links in a row, the photo's info and a "next" arrow
import { useEffect, useRef, useState } from "react";
import { ArrowsClockwise, Camera, Check, Gear, MagnifyingGlass, Newspaper, PaintBrush, ShieldCheck } from "@phosphor-icons/react";
import { defaultFeeds, useNews } from "./NewTab";
import { hostOf, invoke } from "@/lib/api";
import { CometMark, Favicon } from "@/lib/ui";
import { openCustomize } from "./NewTabCustomize";

type Site = { url: string; title: string };
type Stats = { blocked: number; bytes: number; seconds: number };
type Props = { sites: Site[]; stats: Stats | null; engine: string; bgCss: string };

// ── random photos (lorem picsum: free photos from unsplash photographers, no key). the list of ~1000 photos is
//    kept for a week, every new tab picks one; the next one is already loading so it shows at once ──
type Photo = { id: string; author: string };
const LIST_KEY = "eywa.photos";
function photoList(): Photo[] {
  try {
    const v = JSON.parse(localStorage.getItem(LIST_KEY) ?? "null");
    if (v && Date.now() - v.at < 7 * 86_400_000 && Array.isArray(v.list) && v.list.length) return v.list;
  } catch {
    /* none kept */
  }
  return [];
}
async function loadList(): Promise<Photo[]> {
  const have = photoList();
  if (have.length) return have;
  const pages = await Promise.all(
    [1, 2, 3, 4].map((p) =>
      fetch(`https://picsum.photos/v2/list?page=${p}&limit=100`)
        .then((r) => (r.ok ? r.json() : []))
        .catch(() => []),
    ),
  );
  const list: Photo[] = pages.flat().map((x: { id: string; author: string }) => ({ id: String(x.id), author: x.author }));
  try {
    if (list.length) localStorage.setItem(LIST_KEY, JSON.stringify({ at: Date.now(), list }));
  } catch {
    /* no storage */
  }
  return list;
}
const photoUrl = (id: string) => `https://picsum.photos/id/${id}/1920/1080`;
export function useRandomPhoto() {
  const [photo, setPhoto] = useState<(Photo & { url: string }) | null>(null);
  const [ready, setReady] = useState(false);
  const next = useRef<Photo | null>(null);
  const pick = (list: Photo[]) => list[Math.floor(Math.random() * list.length)];
  const show = (p: Photo) => {
    const url = photoUrl(p.id);
    setReady(false);
    setPhoto({ ...p, url });
    const img = new Image();
    img.onload = () => setReady(true);
    img.onerror = () => setReady(true);
    img.src = url;
  };
  useEffect(() => {
    let live = true;
    loadList().then((list) => {
      if (!live || !list.length) return;
      show(pick(list));
      // the one after this, already in the cache
      next.current = pick(list);
      new Image().src = photoUrl(next.current.id);
    });
    return () => {
      live = false;
    };
  }, []);
  const shuffle = () => {
    const list = photoList();
    if (!list.length) return;
    show(next.current ?? pick(list));
    next.current = pick(list);
    new Image().src = photoUrl(next.current.id);
  };
  return { photo, ready, shuffle };
}

function PhotoBg({ photo, ready, fallback }: { photo: { url: string } | null; ready: boolean; fallback: string }) {
  return (
    <>
      <div className="absolute inset-0" style={{ background: fallback }} />
      {photo && <div className="absolute inset-0 bg-cover bg-center transition-opacity duration-700" style={{ backgroundImage: `url(${photo.url})`, opacity: ready ? 1 : 0 }} />}
    </>
  );
}

function bytes(n: number) {
  if (n >= 1e9) return [(n / 1e9).toFixed(1), "GB"];
  if (n >= 1e6) return [(n / 1e6).toFixed(0), "MB"];
  return [(n / 1e3).toFixed(0), "KB"];
}
function duration(s: number) {
  if (s >= 3600) return [(s / 3600).toFixed(1), "hours"];
  if (s >= 60) return [Math.round(s / 60).toString(), "minutes"];
  return [s.toString(), "seconds"];
}

function useAutofocus() {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => ref.current?.focus(), []);
  return ref;
}
function SearchForm({ children, className }: { children: (q: string, set: (v: string) => void) => React.ReactNode; className?: string }) {
  const [q, setQ] = useState("");
  return (
    <form
      className={className}
      onSubmit={(e) => {
        e.preventDefault();
        if (q.trim()) invoke("go", { input: q.trim() });
      }}
    >
      {children(q, setQ)}
    </form>
  );
}
const open = (e: React.MouseEvent, url: string) => (e.ctrlKey ? invoke("tab_new", { url, background: true }) : invoke("go", { input: url }));

// ───────────────────────────── brave ─────────────────────────────
// like brave's own: a new photo on every tab, your sites in frosted tiles on top (two rows max, dots to page),
// the dark "ask anything" box under them, and three frosted cards along the bottom: statistics, news, tor.
// the photographer bottom left, the gear top right
export function PhotoTab({ sites, stats, bgCss }: Props) {
  const { photo, ready, shuffle } = useRandomPhoto();
  const input = useAutofocus();
  const [bv, bu] = bytes(stats?.bytes ?? 0);
  const [tv, tu] = duration(stats?.seconds ?? 0);
  const news = useNews(defaultFeeds(), true);
  const story = news?.find((n) => n.image) ?? news?.[0] ?? null;
  const [pg, setPg] = useState(0);
  const per = 7;
  const pages = Math.max(1, Math.ceil(sites.length / per));
  const shown = sites.slice(pg * per, pg * per + per);
  const card = "rounded-[14px] bg-[rgba(30,32,40,0.62)] backdrop-blur-2xl ring-1 ring-white/[0.08] shadow-[0_10px_40px_-18px_rgba(0,0,0,0.8)]";
  const head = "text-[12px] font-semibold uppercase tracking-[0.06em] text-white/90";
  return (
    <div className="relative h-screen overflow-hidden text-white" style={{ "--fg": "255 255 255" } as React.CSSProperties}>
      <PhotoBg photo={photo} ready={ready} fallback={bgCss} />
      <div className="absolute inset-0 bg-[linear-gradient(180deg,rgba(0,0,0,0.28),transparent_26%,transparent_70%,rgba(0,0,0,0.45))]" />
      <button className="absolute right-5 top-4 z-20 grid h-9 w-9 place-items-center rounded-full text-white/90 hover:bg-white/10" title="Customize" onClick={() => openCustomize()}>
        <Gear size={19} />
      </button>
      <div className="relative z-10 flex flex-col items-center pt-[4.5vh]">
        {sites.length > 0 && (
          <>
            <div className="flex justify-center gap-[18px]" onWheel={(e) => pages > 1 && setPg((p) => (e.deltaY > 0 ? Math.min(pages - 1, p + 1) : Math.max(0, p - 1)))}>
              {shown.map((s) => (
                <button key={s.url} title={s.url} onClick={(e) => open(e, s.url)} className="group flex w-[72px] flex-col items-center gap-2">
                  <span className="light-tile grid h-[72px] w-[72px] place-items-center rounded-[16px] bg-white/[0.28] shadow-[0_6px_22px_-10px_rgba(0,0,0,0.7)] ring-1 ring-white/20 backdrop-blur-xl transition group-hover:bg-white/[0.4]">
                    <span className="grid h-[42px] w-[42px] place-items-center rounded-[10px] bg-white/90">
                      <Favicon url={s.url} size={28} />
                    </span>
                  </span>
                  <span className="w-[86px] truncate text-center text-[13px] font-semibold [text-shadow:0_1px_6px_rgba(0,0,0,0.85)]">{s.title || hostOf(s.url)}</span>
                </button>
              ))}
            </div>
            {pages > 1 && (
              <div className="mt-3 flex gap-1.5">
                {Array.from({ length: pages }, (_, i) => (
                  <button key={i} onClick={() => setPg(i)} className={`h-[7px] rounded-full bg-white transition-all ${i === pg ? "w-5" : "w-[7px] opacity-70"}`} aria-label={`Page ${i + 1}`} />
                ))}
              </div>
            )}
          </>
        )}
        <SearchForm className="mt-9 w-full max-w-[520px] px-4">
          {(q, set) => (
            <label className="flex h-[58px] items-center gap-3.5 rounded-[14px] bg-[rgba(22,23,28,0.92)] px-5 shadow-[0_14px_40px_-14px_rgba(0,0,0,0.85)] ring-1 ring-white/[0.06]">
              <CometMark size={20} />
              <input ref={input} value={q} onChange={(e) => set(e.target.value)} placeholder="Ask anything, find anything…" className="h-full flex-1 bg-transparent text-[16px] outline-none placeholder:text-white/45" />
            </label>
          )}
        </SearchForm>
      </div>

      {/* the three cards along the bottom */}
      <div className="absolute inset-x-0 bottom-4 z-10 flex justify-center gap-4 px-6">
        {stats && (
          <div className={`${card} w-[min(440px,31vw)] px-5 py-4`}>
            <p className={head}>Statistics</p>
            <div className="mt-3 flex justify-between gap-4">
              <span>
                <b className="text-[26px] font-medium tabular-nums text-[#ff7654]">{stats.blocked.toLocaleString()}</b>
                <span className="block text-[12px] text-white/80">Trackers & ads blocked</span>
              </span>
              <span>
                <b className="text-[26px] font-medium tabular-nums text-[#a0a5eb]">{bv}</b> <span className="text-[14px] text-[#a0a5eb]">{bu}</span>
                <span className="block text-[12px] text-white/80">Bandwidth saved</span>
              </span>
              <span>
                <b className="text-[26px] font-medium tabular-nums">{tv}</b> <span className="text-[14px] font-semibold">{tu}</span>
                <span className="block text-[12px] text-white/80">Time saved</span>
              </span>
            </div>
          </div>
        )}
        <div className={`${card} w-[min(440px,31vw)] px-5 py-4`}>
          <p className={head}>News</p>
          {story ? (
            <button onClick={(e) => open(e, story.link)} className="mt-3 flex w-full items-center gap-3 text-left">
              {story.image ? <img src={story.image} alt="" className="h-12 w-16 shrink-0 rounded-md object-cover" /> : <span className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-[#fb542b]"><Newspaper size={20} weight="fill" /></span>}
              <span className="min-w-0">
                <span className="line-clamp-2 text-[14px] font-semibold leading-snug">{story.title}</span>
                <span className="text-[11.5px] text-white/60">{story.source}</span>
              </span>
            </button>
          ) : (
            <div className="mt-3 flex items-center gap-3">
              <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-[#fb542b]"><Newspaper size={20} weight="fill" /></span>
              <span className="text-[14px] font-semibold leading-snug">The news of the day, right here when you open a tab</span>
            </div>
          )}
        </div>
        <div className={`${card} flex w-[min(440px,31vw)] items-center gap-4 px-5 py-4`}>
          <div className="min-w-0 flex-1">
            <p className={`${head} flex items-center gap-2`}><span className="text-[#c79cff]"><ShieldCheck size={16} weight="fill" /></span> Tor window</p>
            <ul className="mt-2 space-y-1 text-[12.5px] text-white/85">
              <li className="flex items-center gap-1.5"><Check size={12} weight="bold" className="text-white/60" /> Hides your IP from every site</li>
              <li className="flex items-center gap-1.5"><Check size={12} weight="bold" className="text-white/60" /> Nothing is kept after you close it</li>
            </ul>
          </div>
          <button onClick={() => invoke("window_private", { tor: true })} className="shrink-0 rounded-full bg-white/20 px-4 py-2.5 text-[13px] font-semibold ring-1 ring-white/25 hover:bg-white/30">
            Open
          </button>
        </div>
      </div>
      {photo && (
        <button onClick={shuffle} title="Another photo" className="absolute bottom-3 left-4 z-20 flex items-center gap-1.5 rounded-md bg-black/45 px-2.5 py-1 text-[12px] text-white/90 backdrop-blur hover:bg-black/60">
          Photo by {photo.author} <ArrowsClockwise size={12} weight="bold" className="opacity-70" />
        </button>
      )}
    </div>
  );
}

// ───────────────────────────── chrome ─────────────────────────────
export function ChromeTab({ sites, engine, bgCss }: Props) {
  const input = useAutofocus();
  return (
    <div className="relative h-screen overflow-hidden text-fg">
      <div className="absolute inset-0" style={{ background: bgCss }} />
      <div className="relative z-10 flex h-full flex-col items-center px-6 pt-[22vh]">
        <div className="mb-8 flex items-center gap-3">
          <CometMark size={54} />
          <span className="text-[72px] font-medium leading-none tracking-[-0.035em]">Eywa</span>
        </div>
        <SearchForm className="w-full max-w-[584px]">
          {(q, set) => (
            <label className="flex h-[46px] items-center gap-3 rounded-full px-5 shadow-[0_1px_6px_rgba(0,0,0,0.28)] transition hover:shadow-[0_1px_10px_rgba(0,0,0,0.4)]" style={{ background: "color-mix(in srgb, var(--panel) 92%, white 6%)" }}>
              <MagnifyingGlass size={18} className="text-fg/55" />
              <input ref={input} value={q} onChange={(e) => set(e.target.value)} placeholder={`Search ${engine} or type a URL`} className="h-full flex-1 bg-transparent text-[15px] outline-none placeholder:text-fg/50" />
            </label>
          )}
        </SearchForm>
        {sites.length > 0 && (
          <div className="mt-8 grid max-w-[560px] grid-cols-5 gap-1">
            {sites.slice(0, 10).map((s) => (
              <button key={s.url} title={s.url} onClick={(e) => open(e, s.url)} className="group flex w-[112px] flex-col items-center gap-2 rounded-lg py-3 hover:bg-fg/[0.06]">
                <span className="grid h-12 w-12 place-items-center rounded-full" style={{ background: "color-mix(in srgb, var(--panel) 85%, white 10%)" }}>
                  <Favicon url={s.url} size={24} />
                </span>
                <span className="max-w-full truncate px-2 text-[13px] text-fg/85">{s.title || hostOf(s.url)}</span>
              </button>
            ))}
          </div>
        )}
      </div>
      <button className="absolute bottom-4 right-4 z-20 flex h-9 items-center gap-2 rounded-full px-4 text-[13px] font-medium" style={{ background: "color-mix(in srgb, var(--accent) 22%, var(--panel))", color: "var(--accent)" }} onClick={() => openCustomize()}>
        <PaintBrush size={15} weight="bold" /> Customize Eywa
      </button>
    </div>
  );
}

// ───────────────────────────── firefox ─────────────────────────────
export function FirefoxTab({ sites, engine, bgCss }: Props) {
  const input = useAutofocus();
  return (
    <div className="relative h-screen overflow-hidden text-fg">
      <div className="absolute inset-0" style={{ background: bgCss }} />
      <div className="absolute left-8 top-7 z-10 flex items-center gap-3">
        <CometMark size={44} />
        <span className="text-[34px] font-semibold tracking-[-0.02em]">Eywa</span>
      </div>
      <button className="absolute right-6 top-6 z-20 grid h-9 w-9 place-items-center rounded-md text-fg/70 hover:bg-fg/10" title="Personalize new tab" onClick={() => openCustomize()}>
        <Gear size={18} />
      </button>
      <div className="relative z-10 mx-auto flex h-full max-w-[760px] flex-col items-center px-6 pt-[22vh]">
        <SearchForm className="w-full">
          {(q, set) => (
            <label className="flex h-[52px] items-center gap-3 rounded-[10px] px-4 shadow-[0_2px_14px_rgba(0,0,0,0.25)]" style={{ background: "color-mix(in srgb, var(--panel) 90%, white 5%)" }}>
              <MagnifyingGlass size={20} className="text-fg/60" />
              <input ref={input} value={q} onChange={(e) => set(e.target.value)} placeholder={`Search with ${engine} or enter address`} className="h-full flex-1 bg-transparent text-[15px] outline-none placeholder:text-fg/50" />
            </label>
          )}
        </SearchForm>
        {sites.length > 0 && (
          <div className="mt-14 flex flex-wrap justify-center gap-3">
            {sites.slice(0, 8).map((s) => (
              <button key={s.url} title={s.url} onClick={(e) => open(e, s.url)} className="group flex w-[96px] flex-col items-center gap-2 rounded-lg py-2 hover:bg-fg/[0.05]">
                <span className="grid h-[80px] w-[80px] place-items-center rounded-[10px] shadow-[0_2px_8px_rgba(0,0,0,0.2)] transition group-hover:shadow-[0_2px_14px_rgba(0,0,0,0.35)]" style={{ background: "color-mix(in srgb, var(--panel) 85%, white 8%)" }}>
                  <Favicon url={s.url} size={32} />
                </span>
                <span className="max-w-full truncate text-[12.5px] text-fg/85">{s.title || hostOf(s.url)}</span>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

// ───────────────────────────── edge ─────────────────────────────
export function EdgeTab({ sites, engine, bgCss }: Props) {
  const { photo, ready, shuffle } = useRandomPhoto();
  const input = useAutofocus();
  return (
    <div className="relative h-screen overflow-hidden text-white" style={{ "--fg": "255 255 255" } as React.CSSProperties}>
      <PhotoBg photo={photo} ready={ready} fallback={bgCss} />
      <div className="absolute inset-0 bg-[linear-gradient(180deg,rgba(0,0,0,0.25),transparent_40%,rgba(0,0,0,0.45))]" />
      <div className="relative z-10 flex flex-col items-center px-6 pt-[16vh]">
        <SearchForm className="w-full max-w-[640px]">
          {(q, set) => (
            <label className="flex h-[48px] items-center gap-3 rounded-[24px] bg-white px-5 text-[#1b1b1b] shadow-[0_8px_24px_-8px_rgba(0,0,0,0.5)]">
              <MagnifyingGlass size={19} className="text-[#2564cf]" />
              <input ref={input} value={q} onChange={(e) => set(e.target.value)} placeholder={`Search the web with ${engine}`} className="h-full flex-1 bg-transparent text-[15px] outline-none placeholder:text-[#616161]" />
            </label>
          )}
        </SearchForm>
        {sites.length > 0 && (
          <div className="mt-8 flex flex-wrap justify-center gap-2">
            {sites.slice(0, 8).map((s) => (
              <button key={s.url} title={s.url} onClick={(e) => open(e, s.url)} className="flex w-[88px] flex-col items-center gap-2 rounded-lg bg-black/25 py-3 backdrop-blur-md transition hover:bg-black/40">
                <span className="light-tile grid h-10 w-10 place-items-center rounded-lg bg-white/90">
                  <Favicon url={s.url} size={22} />
                </span>
                <span className="max-w-full truncate px-1.5 text-[12px] [text-shadow:0_1px_3px_rgba(0,0,0,0.8)]">{s.title || hostOf(s.url)}</span>
              </button>
            ))}
          </div>
        )}
      </div>
      <div className="absolute bottom-5 left-5 z-10 flex items-center gap-2">
        {photo && (
          <span className="flex items-center gap-2 rounded-full bg-black/40 px-3.5 py-2 text-[12.5px] backdrop-blur-md">
            <Camera size={14} weight="fill" /> Photo by {photo.author}
          </span>
        )}
        <button className="grid h-9 w-9 place-items-center rounded-full bg-black/40 backdrop-blur-md hover:bg-black/55" title="Next image" onClick={shuffle}>
          <ArrowsClockwise size={16} weight="bold" />
        </button>
      </div>
      <button className="absolute right-5 top-4 z-20 grid h-9 w-9 place-items-center rounded-full bg-black/30 backdrop-blur-md hover:bg-black/50" title="Page settings" onClick={() => openCustomize()}>
        <Gear size={17} weight="fill" />
      </button>
    </div>
  );
}
