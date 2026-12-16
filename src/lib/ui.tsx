import { Bookmark, Download, Globe, History, Music, Puzzle, Settings, ShieldCheck, Sparkles } from "lucide-react";

/** eywa's own pages get their own icon on the tab (a gear for settings, like brave), the comet for the rest */
const PAGE_ICON: Record<string, typeof Settings> = { settings: Settings, history: History, bookmarks: Bookmark, downloads: Download, extensions: Puzzle, shields: ShieldCheck, player: Music, "whats-new": Sparkles };
import { faviconFor, invoke, on } from "./api";
import { useEffect, useState } from "react";
import { useImgOk } from "./hooks";

/** eywa's logo: the four-pointed star with its tail (the same as eywa.lol's), no background */
export function CometMark({ size = 18, className = "" }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" className={`eywa-comet ${className}`} aria-hidden>
      <defs>
        <linearGradient id="eywa-tail" x1="0" y1="1" x2="1" y2="0">
          <stop offset="0" stopColor="#2aa6b6" stopOpacity="0.1" />
          <stop offset="0.6" stopColor="#5fd6e4" stopOpacity="0.85" />
          <stop offset="1" stopColor="#effcff" />
        </linearGradient>
        <radialGradient id="eywa-glow" cx="0.5" cy="0.5" r="0.5">
          <stop offset="0" stopColor="#bff3fa" stopOpacity="0.8" />
          <stop offset="1" stopColor="#5fd6e4" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="eywa-star" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset="1" stopColor="#d4f6fa" />
        </linearGradient>
      </defs>
      <path d="M4 60 L38.5 17 L45.5 23.5 Z" fill="url(#eywa-tail)" />
      <path d="M15 62 L44 26 L46.5 28.2 Z" fill="url(#eywa-tail)" opacity="0.75" />
      <path d="M2 49 L35.8 17.6 L38 19.8 Z" fill="url(#eywa-tail)" opacity="0.75" />
      <circle cx="42" cy="20" r="14" fill="url(#eywa-glow)" />
      <path d="M42 5 C43.3 16.2 45.8 18.7 57 20 C45.8 21.3 43.3 23.8 42 35 C40.7 23.8 38.2 21.3 27 20 C38.2 18.7 40.7 16.2 42 5 Z" fill="url(#eywa-star)" />
      {/* christmas themes: lights along the tail and a santa hat on the star (shown by css while data-xmas is set) */}
      <g className="xmas-only">
        <path d="M6 57.5 Q10 54 9.5 53.2 Q13 48.6 15.5 46 Q19 42 21.5 38.8 Q25 34.8 27.5 31.6 Q31 27.6 33.2 24.8" fill="none" stroke="#2b3a2f" strokeWidth="0.9" />
        {(
          [
            [9.5, 53.2, "#ff5a5f"],
            [15.5, 46, "#ffd166"],
            [21.5, 38.8, "#4ade80"],
            [27.5, 31.6, "#7cc4ff"],
            [33.2, 24.8, "#ff5a5f"],
          ] as const
        ).map(([x, y, c], i) => (
          // the comet in the toolbar keeps its lights still: blinking svg parts get redrawn on the main thread
          // every frame, and this mark is on screen the whole time (the new tab's scene still twinkles)
          <g key={i} opacity={i % 2 ? 0.75 : 1}>
            <circle cx={x} cy={y} r="3.6" fill={c} opacity="0.28" />
            <ellipse cx={x} cy={y + 0.4} rx="1.7" ry="2.3" fill={c} transform={`rotate(-40 ${x} ${y})`} />
          </g>
        ))}
        <path d="M33.5 12 C35 4.5 40.5 0.6 48 1.2 C53 1.6 56.6 4.6 57.8 9.4 L52 10.2 C51.2 7.6 49.6 6.6 48.2 7 C49.8 8.4 50.4 9.6 50.6 11 Z" fill="#e23447" />
        <path d="M40 5.5 C43 2.6 47 2 50.5 2.8" fill="none" stroke="#ff8a8a" strokeWidth="1.2" strokeLinecap="round" opacity="0.7" />
        <circle cx="57.6" cy="10.2" r="3.3" fill="#f7fbff" />
        <rect x="31.6" y="9.6" width="21" height="5.4" rx="2.7" fill="#f7fbff" transform="rotate(-7 42 12.3)" />
      </g>
    </svg>
  );
}

// site icons Eywa kept from earlier visits (asked for in one batch per frame). sites it has none for
// are asked for theirs in the background, and "site-icon" says when one arrived
const kept = new Map<string, string | null>();
const fresh = new Map<string, Set<(v: string) => void>>();
let listening = false;
function onFresh(host: string, f: (v: string) => void) {
  if (!listening) {
    listening = true;
    on<{ host: string; data: string }>("site-icon", ({ host, data }) => {
      kept.set(host, data);
      fresh.get(host)?.forEach((g) => g(data));
    });
  }
  const set = fresh.get(host) ?? new Set();
  set.add(f);
  fresh.set(host, set);
  return () => set.delete(f);
}
const waiting = new Map<string, ((v: string | null) => void)[]>();
let batch: number | null = null;
function keptIcon(host: string): Promise<string | null> {
  if (kept.has(host)) return Promise.resolve(kept.get(host)!);
  return new Promise((res) => {
    const list = waiting.get(host) ?? [];
    list.push(res);
    waiting.set(host, list);
    if (batch == null)
      batch = requestAnimationFrame(() => {
        batch = null;
        const hosts = [...waiting.keys()];
        const cbs = new Map(waiting);
        waiting.clear();
        invoke<Record<string, string>>("site_icons", { hosts })
          .catch(() => ({}) as Record<string, string>)
          .then((r) => {
            for (const h of hosts) {
              kept.set(h, r[h] ?? null);
              cbs.get(h)?.forEach((f) => f(r[h] ?? null));
            }
          });
      });
  });
}

function hostOf(url: string) {
  try {
    return new URL(url).hostname;
  } catch {
    return "";
  }
}

/** a site's icon: the one the page gave us, else the one Eywa kept from a visit, else the site's
 * favicon.ico, else a globe */
/** is this icon nearly all white? (then it gets "fav-white" and light themes invert it) */
function markWhite(img: HTMLImageElement) {
  try {
    const c = document.createElement("canvas");
    c.width = c.height = 12;
    const g = c.getContext("2d", { willReadFrequently: true });
    if (!g) return;
    g.drawImage(img, 0, 0, 12, 12);
    const d = g.getImageData(0, 0, 12, 12).data;
    let seen = 0;
    let light = 0;
    let dark = 0;
    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3] < 60) continue;
      seen++;
      const v = (d[i] + d[i + 1] + d[i + 2]) / 3;
      if (v > 185) light++;
      else if (v < 55) dark++;
    }
    img.classList.toggle("fav-white", seen > 8 && light / seen > 0.8);
    // and the other way round: a black icon (github, x, notion …) vanished on dark themes
    img.classList.toggle("fav-black", seen > 8 && dark / seen > 0.8);
  } catch {
    /* a picture from another site we may not read: leave it */
  }
}

export function Favicon({ url, src, size = 16 }: { url: string; src?: string | null; size?: number }) {
  const host = hostOf(url);
  const [stored, setStored] = useState<string | null | undefined>(() => (src ? null : kept.get(host)));
  useEffect(() => {
    if (src || !host) return;
    let live = true;
    keptIcon(host).then((v) => live && setStored(v));
    const off = onFresh(host, (v) => live && setStored(v));
    return () => {
      live = false;
      off();
    };
  }, [host, src]);
  const first = src && !src.startsWith("http://") ? src : stored ? stored : stored === null ? faviconFor(url) : null;
  const [ok, fail] = useImgOk(first);
  if (url.startsWith("eywa://")) {
    const Icon = PAGE_ICON[url.slice(7).split(/[/?#]/)[0]];
    return Icon ? <Icon size={size} strokeWidth={1.9} className="text-fg/80" /> : <CometMark size={size} />;
  }
  // no icon anywhere: the plain globe, like every browser
  if (!ok) return <Globe size={size} strokeWidth={1.8} className="shrink-0 text-fg/55" />;
  // a white icon (github, wikipedia …) on a light theme would vanish: it's marked and turned dark by css
  return <img src={first!} width={size} height={size} onError={fail} onLoad={(e) => markWhite(e.currentTarget)} className="rounded-[4px]" style={{ width: size, height: size }} alt="" draggable={false} />;
}

export function Switch({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label?: string }) {
  return <button type="button" role="switch" aria-checked={on} aria-label={label} className={`sw ${on ? "on" : ""}`} onClick={() => onChange(!on)} />;
}
