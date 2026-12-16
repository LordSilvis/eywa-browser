// settings → you and eywa: your eywa account, your profile (name, picture, colour) and sync.
// signed in (eywa.lol account or one only for the browser), everything syncs with the account.
// without an account, sync still works with 16 code words: whoever has the words is on the same sync chain
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import * as L from "lucide-react";
import { invoke, on, type Settings } from "@/lib/api";
import { customOf } from "@/lib/custom";
import { ColorPicker } from "@/lib/ColorPicker";
import { CometMark } from "@/lib/ui";
import { AVATARS, AvatarArt } from "@/lib/avatars";
import { DiscordMark, GoogleMark } from "@/lib/brands";

type Profile = NonNullable<Settings["profile"]>;
type SyncInfo = { on: boolean; account?: boolean; last: number; error: string | null; busy: boolean };
export type EywaAccount = { kind: "eywa" | "browser"; name: string; email: string; username: string | null; avatar: string | null; twoFactor?: boolean; password?: boolean; google?: boolean; discord?: boolean };

const DOTS = ["#c9cfd4", "#22b8cf", "#e8846a", "#ffb3c8", "#ff5a5f", "#ffa94d", "#f0b93a", "#e3d35c", "#b5bd68", "#5ab4e8", "#c492e0"];

export function Avatar({ p, size = 44 }: { p: Profile; size?: number }) {
  if (p.picture?.startsWith("preset:")) return <AvatarArt id={p.picture.slice(7)} size={size} />;
  if (p.picture) return <img src={p.picture} alt="" className="shrink-0 rounded-full object-cover" style={{ width: size, height: size }} />;
  if (!p.color && !p.name?.trim()) return <AvatarArt id="tide" size={size} />;
  const c = p.color ?? "#22b8cf";
  const letter = p.name?.trim()[0]?.toUpperCase();
  return (
    <span className="grid shrink-0 place-items-center overflow-hidden rounded-full font-semibold text-white" style={{ width: size, height: size, fontSize: size * 0.42, background: `radial-gradient(120% 120% at 25% 20%, color-mix(in srgb, ${c} 85%, white), ${c} 45%, color-mix(in srgb, ${c} 55%, black))`, boxShadow: `inset 0 -${size / 10}px ${size / 4}px rgb(0 0 0 / 0.25)` }}>
      {letter ?? <CometMark size={size * 0.55} />}
    </span>
  );
}

function ago(ms: number) {
  if (!ms) return "never";
  const s = Math.max(0, (Date.now() - ms) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return new Date(ms).toLocaleDateString();
}

/** the card at the top of "you and eywa" */
export function AccountCard({ s, set, importRow }: { s: Settings; set: (p: Partial<Settings>) => void; importRow: React.ReactNode }) {
  const p: Profile = s.profile ?? {};
  const [editing, setEditing] = useState(false);
  const [sync, setSync] = useState<SyncInfo | null>(null);
  const [setup, setSetup] = useState(false);
  const [showCode, setShowCode] = useState<string | null>(null);
  const [offMenu, setOffMenu] = useState(false);
  const [acct, setAcct] = useState<EywaAccount | null | undefined>(undefined);
  const [signIn, setSignIn] = useState<null | "login" | "signup">(null);
  const [note, setNote] = useState<string | null>(null);
  const [linking, setLinking] = useState(false);
  const [ways, setWays] = useState(false);
  useEffect(() => {
    invoke<SyncInfo>("sync_status").then(setSync).catch(() => {});
    invoke<EywaAccount | null>("account_get").then((a) => {
      setAcct(a);
      if (a) invoke<EywaAccount | null>("account_refresh").then(setAcct).catch(() => {});
    }).catch(() => setAcct(null));
    const a = on<SyncInfo>("sync", (v) => setSync((cur) => ({ ...(cur ?? { on: false, last: 0, error: null, busy: false }), ...v })));
    const b = on<{ account: EywaAccount | null; note?: string }>("account", (v) => {
      setAcct(v.account);
      if (v.note) setNote(v.note);
    });
    return () => {
      a();
      b();
    };
  }, []);
  return (
    <div className="flex flex-col gap-4">
      {/* signed in: the big card with the account and sync. signed out: comet's one quiet row in the card below */}
      {acct !== null && <AccountHero acct={acct} sync={sync} note={note} onSignIn={setSignIn} />}

      <div className="card divide-y divide-fg/10">
        <button className="flex w-full items-center gap-4 px-4 py-3.5 text-left transition-colors hover:bg-fg/[0.03]" onClick={() => setEditing(true)}>
          <Avatar p={p} />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[14.5px] font-medium">{p.name?.trim() || "Your profile"}</span>
            <span className="block text-[12px] text-fg/50">Name, picture and colour in this browser</span>
          </span>
          <L.ChevronRight size={17} className="text-fg/40" />
        </button>

        {acct === null && (
          <div className="flex flex-wrap items-center gap-x-6 gap-y-3 px-4 py-3.5">
            <div className="min-w-0 flex-1 basis-[300px]">
              <p className="text-[13.5px] font-medium">Get the most out of Eywa</p>
              <p className="mt-0.5 text-[12.5px] leading-snug text-fg/55">Sign in to eywa.lol to sync your bookmarks, themes and settings between your devices.</p>
              {note && <p className="mt-2 rounded-lg bg-amber-400/10 px-2.5 py-1.5 text-[12px] text-amber-200 ring-1 ring-amber-300/20">{note}</p>}
            </div>
            <div className="relative flex items-center gap-1.5">
              <button className="acct-teal" onClick={() => setLinking(true)}>
                <CometMark size={14} /> Sign in to eywa.lol
              </button>
              <button className="ib" title="Other ways to sign in" onClick={() => setWays(!ways)}>
                <L.ChevronDown size={16} />
              </button>
              {ways && (
                <div className="pop pop-in absolute right-0 top-11 z-30 w-[240px] p-1.5" onMouseLeave={() => setWays(false)}>
                  <button className="row w-full text-left text-[13px]" onClick={() => (setWays(false), setSignIn("login"))}>
                    <L.LogIn size={15} /> Sign in with an Eywa account
                  </button>
                  <button className="row w-full text-left text-[13px]" onClick={() => (setWays(false), setSignIn("signup"))}>
                    <L.UserPlus size={15} /> Create an Eywa account
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        {sync?.on && !sync.account ? (
          <div className="flex items-center gap-4 px-4 py-3.5">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full" style={{ background: "color-mix(in srgb, var(--accent) 16%, transparent)", color: "var(--accent)" }}>
              {sync.busy ? <L.RefreshCw size={17} className="animate-spin" /> : sync.error ? <L.CloudAlert size={17} /> : <L.KeyRound size={17} />}
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-[13.5px]">Sync with code words is on</p>
              <p className={`mt-0.5 truncate text-[12px] ${sync.error ? "text-red-300" : "text-fg/50"}`}>{sync.error ?? `Bookmarks and settings · last synced ${ago(sync.last)}`}</p>
            </div>
            <button className="btn" onClick={() => invoke("sync_now")}>
              Sync now
            </button>
            <button className="btn" onClick={() => invoke<string | null>("sync_code").then((c) => setShowCode(c))}>
              Show code
            </button>
            <div className="relative">
              <button className="ib" title="Turn off sync" onClick={() => setOffMenu(!offMenu)}>
                <L.Ellipsis size={17} />
              </button>
              {offMenu && (
                <div className="pop pop-in absolute right-0 top-10 z-30 w-[260px] p-1.5">
                  <button className="row w-full text-left text-[13px]" onClick={() => (setOffMenu(false), invoke("sync_stop", { wipe: false }))}>
                    <L.CloudOff size={15} /> Turn off on this PC
                  </button>
                  <button className="row w-full text-left text-[13px] text-red-300" onClick={() => (setOffMenu(false), invoke("sync_stop", { wipe: true }))}>
                    <L.Trash2 size={15} /> Turn off and delete synced data
                  </button>
                </div>
              )}
            </div>
          </div>
        ) : (
          !acct &&
          !sync?.on && (
            <button className="flex w-full items-center gap-4 px-4 py-3.5 text-left transition-colors hover:bg-fg/[0.03]" onClick={() => setSetup(true)}>
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-fg/[0.06] text-fg/70">
                <L.KeyRound size={17} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[13.5px]">Sync without an account</span>
                <span className="block text-[12px] text-fg/50">With a code of 16 words, encrypted on your PC first</span>
              </span>
              <L.ChevronRight size={17} className="text-fg/40" />
            </button>
          )
        )}

        {importRow}
      </div>

      {linking && <LinkDialog via="eywa" onClose={() => setLinking(false)} />}
      {editing && <ProfileDialog s={s} set={set} onClose={() => setEditing(false)} />}
      {setup && <SyncSetup onClose={() => setSetup(false)} onOn={(v) => (setSync(v), setSetup(false))} />}
      {showCode && <CodeDialog code={showCode} onClose={() => setShowCode(null)} />}
      {signIn && <SignInDialog first={signIn} onClose={() => setSignIn(null)} onDone={(a) => (setAcct(a), setSignIn(null), setNote(null))} />}
    </div>
  );
}

/** the big comet card: who's signed in and how sync is doing, or the ways to sign in */
function AccountHero({ acct, sync, note, onSignIn }: { acct: EywaAccount | null | undefined; sync: SyncInfo | null; note: string | null; onSignIn: (m: "login" | "signup") => void }) {
  const [linking, setLinking] = useState<null | "eywa" | "google" | "discord">(null);
  const [out, setOut] = useState(false);
  const [tfa, setTfa] = useState(false);
  if (acct === undefined) return <div className="acct-hero h-[188px]" />;
  if (acct) {
    const letter = (acct.name || acct.email).trim()[0]?.toUpperCase() ?? "E";
    return (
      <div className="acct-hero relative overflow-hidden px-6 py-5">
        <HeroSky />
        <div className="relative flex items-center gap-4">
          <span className="acct-ring grid h-[62px] w-[62px] shrink-0 place-items-center rounded-full">
            {acct.avatar ? <img src={acct.avatar} alt="" className="h-[56px] w-[56px] rounded-full object-cover" /> : <span className="grid h-[56px] w-[56px] place-items-center rounded-full bg-[#0d1517] text-[22px] font-semibold text-white">{letter}</span>}
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[18px] font-semibold text-white">{acct.name || acct.email}</p>
            <p className="mt-0.5 truncate text-[12.5px] text-white/55">{acct.username ? `@${acct.username} · ` : ""}{acct.email}</p>
            <span className="acct-chip mt-2 inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium">
              <CometMark size={11} /> {acct.kind === "eywa" ? "eywa.lol account" : "Eywa account"}
            </span>
          </div>
          <button className="pill-outline" onClick={() => setOut(true)}>
            Sign out
          </button>
        </div>
        <div className="relative mt-5 flex items-center gap-3 rounded-2xl bg-black/25 px-4 py-3 ring-1 ring-white/10">
          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full" style={{ background: "color-mix(in srgb, var(--accent) 18%, transparent)", color: "var(--accent)" }}>
            {sync?.busy ? <L.RefreshCw size={15} className="animate-spin" /> : sync?.error ? <L.CloudAlert size={15} /> : <L.CloudCheck size={15} />}
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[13px] text-white">{sync?.on ? "Sync is on" : "Sync is starting"}</p>
            <p className={`truncate text-[11.5px] ${sync?.error ? "text-red-300" : "text-white/50"}`}>{sync?.error ?? `Bookmarks, themes and settings on every PC you sign in to · ${ago(sync?.last ?? 0)}`}</p>
          </div>
          <button className="btn" onClick={() => invoke("sync_now")}>
            Sync now
          </button>
        </div>
        <div className="relative mt-2.5 flex items-center gap-3 rounded-2xl bg-black/25 px-4 py-3 ring-1 ring-white/10">
          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full" style={{ background: acct.twoFactor ? "rgba(52,211,153,.16)" : "rgba(255,255,255,.07)", color: acct.twoFactor ? "#6ee7b7" : "rgba(255,255,255,.7)" }}>
            <L.ShieldCheck size={15} />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[13px] text-white">Two-step login {acct.kind === "browser" && <span className={acct.twoFactor ? "text-emerald-300" : "text-white/45"}>· {acct.twoFactor ? "on" : "off"}</span>}</p>
            <p className="truncate text-[11.5px] text-white/50">{acct.kind === "eywa" ? "Managed on eywa.lol, with your account's security settings" : "A code from an authenticator app when you sign in on a new PC"}</p>
          </div>
          {acct.kind === "eywa" ? (
            <button className="btn" onClick={() => invoke("go", { input: "https://eywa.lol/dashboard/settings" })}>
              Open eywa.lol
            </button>
          ) : (
            <button className="btn" onClick={() => setTfa(true)}>
              {acct.twoFactor ? "Turn off" : "Turn on"}
            </button>
          )}
        </div>
        {tfa && <TwoFactorDialog on={!!acct.twoFactor} onClose={() => setTfa(false)} />}
        {out && (
          <Modal title="Sign out of Eywa?" onClose={() => setOut(false)} w={420}>
            <div className="px-7 pb-6 pt-3">
              <p className="text-center text-[13px] leading-relaxed text-fg/60">This PC stops syncing. Your bookmarks and settings stay here, and stay in your account for your other PCs.</p>
              <div className="mt-5 flex justify-end gap-2">
                <button className="btn" onClick={() => setOut(false)}>
                  Cancel
                </button>
                <button className="btn primary" onClick={() => (setOut(false), invoke("account_logout"))}>
                  Sign out
                </button>
              </div>
            </div>
          </Modal>
        )}
      </div>
    );
  }
  return (
    <div className="acct-hero relative overflow-hidden px-6 py-6">
      <HeroSky />
      <div className="relative flex items-center gap-5">
        <img src="/appicons/comet.png" alt="" className="acct-comet h-[74px] w-[74px] shrink-0" />
        <div className="min-w-0 flex-1">
          <p className="font-serif text-[24px] leading-tight text-white">Sign in to Eywa</p>
          <p className="mt-1 text-[13px] leading-relaxed text-white/60">Your bookmarks, themes and settings on every PC. Use your eywa.lol account, or make one just for the browser.</p>
        </div>
      </div>
      {note && <p className="relative mt-4 rounded-xl bg-amber-400/10 px-3 py-2 text-[12.5px] text-amber-200 ring-1 ring-amber-300/20">{note}</p>}
      <div className="relative mt-5 flex flex-wrap items-center gap-2.5">
        <button className="acct-primary" onClick={() => setLinking("eywa")}>
          <CometMark size={15} /> Continue with eywa.lol
        </button>
        <button className="pill-outline" onClick={() => onSignIn("login")}>
          Sign in
        </button>
        <button className="pill-outline" onClick={() => onSignIn("signup")}>
          Create an Eywa account
        </button>
      </div>
      {linking && <LinkDialog via={linking} onClose={() => setLinking(null)} />}
    </div>
  );
}

/** a few stars and a slow comet behind the account card */
function HeroSky() {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0">
      {[
        [8, 22, 0],
        [18, 70, 1.2],
        [34, 12, 2.1],
        [57, 80, 0.6],
        [71, 28, 1.7],
        [86, 64, 2.6],
        [93, 18, 0.9],
        [46, 46, 3.1],
      ].map(([x, y, d], i) => (
        <span key={i} className="ai-star" style={{ left: `${x}%`, top: `${y}%`, animationDelay: `${d}s` }} />
      ))}
      <span className="acct-streak" />
    </div>
  );
}

/** eywa's comet dialog: dark sky, a comet on top, serif title */
function CometDialog({ title, sub, children, onClose, w = 460 }: { title: string; sub?: string; children: React.ReactNode; onClose: () => void; w?: number }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onClose]);
  return createPortal(
    <div className="cdlg-back fixed inset-0 z-50 grid place-items-center p-6" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="cdlg relative max-h-[92vh] overflow-y-auto" style={{ width: w }}>
        <HeroSky />
        <button className="cdlg-x" title="Close" onClick={onClose}>
          <L.X size={15} />
        </button>
        <div className="relative flex flex-col items-center px-8 pt-7 text-center">
          <span className="cdlg-comet">
            <img src="/appicons/comet.png" alt="" />
          </span>
          <p className="mt-3 font-serif text-[26px] leading-tight text-white">{title}</p>
          {sub && <p className="mt-1.5 text-[13px] leading-relaxed text-white/55">{sub}</p>}
        </div>
        <div className="relative px-8 pb-7 pt-5">{children}</div>
      </div>
    </div>,
    document.body,
  );
}

const VIA: Record<"eywa" | "google" | "discord", string> = { eywa: "eywa.lol", google: "Google", discord: "Discord" };

/** "continue with eywa.lol / google / discord": it opens in a tab, this waits for the ok */
function LinkDialog({ via = "eywa", onClose }: { via?: "eywa" | "google" | "discord"; onClose: () => void }) {
  const [code, setCode] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    invoke<string>("account_link", { provider: via === "eywa" ? null : via }).then(setCode).catch((e) => setErr(String(e)));
    const a = on<{ done?: boolean; error?: string }>("account-link", (v) => {
      if (v.done) onClose();
      if (v.error) setErr(v.error);
    });
    return () => {
      a();
      invoke("account_link_cancel").catch(() => {});
    };
  }, []);
  const name = VIA[via];
  return (
    <CometDialog title={`Continue with ${name}`} sub={via === "eywa" ? "eywa.lol opened in a new tab. Log in there if you aren't yet, check the code and press “Connect this Eywa”." : `${name} opened in a new tab. Sign in there and you're back here, signed in to Eywa.`} onClose={onClose} w={440}>
      <div className="text-center">
        {via === "eywa" && (
          <div className="acct-code mx-auto w-fit rounded-2xl px-6 py-4">
            {code ? <p className="font-mono text-[28px] font-semibold tracking-[0.2em] text-white">{`${code.slice(0, 4)}-${code.slice(4)}`}</p> : err ? <p className="text-white/40">—</p> : <L.LoaderCircle size={22} className="mx-auto animate-spin text-white/50" />}
          </div>
        )}
        {err ? (
          <p className="mt-4 text-[12.5px] text-red-300">{err}</p>
        ) : (
          <p className="cdlg-wait mt-4 inline-flex items-center justify-center gap-2 rounded-full px-3.5 py-1.5 text-[12.5px] text-white/60">
            <L.LoaderCircle size={13} strokeWidth={2.4} className="animate-spin" /> Waiting for {name} …
          </p>
        )}
        <div className="mt-5 flex justify-center">
          <button className="pill-outline" onClick={onClose}>
            Cancel
          </button>
        </div>
      </div>
    </CometDialog>
  );
}

function Field({ icon, ...p }: React.InputHTMLAttributes<HTMLInputElement> & { icon: React.ReactNode }) {
  return (
    <label className="cfield">
      {icon}
      <input {...p} />
    </label>
  );
}

/** sign in or make an account: eywa.lol, google, discord or email. then the app code if two-step login is on */
function SignInDialog({ first, onClose, onDone }: { first: "login" | "signup"; onClose: () => void; onDone: (a: EywaAccount) => void }) {
  const [mode, setMode] = useState(first);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [pw, setPw] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [needLink, setNeedLink] = useState(false);
  const [linking, setLinking] = useState<null | "eywa" | "google" | "discord">(null);
  const [ticket, setTicket] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const go = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    setNeedLink(false);
    try {
      if (ticket) onDone(await invoke<EywaAccount>("account_login_2fa", { ticket, code }));
      else if (mode === "signup") onDone(await invoke<EywaAccount>("account_signup", { name, email, password: pw }));
      else {
        const r = await invoke<EywaAccount | { ticket: string }>("account_login", { identifier: email, password: pw });
        if ("ticket" in r) setTicket(r.ticket);
        else onDone(r);
      }
    } catch (x) {
      const m = String(x);
      if (m.startsWith("LINK:")) {
        setNeedLink(true);
        setErr(m.slice(5));
      } else setErr(m);
    }
    setBusy(false);
  };
  if (linking) return <LinkDialog via={linking} onClose={() => (setLinking(null), onClose())} />;
  if (ticket)
    return (
      <CometDialog title="Two-step login" sub="Type the 6-digit code from your authenticator app. Lost your phone? A recovery code works too." onClose={onClose} w={420}>
        <form onSubmit={go}>
          <input className="code-input" value={code} onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^0-9A-F-]/g, "").slice(0, 11))} placeholder="000000" autoFocus inputMode="numeric" spellCheck={false} />
          {err && <p className="mt-3 text-center text-[12.5px] text-red-300">{err}</p>}
          <button type="submit" className="acct-primary mt-5 w-full justify-center" disabled={busy || code.replace(/-/g, "").length < 6}>
            {busy && <L.LoaderCircle size={15} className="animate-spin" />} Sign in
          </button>
          <button type="button" className="mt-3 w-full text-center text-[12px] text-white/45 hover:text-white/75" onClick={() => (setTicket(null), setCode(""), setErr(null))}>
            Back
          </button>
        </form>
      </CometDialog>
    );
  const ok = mode === "signup" ? name.trim() && /.+@.+\..+/.test(email) && pw.length >= 8 : email.trim() && pw;
  return (
    <CometDialog title={mode === "signup" ? "Create your Eywa account" : "Welcome back"} sub={mode === "signup" ? "Your bookmarks, themes and settings on every PC." : "Sign in to sync Eywa on this PC."} onClose={onClose}>
      <div className={`acct-tabs ${mode} relative mx-auto mb-5 grid w-[260px] grid-cols-2 rounded-full p-1 text-[12.5px]`}>
        <span className="acct-tab-pill" />
        <button type="button" className={mode === "login" ? "on" : ""} onClick={() => (setMode("login"), setErr(null))}>
          Sign in
        </button>
        <button type="button" className={mode === "signup" ? "on" : ""} onClick={() => (setMode("signup"), setErr(null))}>
          Create account
        </button>
      </div>
      <div className="grid grid-cols-3 gap-2">
        <button type="button" className="cprov" onClick={() => setLinking("eywa")}>
          <CometMark size={15} /> eywa.lol
        </button>
        <button type="button" className="cprov" onClick={() => setLinking("google")}>
          <GoogleMark size={15} /> Google
        </button>
        <button type="button" className="cprov" onClick={() => setLinking("discord")}>
          <DiscordMark size={16} /> Discord
        </button>
      </div>
      <div className="cdlg-or">
        <span>or with email</span>
      </div>
      <form onSubmit={go} key={mode} className="stagger-in flex flex-col gap-2.5">
        {mode === "signup" && <Field icon={<L.User size={16} />} placeholder="Your name" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} autoFocus />}
        <Field icon={<L.Mail size={16} />} placeholder={mode === "signup" ? "Email" : "Email or eywa.lol username"} value={email} onChange={(e) => setEmail(e.target.value)} autoFocus={mode === "login"} spellCheck={false} autoComplete="username" />
        <Field icon={<L.Lock size={16} />} type="password" placeholder={mode === "signup" ? "Password (at least 8 characters)" : "Password"} value={pw} onChange={(e) => setPw(e.target.value)} autoComplete={mode === "signup" ? "new-password" : "current-password"} />
        {err && <p className="text-[12.5px] text-red-300">{err}</p>}
        {needLink && (
          <button type="button" className="cprov w-full" onClick={() => setLinking("eywa")}>
            <CometMark size={15} /> Continue with eywa.lol
          </button>
        )}
        <button type="submit" className="acct-primary mt-2 w-full justify-center" disabled={!ok || busy}>
          {busy && <L.LoaderCircle size={15} className="animate-spin" />} {mode === "signup" ? "Create account" : "Sign in"}
        </button>
        {mode === "signup" && <p className="mt-1 text-center text-[11.5px] leading-relaxed text-white/40">An Eywa account is only for the browser, no eywa.lol page comes with it.</p>}
      </form>
    </CometDialog>
  );
}

/** two-step login for an eywa account: scan, type the code, keep the recovery codes. or turn it off */
function TwoFactorDialog({ on: isOn, onClose }: { on: boolean; onClose: () => void }) {
  const [setup, setSetup] = useState<{ qr: string; secret: string } | null>(null);
  const [codes, setCodes] = useState<string[] | null>(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    if (!isOn) invoke<{ qr: string; secret: string }>("account_2fa", { action: "setup" }).then(setSetup).catch((e) => setErr(String(e)));
  }, []);
  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    try {
      if (isOn) {
        await invoke("account_2fa", { action: "disable", code });
        onClose();
      } else setCodes((await invoke<{ recovery: string[] }>("account_2fa", { action: "enable", code })).recovery);
    } catch (x) {
      setErr(String(x));
    }
    setBusy(false);
  };
  if (codes)
    return (
      <CometDialog title="Two-step login is on" sub="Keep these recovery codes somewhere safe. Each one signs you in once if you lose your phone." onClose={onClose} w={460}>
        <div className="grid grid-cols-2 gap-2 rounded-2xl bg-black/30 p-4 font-mono text-[14px] text-white ring-1 ring-white/10">
          {codes.map((c) => (
            <span key={c} className="text-center tracking-wider">
              {c}
            </span>
          ))}
        </div>
        <div className="mt-5 flex items-center justify-between">
          <CopyButton text={codes.join("\n")} />
          <button className="acct-primary" onClick={onClose}>
            Done
          </button>
        </div>
      </CometDialog>
    );
  return (
    <CometDialog title={isOn ? "Turn off two-step login?" : "Turn on two-step login"} sub={isOn ? "Type a code from your app (or a recovery code) to turn it off." : "Scan this with an authenticator app, then type the 6-digit code it shows."} onClose={onClose} w={440}>
      <form onSubmit={send}>
        {!isOn && (
          <div className="mb-4 flex flex-col items-center">
            <div className="tfa-qr grid h-[196px] w-[196px] place-items-center rounded-2xl bg-white p-2">{setup ? <img src={setup.qr} alt="QR code" className="h-full w-full" /> : <L.LoaderCircle size={22} className="animate-spin text-black/40" />}</div>
            {setup && (
              <p className="mt-3 select-all break-all text-center font-mono text-[11.5px] text-white/50" title="Or type this key into the app">
                {setup.secret.replace(/(.{4})/g, "$1 ").trim()}
              </p>
            )}
          </div>
        )}
        <input className="code-input" value={code} onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^0-9A-F-]/g, "").slice(0, 11))} placeholder="000000" autoFocus inputMode="numeric" spellCheck={false} />
        {err && <p className="mt-3 text-center text-[12.5px] text-red-300">{err}</p>}
        <button type="submit" className="acct-primary mt-5 w-full justify-center" disabled={busy || code.replace(/-/g, "").length < 6 || (!isOn && !setup)}>
          {busy && <L.LoaderCircle size={15} className="animate-spin" />} {isOn ? "Turn off" : "Turn on"}
        </button>
      </form>
    </CometDialog>
  );
}

export function Modal({ title, children, onClose, w = 440 }: { title: string; children: React.ReactNode; onClose: () => void; w?: number }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onClose]);
  // on <body>, so nothing on the settings page can sit on top of it
  return createPortal(
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/50 p-6" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="pop-in relative max-h-[92vh] overflow-y-auto rounded-[20px] shadow-[0_30px_80px_-20px_rgba(0,0,0,0.75)] ring-1 ring-fg/10" style={{ width: w, background: "var(--panel)" }}>
        <p className="pt-6 text-center text-[18px] font-semibold">{title}</p>
        {children}
      </div>
    </div>,
    document.body,
  );
}

/** like comet's "customize profile": picture, name, light / dark / device and a colour */
function ProfileDialog({ s, set, onClose }: { s: Settings; set: (p: Partial<Settings>) => void; onClose: () => void }) {
  const [p, setP] = useState<Profile>(s.profile ?? {});
  const [picking, setPicking] = useState(false);
  const [choosing, setChoosing] = useState(!(s.profile?.picture));
  const file = useRef<HTMLInputElement>(null);
  const c = customOf(s);
  const save = (patch: Partial<Profile>) => {
    const next = { ...p, ...patch };
    setP(next);
    set({ profile: next });
  };
  const mode = s.site_theme === "light" ? "light" : s.site_theme === "dark" ? "dark" : "auto";
  return (
    <Modal title="Customize profile" onClose={onClose}>
      <div className="relative mt-5 grid h-[96px] place-items-end justify-center" style={{ background: "linear-gradient(180deg, rgb(var(--fg) / 0.06), transparent)" }}>
        <button className="relative translate-y-6" title="Change picture" onClick={() => setChoosing(!choosing)}>
          <Avatar p={p} size={84} />
          <span className="absolute -bottom-0.5 -right-0.5 grid h-7 w-7 place-items-center rounded-full ring-2" style={{ background: "var(--panel)", ["--tw-ring-color" as string]: "var(--panel)" }}>
            <L.Pencil size={13} />
          </span>
        </button>
      </div>
      <div className="px-7 pb-6 pt-10">
        {choosing && (
          <div className="mb-5 grid grid-cols-6 gap-2.5">
            {AVATARS.map((a) => (
              <button key={a.id} title={a.name} onClick={() => save({ picture: `preset:${a.id}` })} className={`rounded-full transition-transform hover:scale-105 ${p.picture === `preset:${a.id}` ? "ring-2 ring-offset-2 ring-offset-[var(--panel)]" : ""}`} style={{ ["--tw-ring-color" as string]: "var(--accent)" }}>
                <AvatarArt id={a.id} size={52} />
              </button>
            ))}
            <button title="Upload a picture" onClick={() => file.current?.click()} className="col-span-3 flex h-[52px] items-center justify-center gap-2 rounded-full text-[12.5px] text-fg/70 ring-1 ring-fg/15 hover:bg-fg/[0.05]">
              <L.Upload size={15} /> Upload
            </button>
            <button title="Just your first letter" onClick={() => save({ picture: undefined })} className="col-span-3 flex h-[52px] items-center justify-center gap-2 rounded-full text-[12.5px] text-fg/70 ring-1 ring-fg/15 hover:bg-fg/[0.05]">
              <L.CaseSensitive size={16} /> Letter
            </button>
          </div>
        )}
        <input value={p.name ?? ""} onChange={(e) => save({ name: e.target.value.slice(0, 40) })} placeholder="Your name" className="field w-full !h-11 !rounded-xl text-[14px]" />
        <div className="mt-5 grid grid-cols-3 gap-1 rounded-2xl p-1 ring-1 ring-fg/10">
          {(
            [
              ["light", "Light"],
              ["dark", "Dark"],
              ["auto", "Device"],
            ] as const
          ).map(([k, name]) => (
            <button key={k} onClick={() => set({ site_theme: k, ...(k === "light" ? { theme: "paper" } : k === "dark" && s.theme === "paper" ? { theme: "nova" } : {}) })} className={`h-11 rounded-xl text-[14px] transition-colors ${mode === k ? "font-semibold" : "text-fg/65 hover:bg-fg/[0.05]"}`} style={mode === k ? { background: "color-mix(in srgb, var(--accent) 16%, transparent)", color: "var(--accent)", boxShadow: "inset 0 0 0 1px color-mix(in srgb, var(--accent) 45%, transparent)" } : undefined}>
              {name}
            </button>
          ))}
        </div>
        <div className="mt-5 grid grid-cols-6 place-items-center gap-y-3">
          {DOTS.map((d) => (
            <button key={d} title={d} onClick={() => (save({ color: d }), set({ custom: { ...c, accent: d } }))} className={`h-10 w-10 rounded-full transition-transform hover:scale-105 ${c.accent === d ? "ring-2 ring-offset-2 ring-offset-[var(--panel)]" : ""}`} style={{ background: d, ["--tw-ring-color" as string]: d }} />
          ))}
          <button title="The theme's own colour" onClick={() => set({ custom: { ...c, accent: null } })} className="grid h-10 w-10 place-items-center rounded-full ring-1 ring-fg/20 hover:bg-fg/[0.05]">
            <L.Ban size={17} className="text-fg/60" />
          </button>
        </div>
        <div className="mt-4 flex flex-col items-center gap-3 text-[12.5px] text-fg/55">
          <button className="flex items-center gap-2 hover:text-fg/80" onClick={() => setPicking(!picking)}>
            Or any colour
            <span className="h-6 w-6 rounded-full" style={{ background: "conic-gradient(red, yellow, lime, cyan, blue, magenta, red)" }} />
          </button>
          {picking && <ColorPicker value={c.accent ?? p.color ?? "#22b8cf"} onChange={(hex) => (save({ color: hex }), set({ custom: { ...c, accent: hex } }))} onDone={() => setPicking(false)} />}
        </div>
        <div className="mt-6 flex justify-end">
          <button className="btn primary !h-10 !rounded-xl !px-6" onClick={onClose}>
            Done
          </button>
        </div>
      </div>
      <input
        ref={file}
        type="file"
        accept="image/*"
        hidden
        onChange={async (e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (!f) return;
          const img = await createImageBitmap(f).catch(() => null);
          if (!img) return;
          // a small square is plenty for a profile picture
          const side = Math.min(img.width, img.height);
          const cv = document.createElement("canvas");
          cv.width = cv.height = 192;
          cv.getContext("2d")!.drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, 192, 192);
          save({ picture: cv.toDataURL("image/jpeg", 0.85) });
        }}
      />
    </Modal>
  );
}

/** the code in one box, like a password: easy to copy, select or write down */
function Words({ code }: { code: string }) {
  return (
    <div
      className="select-all rounded-2xl px-5 py-4 text-center font-mono text-[15px] leading-[1.9] tracking-[0.01em]"
      style={{ background: "rgb(var(--fg) / 0.05)", border: "1px solid rgb(var(--fg) / 0.1)" }}
      title="Click to select all"
    >
      {code}
    </div>
  );
}

function CopyButton({ text }: { text: string }) {
  const [done, setDone] = useState(false);
  return (
    <button className="btn" onClick={() => navigator.clipboard.writeText(text).then(() => setDone(true))}>
      {done ? <L.Check size={15} /> : <L.Copy size={15} />} {done ? "Copied" : "Copy"}
    </button>
  );
}

function SyncSetup({ onClose, onOn }: { onClose: () => void; onOn: (v: SyncInfo) => void }) {
  const [mode, setMode] = useState<"pick" | "new" | "join">("pick");
  const [code, setCode] = useState("");
  const [typed, setTyped] = useState("");
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const go = async (c: string) => {
    setBusy(true);
    setErr(null);
    try {
      onOn(await invoke<SyncInfo>("sync_start", { code: c }));
    } catch (e) {
      setErr(String(e));
    }
    setBusy(false);
  };
  return (
    <Modal title={mode === "new" ? "Your sync code" : mode === "join" ? "Enter your sync code" : "Turn on sync"} onClose={onClose} w={520}>
      <div className="px-7 pb-6 pt-4">
        {mode === "pick" && (
          <>
            <p className="text-center text-[13px] leading-relaxed text-fg/60">Bookmarks, themes and settings stay the same on every PC with the same code. eywa.lol only keeps them locked, it can't read them.</p>
            <div className="mt-5 grid grid-cols-2 gap-3">
              <button className="welcome-tile rounded-2xl p-4 text-left" onClick={() => (setMode("new"), invoke<string>("sync_new_code").then(setCode))}>
                <L.Sparkles size={20} style={{ color: "var(--accent)" }} />
                <p className="mt-3 text-[14px] font-medium">Start a new sync</p>
                <p className="mt-1 text-[12px] text-fg/50">This is my first PC with sync.</p>
              </button>
              <button className="welcome-tile rounded-2xl p-4 text-left" onClick={() => setMode("join")}>
                <L.KeyRound size={20} style={{ color: "var(--accent)" }} />
                <p className="mt-3 text-[14px] font-medium">I have a code</p>
                <p className="mt-1 text-[12px] text-fg/50">Sync is on on another PC already.</p>
              </button>
            </div>
          </>
        )}
        {mode === "new" && code && (
          <>
            <p className="mb-4 text-center text-[13px] leading-relaxed text-fg/60">Write these 16 words down or keep them in a password manager. You type them in on your other PCs. Anyone with them can see your synced bookmarks.</p>
            <Words code={code} />
            <label className="mt-4 flex items-center gap-2 text-[13px]">
              <input type="checkbox" className="accent-[var(--accent)]" checked={saved} onChange={(e) => setSaved(e.target.checked)} />
              I saved the words
            </label>
            {err && <p className="mt-3 text-[12.5px] text-red-300">{err}</p>}
            <div className="mt-5 flex items-center gap-2">
              <CopyButton text={code} />
              <div className="flex-1" />
              <button className="btn" onClick={() => setMode("pick")}>
                Back
              </button>
              <button className="btn primary" disabled={!saved || busy} onClick={() => go(code)}>
                {busy ? <L.LoaderCircle size={15} className="animate-spin" /> : null} Turn on sync
              </button>
            </div>
          </>
        )}
        {mode === "join" && (
          <>
            <p className="mb-3 text-center text-[13px] text-fg/60">On your other PC: Settings → You and Eywa → Show code.</p>
            <textarea value={typed} onChange={(e) => setTyped(e.target.value)} rows={4} spellCheck={false} placeholder="sixteen words, with spaces in between" className="field w-full !min-h-[110px] font-mono text-[13px]" />
            {err && <p className="mt-3 text-[12.5px] text-red-300">{err}</p>}
            <div className="mt-5 flex items-center justify-end gap-2">
              <button className="btn" onClick={() => setMode("pick")}>
                Back
              </button>
              <button className="btn primary" disabled={busy || typed.trim().split(/\s+/).length < 16} onClick={() => go(typed)}>
                {busy ? <L.LoaderCircle size={15} className="animate-spin" /> : null} Join sync
              </button>
            </div>
          </>
        )}
      </div>
    </Modal>
  );
}

function CodeDialog({ code, onClose }: { code: string; onClose: () => void }) {
  return (
    <Modal title="Your sync code" onClose={onClose} w={520}>
      <div className="px-7 pb-6 pt-4">
        <p className="mb-4 text-center text-[13px] text-fg/60">Type these words in on another PC (Settings → You and Eywa → Turn on sync → I have a code). Don't share them.</p>
        <Words code={code} />
        <div className="mt-5 flex justify-between">
          <CopyButton text={code} />
          <button className="btn primary" onClick={onClose}>
            Done
          </button>
        </div>
      </div>
    </Modal>
  );
}
