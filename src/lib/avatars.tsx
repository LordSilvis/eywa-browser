// eywa's own profile pictures: little space scenes (comets, planets, orbits), drawn here, no pictures to load
import { useId } from "react";

type Art = { id: string; name: string; bg: [string, string]; draw: (u: string) => React.ReactNode };

const star = (x: number, y: number, r = 0.8, o = 0.9) => <circle cx={x} cy={y} r={r} fill="#fff" opacity={o} />;

/** comet-style marbles: a few soft colour facets on a ball, lit from the top left */
function marble(id: string, name: string, base: string, shapes: [string, string, number?][]): Art {
  return {
    id,
    name,
    bg: [base, base],
    draw: (u) => (
      <>
        <defs>
          <filter id={`${u}soft`} x="-20%" y="-20%" width="140%" height="140%">
            <feGaussianBlur stdDeviation="1.6" />
          </filter>
          <filter id={`${u}grain`} x="0" y="0" width="100%" height="100%">
            <feTurbulence type="fractalNoise" baseFrequency="1.4" numOctaves="2" stitchTiles="stitch" />
            <feColorMatrix values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 .5 0" />
          </filter>
          {/* the light: a soft glow up left, a small shine, the dark side down right, a thin bounce light on the rim */}
          <radialGradient id={`${u}hl`} cx="32%" cy="26%" r="55%">
            <stop offset="0" stopColor="#fff" stopOpacity=".34" />
            <stop offset=".5" stopColor="#fff" stopOpacity=".06" />
            <stop offset="1" stopColor="#fff" stopOpacity="0" />
          </radialGradient>
          <radialGradient id={`${u}sp`} cx="30%" cy="22%" r="14%">
            <stop offset="0" stopColor="#fff" stopOpacity=".55" />
            <stop offset="1" stopColor="#fff" stopOpacity="0" />
          </radialGradient>
          <radialGradient id={`${u}sh`} cx="36%" cy="32%" r="74%">
            <stop offset=".45" stopColor="#000" stopOpacity="0" />
            <stop offset=".85" stopColor="#000" stopOpacity=".45" />
            <stop offset="1" stopColor="#000" stopOpacity=".78" />
          </radialGradient>
          <radialGradient id={`${u}rim`} cx="50%" cy="50%" r="50%">
            <stop offset=".9" stopColor="#fff" stopOpacity="0" />
            <stop offset="1" stopColor="#fff" stopOpacity=".18" />
          </radialGradient>
        </defs>
        <g filter={`url(#${u}soft)`}>
          {shapes.map(([d, fill, o], i) => (
            <path key={i} d={d} fill={fill} opacity={o ?? 1} />
          ))}
        </g>
        <rect width="64" height="64" fill={`url(#${u}hl)`} />
        <rect width="64" height="64" fill={`url(#${u}sh)`} />
        <rect width="64" height="64" fill={`url(#${u}sp)`} />
        <rect width="64" height="64" filter={`url(#${u}grain)`} opacity=".12" style={{ mixBlendMode: "overlay" }} />
      </>
    ),
  };
}

export const AVATARS: Art[] = [
  marble("ember", "Ember", "#e3772e", [["M-4 30 L30 40 L22 70 L-4 70Z", "#f6b448"], ["M40 -4 L70 -4 L70 70 L46 70 L52 30Z", "#b45a86", 0.9], ["M30 40 L52 30 L46 70 L22 70Z", "#e98a3c"], ["M18 -4 L40 -4 L30 22Z", "#f2a24a", 0.8]]),
  marble("rift", "Rift", "#1f2528", [["M-4 6 L30 -4 L24 34 L-4 44Z", "#4fb2c0"], ["M22 70 L48 -4 L58 -4 L34 70Z", "#d64a3b"], ["M40 30 L70 20 L70 40Z", "#e0793f", 0.85]]),
  marble("tide", "Tide", "#df6f2d", [["M-4 14 L70 -2 L70 10 L-4 28Z", "#5fc4d6"], ["M-4 40 L70 24 L70 34 L-4 52Z", "#5fc4d6"], ["M-4 52 L40 70 L-4 70Z", "#2a3034"], ["M30 10 L70 10 L70 24 L30 32Z", "#c95a28", 0.7]]),
  marble("graphite", "Graphite", "#2c2c2e", [["M8 -4 L52 -4 L40 30 L14 22Z", "#a9a9ab"], ["M40 30 L70 10 L70 50Z", "#5c5c5f"], ["M14 22 L40 30 L30 70 L-4 70 L-4 40Z", "#3b3b3e"]]),
  marble("moss", "Moss", "#1d2521", [["M30 -4 L70 -4 L70 30 L44 26Z", "#8e8f5b"], ["M8 22 L30 14 L26 34 L10 36Z", "#73bcc6"], ["M44 26 L70 30 L70 50 L50 44Z", "#4c5a3f"]]),
  marble("flare", "Flare", "#d8363b", [["M28 -4 L44 -4 L40 30 L52 70 L34 70 L30 36Z", "#f39b3c"], ["M36 14 L50 -4 L60 -4 L44 28Z", "#ffd37a", 0.85], ["M-4 10 L20 20 L16 60 L-4 64Z", "#bf4a6e"], ["M30 36 L40 30 L52 70 L42 70Z", "#ff6b3d", 0.8]]),
  marble("dune", "Dune", "#7e5f37", [["M30 -4 L38 -4 L34 70 L26 70Z", "#5fa9b4"], ["M38 -4 L70 -4 L70 70 L34 70Z", "#b48f50", 0.85], ["M-4 20 L26 30 L26 50 L-4 44Z", "#5e4527"]]),
  marble("saffron", "Saffron", "#8a873f", [["M-4 44 L70 14 L70 26 L-4 58Z", "#e8b739"], ["M-4 10 L30 -4 L24 24 L-4 30Z", "#4f7d88"], ["M40 40 L70 34 L70 56 L46 60Z", "#5a6d63"], ["M-4 58 L70 26 L70 30 L-4 62Z", "#2e3a36", 0.8]]),
  marble("pearl", "Pearl", "#f0d6c4", [["M-4 44 L70 40 L70 70 L-4 70Z", "#c9452d"], ["M20 -4 L60 -4 L54 20 L26 18Z", "#d5e8f0"], ["M-4 36 L70 34 L70 42 L-4 46Z", "#e59a7a", 0.8]]),
  marble("lagoon", "Lagoon", "#2b8ea2", [["M30 -4 L70 -4 L70 30 L40 24Z", "#1d3c46"], ["M-4 30 L24 40 L14 70 L-4 70Z", "#1a3740"], ["M24 40 L60 44 L44 70 L14 70Z", "#2a5966"], ["M6 6 L28 2 L22 22Z", "#79d3e2", 0.8]]),
  {
    id: "comet",
    name: "Comet",
    bg: ["#0f2a44", "#060b16"],
    draw: (u) => (
      <>
        <path d="M10 52 L40 22" stroke={`url(#${u}t)`} strokeWidth="7" strokeLinecap="round" />
        <path d="M44 14 l2.2 5.6 5.8 2.2 -5.8 2.2 -2.2 5.6 -2.2 -5.6 -5.8 -2.2 5.8 -2.2z" fill="#fff" />
        {star(16, 16)} {star(50, 46, 0.7, 0.7)} {star(24, 30, 0.6, 0.6)}
      </>
    ),
  },
  {
    id: "ring",
    name: "Ringed planet",
    bg: ["#3b1d5a", "#120a24"],
    draw: () => (
      <>
        <circle cx="32" cy="32" r="13" fill="#f0b46a" />
        <circle cx="28" cy="27" r="13" fill="#ffd59c" opacity=".35" />
        <ellipse cx="32" cy="33" rx="25" ry="7" fill="none" stroke="#ffe7c2" strokeWidth="2.4" transform="rotate(-18 32 33)" opacity=".9" />
        {star(12, 14)} {star(52, 12, 0.7)} {star(50, 52, 0.6)}
      </>
    ),
  },
  {
    id: "moon",
    name: "Crescent",
    bg: ["#1b2c55", "#0a0f22"],
    draw: () => (
      <>
        <circle cx="32" cy="32" r="15" fill="#e8eefc" />
        <circle cx="39" cy="27" r="13" fill="#152447" />
        {star(46, 18, 1.1)} {star(50, 40, 0.7)} {star(16, 48, 0.8)} {star(20, 16, 0.6)}
      </>
    ),
  },
  {
    id: "orbit",
    name: "Orbits",
    bg: ["#073b3f", "#03141a"],
    draw: () => (
      <>
        <circle cx="32" cy="32" r="6" fill="#20b8cd" />
        <circle cx="32" cy="32" r="14" fill="none" stroke="#5fd6e4" strokeOpacity=".5" />
        <circle cx="32" cy="32" r="22" fill="none" stroke="#5fd6e4" strokeOpacity=".3" />
        <circle cx="46" cy="32" r="2.4" fill="#fff" />
        <circle cx="16.4" cy="17.5" r="3" fill="#ffb86b" />
      </>
    ),
  },
  {
    id: "aurora",
    name: "Aurora",
    bg: ["#08261f", "#050c12"],
    draw: (u) => (
      <>
        <path d="M0 34 C 14 20, 26 42, 40 26 S 60 22, 64 18 V40 C 50 46, 36 38, 22 46 S 6 44, 0 48z" fill={`url(#${u}a)`} opacity=".9" />
        <path d="M0 44 C 18 36, 30 52, 64 34 V64 H0z" fill="#03100c" />
        {star(14, 12)} {star(44, 10, 0.7)} {star(54, 22, 0.6)}
      </>
    ),
  },
  {
    id: "sunset",
    name: "Red planet",
    bg: ["#5a1d2a", "#1a0810"],
    draw: () => (
      <>
        <circle cx="32" cy="36" r="17" fill="#e8664a" />
        <path d="M17 32 q 15 -5 30 0" stroke="#b8402e" strokeWidth="2.5" fill="none" />
        <path d="M18 41 q 14 5 28 0" stroke="#ff9d78" strokeWidth="2" fill="none" opacity=".7" />
        <circle cx="26" cy="29" r="4" fill="#ffb59a" opacity=".5" />
        {star(12, 12)} {star(52, 14, 0.8)}
      </>
    ),
  },
  {
    id: "nebula",
    name: "Nebula",
    bg: ["#2a1240", "#0a0616"],
    draw: () => (
      <>
        <circle cx="24" cy="28" r="16" fill="#c45cff" opacity=".35" />
        <circle cx="40" cy="36" r="14" fill="#4fb8ff" opacity=".35" />
        <circle cx="34" cy="24" r="9" fill="#ff7ac6" opacity=".35" />
        {star(32, 30, 1.3)} {star(18, 44, 0.7)} {star(48, 16, 0.8)} {star(46, 48, 0.6)}
      </>
    ),
  },
  {
    id: "eclipse",
    name: "Eclipse",
    bg: ["#1c1c1f", "#050506"],
    draw: () => (
      <>
        <circle cx="32" cy="32" r="16" fill="#ffd27a" opacity=".22" />
        <circle cx="32" cy="32" r="13" fill="#ffe1a0" opacity=".55" />
        <circle cx="32" cy="32" r="11.5" fill="#0b0b0d" />
        {star(14, 50, 0.7)} {star(50, 14, 0.7)}
      </>
    ),
  },
  {
    id: "shower",
    name: "Star shower",
    bg: ["#132447", "#070b18"],
    draw: () => (
      <>
        {[
          [14, 20],
          [30, 12],
          [24, 38],
          [44, 26],
        ].map(([x, y], i) => (
          <g key={i}>
            <path d={`M${x - 10} ${y + 10} L${x} ${y}`} stroke="#a5c8ff" strokeOpacity=".6" strokeWidth="1.6" strokeLinecap="round" />
            {star(x, y, 1.4, 1)}
          </g>
        ))}
        {star(52, 50, 0.6)}
      </>
    ),
  },
  {
    id: "galaxy",
    name: "Galaxy",
    bg: ["#1d1640", "#07061a"],
    draw: () => (
      <>
        <ellipse cx="32" cy="32" rx="22" ry="8" fill="#b9a6ff" opacity=".18" transform="rotate(-25 32 32)" />
        <path d="M32 32 m -14 4 a 15 7 -25 1 1 28 -8" fill="none" stroke="#d7cbff" strokeWidth="2" opacity=".7" />
        <path d="M32 32 m 14 -4 a 15 7 -25 1 1 -28 8" fill="none" stroke="#9fd0ff" strokeWidth="2" opacity=".6" />
        <circle cx="32" cy="32" r="4" fill="#fff" />
      </>
    ),
  },
  {
    id: "earth",
    name: "Blue planet",
    bg: ["#0b3a5a", "#04121f"],
    draw: () => (
      <>
        <circle cx="32" cy="32" r="16" fill="#2d86c4" />
        <path d="M21 26 q 6 -6 10 0 t 8 4 q -4 6 -10 3 t -8 -7z" fill="#5fd18a" />
        <path d="M34 40 q 6 -2 9 2 q -4 4 -9 -2z" fill="#5fd18a" />
        <circle cx="27" cy="25" r="16" fill="#fff" opacity=".08" />
        {star(12, 12)} {star(52, 50, 0.8)}
      </>
    ),
  },
  {
    id: "rocket",
    name: "Lift-off",
    bg: ["#3a2a10", "#0f0b05"],
    draw: () => (
      <>
        <path d="M32 12 c 6 6 8 14 6 24 h -12 c -2 -10 0 -18 6 -24z" fill="#eef2fb" />
        <circle cx="32" cy="24" r="3" fill="#20b8cd" />
        <path d="M26 36 l -5 6 h 6z M38 36 l 5 6 h -6z" fill="#e8664a" />
        <path d="M29 37 h 6 l -3 12z" fill="#ffb347" />
        {star(14, 18)} {star(50, 24, 0.8)}
      </>
    ),
  },
];

/** one of our pictures as a round avatar */
export function AvatarArt({ id, size = 44 }: { id: string; size?: number }) {
  const u = useId().replace(/:/g, "");
  const a = AVATARS.find((x) => x.id === id) ?? AVATARS[0];
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" className="shrink-0 rounded-full" role="img" aria-label={a.name}>
      <defs>
        <radialGradient id={`${u}bg`} cx="30%" cy="25%" r="90%">
          <stop offset="0" stopColor={a.bg[0]} />
          <stop offset="1" stopColor={a.bg[1]} />
        </radialGradient>
        <linearGradient id={`${u}t`} x1="0" y1="1" x2="1" y2="0">
          <stop offset="0" stopColor="#a5c8ff" stopOpacity="0" />
          <stop offset="1" stopColor="#dfeaff" />
        </linearGradient>
        <linearGradient id={`${u}a`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#5ef0b4" />
          <stop offset="1" stopColor="#7a8cff" />
        </linearGradient>
        <clipPath id={`${u}c`}>
          <circle cx="32" cy="32" r="32" />
        </clipPath>
      </defs>
      <g clipPath={`url(#${u}c)`}>
        <rect width="64" height="64" fill={`url(#${u}bg)`} />
        {a.draw(u)}
      </g>
    </svg>
  );
}
