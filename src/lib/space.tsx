// the comet new tab's space, small, behind a panel (downloads, extensions, the equalizer): stars, two planets
// peeking in at the edges, an orbit line and now and then a shooting star. purely decoration
import { useState } from "react";
import { useSettings } from "./hooks";
import { customOf } from "./custom";
import { THEMES } from "./themes";

export type Look = "space" | "glow" | "plain";

/** how panels and prompts look (settings → make it yours → panels and pop-ups). with the theme: the sky themes get
 * space panels, the windows / minecraft skins their own look everywhere, every other theme gray panels and the
 * comet glow on prompts */
export function useLooks(): { panel: Look; prompt: Look } {
  const [s] = useSettings();
  const c = customOf(s);
  // looking like another browser (chrome, brave, edge, firefox, arc …): every popup is plain like that browser's
  // own, in the theme's colours, no planet or stars in them
  if (isNativeStyle(c.style)) return { panel: "plain", prompt: "plain" };
  if (c.panels === "space") return { panel: "space", prompt: "space" };
  if (c.panels === "glow") return { panel: "glow", prompt: "glow" };
  if (c.panels === "theme") return { panel: "plain", prompt: "plain" };
  const t = THEMES.find((x) => x.id === s?.theme);
  if (t?.skin) return { panel: "plain", prompt: "plain" };
  if (t && (t.sky || t.art === "comet")) return { panel: "space", prompt: "glow" };
  return { panel: "plain", prompt: "glow" };
}

/** a style that copies another browser (everything but eywa's and comet's own) */
export const isNativeStyle = (style?: string | null) => !!style && style !== "eywa" && style !== "comet";

/** the class a panel's root gets for its look (space adds <PanelSpace /> too) */
export const lookClass = (l: Look) => (l === "space" ? "cpanel" : l === "glow" ? "ext-launch" : "");

function Planet({ cls, base, a, b, rim }: { cls: string; base: string; a: string; b: string; rim: string }) {
  return (
    <span className={`absolute overflow-hidden rounded-full ${cls}`} style={{ background: base, boxShadow: `0 0 70px -14px ${rim}` }}>
      <span className="welcome-turn absolute -inset-[15%]">
        <span className="absolute -left-[10%] top-[20%] h-[40%] w-[130%] -rotate-[28deg] blur-[18px]" style={{ background: `linear-gradient(90deg,transparent,${a} 40%,transparent)` }} />
        <span className="absolute left-[30%] top-0 h-[60%] w-[32%] rotate-[35deg] blur-[20px]" style={{ background: b }} />
      </span>
      <span className="absolute inset-0 rounded-full bg-[radial-gradient(circle_at_30%_26%,rgba(255,255,255,0.14),transparent_42%,rgba(0,0,0,0.6)_88%)]" />
      <span className="absolute inset-0 rounded-full" style={{ boxShadow: `inset 5px 6px 14px -5px ${rim}` }} />
    </span>
  );
}

export function PanelSpace() {
  const [stars] = useState(() => Array.from({ length: 34 }, () => ({ x: Math.random() * 100, y: Math.random() * 100, s: Math.random() * 1.3 + 0.5, d: Math.random() * 5 })));
  return (
    // behind everything in the panel (it's its own layer: .cpanel isolates), so planets never cover a button
    <div aria-hidden className="panel-space pointer-events-none absolute inset-0 overflow-hidden" style={{ zIndex: -1 }}>
      {/* the stars twinkle in four groups: four animations instead of one per star (that kept old pcs busy) */}
      {[0, 1, 2, 3].map((g) => (
        <span key={g} className="welcome-twinkle absolute inset-0" style={{ animationDelay: `${g * 1.1}s` }}>
          {stars
            .filter((_, i) => i % 4 === g)
            .map((st, i) => (
              <span key={i} className="absolute rounded-full bg-white" style={{ left: `${st.x}%`, top: `${st.y}%`, width: st.s, height: st.s }} />
            ))}
        </span>
      ))}
      <Planet cls="-left-[150px] top-[22%] h-[210px] w-[210px] opacity-80" base="#0a1f36" a="#2d86c4" b="#5fb3e0" rim="rgba(110,180,255,0.5)" />
      <Planet cls="-right-[150px] -bottom-[150px] h-[250px] w-[250px] opacity-85" base="#24123d" a="#8a3fa8" b="#d9805c" rim="rgba(230,140,200,0.4)" />
      <svg className="absolute inset-0 h-full w-full" viewBox="0 0 400 500" preserveAspectRatio="none" fill="none">
        <path d="M-20 470 C 90 300, 240 230, 420 200" stroke="rgba(165,200,255,0.16)" strokeWidth="1" />
      </svg>
      <span className="eq-comet" />
      {/* the text stays easy to read: a soft dark wash in the middle */}
      <span className="absolute inset-0 bg-[radial-gradient(80%_70%_at_50%_45%,rgba(9,11,14,0.55),transparent_80%)]" />
    </div>
  );
}


/** comet's installer sky as a page background: teal haze, grain, vignette and three thin coloured orbits (still) */
export type SkyMood = "teal" | "dusk" | "ember" | "aurora" | "ocean" | "sand";
/** mood: the sky's colours. comet changes them from screen to screen, so eywa does too */
export function CometSky({ className = "", mood = "teal" }: { className?: string; mood?: SkyMood }) {
  return (
    <div aria-hidden data-mood={mood} className={`comet-sky ${className}`}>
      <svg viewBox="0 0 940 640" preserveAspectRatio="xMidYMid slice" fill="none">
        <defs>
          <linearGradient id="cs-o1" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="#3fc6d6" stopOpacity="0" />
            <stop offset=".35" stopColor="#3fc6d6" stopOpacity=".5" />
            <stop offset="1" stopColor="#3fc6d6" stopOpacity="0" />
          </linearGradient>
          <linearGradient id="cs-o2" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#ff5a4e" stopOpacity=".55" />
            <stop offset=".55" stopColor="#ff5a4e" stopOpacity="0" />
          </linearGradient>
          <linearGradient id="cs-o3" x1="1" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#e8c86a" stopOpacity="0" />
            <stop offset=".45" stopColor="#d9d36a" stopOpacity=".5" />
            <stop offset="1" stopColor="#e8c86a" stopOpacity="0" />
          </linearGradient>
        </defs>
        <ellipse cx="470" cy="250" rx="660" ry="92" stroke="url(#cs-o1)" strokeWidth="1" transform="rotate(-6 470 250)" />
        <ellipse cx="300" cy="470" rx="260" ry="118" stroke="url(#cs-o2)" strokeWidth="1" transform="rotate(8 300 470)" />
        <ellipse cx="720" cy="430" rx="320" ry="130" stroke="url(#cs-o3)" strokeWidth="1" transform="rotate(-24 720 430)" />
      </svg>
    </div>
  );
}
