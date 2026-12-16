// "bring your stuff": bookmarks, history and extensions from another browser on this pc
import { useEffect, useRef, useState } from "react";
import { CheckCircle, CircleNotch } from "@phosphor-icons/react";
import { invoke } from "@/lib/api";
import type { StyleId } from "@/lib/custom";
import { styleFor } from "@/lib/looklike";

export type Source = { id: string; browser: string; profile: string; bookmarks: boolean; history: boolean; extensions: number; icon?: string | null };
type Result = { bookmarks: number; history: number; extensions: number };

const LOGO_COLORS: Record<string, string> = { chrome: "#4285f4", chromium: "#4a7fd6", brave: "#fb542b", edge: "#0f8fd8", vivaldi: "#ef3939", opera: "#ff1b2d", operagx: "#fa1e4e", arc: "#5f63f1", firefox: "#ff7139", comet: "#1f8a8a", yandex: "#fc3f1d", thorium: "#2b6cb0", whale: "#20c1c4", librewolf: "#00acff", waterfox: "#2a7fd4", floorp: "#2f6fe4", mullvad: "#44ad4d", zen: "#f06a3d" };

/** where each browser hides its password export */
const PW_HELP: Record<string, string> = {
  chrome: "Chrome: Settings › Passwords and autofill › Google Password Manager › Settings › Export passwords",
  edge: "Edge: Settings › Passwords › ⋯ › Export passwords",
  brave: "Brave: Settings › Autofill and passwords › Password Manager › Settings › Export",
  opera: "Opera: Settings › Advanced › Passwords › ⋮ › Export passwords",
  firefox: "Firefox: about:logins › ⋯ › Export passwords",
};

/** the browser's own logo (read from where it's installed), or a letter when there's none */
function Badge({ id, name, icon, size = 32 }: { id: string; name: string; icon?: string | null; size?: number }) {
  const key = id.split(":")[0].split("-")[0];
  // the logo from the browser's own folder; if it hid it somewhere, the one we keep
  const kept: Record<string, string> = { chrome: "/browsers/chrome.png", zen: "/browsers/zen.png", firefox: "/browsers/firefox.png", opera: "/browsers/opera.png", operagx: "/browsers/opera.png", brave: "/browsers/brave.png", edge: "/browsers/edge.png", arc: "/browsers/arc.png", comet: "/browsers/comet.png", vivaldi: "/browsers/vivaldi.png", librewolf: "/browsers/librewolf.png" };
  const src = icon ?? kept[key];
  if (src) return <img src={src} alt="" className="shrink-0 object-contain drop-shadow-[0_4px_10px_rgba(0,0,0,0.35)]" style={{ width: size, height: size }} draggable={false} />;
  return (
    <span className="grid shrink-0 place-items-center rounded-xl font-bold text-white" style={{ background: LOGO_COLORS[key] ?? "#666", width: size, height: size, fontSize: size * 0.42 }}>
      {name.replace(/^(Google|Microsoft) /, "")[0]}
    </span>
  );
}

function plural(n: number, one: string, many: string) {
  return `${n.toLocaleString()} ${n === 1 ? one : many}`;
}

/** passwords: browsers lock them to their own pc account, so the safe way over is their export file */
export function ImportPasswords({ browser }: { browser?: string }) {
  const ref = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<{ added: number; skipped: number } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const key = (browser ?? "chrome").split(":")[0].split("-")[0];
  const help = PW_HELP[key] ?? PW_HELP[key === "operagx" ? "opera" : "chrome"];
  return (
    <div className="imp-pw mt-4 rounded-2xl p-3.5">
      <input
        ref={ref}
        type="file"
        accept=".csv,text/csv"
        className="hidden"
        onChange={async (e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (!f) return;
          setBusy(true);
          setErr(null);
          try {
            setRes(await invoke<{ added: number; skipped: number }>("pw_import_csv", { text: await f.text() }));
          } catch (x) {
            setErr(String(x));
          }
          setBusy(false);
        }}
      />
      <div className="flex items-center gap-3">
        <svg width="30" height="30" viewBox="0 0 30 30" className="shrink-0" aria-hidden>
          <rect x="6" y="13" width="18" height="13" rx="4" fill="var(--accent)" opacity=".18" />
          <rect x="6" y="13" width="18" height="13" rx="4" fill="none" stroke="var(--accent)" strokeWidth="1.8" />
          <path d="M10 13v-3a5 5 0 0 1 10 0v3" fill="none" stroke="var(--accent)" strokeWidth="1.8" strokeLinecap="round" />
          <circle cx="15" cy="19.5" r="1.9" fill="var(--accent)" />
        </svg>
        <div className="min-w-0 flex-1">
          <p className="text-[13.5px] font-medium">Passwords</p>
          <p className="text-[11.5px] leading-snug text-fg/50">{res ? `${plural(res.added, "login", "logins")} saved${res.skipped ? `, ${res.skipped} skipped` : ""}. Delete the export file now, it isn't locked.` : "Export them from your old browser as a file, then pick it here."}</p>
        </div>
        <button className="btn" disabled={busy} onClick={() => ref.current?.click()}>
          {busy ? "Reading…" : res ? "Another file" : "Choose file"}
        </button>
      </div>
      {!res && <p className="mt-2 pl-[42px] text-[11px] leading-snug text-fg/40">{help}</p>}
      {err && <p className="mt-2 pl-[42px] text-[11.5px] text-red-400">{err}</p>}
    </div>
  );
}

export function ImportFrom({ compact, big, onDone, onLook }: { compact?: boolean; big?: boolean; onDone?: (r: Result) => void; onLook?: (id: StyleId) => void }) {
  const [list, setList] = useState<Source[] | null>(null);
  const [pick, setPick] = useState<string | null>(null);
  const [what, setWhat] = useState({ bookmarks: true, history: true, extensions: true });
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<Record<string, Result>>({});
  const [err, setErr] = useState<string | null>(null);
  const [looked, setLooked] = useState<string | null>(null);

  useEffect(() => {
    invoke<Source[]>("import_sources")
      .then((l) => {
        setList(l);
        if (l.length) setPick(l[0].id);
      })
      .catch(() => setList([]));
  }, []);

  if (list == null)
    return (
      <p className="flex items-center gap-2 py-3 text-[13px] text-fg/55">
        <CircleNotch size={14} className="animate-spin" /> Looking for other browsers…
      </p>
    );
  if (list.length === 0)
    return (
      <div>
        <p className="py-3 text-[13px] text-fg/55">No other browser's data found on this PC. You can still bring passwords and a bookmarks file over.</p>
        <ImportPasswords />
      </div>
    );

  const src = list.find((s) => s.id === pick);
  const multi = (b: string) => list.filter((s) => s.browser === b).length > 1;

  const run = async () => {
    if (!src) return;
    setBusy(true);
    setErr(null);
    try {
      const r = await invoke<Result>("import_run", { id: src.id, bookmarks: what.bookmarks && src.bookmarks, history: what.history && src.history, extensions: what.extensions && src.extensions > 0 });
      setDone((d) => ({ ...d, [src.id]: r }));
      onDone?.(r);
    } catch (e) {
      setErr(String(e));
    }
    setBusy(false);
  };

  const result = src && done[src.id];
  return (
    <div>
      {big ? (
        // the welcome page: big cards with the browser's own logo, like a launcher
        <div className="grid grid-cols-3 gap-3">
          {list.map((s) => (
            <button key={s.id} onClick={() => setPick(s.id)} className="welcome-tile relative flex flex-col items-center gap-3 rounded-2xl px-3 pb-4 pt-5 text-center" data-on={pick === s.id ? "" : undefined}>
              <Badge id={s.id} name={s.browser} icon={s.icon} size={48} />
              <span className="min-w-0 max-w-full">
                <span data-no-tr className="block truncate text-[14px] font-medium">{s.browser.replace(/^(Google|Microsoft) /, "")}</span>
                <span className="block truncate text-[11.5px] text-fg/50">
                  {multi(s.browser) ? (
                    <span data-no-tr>{s.profile}</span>
                  ) : (
                    [s.bookmarks && "Bookmarks", s.history && "History", s.extensions > 0 && `${s.extensions} extensions`].filter(Boolean).map((x, k) => (
                      <span key={k}>
                        {k > 0 && " · "}
                        <span>{x as string}</span>
                      </span>
                    ))
                  )}
                </span>
              </span>
              {done[s.id] && <CheckCircle size={18} weight="fill" className="absolute right-3 top-3" style={{ color: "var(--accent)" }} />}
            </button>
          ))}
        </div>
      ) : (
      <div className={`grid gap-2 ${compact ? "grid-cols-2" : "grid-cols-2 sm:grid-cols-3"}`}>
        {list.map((s) => (
          <button key={s.id} onClick={() => setPick(s.id)} className="flex items-center gap-2.5 rounded-xl border p-2.5 text-left transition-colors" style={{ borderColor: pick === s.id ? "var(--accent)" : "rgb(var(--fg) / 0.1)", background: pick === s.id ? "rgb(var(--fg) / 0.04)" : undefined }}>
            <Badge id={s.id} name={s.browser} icon={s.icon} />
            <span className="min-w-0">
              <span data-no-tr className="block truncate text-[13px] font-medium">{s.browser}</span>
              {multi(s.browser) && <span className="block truncate text-[11.5px] text-fg/50">{s.profile}</span>}
            </span>
            {done[s.id] && <CheckCircle size={16} weight="fill" className="ml-auto shrink-0" style={{ color: "var(--accent)" }} />}
          </button>
        ))}
      </div>
      )}

      {src && (
        <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 text-[13px]">
          {(
            [
              ["bookmarks", "Bookmarks", src.bookmarks],
              ["history", "History", src.history],
              ["extensions", src.extensions ? `Extensions (${src.extensions})` : "Extensions", src.extensions > 0],
            ] as const
          ).map(([k, label, has]) => (
            <label key={k} className={`flex items-center gap-2 ${has ? "" : "opacity-40"}`}>
              <input type="checkbox" className="accent-[var(--accent)]" disabled={!has} checked={has && what[k]} onChange={(e) => setWhat({ ...what, [k]: e.target.checked })} />
              {label}
            </label>
          ))}
          <div className="flex-1" />
          <button className="btn primary" disabled={busy} onClick={run}>
            {busy ? "Importing…" : result ? "Import again" : `Import from ${src.browser.replace(/^(Google|Microsoft) /, "")}`}
          </button>
        </div>
      )}
      {result && (
        <p className="mt-3 text-[12.5px] text-fg/60">
          Done: {plural(result.bookmarks, "bookmark", "bookmarks")}, {plural(result.history, "page", "pages")} of history{result.extensions ? `, ${plural(result.extensions, "extension", "extensions")}` : ""}. Things you already had were skipped.
        </p>
      )}
      {/* after the import: the frame and colours of the browser you came from, in one click */}
      {result && onLook && src && styleFor(src.id) && (
        <div className="mt-3 flex flex-wrap items-center gap-3 rounded-xl px-3 py-2.5" style={{ background: "rgb(var(--fg) / 0.04)" }}>
          <Badge id={src.id} name={src.browser} icon={src.icon} size={22} />
          <span className="min-w-0 flex-1 text-[12.5px] text-fg/65">{looked === src.id ? "Done. Change it any time in Settings → Customize." : `Miss ${src.browser.replace(/^(Google|Microsoft) /, "")}? Eywa can look and feel like it: its tabs, address bar and colours.`}</span>
          {looked !== src.id && (
            <button
              className="btn"
              onClick={() => {
                onLook(styleFor(src.id)!);
                setLooked(src.id);
              }}
            >
              Make it feel like {src.browser.replace(/^(Google|Microsoft) /, "")}
            </button>
          )}
        </div>
      )}
      {err && <p className="mt-3 text-[12.5px] text-red-400">{err}</p>}
      <ImportPasswords browser={src?.id} />
      <p className="mt-3 text-[11.5px] text-fg/40">Close the other browser first if the history doesn't come over. Missing one? Export its bookmarks as an HTML file and use “Bookmarks file” in Settings.</p>
    </div>
  );
}
