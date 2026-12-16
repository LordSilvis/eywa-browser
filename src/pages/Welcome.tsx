// eywa://welcome — first start, the comet way: a star field with the mark, then one screen at a time on the
// dark teal sky with the orbit lines. hello (a big planet, the button in its middle), bring your stuff, make it
// yours (name, picture, light / dark), search, default browser, a last step
import { useEffect, useRef, useState } from "react";
import { ArrowRight, Check, ShieldCheck, ClockCounterClockwise, Lightning, Sun, Moon, Laptop, PencilSimple } from "@phosphor-icons/react";
import { invoke, SEARCH_ENGINES } from "@/lib/api";
import { useSettings } from "@/lib/hooks";
import { LAYOUTS } from "@/lib/layouts";
import { background, themeById, THEMES, useTheme } from "@/lib/themes";
import { ImportFrom } from "./ImportFrom";
import { lookLike } from "@/lib/looklike";
import { CometMark, Favicon, Switch } from "@/lib/ui";
import { AVATARS, AvatarArt } from "@/lib/avatars";

const PICKS = ["comet", "nova", "eywa", "midnight", "graphite", "paper", "sand", "aurora", "sunset", "sakura", "xp", "seven", "w98", "blockworld", "classic06"];
const STEPS = ["Hello", "Import", "You", "Search", "Default", "Last"];

/** the dark teal sky of every step: soft light, film grain, three thin orbit lines (teal, red, gold) */
function CometSky() {
  return (
    <div aria-hidden className="cw-sky pointer-events-none absolute inset-0 overflow-hidden">
      <span className="cw-sky-glow absolute inset-0" />
      <svg className="cw-orbits absolute inset-0 h-full w-full" viewBox="0 0 1600 1000" preserveAspectRatio="xMidYMid slice" fill="none">
        <defs>
          <linearGradient id="cw-o1" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="#3fc6d6" stopOpacity="0" />
            <stop offset=".35" stopColor="#3fc6d6" stopOpacity=".55" />
            <stop offset="1" stopColor="#3fc6d6" stopOpacity="0" />
          </linearGradient>
          <linearGradient id="cw-o2" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#ff5a4e" stopOpacity=".6" />
            <stop offset=".5" stopColor="#ff5a4e" stopOpacity="0" />
          </linearGradient>
          <linearGradient id="cw-o3" x1="1" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#e8c86a" stopOpacity="0" />
            <stop offset=".45" stopColor="#d9d36a" stopOpacity=".6" />
            <stop offset="1" stopColor="#e8c86a" stopOpacity="0" />
          </linearGradient>
        </defs>
        <ellipse className="cw-orbit" cx="800" cy="420" rx="1100" ry="150" stroke="url(#cw-o1)" strokeWidth="1.4" transform="rotate(-6 800 420)" />
        <ellipse className="cw-orbit" cx="560" cy="760" rx="420" ry="190" stroke="url(#cw-o2)" strokeWidth="1.4" transform="rotate(8 560 760)" style={{ animationDelay: ".3s" }} />
        <ellipse className="cw-orbit" cx="1220" cy="700" rx="520" ry="210" stroke="url(#cw-o3)" strokeWidth="1.4" transform="rotate(-24 1220 700)" style={{ animationDelay: ".6s" }} />
      </svg>
      <span className="cw-grain absolute inset-0" />
    </div>
  );
}

/** the first second: stars, and the mark coming out of them */
function Intro({ onDone }: { onDone: () => void }) {
  useEffect(() => {
    const t = setTimeout(onDone, 2300);
    return () => clearTimeout(t);
  }, [onDone]);
  return (
    <button type="button" aria-label="Start" onClick={onDone} className="cw-intro fixed inset-0 z-50 grid cursor-default place-items-center">
      <span className="cw-stars cw-stars-a absolute inset-0" />
      <span className="cw-stars cw-stars-b absolute inset-0" />
      <span className="cw-intro-mark relative">
        <span className="cw-intro-glow absolute -inset-10 rounded-full" />
        <CometMark size={96} />
      </span>
    </button>
  );
}

/** the big planet on the hello screen: grainy, warm, a slow light moving over it */
function Planet({ children }: { children: React.ReactNode }) {
  return (
    <div className="cw-planet relative grid place-items-center">
      <span className="cw-planet-ball absolute inset-0 rounded-full">
        <span className="cw-planet-light absolute inset-0 rounded-full" />
        <span className="cw-grain absolute inset-0 rounded-full" />
      </span>
      <span className="relative">{children}</span>
    </div>
  );
}

export function Welcome() {
  const [s, set] = useSettings();
  const [intro, setIntro] = useState(true);
  const [step, setStep] = useState(0);
  const [imported, setImported] = useState(false);
  const [askedDefault, setAskedDefault] = useState(false);
  const [morePicks, setMorePicks] = useState(false);
  // already the default browser? then that step is skipped (checked again while it's open)
  const [isDef, setIsDef] = useState(false);
  useEffect(() => {
    const check = () => invoke<boolean>("is_default").then(setIsDef).catch(() => {});
    check();
    if (step !== 4) return;
    const t = setInterval(check, 2500);
    window.addEventListener("focus", check);
    return () => {
      clearInterval(t);
      window.removeEventListener("focus", check);
    };
  }, [step]);
  const nameRef = useRef<HTMLInputElement>(null);
  if (!s) return null;
  const finish = () => {
    set({ welcomed: true });
    invoke("go", { input: "eywa://newtab" });
  };
  // light / dark / like windows: the browser's look and what websites get
  const mode = (m: "light" | "dark" | "auto") => {
    const dark = m === "dark" || (m === "auto" && window.matchMedia("(prefers-color-scheme: dark)").matches);
    set({ site_theme: m, theme: dark ? "comet" : "paper" });
  };
  const next = () => (step < STEPS.length - 1 ? setStep(step + 1 === 4 && isDef ? 5 : step + 1) : finish());
  const p = s.profile ?? {};
  const pic = p.picture?.startsWith("preset:") ? p.picture.slice(7) : AVATARS[0].id;

  const TITLE = ["", "Bring your browser over", "Make it your own", "Where should searches go?", "Make Eywa your default", "One last step…"];
  const SUB = [
    "",
    "Pick up where you left off: your bookmarks, history and extensions come with you. It takes a few seconds.",
    "Pick a name and a picture, and how bright Eywa should be.",
    "Whatever you type in the address bar that isn't a web address goes here. 4how answers with sources.",
    "Then links from Discord, mails and other apps open here. Windows opens its settings, pick Eywa under Web browser.",
    "",
  ];

  return (
    <div className="cw relative flex min-h-screen flex-col overflow-hidden text-white">
      <CometSky />
      {intro && <Intro onDone={() => setIntro(false)} />}

      <header className="relative z-10 flex h-20 items-center px-9">
        <span className="flex items-center gap-2 text-[22px] font-medium tracking-tight text-white/85">
          <CometMark size={26} /> eywa
        </span>
        <div className="flex-1" />
        <button className="cw-icon-btn text-[12.5px]" onClick={finish} title="Skip setup">
          Skip
        </button>
      </header>

      {step === 0 ? (
        <main key="hello" className="relative z-10 flex flex-1 flex-col items-center px-8 pb-10 text-center">
          <h1 className="cw-title cw-in mt-2 text-[clamp(56px,8vw,104px)]">
            Welcome to Eywa
          </h1>
          <div className="cw-in mt-8 flex flex-1 items-center" style={{ animationDelay: ".12s" }}>
            <Planet>
              <button className="cw-go" onClick={next}>
                <span className="cw-go-c">
                  <ArrowRight size={20} weight="bold" />
                </span>
                Get started
              </button>
            </Planet>
          </div>
          <p className="cw-in mt-8 text-[13.5px] leading-relaxed text-white/55" style={{ animationDelay: ".2s" }}>
            Shields are already on: ads and trackers are gone from the first page.
            <br />
            By going on you agree to the <b className="text-white/80">terms</b> and the <b className="text-white/80">privacy policy</b> of eywa.lol.
          </p>
        </main>
      ) : (
        <main key={step} className="relative z-10 mx-auto flex w-full max-w-[860px] flex-1 flex-col items-center px-8 pb-32 text-center">
          <h1 className="cw-title cw-in text-[clamp(44px,6vw,78px)]">{TITLE[step]}</h1>
          {SUB[step] && (
            <p className="cw-in mt-4 max-w-[560px] text-[16px] leading-relaxed text-white/65" style={{ animationDelay: ".06s" }}>
              {SUB[step]}
            </p>
          )}

          <div className="cw-in mt-10 w-full" style={{ animationDelay: ".12s" }}>
            {step === 1 && (
              <div className="cw-card mx-auto max-w-[620px] p-5 text-left">
                <ImportFrom big onDone={() => setImported(true)} onLook={(id) => { const l = lookLike(s, id); if (l) set(l); }} />
              </div>
            )}

            {step === 2 && (
              <div className="flex flex-col items-center">
                {/* the name field with the picture in it, in a ring like comet's */}
                <label className="cw-name">
                  <AvatarArt id={pic} size={44} />
                  <input
                    ref={nameRef}
                    defaultValue={p.name ?? ""}
                    maxLength={40}
                    placeholder="Your profile name…"
                    onBlur={(e) => set({ profile: { ...p, name: e.target.value.trim() || undefined } })}
                    className="min-w-0 flex-1 bg-transparent text-center text-[17px] text-white outline-none placeholder:text-white/40"
                  />
                </label>
                <div className="cw-avatars mt-16 flex w-[min(1080px,94vw)] shrink-0 self-center flex-wrap justify-center gap-3.5">
                  {AVATARS.slice(0, 10).map((a, i) => (
                    <button key={a.id} title={a.name} onClick={() => set({ profile: { ...p, picture: `preset:${a.id}` } })} className="cw-avatar" data-on={pic === a.id ? "" : undefined} style={{ animationDelay: `${0.15 + i * 0.04}s` }}>
                      <AvatarArt id={a.id} size={80} />
                    </button>
                  ))}
                </div>
                {/* the looks, under the pictures: little windows of eywa in that look, the name on the glass */}
                <div className="cw-looks mt-10 flex w-[min(940px,94vw)] shrink-0 flex-wrap justify-center gap-3">
                  {(morePicks ? PICKS : PICKS.slice(0, 7)).map((id, i) => {
                    const t = THEMES.find((x) => x.id === id);
                    if (!t) return null;
                    const bg = background(t, null);
                    const on = s.theme === id;
                    return (
                      <button key={id} title={t.name} onClick={() => set({ theme: id })} className="cw-look" data-on={on ? "" : undefined} style={{ animationDelay: `${0.35 + i * 0.04}s` }}>
                        <span className={`cw-look-pic ${bg.pixelated ? "pixelated" : ""}`} style={{ background: bg.css }}>
                          <img src={`/previews/theme-${id}.jpg`} alt="" draggable={false} onError={(e) => (e.currentTarget.style.display = "none")} />
                        </span>
                        <span className="cw-look-name">
                          {t.name}
                          {on && <Check size={12} weight="bold" />}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {step === 3 && (
              <div className="cw-card mx-auto max-w-[720px] p-4 text-left">
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {SEARCH_ENGINES.map((e, i) => (
                    <button key={e.id} onClick={() => set({ search: e.id })} className="cw-row stagger flex items-center gap-3 rounded-xl p-2.5 text-left" data-on={s.search === e.id ? "" : undefined} style={{ animationDelay: `${i * 22}ms` }}>
                      <span className="grid h-9 w-7 shrink-0 place-items-center">
                        <Favicon url={e.url} size={20} />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[13.5px] font-medium">{e.name}</span>
                        <span className="block truncate text-[11px] text-white/40">{e.url.replace(/^https:\/\/(www\.)?/, "").split(/[/?]/)[0]}</span>
                      </span>
                      {s.search === e.id && <Check size={15} weight="bold" className="text-[#3fc6d6]" />}
                    </button>
                  ))}
                </div>
                <label className="mt-3 flex cursor-pointer items-center gap-3 rounded-xl px-2.5 py-2 hover:bg-white/[0.04]">
                  <span className="min-w-0 flex-1">
                    <span className="block text-[13.5px] font-medium">Suggestions while you type</span>
                    <span className="block text-[12px] text-white/45">What you type is sent to DuckDuckGo for the suggestions.</span>
                  </span>
                  <Switch on={s.search_suggestions ?? true} label="Suggestions while you type" onChange={(v) => set({ search_suggestions: v })} />
                </label>
              </div>
            )}

            {step === 4 && (
              // a drawn copy of windows' default apps page, with the button to press
              <div className="cw-card mx-auto max-w-[760px] overflow-hidden p-8">
                <div className="mx-auto max-w-[620px] rounded-xl bg-[#eef2f8] text-left text-[#1b1b1b] shadow-[0_20px_60px_-20px_rgba(0,0,0,0.8)]">
                  <p className="px-8 pb-4 pt-6 text-[28px] font-light text-black/55">
                    Apps <span className="mx-2 text-black/40">›</span> Default apps <span className="mx-2 text-black/40">›</span> <span className="text-black">Eywa</span>
                  </p>
                  <div className="mx-6 mb-6 flex items-center justify-between rounded-md bg-white px-5 py-4">
                    <span className="text-[16px]">Make Eywa your default browser</span>
                    <span className="relative rounded-md border border-black/15 px-4 py-1.5 text-[15px] ring-2 ring-[#3fc6d6] ring-offset-2">
                      Set default
                      <svg className="absolute -bottom-6 right-2 h-7 w-7 drop-shadow" viewBox="0 0 24 24" aria-hidden>
                        <path d="M5 3l14 8-6 1.5L10.5 19z" fill="#fff" stroke="#123" strokeWidth="1.5" strokeLinejoin="round" />
                      </svg>
                    </span>
                  </div>
                </div>
              </div>
            )}

            {step === 5 && (
              <div className="mx-auto flex max-w-[560px] flex-col gap-3 text-left">
                {[
                  { icon: ShieldCheck, title: "Shields on every site", sub: "Ads, trackers and known bad sites are blocked before they load.", on: s.shields, set: (v: boolean) => set({ shields: v }) },
                  { icon: ClockCounterClockwise, title: "Open my tabs from last time", sub: "Eywa starts where you left off.", on: s.restore_session, set: (v: boolean) => set({ restore_session: v }) },
                  { icon: Lightning, title: "Memory saver", sub: "Tabs you haven't looked at in a while sleep, so the PC stays fast.", on: s.memory_saver, set: (v: boolean) => set({ memory_saver: v }) },
                ].map((r, i) => (
                  <button key={r.title} type="button" onClick={() => r.set(!r.on)} className="cw-check stagger flex items-center gap-4 rounded-2xl p-3 text-left" style={{ animationDelay: `${0.1 + i * 0.06}s` }}>
                    <span className="cw-check-ic grid h-14 w-14 shrink-0 place-items-center rounded-2xl">
                      <r.icon size={22} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[16px] font-medium">{r.title}</span>
                      <span className="block text-[13px] text-white/50">{r.sub}</span>
                    </span>
                    <span className="cw-box grid h-6 w-6 shrink-0 place-items-center rounded-md" data-on={r.on ? "" : undefined}>
                      {r.on && <Check size={14} weight="bold" />}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </main>
      )}

      {step > 0 && (
        // comet's bottom row: back on the left, the next step on the right
        <footer className="fixed inset-x-0 bottom-0 z-20 flex items-center gap-3 px-9 pb-8">
          <button className="cw-back" onClick={() => setStep(step - 1 === 4 && isDef ? 3 : step - 1)}>
            Back
          </button>
          <div className="flex-1" />
          {/* comet's bar at the bottom: light / dark / like windows, and the pencil for all the looks */}
          {step === 2 && (
            <div className="absolute left-1/2 flex -translate-x-1/2 items-center gap-2">
              <div className="cw-seg flex items-center gap-1 rounded-xl p-1">
                {(
                  [
                    ["light", "Light", Sun],
                    ["dark", "Dark", Moon],
                    ["auto", "Device", Laptop],
                  ] as const
                ).map(([id, label, I]) => (
                  <button key={id} className="cw-seg-btn flex items-center gap-2 rounded-lg px-4 py-2 text-[14px] font-medium" data-on={(s.site_theme ?? "auto") === id ? "" : undefined} onClick={() => mode(id)}>
                    <I size={16} weight={(s.site_theme ?? "auto") === id ? "fill" : "regular"} /> {label}
                  </button>
                ))}
              </div>
              <button className="cw-seg grid h-[46px] w-[46px] place-items-center rounded-xl" data-on={morePicks ? "" : undefined} title={morePicks ? "Fewer looks" : "More looks"} onClick={() => setMorePicks(!morePicks)}>
                <PencilSimple size={17} />
              </button>
            </div>
          )}
          {step === 4 && (
            <button className="cw-back" onClick={next}>
              Skip
            </button>
          )}
          <button
            className="cw-next"
            onClick={() => {
              if (step === 4 && !askedDefault && !isDef) {
                invoke("make_default");
                setAskedDefault(true);
                return;
              }
              next();
            }}
          >
            {step === 1 && !imported ? "Do it later" : step === 4 ? (askedDefault || isDef ? "Continue" : "Open settings") : step === STEPS.length - 1 ? "Start Eywa" : "Continue"}
          </button>
        </footer>
      )}
    </div>
  );
}

/** what eywa really looks like with what you picked: a screenshot of the theme (or of the layout,
 * if you moved the tabs), cross-fading when you change it. themes without a shot get the drawing */
function Preview() {
  const [s] = useSettings();
  const [missing, setMissing] = useState<Record<string, boolean>>({});
  if (!s) return null;
  const t = themeById(s.theme);
  const src = s.tabs === "top" ? `/previews/theme-${s.theme}.jpg` : s.theme === "comet" ? `/previews/layout-${s.tabs}.jpg` : null;
  if (src && !missing[src])
    return (
      <div className="welcome-preview welcome-shot overflow-hidden rounded-[14px] ring-1 ring-white/10" style={{ background: t.strip }}>
        <div className="relative aspect-[16/10]">
          <img key={src} src={src} alt="" draggable={false} className="welcome-shot-img absolute inset-0 h-full w-full object-cover" onError={() => setMissing((m) => ({ ...m, [src]: true }))} />
        </div>
        <p className="py-1.5 text-center text-[10.5px] text-white/50" style={{ background: t.strip }}>
          {t.name} · {LAYOUTS.find((l) => l.id === s.tabs)?.name}
        </p>
      </div>
    );
  return <DrawnPreview />;
}

/** a little eywa window drawn with boxes, with the theme and tab layout you picked */
function DrawnPreview() {
  const [s] = useSettings();
  if (!s) return null;
  const t = themeById(s.theme);
  const pic = background(t, null);
  const side = s.tabs === "side" || s.tabs === "right";
  const tabs = (
    <div className={side ? "flex w-[28%] flex-col gap-1 p-1.5" : "flex items-end gap-1 px-2 pt-1.5"}>
      {[0, 1, 2].map((i) => (
        <span key={i} className={side ? "h-[9px] rounded-[3px]" : "h-[10px] w-[24%] rounded-t-[4px]"} style={{ background: i === 0 ? t.toolbar : "rgb(255 255 255 / 0.06)", boxShadow: i === 0 ? `inset 0 -2px 0 ${t.accent}` : undefined }} />
      ))}
    </div>
  );
  return (
    <div className="welcome-preview overflow-hidden rounded-[14px] ring-1 ring-white/10" style={{ background: t.strip }}>
      <div className="flex" style={{ flexDirection: s.tabs === "right" ? "row-reverse" : "row" }}>
        {side && tabs}
        <div className="min-w-0 flex-1">
          {!side && s.tabs !== "single" && tabs}
          <div className="flex items-center gap-1.5 px-2 py-1.5" style={{ background: t.toolbar }}>
            <span className="h-[6px] w-[6px] rounded-full bg-white/25" />
            <span className="h-[6px] w-[6px] rounded-full bg-white/25" />
            <span className="h-[12px] flex-1 rounded-full" style={{ background: t.field }} />
            <span className="h-[6px] w-[6px] rounded-full" style={{ background: t.accent }} />
          </div>
          <div className={`relative grid aspect-[16/10] place-items-center ${pic.pixelated ? "pixelated" : ""}`} style={{ background: pic.css }}>
            <div className="flex w-[64%] flex-col items-center gap-2">
              <CometMark size={20} />
              <div className="h-[22px] w-full rounded-[10px] bg-black/35 ring-1 ring-white/10 backdrop-blur-sm" />
              <div className="flex gap-1">
                {[0, 1, 2, 3].map((i) => (
                  <span key={i} className="h-[8px] w-[22px] rounded-full bg-white/15" />
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
      <p className="py-1.5 text-center text-[10.5px] text-white/45" style={{ background: t.strip }}>
        {t.name} · {LAYOUTS.find((l) => l.id === s.tabs)?.name}
      </p>
    </div>
  );
}

/** planets, orbit lines, twinkling stars and the odd shooting star behind everything (the eywa.lol look).
 * the planets lean a little toward the mouse */
export function Sky({ planets = true }: { planets?: boolean }) {
  return <Backdrop planets={planets} />;
}

function Backdrop({ planets: wantPlanets = true }: { planets?: boolean }) {
  // the christmas themes swap the planets for a moon (see ChristmasScene on the new tab)
  const planets = wantPlanets && !useTheme().snow;
  // the planets follow the mouse a little. that used to be react state: every mouse move re-rendered the whole
  // sky (70 stars, 2 planets). now it's two css variables, set at most once a frame
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let raf = 0;
    let x = 0;
    let y = 0;
    const f = (e: PointerEvent) => {
      x = e.clientX / window.innerWidth - 0.5;
      y = e.clientY / window.innerHeight - 0.5;
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        root.current?.style.setProperty("--mx", x.toFixed(3));
        root.current?.style.setProperty("--my", y.toFixed(3));
      });
    };
    window.addEventListener("pointermove", f, { passive: true });
    return () => {
      window.removeEventListener("pointermove", f);
      cancelAnimationFrame(raf);
    };
  }, []);
  const [stars] = useState(() => Array.from({ length: 70 }, () => ({ x: Math.random() * 100, y: Math.random() * 100, s: Math.random() * 1.6 + 0.6, d: Math.random() * 5 })));
  const planet = (cls: string, base: string, a: string, b: string, rim: string, depth: number) => (
    <span className={`absolute ${cls} transition-transform duration-700 ease-out`} style={{ transform: `translate(calc(var(--mx, 0) * ${depth}px), calc(var(--my, 0) * ${depth}px))` }}>
      <span className="welcome-drift absolute inset-0 overflow-hidden rounded-full" style={{ background: base, boxShadow: `0 0 120px -20px ${rim}` }}>
        <span className="welcome-turn absolute -inset-[15%]">
          <span className="absolute -left-[10%] top-[20%] h-[40%] w-[130%] -rotate-[28deg] blur-[26px]" style={{ background: `linear-gradient(90deg,transparent,${a} 40%,transparent)` }} />
          <span className="absolute left-[30%] top-0 h-[60%] w-[32%] rotate-[35deg] blur-[28px]" style={{ background: b }} />
        </span>
        <span className="absolute inset-0 opacity-50 mix-blend-overlay [background-image:url('/grain.svg')] [background-size:140px]" />
        <span className="absolute inset-0 rounded-full bg-[radial-gradient(circle_at_30%_26%,rgba(255,255,255,0.14),transparent_42%,rgba(0,0,0,0.6)_88%)]" />
        <span className="absolute inset-0 rounded-full" style={{ boxShadow: `inset 6px 8px 18px -6px ${rim}` }} />
      </span>
    </span>
  );
  return (
    <div ref={root} aria-hidden className="pointer-events-none absolute inset-0">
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
      {planets && planet("-left-[180px] top-[18%] h-[420px] w-[420px]", "#0a1f36", "#2d86c4", "#5fb3e0", "rgba(110,180,255,0.5)", 40)}
      {planets && planet("-right-[200px] bottom-[-120px] h-[480px] w-[480px]", "#24123d", "#8a3fa8", "#d9805c", "rgba(230,140,200,0.4)", 26)}
      <svg className="absolute inset-0 h-full w-full" viewBox="0 0 1600 900" preserveAspectRatio="none" fill="none">
        <path d="M-40 820 C 300 430, 900 330, 1640 260" stroke="rgba(95,214,228,0.25)" strokeWidth="1.2" className="welcome-orbit" />
        <path d="M420 900 C 260 620, 560 470, 860 520 S 1260 760, 1180 940" stroke="rgba(255,170,130,0.22)" strokeWidth="1.2" className="welcome-orbit" style={{ animationDelay: "0.4s" }} />
      </svg>
      {[
        { l: "8%", t: "14%", d: 1.5, dur: 9 },
        { l: "52%", t: "6%", d: 5, dur: 11 },
        { l: "28%", t: "52%", d: 8, dur: 13 },
      ].map((st, i) => (
        <span key={i} className="welcome-streak absolute h-[2px] w-[240px]" style={{ left: st.l, top: st.t, animationDelay: `${st.d}s`, animationDuration: `${st.dur}s` }}>
          <span className="absolute inset-0 rounded-full bg-gradient-to-r from-transparent via-[#5fd6e4]/40 to-white" />
          <span className="absolute -right-1.5 -top-[5px] h-3 w-3 rounded-full bg-white shadow-[0_0_14px_4px_rgba(190,215,255,0.9),0_0_40px_10px_rgba(120,160,255,0.45)]" />
        </span>
      ))}
    </div>
  );
}
