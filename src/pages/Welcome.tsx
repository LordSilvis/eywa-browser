// eywa://welcome — first start. four short steps: hello, bring your stuff, pick a look, default browser
import { useEffect, useState } from "react";
import { ArrowRight, Check } from "@phosphor-icons/react";
import { invoke } from "@/lib/api";
import { useSettings } from "@/lib/hooks";
import { LAYOUTS, LayoutPreview } from "@/lib/layouts";
import { background, themeById, THEMES } from "@/lib/themes";
import { ImportFrom } from "./ImportFrom";
import { CometMark } from "@/lib/ui";

const PICKS = ["eywa", "midnight", "graphite", "paper", "sand", "aurora", "sunset", "sakura", "xp", "seven", "w98", "blockworld", "classic06"];
const STEPS = ["Hello", "Import", "Look", "Default"];

export function Welcome() {
  const [s, set] = useSettings();
  const [step, setStep] = useState(0);
  const [imported, setImported] = useState(false);
  const [askedDefault, setAskedDefault] = useState(false);
  if (!s) return null;
  const theme = themeById(s.theme);
  const pic = background(theme, null);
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
        <span className="text-[15px] font-semibold">eywa</span>
        <div className="flex-1" />
        <ol className="flex items-center gap-5 text-[12.5px]">
          {STEPS.map((name, i) => (
            <li key={name} className={i === step ? "font-semibold" : i < step ? "text-fg/60" : "text-fg/35"}>
              {i < step ? <Check size={11} weight="bold" className="mr-1 inline" /> : null}
              {name}
            </li>
          ))}
        </ol>
        <button className="ml-6 text-[12.5px] text-fg/45 hover:text-fg/80" onClick={finish}>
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
            Welcome to <em style={{ color: "var(--accent)" }}>eywa</em>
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
      <main className="relative z-10 mx-auto flex w-full max-w-[1060px] flex-1 items-center gap-14 px-8 pb-16">
        <section className="min-w-0 flex-1">

          {step === 1 && (
            <>
              <h1 className="serif text-[48px] leading-[0.95]">Coming from another browser?</h1>
              <p className="mb-6 mt-2 text-[14.5px] text-fg/60">Bring your bookmarks, history and extensions with you.</p>
              <ImportFrom compact onDone={() => setImported(true)} />
            </>
          )}

          {step === 2 && (
            <>
              <h1 className="serif text-[48px] leading-[0.95]">Make it yours</h1>
              <p className="mb-5 mt-2 text-[14.5px] text-fg/60">Where should your tabs go?</p>
              <div className="grid grid-cols-2 gap-2.5">
                {LAYOUTS.map((l) => (
                  <button key={l.id} onClick={() => set({ tabs: l.id })} className="rounded-xl border p-2.5 text-left transition-colors" style={{ borderColor: s.tabs === l.id ? "var(--accent)" : "rgb(var(--fg) / 0.1)" }}>
                    <LayoutPreview id={l.id} h={64} />
                    <p className="mt-2 text-[13px] font-medium">{l.name}</p>
                    <p className="text-[11.5px] text-fg/50">{l.hint}</p>
                  </button>
                ))}
              </div>
              <p className="mb-3 mt-6 text-[14.5px] text-fg/60">And a theme</p>
              <div className="flex flex-wrap gap-2">
                {PICKS.map((id) => {
                  const t = THEMES.find((x) => x.id === id)!;
                  const bg = background(t, null);
                  return (
                    <button key={id} title={t.name} onClick={() => set({ theme: id })} className="group flex flex-col items-center gap-1">
                      <span className={`block h-10 w-14 rounded-lg border-2 ${bg.pixelated ? "pixelated" : ""}`} style={{ background: bg.css, borderColor: s.theme === id ? "var(--accent)" : "rgb(var(--fg) / 0.08)" }} />
                      <span className={`text-[10.5px] ${s.theme === id ? "text-fg" : "text-fg/45 group-hover:text-fg/70"}`}>{t.name}</span>
                    </button>
                  );
                })}
              </div>
            </>
          )}

          {step === 3 && (
            <>
              <h1 className="serif text-[48px] leading-[0.95]">Open links with eywa?</h1>
              <p className="mt-2 max-w-[440px] text-[14.5px] leading-relaxed text-fg/60">Then links from Discord, mails and other apps open here. Windows will show its Default apps page, just pick eywa under Web browser.</p>
              <button
                className="btn primary mt-6"
                onClick={() => {
                  invoke("make_default");
                  setAskedDefault(true);
                }}
              >
                {askedDefault ? "Opened Windows settings" : "Set as default browser"}
              </button>
            </>
          )}

          <div className="mt-10 flex items-center gap-2">
            {step > 0 && (
              <button className="btn" onClick={() => setStep(step - 1)}>
                Back
              </button>
            )}
            <button className={step === 1 && !imported ? "btn" : "btn primary"} onClick={next}>
              {step === 0 ? "Let's go" : step === 1 && !imported ? "Skip" : step === STEPS.length - 1 ? "Start browsing" : "Continue"}
            </button>
          </div>
        </section>

        {/* right side: what you're getting, live */}
        <aside className="hidden w-[46%] shrink-0 md:block">
          <div className="overflow-hidden rounded-2xl border" style={{ borderColor: "rgb(var(--fg) / 0.1)", background: "var(--strip)" }}>
            <div className="p-2 pb-0">
              <LayoutPreview id={s.tabs} h={44} />
            </div>
            <div className={`relative m-2 grid aspect-[16/10] place-items-center overflow-hidden rounded-lg ${pic.pixelated ? "pixelated" : ""}`} style={{ background: pic.css }}>
              <div className="flex items-center gap-2 rounded-full bg-black/35 px-4 py-2 text-[12.5px] text-white/85 backdrop-blur-sm">Search or type a web address</div>
            </div>
          </div>
          <p className="mt-2.5 text-center text-[11.5px] text-fg/40">
            {theme.name} · {LAYOUTS.find((l) => l.id === s.tabs)?.name}
          </p>
        </aside>
      </main>
      )}
    </div>
  );
}

/** planets, orbit lines, twinkling stars and the odd shooting star behind everything (the eywa.lol look).
 * the planets lean a little toward the mouse */
function Backdrop() {
  const [m, setM] = useState({ x: 0, y: 0 });
  useEffect(() => {
    const f = (e: PointerEvent) => setM({ x: e.clientX / window.innerWidth - 0.5, y: e.clientY / window.innerHeight - 0.5 });
    window.addEventListener("pointermove", f);
    return () => window.removeEventListener("pointermove", f);
  }, []);
  const [stars] = useState(() => Array.from({ length: 70 }, () => ({ x: Math.random() * 100, y: Math.random() * 100, s: Math.random() * 1.6 + 0.6, d: Math.random() * 5 })));
  const planet = (cls: string, base: string, a: string, b: string, rim: string, depth: number) => (
    <span className={`absolute ${cls} transition-transform duration-700 ease-out`} style={{ transform: `translate(${m.x * depth}px, ${m.y * depth}px)` }}>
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
    <div aria-hidden className="pointer-events-none absolute inset-0">
      {stars.map((st, i) => (
        <span key={i} className="welcome-twinkle absolute rounded-full bg-white" style={{ left: `${st.x}%`, top: `${st.y}%`, width: st.s, height: st.s, animationDelay: `${st.d}s` }} />
      ))}
      {planet("-left-[180px] top-[18%] h-[420px] w-[420px]", "#0a1f36", "#2d86c4", "#5fb3e0", "rgba(110,180,255,0.5)", 40)}
      {planet("-right-[200px] bottom-[-120px] h-[480px] w-[480px]", "#24123d", "#8a3fa8", "#d9805c", "rgba(230,140,200,0.4)", 26)}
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
