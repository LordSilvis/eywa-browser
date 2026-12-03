// eywa://welcome — first start. four short steps: hello, bring your stuff, pick a look, default browser
import { useEffect, useRef, useState } from "react";
import { ArrowRight, Check } from "@phosphor-icons/react";
import { invoke, SEARCH_ENGINES } from "@/lib/api";
import { useSettings } from "@/lib/hooks";
import { LAYOUTS, LayoutPreview } from "@/lib/layouts";
import { background, themeById, THEMES, useTheme } from "@/lib/themes";
import { ImportFrom } from "./ImportFrom";
import { lookLike } from "@/lib/looklike";
import { CometMark, Favicon, Switch } from "@/lib/ui";

const PICKS = ["comet", "nova", "eywa", "midnight", "graphite", "paper", "sand", "aurora", "sunset", "sakura", "xp", "seven", "w98", "blockworld", "classic06"];
const STEPS = ["Hello", "Import", "Look", "Search", "Default"];

export function Welcome() {
  const [s, set] = useSettings();
  const [step, setStep] = useState(0);
  const [imported, setImported] = useState(false);
  const [askedDefault, setAskedDefault] = useState(false);
  if (!s) return null;
  const finish = () => {
    set({ welcomed: true });
    invoke("go", { input: "eywa://newtab" });
  };
  const next = () => (step < STEPS.length - 1 ? setStep(step + 1) : finish());

  return (
    <div className="relative flex min-h-screen flex-col overflow-hidden" style={{ background: "var(--page)" }}>
      <Backdrop />
      <header className="relative z-10 flex h-16 items-center gap-2.5 px-8">
        <CometMark size={24} />
        <span className="text-[15px] font-semibold">Eywa</span>
        <div className="flex-1" />
        {/* where you are: four little bars that fill up (like comet's onboarding) */}
        <div className="absolute left-1/2 flex -translate-x-1/2 items-center gap-1.5" aria-label={`Step ${step + 1} of ${STEPS.length}`}>
          {STEPS.map((name, i) => (
            <span key={name} title={name} className="h-[4px] overflow-hidden rounded-full transition-all duration-500" style={{ width: i === step ? 34 : 18, background: "rgb(var(--fg) / 0.14)" }}>
              <span className="block h-full rounded-full transition-all duration-500" style={{ width: i <= step ? "100%" : "0%", background: i === step ? "var(--accent)" : "rgb(var(--fg) / 0.55)" }} />
            </span>
          ))}
        </div>
        <button className="text-[12.5px] text-fg/45 hover:text-fg/80" onClick={finish}>
          Skip setup
        </button>
      </header>

      {step === 0 ? (
        // the first screen: one big centered hello, like a launch page
        <main className="relative z-10 flex flex-1 flex-col items-center justify-center px-8 pb-24 text-center">
          <span className="welcome-rise relative grid place-items-center">
            <span className="welcome-halo absolute h-40 w-40 rounded-full" />
            <CometMark size={84} className="welcome-float relative" />
          </span>
          <p className="welcome-rise mt-12 text-[15px] text-fg/55" style={{ animationDelay: "0.08s" }}>
            A new browser from eywa.lol
          </p>
          <h1 className="serif welcome-rise mt-4 text-[96px] leading-[0.92]" style={{ animationDelay: "0.14s" }}>
            Welcome to <em style={{ color: "var(--accent)" }}>Eywa</em>
          </h1>
          <p className="welcome-rise mt-6 max-w-[460px] text-[16px] leading-relaxed text-fg/60" style={{ animationDelay: "0.2s" }}>
            A minute of setup and you're in. Shields are already on, ads and trackers are gone from the first page.
          </p>
          <button className="welcome-rise pill mt-10" style={{ animationDelay: "0.28s" }} onClick={next}>
            <span className="pill-c">
              <ArrowRight size={18} weight="bold" />
            </span>
            Get started
          </button>
        </main>
      ) : (
        // the other steps: one centered column, a glass card in the middle, the buttons under it
        <main key={step} className="relative z-10 mx-auto flex w-full max-w-[780px] flex-1 flex-col items-center justify-center px-8 pb-14 text-center">
          <p className="welcome-rise text-[13px] font-medium uppercase tracking-[0.14em]" style={{ color: "var(--accent)" }}>
            {`Step ${step} of ${STEPS.length - 1}`}
          </p>
          <h1 className="serif welcome-rise mt-3 text-[58px] leading-[0.95]" style={{ animationDelay: "0.05s" }}>
            {step === 1 ? "Coming from another browser?" : step === 2 ? "Make it yours" : step === 3 ? "Where should searches go?" : "Open links with Eywa?"}
          </h1>
          <p className="welcome-rise mt-3 max-w-[520px] text-[15px] leading-relaxed text-fg/60" style={{ animationDelay: "0.1s" }}>
            {step === 1 ? "Bring your bookmarks, history and extensions over. It takes a few seconds." : step === 2 ? "Pick where your tabs go and a theme. You can change both any time." : step === 3 ? "Whatever you type in the address bar that isn't a web address goes to this search engine." : "Then links from Discord, mails and other apps open here. Windows shows its Default apps page, pick Eywa under Web browser."}
          </p>

          <div className="welcome-rise welcome-card mt-8 w-full rounded-[24px] p-5 text-left" style={{ animationDelay: "0.16s" }}>
            {step === 1 && <ImportFrom big onDone={() => setImported(true)} onLook={(id) => { const p = lookLike(s, id); if (p) set(p); }} />}

            {step === 2 && (
              <div className="flex gap-6">
                <div className="min-w-0 flex-1">
                  <p className="mb-2.5 text-[12.5px] font-medium text-fg/55">Tabs</p>
                  <div className="grid grid-cols-2 gap-2">
                    {LAYOUTS.map((l) => (
                      <button key={l.id} onClick={() => set({ tabs: l.id })} className="welcome-tile rounded-xl p-2 text-left" data-on={s.tabs === l.id ? "" : undefined}>
                        <LayoutPreview id={l.id} h={46} />
                        <p className="mt-1.5 text-[12.5px] font-medium">{l.name}</p>
                      </button>
                    ))}
                  </div>
                  <p className="mb-2.5 mt-5 text-[12.5px] font-medium text-fg/55">Theme</p>
                  <div className="grid grid-cols-5 gap-2">
                    {PICKS.map((id) => {
                      const t = THEMES.find((x) => x.id === id)!;
                      const bg = background(t, null);
                      return (
                        <button key={id} title={t.name} onClick={() => set({ theme: id })} className="group flex flex-col items-center gap-1">
                          <span className={`welcome-swatch block h-11 w-full overflow-hidden rounded-lg ring-2 transition ${bg.pixelated ? "pixelated" : ""}`} style={{ background: bg.css, ["--tw-ring-color" as string]: s.theme === id ? "var(--accent)" : "rgb(var(--fg) / 0.08)" }}>
                            <img src={`/previews/theme-${id}.jpg`} alt="" draggable={false} className="h-full w-full object-cover object-left-top" onError={(e) => (e.currentTarget.style.display = "none")} />
                          </span>
                          <span className={`text-[10.5px] ${s.theme === id ? "text-fg" : "text-fg/45 group-hover:text-fg/70"}`}>{t.name}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
                <div className="w-[46%] shrink-0">
                  <Preview />
                </div>
              </div>
            )}

            {step === 3 && (
              <div>
                <div className="grid grid-cols-3 gap-2">
                  {SEARCH_ENGINES.map((e, i) => (
                    <button key={e.id} onClick={() => set({ search: e.id })} className="welcome-tile welcome-engine stagger flex items-center gap-3 rounded-xl p-2.5 text-left" data-on={s.search === e.id ? "" : undefined} style={{ animationDelay: `${i * 22}ms` }}>
                      <span className="grid h-9 w-7 shrink-0 place-items-center">
                        <Favicon url={e.url} size={20} />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[13px] font-medium">{e.name}</span>
                        <span className="block truncate text-[11px] text-fg/40">{e.url.replace(/^https:\/\/(www\.)?/, "").split(/[/?]/)[0]}</span>
                      </span>
                      {s.search === e.id && <Check size={15} weight="bold" style={{ color: "var(--accent)" }} />}
                    </button>
                  ))}
                </div>
                <label className="mt-4 flex cursor-pointer items-center gap-3 rounded-xl px-2.5 py-2 hover:bg-fg/[0.04]">
                  <span className="min-w-0 flex-1">
                    <span className="block text-[13px] font-medium">Suggestions while you type</span>
                    <span className="block text-[11.5px] text-fg/45">What you type is sent to DuckDuckGo for the suggestions.</span>
                  </span>
                  <Switch on={s.search_suggestions ?? true} label="Suggestions while you type" onChange={(v) => set({ search_suggestions: v })} />
                </label>
              </div>
            )}

            {step === 4 && (
              <div className="flex items-center gap-6">
                <div className="w-[48%] shrink-0">
                  <Preview />
                </div>
                <div className="flex-1">
                  <p className="text-[15px] font-medium">One click, then pick Eywa</p>
                  <p className="mt-1.5 text-[13px] leading-relaxed text-fg/55">Windows opens its own settings for this, Eywa can't switch it for you. Under “Web browser”, choose Eywa.</p>
                  <button
                    className="pill mt-5 !text-[14.5px]"
                    onClick={() => {
                      invoke("make_default");
                      setAskedDefault(true);
                    }}
                  >
                    <span className="pill-c !h-9 !w-9">{askedDefault ? <Check size={16} weight="bold" /> : <ArrowRight size={16} weight="bold" />}</span>
                    {askedDefault ? "Opened Windows settings" : "Set as default browser"}
                  </button>
                </div>
              </div>
            )}
          </div>

          <div className="welcome-rise mt-8 flex items-center gap-3" style={{ animationDelay: "0.22s" }}>
            <button className="welcome-ghost h-12 rounded-full px-6 text-[14.5px]" onClick={() => setStep(step - 1)}>
              Back
            </button>
            <button className="pill !text-[15px]" onClick={next}>
              <span className="pill-c">
                <ArrowRight size={18} weight="bold" />
              </span>
              {step === 1 && !imported ? "Skip for now" : step === STEPS.length - 1 ? "Start browsing" : "Continue"}
            </button>
          </div>
        </main>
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
      {stars.map((st, i) => (
        <span key={i} className="welcome-twinkle absolute rounded-full bg-white" style={{ left: `${st.x}%`, top: `${st.y}%`, width: st.s, height: st.s, animationDelay: `${st.d}s` }} />
      ))}
      {planets && planet("-left-[180px] top-[18%] h-[420px] w-[420px]", "#0a1f36", "#2d86c4", "#5fb3e0", "rgba(110,180,255,0.5)", 40)}
      {planets && planet("-right-[200px] bottom-[-120px] h-[480px] w-[480px]", "#24123d", "#8a3fa8", "#d9805c", "rgba(230,140,200,0.4)", 26)}
      <svg className="absolute inset-0 h-full w-full" viewBox="0 0 1600 900" preserveAspectRatio="none" fill="none">
        <path d="M-40 820 C 300 430, 900 330, 1640 260" stroke="rgba(165,200,255,0.25)" strokeWidth="1.2" className="welcome-orbit" />
        <path d="M420 900 C 260 620, 560 470, 860 520 S 1260 760, 1180 940" stroke="rgba(255,170,130,0.22)" strokeWidth="1.2" className="welcome-orbit" style={{ animationDelay: "0.4s" }} />
      </svg>
      {[
        { l: "8%", t: "14%", d: 1.5, dur: 9 },
        { l: "52%", t: "6%", d: 5, dur: 11 },
        { l: "28%", t: "52%", d: 8, dur: 13 },
      ].map((st, i) => (
        <span key={i} className="welcome-streak absolute h-[2px] w-[240px]" style={{ left: st.l, top: st.t, animationDelay: `${st.d}s`, animationDuration: `${st.dur}s` }}>
          <span className="absolute inset-0 rounded-full bg-gradient-to-r from-transparent via-[#a5c8ff]/40 to-white" />
          <span className="absolute -right-1.5 -top-[5px] h-3 w-3 rounded-full bg-white shadow-[0_0_14px_4px_rgba(190,215,255,0.9),0_0_40px_10px_rgba(120,160,255,0.45)]" />
        </span>
      ))}
    </div>
  );
}
