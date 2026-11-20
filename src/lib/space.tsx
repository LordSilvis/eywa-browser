// the comet new tab's space, small, behind a panel (downloads, extensions, the equalizer): stars, two planets
// peeking in at the edges, an orbit line and now and then a shooting star. purely decoration
import { useState } from "react";
import { useSettings } from "./hooks";
import { customOf } from "./custom";
import { THEMES } from "./themes";

/** whether panels get the space look (settings → make it yours → panels; the sky themes have it by default) */
export function useSpacePanels() {
  const [s] = useSettings();
  const c = customOf(s);
  if (c.panels) return c.panels === "space";
  const t = THEMES.find((x) => x.id === s?.theme);
  return !!t && (!!t.sky || t.art === "comet");
}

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
    <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
      {stars.map((st, i) => (
        <span key={i} className="welcome-twinkle absolute rounded-full bg-white" style={{ left: `${st.x}%`, top: `${st.y}%`, width: st.s, height: st.s, animationDelay: `${st.d}s` }} />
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
