import { Globe } from "@phosphor-icons/react";
import { Bookmark, Download, History, Music, Puzzle, Settings, ShieldCheck, Sparkles } from "lucide-react";

/** eywa's own pages get their own icon on the tab (a gear for settings, like brave), the comet for the rest */
const PAGE_ICON: Record<string, typeof Settings> = { settings: Settings, history: History, bookmarks: Bookmark, downloads: Download, extensions: Puzzle, shields: ShieldCheck, player: Music, "whats-new": Sparkles };
import { faviconFor, invoke } from "./api";
import { useEffect, useState } from "react";
import { useImgOk } from "./hooks";

/** eywa's logo: the four-pointed star with its tail (the same as eywa.lol's), no background */
export function CometMark({ size = 18, className = "" }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" className={className} aria-hidden>
      <defs>
        <linearGradient id="eywa-tail" x1="0" y1="1" x2="1" y2="0">
          <stop offset="0" stopColor="#7fa8f0" stopOpacity="0.1" />
          <stop offset="0.6" stopColor="#a5c8ff" stopOpacity="0.8" />
          <stop offset="1" stopColor="#eef4ff" />
        </linearGradient>
        <radialGradient id="eywa-glow" cx="0.5" cy="0.5" r="0.5">
          <stop offset="0" stopColor="#cfe0ff" stopOpacity="0.8" />
          <stop offset="1" stopColor="#a5c8ff" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="eywa-star" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset="1" stopColor="#d6e5ff" />
        </linearGradient>
      </defs>
      <path d="M4 60 L38.5 17 L45.5 23.5 Z" fill="url(#eywa-tail)" />
      <path d="M15 62 L44 26 L46.5 28.2 Z" fill="url(#eywa-tail)" opacity="0.75" />
      <path d="M2 49 L35.8 17.6 L38 19.8 Z" fill="url(#eywa-tail)" opacity="0.75" />
      <circle cx="42" cy="20" r="14" fill="url(#eywa-glow)" />
      <path d="M42 5 C43.3 16.2 45.8 18.7 57 20 C45.8 21.3 43.3 23.8 42 35 C40.7 23.8 38.2 21.3 27 20 C38.2 18.7 40.7 16.2 42 5 Z" fill="url(#eywa-star)" />
    </svg>
  );
}

// site icons Eywa kept from earlier visits (asked for in one batch per frame)
const kept = new Map<string, string | null>();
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
 * favicon.ico, else its first letter on a small comet tile */
export function Favicon({ url, src, size = 16 }: { url: string; src?: string | null; size?: number }) {
  const host = hostOf(url);
  const [stored, setStored] = useState<string | null | undefined>(() => (src ? null : kept.get(host)));
  useEffect(() => {
    if (src || !host) return;
    let live = true;
    keptIcon(host).then((v) => live && setStored(v));
    return () => {
      live = false;
    };
  }, [host, src]);
  const first = src && !src.startsWith("http://") ? src : stored ? stored : stored === null ? faviconFor(url) : null;
  const [ok, fail] = useImgOk(first);
  if (url.startsWith("eywa://")) {
    const Icon = PAGE_ICON[url.slice(7).split(/[/?#]/)[0]];
    return Icon ? <Icon size={size} strokeWidth={1.9} className="text-fg/80" /> : <CometMark size={size} />;
  }
  if (!ok) {
    const letter = host.replace(/^(www|m|open|app|web|mobile|search)\./, "").charAt(0).toUpperCase();
    if (!letter) return <Globe size={size} className="text-fg/45" />;
    return (
      <span className="fav-letter" style={{ width: size, height: size, fontSize: Math.round(size * 0.62) }} aria-hidden>
        {letter}
      </span>
    );
  }
  return <img src={first!} width={size} height={size} onError={fail} className="rounded-[4px]" style={{ width: size, height: size }} alt="" draggable={false} />;
}

export function Switch({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label?: string }) {
  return <button type="button" role="switch" aria-checked={on} aria-label={label} className={`sw ${on ? "on" : ""}`} onClick={() => onChange(!on)} />;
}
