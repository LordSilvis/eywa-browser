import { Globe } from "@phosphor-icons/react";
import { faviconFor } from "./api";
import { useImgOk } from "./hooks";

/** eywa's comet: a bright head with a tail */
export function CometMark({ size = 18, className = "" }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" className={className} aria-hidden>
      <defs>
        <linearGradient id="eywa-tail" x1="0" y1="1" x2="1" y2="0">
          <stop offset="0" style={{ stopColor: "var(--accent)", stopOpacity: 0 }} />
          <stop offset="1" style={{ stopColor: "var(--accent)" }} />
        </linearGradient>
      </defs>
      <path d="M2 22 L15.2 7.4 L16.6 8.8 Z" fill="url(#eywa-tail)" />
      <path d="M4.5 22.5 L16.2 9.6 L17 10.4 Z" fill="url(#eywa-tail)" opacity=".6" />
      <path d="M1 19 L14.4 6.8 L15.2 7.6 Z" fill="url(#eywa-tail)" opacity=".45" />
      <circle cx="17" cy="7" r="4.6" style={{ fill: "var(--accent)" }} opacity=".25" />
      <circle cx="17" cy="7" r="3" style={{ fill: "var(--accent)" }} />
      <circle cx="17" cy="7" r="1.5" fill="#fff" />
    </svg>
  );
}

/** a site's icon: the one the page gave us, else a looked-up one, else a globe */
export function Favicon({ url, src, size = 16 }: { url: string; src?: string | null; size?: number }) {
  const first = src && !src.startsWith("http://") ? src : faviconFor(url);
  const [ok, fail] = useImgOk(first);
  if (url.startsWith("eywa://")) return <CometMark size={size} />;
  if (!ok) return <Globe size={size} className="text-fg/45" />;
  return <img src={first!} width={size} height={size} onError={fail} className="rounded-[4px]" style={{ width: size, height: size }} alt="" draggable={false} />;
}

export function Switch({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label?: string }) {
  return <button type="button" role="switch" aria-checked={on} aria-label={label} className={`sw ${on ? "on" : ""}`} onClick={() => onChange(!on)} />;
}
