// eywa://whats-new — opens by itself after an update (like chrome's "what's new"), in comet style:
// one feature at a time with a real picture of it, cards along the bottom, plays through on its own
import { useEffect, useRef, useState } from "react";
import * as L from "lucide-react";
import { invoke } from "@/lib/api";
import { CometMark } from "@/lib/ui";
import { Sky } from "./Welcome";

type Feature = {
  id: string;
  card: string;
  title: string;
  text: string;
  steps: string[];
  tip?: string;
  /** what the big button does */
  try: { label: string; run: () => unknown };
  /** the card colour along the bottom */
  tint: [string, string];
  /** a real picture of that part of eywa, and the spot the camera drifts to */
  shot: string;
  focus: string;
};

const go = (input: string) => () => invoke("go", { input });

const FEATURES: Feature[] = [
  {
    id: "private-window",
    card: "Private windows",
    title: "A whole window, just for private browsing",
    text: "Private tabs now get their own Eywa window, like in other browsers. Everything in it is private, and nothing is kept when you close it.",
    steps: ["Press Ctrl+Shift+N, or pick “New private window” in the menu.", "Browse like always. History, cookies and the session of that window aren't saved.", "Close the window when you're done. That's it."],
    tip: "Right-click a link and pick “Open link in private window” to send it straight there.",
    try: { label: "Open a private window", run: () => invoke("window_private", {}) },
    tint: ["#5b3a8f", "#2a1846"],
    shot: "/whatsnew/private.jpg",
    focus: "50% 50%",
  },
  {
    id: "tab-card",
    card: "Tab previews",
    title: "See what a tab is up to",
    text: "Rest the mouse on a tab for a moment and a card shows up: the page title, the site, and how much memory the tab uses right now.",
    steps: ["Hover any tab in the tab bar.", "Read title, site and memory at a glance.", "A sleeping tab says so, its memory is already freed."],
    try: { label: "Got it", run: () => {} },
    tint: ["#1f5f7a", "#0d2a38"],
    shot: "/whatsnew/tabcard.jpg",
    focus: "64% 7%",
  },
  {
    id: "search",
    card: "More search engines",
    title: "Pick your search engine",
    text: "There's a new picker with twelve search engines, each with its icon. Choose one and everything you type in the address bar goes there.",
    steps: ["Open Settings → Search engine.", "Click the engine next to “Search engine used in the address bar”.", "Pick one and press “Set as default”."],
    tip: "Search suggestions can be switched off right below it.",
    try: { label: "Choose a search engine", run: go("eywa://settings/search") },
    tint: ["#2d5a3c", "#112619"],
    shot: "/whatsnew/search.jpg",
    focus: "50% 50%",
  },
  {
    id: "translate",
    card: "Translate pages",
    title: "Read any page in your language",
    text: "Set the languages websites should use, in your order. And when a page is in a language you don't read, translate it in one click.",
    steps: ["Settings → Languages: add and sort your languages.", "Right-click a page and pick “Translate to …”.", "The page opens again, translated by Google Translate."],
    tip: "Changing the languages takes effect after Eywa restarts.",
    try: { label: "Open language settings", run: go("eywa://settings/languages") },
    tint: ["#7a4a1f", "#331d0b"],
    shot: "/whatsnew/translate.jpg",
    focus: "77% 30%",
  },
  {
    id: "privacy",
    card: "More privacy",
    title: "Tell sites to leave your data alone",
    text: "Global Privacy Control asks every site not to sell or share your data. Third-party cookies can be held back in private tabs or everywhere.",
    steps: ["Open Settings → Privacy and security.", "Global Privacy Control is on already.", "Choose what happens with third-party cookies."],
    try: { label: "Open privacy settings", run: go("eywa://settings/privacy") },
    tint: ["#1f3f7a", "#0b1a36"],
    shot: "/whatsnew/privacy.jpg",
    focus: "78% 57%",
  },
  {
    id: "access",
    card: "Accessibility",
    title: "Easier to see, easier to use",
    text: "A ring can follow the keyboard focus on every page, swiping on the touchpad goes back and forward, and copying a link shows a little note.",
    steps: ["Open Settings → Accessibility.", "Switch on what helps you.", "New tabs pick it up right away."],
    try: { label: "Open accessibility", run: go("eywa://settings/accessibility") },
    tint: ["#7a1f4f", "#340b20"],
    shot: "/whatsnew/access.jpg",
    focus: "78% 26%",
  },
];

export function WhatsNew() {
  const [i, setI] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [version, setVersion] = useState("");
  const strip = useRef<HTMLDivElement>(null);
  const f = FEATURES[i];
  useEffect(() => {
    invoke<{ version: string }>("app_info")
      .then((v) => setVersion(v.version))
      .catch(() => {});
    // the pictures are ready before you click through
    FEATURES.forEach((x) => (new Image().src = x.shot));
  }, []);
  // plays through on its own, like a slideshow
  useEffect(() => {
    if (!playing) return;
    const t = setTimeout(() => setI((n) => (n + 1) % FEATURES.length), 9000);
    return () => clearTimeout(t);
  }, [i, playing]);
  useEffect(() => {
    strip.current?.querySelector<HTMLElement>(`[data-i="${i}"]`)?.scrollIntoView({ behavior: "smooth", inline: "nearest", block: "nearest" });
  }, [i]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") pick(i + 1);
      else if (e.key === "ArrowLeft") pick(i - 1);
      else if (e.key === " ") setPlaying((p) => !p);
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  });
  const pick = (n: number) => {
    setI((n + FEATURES.length) % FEATURES.length);
    setPlaying(false);
  };
  return (
    <div className="wn relative flex min-h-screen flex-col overflow-hidden text-white" style={{ background: "#05060a" }}>
      {/* the comet sky, like the welcome page and the installer */}
      <div className="wn-sky pointer-events-none absolute -inset-[4%]" />
      <Sky />
      <div className="wn-tint pointer-events-none absolute inset-0" style={{ background: `radial-gradient(60% 55% at 72% 45%, ${f.tint[0]}55, transparent 70%)` }} />
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(80%_70%_at_50%_45%,rgba(5,6,10,0.15),rgba(5,6,10,0.8))]" />

      <header className="relative z-20 flex h-[64px] items-center gap-4 px-7">
        <CometMark size={24} />
        <span className="font-[Instrument_Serif] text-[26px] leading-none tracking-[-0.01em]">
          What's <em className="text-[#cfe0ff]">new</em>
        </span>
        <span className="h-6 w-px bg-white/15" />
        <span className="text-[13.5px] text-white/60">{version ? `Eywa was updated to ${version}` : "Eywa was updated"}</span>
        <span className="ml-auto rounded-full bg-white/[0.07] px-3 py-1.5 text-[12px] text-white/55 ring-1 ring-white/10 backdrop-blur">
          {i + 1} / {FEATURES.length}
        </span>
      </header>

      <main className="relative z-10 mx-auto grid w-full max-w-[1320px] flex-1 grid-cols-[minmax(300px,420px)_1fr] items-center gap-12 px-10 py-6">
        <div key={f.id} className="wn-text">
          <div className="wn-chip mb-4">
            <span className="wn-dot" style={{ background: f.tint[0], boxShadow: `0 0 10px 2px ${f.tint[0]}` }} />
            New in Eywa
            <span className="text-white/35">·</span>
            <span className="text-white/90">{f.card}</span>
          </div>
          <h1 className="font-[Instrument_Serif] text-[46px] font-normal leading-[1.02] tracking-[-0.02em]">{f.title}</h1>
          <p className="mt-4 text-[14.5px] leading-relaxed text-white/70">{f.text}</p>
          <ol className="mt-5 space-y-2.5">
            {f.steps.map((s, n) => (
              <li key={n} className="wn-step flex gap-3 text-[14px] leading-relaxed text-white/85" style={{ animationDelay: `${120 + n * 70}ms` }}>
                <span className="mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full bg-white/10 text-[12px] font-semibold ring-1 ring-white/15">{n + 1}</span>
                {s}
              </li>
            ))}
          </ol>
          {f.tip && (
            <p className="wn-step mt-5 flex gap-2.5 rounded-2xl bg-white/[0.05] px-4 py-3 text-[13px] leading-relaxed text-white/65 ring-1 ring-white/10 backdrop-blur" style={{ animationDelay: "380ms" }}>
              <L.Lightbulb size={16} className="mt-0.5 shrink-0 text-[#cfe0ff]" />
              {f.tip}
            </p>
          )}
          <div className="wn-step mt-7 flex gap-2.5" style={{ animationDelay: "440ms" }}>
            <button className="wn-pill" onClick={() => f.try.run()}>
              {f.try.label}
              {f.try.label !== "Got it" && <L.ArrowUpRight size={16} />}
            </button>
            <button className="wn-ghost" onClick={() => pick(i + 1)}>
              Next <L.ArrowRight size={15} />
            </button>
          </div>
        </div>

        <div className="wn-stage relative">
          <div className="wn-glow absolute -inset-[8%] rounded-[50%] blur-[60px]" style={{ background: `radial-gradient(closest-side, ${f.tint[0]}aa, transparent)` }} />
          <div key={f.id} className="wn-frame relative aspect-[16/10] w-full overflow-hidden rounded-[22px]">
            <img src={f.shot} alt={f.card} draggable={false} className="wn-shot absolute inset-0 h-full w-full select-none object-cover" style={{ transformOrigin: f.focus, animationPlayState: playing ? "running" : "paused" }} />
            {f.focus !== "50% 50%" && <span className="wn-spot absolute h-24 w-24 -translate-x-1/2 -translate-y-1/2 rounded-full" style={{ left: f.focus.split(" ")[0], top: f.focus.split(" ")[1] }} />}
            <span className="pointer-events-none absolute inset-0 rounded-[22px] ring-1 ring-inset ring-white/15" />
            <span className="pointer-events-none absolute inset-0 bg-[linear-gradient(160deg,rgba(255,255,255,0.08),transparent_35%)]" />
          </div>
          <button className="absolute -left-5 -top-5 z-10 grid h-12 w-12 place-items-center rounded-full bg-black/45 text-white ring-1 ring-white/15 backdrop-blur transition hover:bg-black/60" title={playing ? "Pause (space)" : "Play (space)"} onClick={() => setPlaying(!playing)}>
            {playing ? <L.Pause size={17} fill="currentColor" /> : <L.Play size={17} fill="currentColor" />}
            {playing && (
              <svg key={i} className="wn-ring absolute inset-0" viewBox="0 0 48 48">
                <circle cx="24" cy="24" r="22.5" fill="none" stroke="rgba(255,255,255,.9)" strokeWidth="2" strokeDasharray="142" strokeLinecap="round" />
              </svg>
            )}
          </button>
        </div>
      </main>

      <footer className="relative z-10 flex items-center gap-3 px-10 pb-7 pt-2">
        <div ref={strip} className="wn-strip -mt-2 flex min-w-0 flex-1 gap-3 overflow-x-auto pb-1 pt-2">
          {FEATURES.map((x, n) => (
            <button
              key={x.id}
              data-i={n}
              onClick={() => pick(n)}
              className={`wn-card relative flex h-[96px] w-[268px] shrink-0 items-start overflow-hidden rounded-[20px] p-4 text-left backdrop-blur ${n === i ? "on" : ""}`}
              style={{ background: `linear-gradient(135deg, ${x.tint[0]}dd, ${x.tint[1]}dd)`, animationDelay: `${n * 50}ms` }}
            >
              <span className="relative z-[1] max-w-[120px] text-[14px] font-medium leading-snug text-white">{x.card}</span>
              <img src={x.shot} alt="" draggable={false} className="wn-mini absolute -bottom-4 right-3 h-[78px] w-[124px] rounded-[10px] object-cover object-left-top ring-1 ring-white/20" />
              {n === i && playing && <span key={i} className="wn-progress absolute bottom-0 left-0 h-[3px] bg-white/85" />}
            </button>
          ))}
        </div>
        <button className="wn-arrow" title="Back (←)" onClick={() => pick(i - 1)}>
          <L.ChevronLeft size={20} />
        </button>
        <button className="wn-arrow" title="Next (→)" onClick={() => pick(i + 1)}>
          <L.ChevronRight size={20} />
        </button>
      </footer>
    </div>
  );
}
