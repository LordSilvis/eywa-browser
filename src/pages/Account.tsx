// settings → you and eywa: your profile (name, picture, colour) and sync.
// sync works with 16 code words instead of an account: whoever has the words is on the same sync chain
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import * as L from "lucide-react";
import { invoke, on, type Settings } from "@/lib/api";
import { customOf } from "@/lib/custom";
import { ColorPicker } from "@/lib/ColorPicker";
import { CometMark } from "@/lib/ui";
import { AVATARS, AvatarArt } from "@/lib/avatars";

type Profile = NonNullable<Settings["profile"]>;
type SyncInfo = { on: boolean; last: number; error: string | null; busy: boolean };

const DOTS = ["#c9cfd4", "#22b8cf", "#e8846a", "#ffb3c8", "#ff5a5f", "#ffa94d", "#f0b93a", "#e3d35c", "#b5bd68", "#5ab4e8", "#c492e0"];

export function Avatar({ p, size = 44 }: { p: Profile; size?: number }) {
  if (p.picture?.startsWith("preset:")) return <AvatarArt id={p.picture.slice(7)} size={size} />;
  if (p.picture) return <img src={p.picture} alt="" className="shrink-0 rounded-full object-cover" style={{ width: size, height: size }} />;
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
  useEffect(() => {
    invoke<SyncInfo>("sync_status").then(setSync).catch(() => {});
    return on<SyncInfo>("sync", (v) => setSync((cur) => ({ ...(cur ?? { on: false, last: 0, error: null, busy: false }), ...v })));
  }, []);
  return (
    <div className="card divide-y divide-fg/10">
      <button className="flex w-full items-center gap-4 px-4 py-3.5 text-left transition-colors hover:bg-fg/[0.03]" onClick={() => setEditing(true)}>
        <Avatar p={p} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[14.5px] font-medium">{p.name?.trim() || "Your profile"}</span>
          <span className="block text-[12px] text-fg/50">Name, picture and colour</span>
        </span>
        <L.ChevronRight size={17} className="text-fg/40" />
      </button>

      {sync?.on ? (
        <div className="flex items-center gap-4 px-4 py-3.5">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full" style={{ background: "color-mix(in srgb, var(--accent) 16%, transparent)", color: "var(--accent)" }}>
            {sync.busy ? <L.RefreshCw size={17} className="animate-spin" /> : sync.error ? <L.CloudAlert size={17} /> : <L.CloudCheck size={17} />}
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[13.5px]">Sync is on</p>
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
        <div className="flex items-center gap-4 px-4 py-4">
          <div className="min-w-0 flex-1">
            <p className="text-[14px] font-medium">Get the most out of Eywa</p>
            <p className="mt-0.5 text-[12.5px] leading-relaxed text-fg/55">Sync bookmarks and settings between your PCs. No account needed, just a code of 16 words. Everything is encrypted on your PC first.</p>
          </div>
          <button className="btn primary !h-10 !rounded-full !px-5" onClick={() => setSetup(true)}>
            <L.RefreshCw size={15} /> Turn on sync
          </button>
        </div>
      )}

      {importRow}

      {editing && <ProfileDialog s={s} set={set} onClose={() => setEditing(false)} />}
      {setup && <SyncSetup onClose={() => setSetup(false)} onOn={(v) => (setSync(v), setSetup(false))} />}
      {showCode && <CodeDialog code={showCode} onClose={() => setShowCode(null)} />}
    </div>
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
