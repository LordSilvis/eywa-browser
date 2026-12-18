// the start pages of a private tab and a tor tab. they follow your browser style like the rest of eywa:
//  - eywa / comet and the styles without a private page of their own: the comet made of dots on the left, the
//    text on the right, the grainy planets behind (the layout people liked), tor in a comet panel like passkeys
//  - brave, chrome, edge, firefox / librewolf, tor browser: that browser's own private page, in its colors
// built to be light: no blur filters, no backdrop blur, the planets are plain gradients (nothing spinning), the
// sky doesn't follow the mouse, and the dot comet slows down to a few frames a second once it has settled
import { useEffect, useRef, useState } from "react";
import { L } from "@/lib/crL";
import { Detective } from "@phosphor-icons/react";
import { crLook, invoke, on } from "@/lib/api";
import { useSettings } from "@/lib/hooks";
import { customOf } from "@/lib/custom";
import { TorMark } from "@/overlay/Overlay";
import { CometMark } from "@/lib/ui";
import { ParticleComet } from "@/lib/ParticleComet";

type Skin = "eywa" | "brave" | "chrome" | "edge" | "firefox" | "tor";
function useSkin(): Skin {
  const [settings] = useSettings();
  const st = customOf(settings).style ?? "";
  if (st === "brave") return "brave";
  if (st === "chrome" || st === "vivaldi") return "chrome";
  if (st === "edge") return "edge";
  if (st === "firefox" || st === "librewolf") return "firefox";
  if (st === "tor") return "tor";
  return "eywa";
}

const isUrl = (t: string) => /^[a-z]+:\/\//i.test(t) || (/^[^\s]+\.[a-z]{2,}(\/|:|$)/i.test(t) && !t.includes(" "));
/** where the search goes: a tor tab always duckduckgo (works over tor, no account), a private tab your engine */
const goTo = (t: string, tor?: boolean) => invoke("go", { input: tor && !isUrl(t) ? `https://duckduckgo.com/?q=${encodeURIComponent(t)}` : t }).catch(() => {});

/** a search input, styled by the page around it */
function Search({ placeholder, ready = true, tor, className, inputClass, icon, button }: { placeholder: string; ready?: boolean; tor?: boolean; className: string; inputClass: string; icon?: React.ReactNode; button?: React.ReactNode }) {
  const [q, setQ] = useState("");
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (ready) input.current?.focus();
  }, [ready]);
  return (
    <form
      className="w-full"
      onSubmit={(e) => {
        e.preventDefault();
        if (q.trim() && ready) goTo(q.trim(), tor);
      }}
    >
      <label className={`flex items-center ${className} ${ready ? "" : "opacity-55"}`}>
        {icon ?? <L.Search size={18} className="shrink-0 opacity-60" />}
        <input ref={input} disabled={!ready} value={q} onChange={(e) => setQ(e.target.value)} spellCheck={false} autoComplete="off" placeholder={placeholder} className={`h-full min-w-0 flex-1 bg-transparent outline-none ${inputClass}`} />
        {button}
      </label>
    </form>
  );
}

// ─────────────────────────────── eywa / comet ───────────────────────────────

const STARS: [number, number, number][] = Array.from({ length: 60 }, (_, i) => {
  const r = (n: number) => ((Math.sin(i * 12.9898 + n * 78.233) * 43758.5453) % 1 + 1) % 1;
  return [r(1) * 100, r(2) * 100, 0.25 + r(3) * 0.55];
});

/** one of the grainy planets from the new tab, gradients only */
function Planet({ c, className }: { c: [string, string, string, string]; className: string }) {
  return (
    <span className={`absolute ${className}`}>
      {/* the glow: a gradient, not a box-shadow (big shadows get drawn in tiles and showed squares) */}
      <span className="absolute -inset-[22%] rounded-full" style={{ background: `radial-gradient(closest-side, ${c[3]} 62%, transparent 100%)`, opacity: 0.45 }} />
      <span className="absolute inset-0 overflow-hidden rounded-full" style={{ background: `radial-gradient(70% 60% at 30% 28%, ${c[2]} 0%, transparent 60%), radial-gradient(90% 80% at 40% 45%, ${c[1]} 0%, transparent 70%), ${c[0]}` }}>
        <span className="absolute inset-0 opacity-50 mix-blend-overlay [background-image:url('/grain.svg')] [background-size:140px]" />
        <span className="absolute inset-0 rounded-full bg-[radial-gradient(circle_at_30%_26%,rgba(255,255,255,0.14),transparent_42%,rgba(0,0,0,0.65)_88%)]" />
        <span className="absolute inset-0 rounded-full" style={{ boxShadow: `inset 6px 8px 18px -6px ${c[3]}` }} />
      </span>
    </span>
  );
}

function Space({ tor }: { tor?: boolean }) {
  // the same two planets as the comet new tab (blue and warm purple); a tor tab gets violet ones
  const a: [string, string, string, string] = tor ? ["#1d0b30", "#7a35b8", "#b77cf0", "rgba(200,140,255,0.55)"] : ["#0a1f36", "#2d86c4", "#5fb3e0", "rgba(110,180,255,0.5)"];
  const b: [string, string, string, string] = tor ? ["#13103a", "#3b3fb8", "#8a7cff", "rgba(140,140,255,0.4)"] : ["#24123d", "#8a3fa8", "#d9805c", "rgba(230,140,200,0.4)"];
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden" style={{ background: "#1b1c1f" }}>
      <span className="absolute inset-0" style={{ background: tor ? "radial-gradient(60% 50% at 30% 55%, rgba(140,70,220,0.16), transparent 70%)" : "radial-gradient(55% 50% at 28% 60%, rgba(139,92,246,0.14), transparent 70%)" }} />
      {STARS.map(([x, y, o], i) => (
        <span key={i} className="absolute h-[1.5px] w-[1.5px] rounded-full bg-white" style={{ left: `${x}%`, top: `${y}%`, opacity: o }} />
      ))}
      <Planet c={a} className="-left-[180px] top-[16%] h-[420px] w-[420px]" />
      <Planet c={b} className="-right-[200px] -bottom-[120px] h-[480px] w-[480px]" />
      <svg className="absolute inset-0 h-full w-full" viewBox="0 0 1600 900" preserveAspectRatio="none" fill="none">
        <path d="M-40 820 C 300 430, 900 330, 1640 260" stroke="rgba(165,200,255,0.22)" strokeWidth="1.2" />
        <ellipse cx="800" cy="840" rx="420" ry="300" stroke="rgba(255,170,130,0.14)" strokeWidth="1.2" />
      </svg>
    </div>
  );
}

/** a comet panel like the passkeys one: a small caps title with the mark, rows inside a rounded inset */
function CometBox({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="ps-box rounded-[20px] p-3">
      <p className="flex items-center gap-2 px-2 pb-2.5 pt-1 text-[12px] font-semibold uppercase tracking-[0.08em] text-white/55">
        <CometMark size={13} /> {title}
      </p>
      <div className="ps-row-wrap overflow-hidden rounded-[14px]">{children}</div>
    </div>
  );
}

function EywaPrivate() {
  return (
    <div className="ps-page relative flex h-screen items-center justify-center overflow-hidden px-10 text-white">
      <Space />
      <div className="relative z-10 flex w-full max-w-[1100px] items-center justify-center gap-16">
        <div className="hidden shrink-0 md:block">
          <ParticleComet size={380} />
        </div>
        <div className="ps-in max-w-[560px] flex-1">
          <p className="flex items-center gap-2 text-[13px] font-medium text-white/55">
            <Detective size={15} weight="fill" /> Private tab
          </p>
          <h1 className="mt-3 text-[32px] font-semibold tracking-[-0.02em]">You're private now</h1>
          <p className="mt-4 text-[14.5px] leading-relaxed text-white/75">Eywa keeps no history, cookies or site data from this tab on this PC.</p>
          <p className="mt-3 text-[14.5px] leading-relaxed text-white/75">Private doesn't make you invisible to the sites you visit, your network or trackers that don't need cookies. Your Shields still block ads and trackers here.</p>
          <p className="mt-5 text-[14px] text-white/75">Eywa doesn't keep:</p>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-[14px] text-white/75">
            <li>Your browsing history</li>
            <li>Cookies and site data</li>
            <li>What you type into forms</li>
          </ul>
          <div className="mt-6">
            <Search placeholder="Search privately or type a web address" className="ps-input h-12 gap-3 rounded-full px-5" inputClass="text-[15px] text-white placeholder:text-white/55" />
          </div>
          <div className="mt-5">
            <CometBox title="Tor">
              <button className="ps-row group flex w-full items-center gap-3.5 px-4 py-3.5 text-left" onClick={() => invoke("tab_new_tor").catch(() => {})}>
                <TorMark size={26} />
                <span className="min-w-0 flex-1">
                  <span className="block text-[15px] font-semibold">Hide your IP address too</span>
                  <span className="mt-0.5 block text-[12.5px] text-white/50">Private tab · Tor network</span>
                </span>
                <L.ChevronRight size={17} className="text-white/35 transition group-hover:translate-x-0.5 group-hover:text-white/70" />
              </button>
            </CometBox>
          </div>
        </div>
      </div>
    </div>
  );
}

// ─────────────────────────────── like the real browsers ───────────────────────────────

/** brave's private window: dark violet, the private icon, brave's "private window with tor" card */
function BravePrivate() {
  return (
    <div className="relative flex h-screen justify-center overflow-y-auto px-6 pt-[12vh] text-[#f0f0ff]" style={{ background: "linear-gradient(180deg, #2b1b5c 0%, #1b1634 34%, #131219 100%)", fontFamily: "Poppins, Inter, system-ui, sans-serif" }}>
      <div className="ps-in w-full max-w-[640px]">
        <div className="flex flex-col items-center text-center">
          <span className="grid h-[88px] w-[88px] place-items-center rounded-full" style={{ background: "linear-gradient(135deg, #5f5cf1, #a34ddb)" }}>
            <Detective size={46} weight="fill" color="#fff" />
          </span>
          <h1 className="mt-6 text-[28px] font-semibold">Private window</h1>
          <p className="mt-3 max-w-[520px] text-[14px] leading-relaxed text-[#c2c4e0]">Eywa keeps no history, cookies or site data from this tab on this PC.</p>
        </div>
        <div className="mt-8">
          <Search placeholder="Search privately or type a web address" className="h-12 gap-3 rounded-[10px] border border-white/10 bg-[#0c0b16] px-4" inputClass="text-[15px] text-white placeholder:text-white/45" />
        </div>
        <div className="mt-5 rounded-[12px] bg-[#221f3c] p-5 ring-1 ring-white/[0.06]">
          <div className="flex items-start gap-4">
            <TorMark size={36} />
            <div className="min-w-0 flex-1">
              <p className="text-[15px] font-semibold">Private window with Tor</p>
              <p className="mt-1 text-[13px] leading-relaxed text-[#b5b7d6]">A private tab with Tor sends pages through the Tor network, so sites don't see where you are.</p>
            </div>
            <button className="h-9 shrink-0 rounded-full px-4 text-[13px] font-semibold text-white" style={{ background: "#5f5cf1" }} onClick={() => invoke("tab_new_tor").catch(() => {})}>
              Open
            </button>
          </div>
        </div>
        <p className="mt-5 text-center text-[12.5px] leading-relaxed text-[#9a9cbd]">Private doesn't make you invisible to the sites you visit, your network or trackers that don't need cookies. Your Shields still block ads and trackers here.</p>
      </div>
    </div>
  );
}

/** chrome's incognito page (and edge's inprivate one, in its own colors) */
function ChromePrivate({ edge }: { edge?: boolean }) {
  const c = edge ? { bg: "#1f1f1f", card: "#2b2b2b", text: "#d6d6d6", dim: "#a6a6a6", head: "#ffffff", link: "#6cb8f6" } : { bg: "#202124", card: "#303134", text: "#bdc1c6", dim: "#9aa0a6", head: "#e8eaed", link: "#8ab4f8" };
  return (
    <div className="relative flex h-screen justify-center overflow-y-auto px-6 pt-[10vh]" style={{ background: c.bg, color: c.text, fontFamily: edge ? "'Segoe UI Variable Text', 'Segoe UI', system-ui, sans-serif" : "Roboto, 'Segoe UI', system-ui, sans-serif" }}>
      <div className="ps-in w-full max-w-[600px]">
        {edge ? (
          <div className="flex items-center gap-3">
            <span className="grid h-12 w-12 place-items-center rounded-[10px]" style={{ background: "#3a3a3a" }}>
              <L.EyeOff size={26} color="#fff" />
            </span>
            <h1 className="text-[26px] font-semibold" style={{ color: c.head }}>
              InPrivate browsing
            </h1>
          </div>
        ) : (
          <>
            <Detective size={104} weight="fill" color="#9aa0a6" />
            <h1 className="mt-5 text-[26px]" style={{ color: c.head }}>
              You've gone Incognito
            </h1>
          </>
        )}
        <p className="mt-4 text-[14px] leading-[1.6]">Eywa keeps no history, cookies or site data from this tab on this PC. Private doesn't make you invisible to the sites you visit, your network or trackers that don't need cookies.</p>
        <div className="mt-6">
          <Search placeholder="Search privately or type a web address" className={`h-12 gap-3 px-4 ${edge ? "rounded-[8px] bg-[#2b2b2b]" : "rounded-full bg-[#303134]"}`} inputClass={`text-[15px] ${edge ? "text-white placeholder:text-[#a6a6a6]" : "text-[#e8eaed] placeholder:text-[#9aa0a6]"}`} icon={<L.Search size={18} style={{ color: c.dim }} />} />
        </div>
        <div className="mt-6 grid gap-6 sm:grid-cols-2">
          <div>
            <p className="text-[14px] font-medium" style={{ color: c.head }}>
              Eywa doesn't keep:
            </p>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-[13.5px]">
              <li>Your browsing history</li>
              <li>Cookies and site data</li>
              <li>What you type into forms</li>
            </ul>
          </div>
          <div>
            <p className="text-[14px] font-medium" style={{ color: c.head }}>
              Still visible to
            </p>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-[13.5px]">
              <li>The sites you visit</li>
              <li>Your network</li>
              <li>Trackers that don't need cookies</li>
            </ul>
          </div>
        </div>
        <button className="mt-7 flex w-full items-center gap-4 rounded-[12px] p-4 text-left" style={{ background: c.card }} onClick={() => invoke("tab_new_tor").catch(() => {})}>
          <TorMark size={26} />
          <span className="min-w-0 flex-1">
            <span className="block text-[14px] font-medium" style={{ color: c.head }}>
              Hide your IP address too
            </span>
            <span className="mt-0.5 block text-[13px]" style={{ color: c.dim }}>
              A private tab with Tor sends pages through the Tor network, so sites don't see where you are.
            </span>
          </span>
          <L.ExternalLink size={16} style={{ color: c.link }} />
        </button>
      </div>
    </div>
  );
}

/** firefox's private window: deep purple, a big search, the "you're in a private window" card */
function FirefoxPrivate() {
  return (
    <div className="relative flex h-screen flex-col items-center overflow-y-auto px-6 pt-[16vh] text-[#fbfbfe]" style={{ background: "#25003e", fontFamily: "'Segoe UI', system-ui, sans-serif" }}>
      <div className="ps-in w-full max-w-[720px]">
        <div className="flex items-center justify-center gap-3">
          <img src="/browsers/firefox.png" alt="" width={56} height={56} draggable={false} />
          <span className="flex items-center gap-2 text-[30px] font-semibold">
            Private <Detective size={30} weight="fill" color="#c689ff" />
          </span>
        </div>
        <div className="mt-10">
          <Search placeholder="Search privately or type a web address" className="h-[52px] gap-3 rounded-[6px] bg-[#fbfbfe] px-4 shadow-[0_2px_8px_rgba(0,0,0,0.3)]" inputClass="text-[16px] text-[#15141a] placeholder:text-[#5b5b66]" icon={<L.Search size={18} className="text-[#5b5b66]" />} />
        </div>
        <div className="mt-8 flex gap-4 rounded-[8px] bg-[#42214b]/70 p-5">
          <Detective size={34} weight="fill" color="#c689ff" className="shrink-0" />
          <div>
            <p className="text-[15px] font-semibold">You're private now</p>
            <p className="mt-1.5 text-[13.5px] leading-relaxed text-[#e0d6ee]">Eywa keeps no history, cookies or site data from this tab on this PC. Private doesn't make you invisible to the sites you visit, your network or trackers that don't need cookies.</p>
            <button className="mt-3 text-[13.5px] font-semibold text-[#c689ff] underline-offset-2 hover:underline" onClick={() => invoke("tab_new_tor").catch(() => {})}>
              New private tab with Tor
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

/** tor browser's start page: purple, the onion, "explore. privately.", duckduckgo search */
function TorBrowserPage({ status }: { status?: TorStatus }) {
  const ready = status ? status.ready : true;
  return (
    <div className="relative flex h-screen flex-col items-center overflow-y-auto px-6 pt-[14vh] text-white" style={{ background: "linear-gradient(180deg, #3f0b5c 0%, #20082f 55%, #120518 100%)", fontFamily: "'Segoe UI', system-ui, sans-serif" }}>
      <div className="ps-in flex w-full max-w-[640px] flex-col items-center text-center">
        <img src="/tor.png" alt="" width={96} height={96} draggable={false} />
        <h1 className="mt-6 text-[34px] font-semibold tracking-[-0.01em]">Explore. Privately.</h1>
        <p className="mt-2 text-[14.5px] text-white/70">{status ? "Sites and your internet provider don't see your IP address." : "Eywa keeps no history, cookies or site data from this tab on this PC."}</p>
        <div className="mt-8 w-full">
          <Search
            tor={!!status}
            ready={ready}
            placeholder={ready ? "Search with DuckDuckGo" : "Waiting for Tor…"}
            className="h-[50px] gap-3 rounded-[6px] bg-white pl-4 pr-1.5"
            inputClass="text-[15.5px] text-[#15141a] placeholder:text-[#6d6d75]"
            icon={<img src="/browsers/duckduckgo.png" alt="" width={20} height={20} />}
            button={
              <button type="submit" className="grid h-[38px] w-[38px] place-items-center rounded-[4px] text-white" style={{ background: "#7542e5" }} title="Search">
                <L.ArrowRight size={18} />
              </button>
            }
          />
        </div>
        {status && <TorProgress status={status} light />}
        {!status && (
          <button className="mt-6 rounded-[4px] px-4 py-2 text-[13.5px] font-semibold" style={{ background: "rgba(255,255,255,0.1)" }} onClick={() => invoke("tab_new_tor").catch(() => {})}>
            New private tab with Tor
          </button>
        )}
      </div>
    </div>
  );
}

/** a private tab's start page, in your browser style */
/** the private tab the way chromium (and comet) show it: a picture on the left, what private means on the right, and
 * a card that third-party cookies are blocked. the picture is eywa's own: the comet as a cloud of dots */
function CometPrivate() {
  return (
    <div className="cr-incog">
      <div className="cr-incog-art" aria-hidden>
        <ParticleComet size={420} color="245,245,245" />
      </div>
      <div className="cr-incog-text">
        <h1>You've gone private</h1>
        <p>Eywa won't save your browsing history, cookies or site data from this session on this device.</p>
        <p>Going private doesn't make you invisible to the websites you visit, your network or trackers that don't rely on cookies. Your shields and privacy settings still apply.</p>
        <ul>
          <li>4how in the sidebar is off. It can't see the pages you open here.</li>
          <li>Personal suggestions are off. Eywa doesn't look at your history and does nothing in the background for you.</li>
        </ul>
        <p>Eywa won't save:</p>
        <ul>
          <li>Your browsing history</li>
          <li>Cookies and site data</li>
          <li>Information entered in forms</li>
        </ul>
        <div className="cr-incog-card">
          <p className="flex items-center gap-3 font-medium">
            <L.EyeOff size={18} /> Third-party cookies are blocked
          </p>
          <p>
            In private tabs, sites can't use third-party cookies. If a site that relies on them doesn't work, you can change this in{" "}
            <button className="underline underline-offset-2" style={{ color: "#8ab4f8" }} onClick={() => invoke("tab_new", { url: "eywa://settings/privacy" })}>
              privacy settings
            </button>
            .
          </p>
        </div>
      </div>
    </div>
  );
}

export function PrivateTab() {
  const skin = useSkin();
  if (crLook()) return <CometPrivate />;
  if (skin === "brave") return <BravePrivate />;
  if (skin === "chrome") return <ChromePrivate />;
  if (skin === "edge") return <ChromePrivate edge />;
  if (skin === "firefox") return <FirefoxPrivate />;
  if (skin === "tor") return <TorBrowserPage />;
  return <EywaPrivate />;
}

// ─────────────────────────────── tor ───────────────────────────────

type TorStatus = { running: boolean; progress: number; ready: boolean; error: string | null; step?: string };
const SEEN = "eywa.tor-info-seen";

/** how far tor is: one line with a bar */
function TorProgress({ status, light }: { status: TorStatus; light?: boolean }) {
  const p = status.progress ?? 0;
  if (status.ready) return null;
  return (
    <div className="mt-4 w-full text-left">
      <div className={`flex items-center justify-between text-[12.5px] ${light ? "text-white/70" : "text-white/55"}`}>
        <span className={status.error ? "text-red-300" : ""}>{status.error ? "Tor couldn't connect" : `Tor is connecting… ${p}%`}</span>
        <span className="max-w-[55%] truncate opacity-70">{status.error ?? status.step ?? "Starting"}</span>
      </div>
      <div className="mt-2 h-1 overflow-hidden rounded-full bg-white/10">
        <div className="h-full rounded-full transition-[width] duration-700" style={{ width: `${Math.max(4, p)}%`, background: "linear-gradient(90deg, #9b6bff, #e3b8ff)" }} />
      </div>
    </div>
  );
}

function EywaTor({ st }: { st: TorStatus }) {
  const ready = st.ready;
  const [info, setInfo] = useState(() => {
    try {
      return !localStorage.getItem(SEEN);
    } catch {
      return true;
    }
  });
  return (
    <div className="ps-page relative flex h-screen items-center justify-center overflow-hidden px-10 text-white">
      <Space tor />
      <div className="relative z-10 flex w-full max-w-[1100px] items-center justify-center gap-16">
        <div className="hidden shrink-0 md:block">
          <ParticleComet size={380} color="227,184,255" />
        </div>
        <div className="ps-in max-w-[560px] flex-1">
          <p className="flex items-center gap-2 text-[13px] font-medium text-white/55">
            <TorMark size={15} /> Private tab with Tor
          </p>
          <h1 className="mt-3 text-[32px] font-semibold tracking-[-0.02em]">
            Private with <span className="text-[#e3b8ff]">Tor</span>
          </h1>
          <p className="mt-4 text-[14.5px] leading-relaxed text-white/75">Sites and your internet provider don't see your IP address.</p>
          <div className="mt-6">
            <Search tor ready={ready} placeholder={ready ? "Search privately or type an address" : "Waiting for Tor…"} className="ps-input h-12 gap-3 rounded-full px-5" inputClass="text-[15px] text-white placeholder:text-white/55" />
          </div>
          <div className="mt-5">
            <CometBox title="Tor network">
              <div className="ps-row flex items-center gap-3.5 px-4 py-3.5">
                <TorMark size={26} />
                <span className="min-w-0 flex-1">
                  <span className="block text-[15px] font-semibold">{st.error ? "Tor couldn't connect" : ready ? "Connected to Tor" : `Tor is connecting… ${st.progress ?? 0}%`}</span>
                  <span className="mt-0.5 block truncate text-[12.5px] text-white/50">{st.error ?? (ready ? "Private tab · Tor network" : st.step ?? "Starting")}</span>
                </span>
                {ready ? <L.Check size={17} strokeWidth={2.6} className="text-[#e3b8ff]" /> : st.error ? <L.CircleAlert size={17} className="text-red-300" /> : <L.LoaderCircle size={17} className="animate-spin text-[#e3b8ff]" />}
              </div>
              {!ready && !st.error && (
                <div className="h-[3px] bg-white/[0.06]">
                  <div className="h-full transition-[width] duration-700" style={{ width: `${Math.max(4, st.progress ?? 0)}%`, background: "linear-gradient(90deg, #9b6bff, #e3b8ff)" }} />
                </div>
              )}
            </CometBox>
          </div>
          {info && (
            <div className="mt-3 flex items-start gap-3 rounded-[16px] px-4 py-3 text-[12.5px] leading-relaxed text-white/55 ring-1 ring-white/[0.07]">
              <span className="min-w-0 flex-1">Eywa keeps nothing from this tab, and Tor hides your real IP address from the sites you visit. Extensions are off here. Pages load slower, and sites can still tell Eywa apart more easily than the Tor Browser: if your safety depends on staying anonymous, use the Tor Browser.</span>
              <button
                className="grid h-6 w-6 shrink-0 place-items-center rounded-full text-white/45 hover:bg-white/10 hover:text-white"
                title="Close"
                onClick={() => {
                  setInfo(false);
                  try {
                    localStorage.setItem(SEEN, "1");
                  } catch {
                    /* fine */
                  }
                }}
              >
                <L.X size={13} />
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/** eywa://tor: the start page of a private tab with tor */
export function TorPage() {
  const skin = useSkin();
  const [st, setSt] = useState<TorStatus>({ running: false, progress: 0, ready: false, error: null });
  useEffect(() => {
    invoke<TorStatus>("tor_status").then(setSt).catch(() => {});
    return on<TorStatus>("tor", setSt);
  }, []);
  useEffect(() => {
    if (!st.ready) return;
    // opened for a link ("open link in private tab with tor"): go there now that tor is up
    invoke<string | null>("tor_take_next").then((u) => u && invoke("go", { input: u })).catch(() => {});
  }, [st.ready]);
  if (crLook()) return <CrTor st={st} />;
  if (skin === "eywa") return <EywaTor st={st} />;
  // every other browser style: tor browser's own page (no other browser has a tor page to copy)
  return <TorBrowserPage status={st} />;
}

/** eywa chromium's tor window: chromium's incognito page 1:1 (like the private window's, comet grey), tor's state
 * as one more of its cards, with "new identity" once it's connected */
function CrTor({ st }: { st: TorStatus }) {
  const ready = st.ready;
  const p = st.progress ?? 0;
  return (
    <div className="cr-incog">
      <div className="cr-incog-art" aria-hidden>
        <ParticleComet size={420} color="245,245,245" />
      </div>
      <div className="cr-incog-text">
        <h1>You've gone private with Tor</h1>
        <p>Every page in this window goes through the Tor network. Websites and your internet provider don't see your IP address, and Eywa won't save your browsing history, cookies or site data from this window on this device.</p>
        <p>Tor hides where you are, not who you are: sites you sign in to still know it's you. Pages load slower than usual.</p>
        <ul>
          <li>Extensions are off. They can't see the pages you open here.</li>
          <li>4how in the sidebar is off, and Eywa does nothing in the background for you.</li>
        </ul>
        <p>Eywa won't save:</p>
        <ul>
          <li>Your browsing history</li>
          <li>Cookies and site data</li>
          <li>Information entered in forms</li>
        </ul>
        <div className="cr-incog-card">
          <p className="flex items-center gap-3 font-medium">
            <TorMark size={18} /> {st.error ? "Couldn't connect to Tor" : ready ? "Connected to the Tor network" : `Connecting to Tor… ${p}%`}
          </p>
          <p>{st.error ?? (ready ? "Type an address or a search into the address bar. For new circuits and a fresh start, get a new identity." : (st.step ?? "Starting"))}</p>
          {!ready && !st.error && (
            <div className="cr-tor-bar">
              <div style={{ width: `${Math.max(4, p)}%` }} />
            </div>
          )}
          {ready && (
            <button className="cr-tor-btn mt-3" onClick={() => invoke("tor_new_identity").catch(() => {})}>
              New Tor identity
            </button>
          )}
        </div>
        <div className="cr-incog-card">
          <p className="flex items-center gap-3 font-medium">
            <L.EyeOff size={18} /> Third-party cookies are blocked
          </p>
          <p>If your safety depends on staying anonymous, use the Tor Browser: sites can still tell Eywa apart from other browsers more easily.</p>
        </div>
      </div>
    </div>
  );
}
