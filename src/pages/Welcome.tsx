// eywa://welcome — first start. four short steps: hello, bring your stuff, pick a look, default browser
import { useState } from "react";
import { Check } from "@phosphor-icons/react";
import { invoke } from "@/lib/api";
import { useSettings } from "@/lib/hooks";
import { LAYOUTS, LayoutPreview } from "@/lib/layouts";
import { background, themeById, THEMES } from "@/lib/themes";
import { ImportFrom } from "./ImportFrom";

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
    <div className="flex min-h-screen flex-col" style={{ background: "var(--page)" }}>
      <header className="flex h-16 items-center gap-2.5 px-8">
        <img src="/eywa.png" alt="" className="h-7 w-7 rounded-[7px]" />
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

      <main className="mx-auto flex w-full max-w-[1060px] flex-1 items-center gap-14 px-8 pb-16">
        <section className="min-w-0 flex-1">
          {step === 0 && (
            <>
              <h1 className="text-[34px] font-semibold leading-tight tracking-[-0.01em]">Hey, welcome to eywa.</h1>
              <p className="mt-3 max-w-[440px] text-[15px] leading-relaxed text-fg/60">Let's set a few things up. Takes about a minute, and you can change all of it later in Settings.</p>
              <p className="mt-6 max-w-[440px] text-[13.5px] leading-relaxed text-fg/50">Shields are already on, so ads and trackers are blocked from the first page you open.</p>
            </>
          )}

          {step === 1 && (
            <>
              <h1 className="text-[28px] font-semibold leading-tight">Coming from another browser?</h1>
              <p className="mb-6 mt-2 text-[14.5px] text-fg/60">Bring your bookmarks, history and extensions with you.</p>
              <ImportFrom compact onDone={() => setImported(true)} />
            </>
          )}

          {step === 2 && (
            <>
              <h1 className="text-[28px] font-semibold leading-tight">Make it yours</h1>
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
              <h1 className="text-[28px] font-semibold leading-tight">Open links with eywa?</h1>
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
    </div>
  );
}
