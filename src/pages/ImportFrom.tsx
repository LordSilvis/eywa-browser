// "bring your stuff": bookmarks, history and extensions from another browser on this pc
import { useEffect, useState } from "react";
import { CheckCircle, CircleNotch } from "@phosphor-icons/react";
import { invoke } from "@/lib/api";

export type Source = { id: string; browser: string; profile: string; bookmarks: boolean; history: boolean; extensions: number; icon?: string | null };
type Result = { bookmarks: number; history: number; extensions: number };

const LOGO_COLORS: Record<string, string> = { chrome: "#4285f4", brave: "#fb542b", edge: "#0f8fd8", vivaldi: "#ef3939", opera: "#ff1b2d", operagx: "#fa1e4e", arc: "#5f63f1", firefox: "#ff7139" };

/** the browser's own logo (read from where it's installed), or a letter when there's none */
function Badge({ id, name, icon }: { id: string; name: string; icon?: string | null }) {
  const key = id.split(":")[0];
  // the logo from the browser's own folder; if it hid it somewhere, the one we keep
  const kept: Record<string, string> = { firefox: "/browsers/firefox.png", opera: "/browsers/opera.png", operagx: "/browsers/opera.png", brave: "/browsers/brave.png", edge: "/browsers/edge.png" };
  const src = icon ?? kept[key];
  if (src) return <img src={src} alt="" className="h-8 w-8 shrink-0 object-contain" draggable={false} />;
  return (
    <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-[13px] font-bold text-white" style={{ background: LOGO_COLORS[key] ?? "#666" }}>
      {name.replace(/^(Google|Microsoft) /, "")[0]}
    </span>
  );
}

function plural(n: number, one: string, many: string) {
  return `${n.toLocaleString()} ${n === 1 ? one : many}`;
}

export function ImportFrom({ compact, onDone }: { compact?: boolean; onDone?: (r: Result) => void }) {
  const [list, setList] = useState<Source[] | null>(null);
  const [pick, setPick] = useState<string | null>(null);
  const [what, setWhat] = useState({ bookmarks: true, history: true, extensions: true });
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<Record<string, Result>>({});
  const [err, setErr] = useState<string | null>(null);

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
  if (list.length === 0) return <p className="py-3 text-[13px] text-fg/55">No other browsers found on this PC. You can still import a bookmarks file below.</p>;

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
      <div className={`grid gap-2 ${compact ? "grid-cols-2" : "grid-cols-2 sm:grid-cols-3"}`}>
        {list.map((s) => (
          <button key={s.id} onClick={() => setPick(s.id)} className="flex items-center gap-2.5 rounded-xl border p-2.5 text-left transition-colors" style={{ borderColor: pick === s.id ? "var(--accent)" : "rgb(var(--fg) / 0.1)", background: pick === s.id ? "rgb(var(--fg) / 0.04)" : undefined }}>
            <Badge id={s.id} name={s.browser} icon={s.icon} />
            <span className="min-w-0">
              <span className="block truncate text-[13px] font-medium">{s.browser}</span>
              {multi(s.browser) && <span className="block truncate text-[11.5px] text-fg/50">{s.profile}</span>}
            </span>
            {done[s.id] && <CheckCircle size={16} weight="fill" className="ml-auto shrink-0" style={{ color: "var(--accent)" }} />}
          </button>
        ))}
      </div>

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
      {err && <p className="mt-3 text-[12.5px] text-red-400">{err}</p>}
      <p className="mt-3 text-[11.5px] text-fg/40">Passwords aren't imported. Close the other browser first if the history doesn't come over.</p>
    </div>
  );
}
