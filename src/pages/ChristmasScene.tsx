// the christmas themes on the new tab, drawn in eywa's comet style instead of clip-art: a string of tiny
// four-pointed stars over the top, a christmas tree made of a constellation (hairlines between stars, the comet's
// star on top), the comet flying by now and then with a red-gold-green tail, and a frosted planet rising at the
// bottom. plain svg + css, nothing runs per frame
import { useTheme, useWallpaper } from "@/lib/themes";

type Kind = "xmaseve" | "frost" | "gingerbread" | "candycane";
type Pal = { lights: string[]; line: string; node: string; top: string; surf: [string, string]; rim: string; trail: string };
const PAL: Record<Kind, Pal> = {
  xmaseve: { lights: ["#ff6b6b", "#ffd166", "#5be38f", "#9cc9ff"], line: "rgba(220,235,255,0.32)", node: "#ffffff", top: "#ffe08a", surf: ["#dfe9f7", "#0d1a14"], rim: "#ffb4a8", trail: "#ff6b6b,#ffd166,#5be38f" },
  frost: { lights: ["#e8f6ff", "#9fd8ff", "#ffffff", "#bfe6ff"], line: "rgba(190,225,255,0.38)", node: "#ffffff", top: "#e8f6ff", surf: ["#eef7ff", "#0a1626"], rim: "#9fd8ff", trail: "#9fd8ff,#ffffff,#c9b8ff" },
  gingerbread: { lights: ["#ffb347", "#ffd98a", "#ff7a6b", "#fff1d6"], line: "rgba(255,225,180,0.3)", node: "#fff1d6", top: "#ffcf73", surf: ["#f3e3cf", "#1a110b"], rim: "#f2b25c", trail: "#ff7a6b,#ffb347,#fff1d6" },
  candycane: { lights: ["#d62839", "#2f9e5b", "#e0a400", "#d62839"], line: "rgba(120,40,50,0.28)", node: "#b3202f", top: "#e0a400", surf: ["#ffffff", "#f6d9dc"], rim: "#d62839", trail: "#d62839,#e0a400,#2f9e5b" },
};
function useKind() {
  const t = useTheme();
  const wall = useWallpaper();
  if (!t.snow || wall) return null;
  return { kind: (["xmaseve", "frost", "gingerbread", "candycane"].includes(t.id) ? t.id : "xmaseve") as Kind, light: t.fg.startsWith("24 ") };
}

/** four-pointed star (the comet's star) centred on 0,0 */
const star = (r: number) => `M0 ${-r} C${r * 0.09} ${-r * 0.25} ${r * 0.25} ${-r * 0.09} ${r} 0 C${r * 0.25} ${r * 0.09} ${r * 0.09} ${r * 0.25} 0 ${r} C${-r * 0.09} ${r * 0.25} ${-r * 0.25} ${r * 0.09} ${-r} 0 C${-r * 0.25} ${-r * 0.09} ${-r * 0.09} ${-r * 0.25} 0 ${-r} Z`;

/** on top of everything: the string of little stars along the top edge */
export function ChristmasScene() {
  const k = useKind();
  if (!k) return null;
  const p = PAL[k.kind];
  const W = 200;
  const xs = [18, 52, 84, 116, 148, 182];
  const y = (x: number) => 2 + 52 * (x / W) * (1 - x / W);
  return (
    <div aria-hidden className="pointer-events-none fixed inset-x-0 top-0 z-[6] flex h-10 justify-center overflow-hidden [mask-image:linear-gradient(90deg,transparent,#000_5%,#000_95%,transparent)]">
      {Array.from({ length: 14 }, (_, n) => (
        <svg key={n} width={W} height={40} viewBox={`0 0 ${W} 40`} className="shrink-0 overflow-visible">
          <path d={`M0 2 Q${W / 2} 28 ${W} 2`} fill="none" stroke={p.line} strokeWidth="0.8" />
          {xs.map((x, i) => {
            const c = p.lights[(n * 6 + i) % p.lights.length];
            const delay = `${((n * 6 + i) % 9) * 0.31}s`;
            const r = i % 2 ? 4.2 : 5.6;
            return (
              <g key={i} transform={`translate(${x} ${y(x) + 6})`}>
                <line y1={-6} y2={-r + 0.5} stroke={p.line} strokeWidth="0.7" />
                {!k.light && <circle className="xmas-glow" r={r * 1.3} fill={c} opacity="0.22" style={{ animationDelay: delay, filter: "blur(3px)" }} />}
                <path className="xmas-bulb" d={star(r)} fill={c} style={{ animationDelay: delay }} />
              </g>
            );
          })}
        </svg>
      ))}
    </div>
  );
}

/** behind the search and the shortcuts: each new tab layout puts this right after its background */
export function ChristmasGround() {
  const k = useKind();
  if (!k) return null;
  const p = PAL[k.kind];
  return (
    <>
      <Planet p={p} light={k.light} />
      <TreeOfStars p={p} light={k.light} />
      <span aria-hidden className="xmas-flyby pointer-events-none absolute left-0 top-[16%] block h-[2px] w-[260px]" style={{ background: `linear-gradient(90deg,transparent,${p.trail})` }}>
        <svg viewBox="-10 -10 20 20" className="absolute -right-3 -top-[11px] h-6 w-6" style={{ filter: `drop-shadow(0 0 8px ${p.top})` }}>
          <path d={star(9)} fill={k.light ? "#e0a400" : "#fff"} />
        </svg>
      </span>
    </>
  );
}

/** a christmas tree drawn as a constellation: hairlines between stars, ornaments twinkling, the comet's star on top.
 *  the lines draw themselves in when the tab opens */
function TreeOfStars({ p, light }: { p: Pal; light: boolean }) {
  const outline: [number, number][] = [
    [130, 36],
    [96, 98],
    [114, 98],
    [72, 168],
    [98, 168],
    [44, 248],
    [216, 248],
    [162, 168],
    [188, 168],
    [146, 98],
    [164, 98],
    [130, 36],
  ];
  const d = outline.map(([x, y], i) => `${i ? "L" : "M"}${x} ${y}`).join(" ");
  const garland = "M100 120 Q140 136 156 116 M84 196 Q132 214 182 184 M66 232 Q120 244 200 226";
  const orn: [number, number, number][] = [
    [128, 122, 0],
    [110, 150, 1],
    [150, 160, 2],
    [96, 210, 3],
    [138, 196, 0],
    [176, 222, 1],
    [122, 236, 2],
    [160, 128, 3],
  ];
  return (
    <svg aria-hidden viewBox="0 0 260 320" className="pointer-events-none absolute bottom-[13%] left-[5%] hidden h-[min(44vh,360px)] w-auto lg:block">
      <path className="xmas-draw" d={d} fill="none" stroke={p.line} strokeWidth="1" strokeLinejoin="round" pathLength={1} />
      <path className="xmas-draw" d={garland} fill="none" stroke={p.line} strokeWidth="0.8" strokeDasharray="2 4" pathLength={1} style={{ animationDelay: "0.8s" }} />
      <path d="M120 248 V276 H140 V248" fill="none" stroke={p.line} strokeWidth="1" />
      {outline.slice(0, -1).map(([x, y], i) => (
        <circle key={i} cx={x} cy={y} r="1.8" fill={p.node} opacity="0.85" />
      ))}
      {orn.map(([x, y, c], i) => (
        <g key={i} transform={`translate(${x} ${y})`}>
          {!light && <circle className="xmas-glow" r="7" fill={p.lights[c]} opacity="0.35" style={{ animationDelay: `${i * 0.4}s`, filter: "blur(3px)" }} />}
          <circle className="xmas-bulb" r="2.8" fill={p.lights[c]} style={{ animationDelay: `${i * 0.4}s` }} />
        </g>
      ))}
      <g transform="translate(130 34)">
        <circle className="xmas-glow" r="20" fill={p.top} opacity="0.35" style={{ filter: "blur(8px)" }} />
        <path d={star(15)} fill={p.top} />
        <path d={star(6)} fill="#fff" opacity="0.85" />
      </g>
    </svg>
  );
}

/** a frosted planet rising from the bottom edge, its rim lit in the theme's colour */
function Planet({ p, light }: { p: Pal; light: boolean }) {
  return (
    <svg aria-hidden viewBox="0 0 1600 240" preserveAspectRatio="xMidYMax slice" className="pointer-events-none absolute inset-x-0 bottom-0 h-[min(22vh,200px)] w-full">
      <defs>
        <radialGradient id="xp-surf" cx="0.5" cy="0" r="1" fx="0.42" fy="0">
          <stop offset="0" stopColor={p.surf[0]} stopOpacity={light ? 1 : 0.95} />
          <stop offset="0.07" stopColor={p.surf[0]} stopOpacity={light ? 0.9 : 0.55} />
          <stop offset="0.2" stopColor={p.surf[1]} stopOpacity={light ? 0.6 : 0.95} />
          <stop offset="1" stopColor={p.surf[1]} />
        </radialGradient>
        <filter id="xp-blur">
          <feGaussianBlur stdDeviation="10" />
        </filter>
      </defs>
      <ellipse cx="800" cy="1500" rx="1500" ry="1360" fill="none" stroke={p.rim} strokeWidth="26" opacity={light ? 0.25 : 0.4} filter="url(#xp-blur)" />
      <ellipse cx="800" cy="1500" rx="1500" ry="1360" fill="url(#xp-surf)" />
      <ellipse cx="800" cy="1500" rx="1500" ry="1360" fill="none" stroke={light ? p.rim : "#ffffff"} strokeWidth="1.2" opacity={light ? 0.35 : 0.55} />
      {/* faint latitude hairlines on the surface */}
      {[1405, 1450, 1500].map((ry, i) => (
        <ellipse key={i} cx="800" cy="1500" rx={1500 - (1360 - ry) * 1.1} ry={ry - 40 - i * 20} fill="none" stroke={light ? p.rim : "#ffffff"} strokeWidth="0.7" opacity={0.08} />
      ))}
      {[260, 540, 760, 980, 1190, 1380].map((x, i) => (
        <path key={i} className="xmas-bulb" style={{ animationDelay: `${i * 0.6}s` }} transform={`translate(${x} ${176 + (i % 3) * 16})`} d={star(3)} fill={light ? p.rim : "#fff"} />
      ))}
    </svg>
  );
}
