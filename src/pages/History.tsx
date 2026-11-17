import { useEffect, useMemo, useState } from "react";
import { ClockCounterClockwise, MagnifyingGlass, Trash, X } from "@phosphor-icons/react";
import { hostOf, invoke, type HistoryItem } from "@/lib/api";
import { Favicon } from "@/lib/ui";
import { PageShell } from "./Pages";

function day(ms: number) {
  const d = new Date(ms);
  const today = new Date();
  const y = new Date(Date.now() - 86_400_000);
  if (d.toDateString() === today.toDateString()) return "Today";
  if (d.toDateString() === y.toDateString()) return "Yesterday";
  return d.toLocaleDateString([], { weekday: "long", day: "numeric", month: "long" });
}

export function HistoryPage() {
  const [q, setQ] = useState("");
  const [items, setItems] = useState<HistoryItem[]>([]);
  const [confirm, setConfirm] = useState(false);
  const load = (s = q) => invoke<HistoryItem[]>("history", { q: s, limit: 500 }).then(setItems).catch(() => {});
  useEffect(() => {
    const t = setTimeout(() => load(q), 120);
    return () => clearTimeout(t);
  }, [q]);

  const groups = useMemo(() => {
    const m = new Map<string, HistoryItem[]>();
    for (const it of items) {
      const k = day(it.at);
      m.set(k, [...(m.get(k) ?? []), it]);
    }
    return [...m.entries()];
  }, [items]);

  return (
    <PageShell
      title="History"
      sub="Everything you opened, newest first. It stays on this computer."
      icon={<ClockCounterClockwise size={22} />}
      right={
        confirm ? (
          <div className="flex gap-2">
            <button className="btn" onClick={() => setConfirm(false)}>
              Keep it
            </button>
            <button
              className="btn primary"
              onClick={async () => {
                await invoke("history_delete", { id: null });
                setConfirm(false);
                load();
              }}
            >
              Delete all
            </button>
          </div>
        ) : (
          <button className="btn" onClick={() => setConfirm(true)} disabled={!items.length}>
            <Trash size={15} /> Clear history
          </button>
        )
      }
    >
      <div className="mb-6 flex h-11 items-center gap-3 rounded-xl border border-fg/[0.08] bg-fg/[0.035] px-4 focus-within:border-[#a5c8ff]/40">
        <MagnifyingGlass size={16} className="text-fg/45" />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search history" className="h-full flex-1 bg-transparent text-[14px] outline-none placeholder:text-fg/35" autoFocus />
      </div>
      {!items.length && <p className="py-16 text-center text-[14px] text-fg/40">{q ? "Nothing found." : "No history yet."}</p>}
      <div className="space-y-6">
        {groups.map(([label, list]) => (
          <section key={label}>
            <h2 className="mb-2 px-1 text-[13px] font-medium text-fg/50">{label}</h2>
            <div className="card p-1.5">
              {list.map((it) => (
                <div key={it.id} className="group row cursor-pointer" onClick={(e) => (e.ctrlKey ? invoke("tab_new", { url: it.url, background: true }) : invoke("go", { input: it.url }))} onAuxClick={(e) => e.button === 1 && invoke("tab_new", { url: it.url, background: true })}>
                  <span className="w-14 shrink-0 text-[12px] tabular-nums text-fg/35">{new Date(it.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</span>
                  <Favicon url={it.url} size={16} />
                  <span className="min-w-0 flex-1 truncate text-[13.5px]">
                    {it.title || it.url}
                    <span className="ml-2 text-fg/35">{hostOf(it.url)}</span>
                  </span>
                  <button
                    className="ib !h-7 !w-7 opacity-0 group-hover:opacity-100"
                    title="Remove"
                    onClick={async (e) => {
                      e.stopPropagation();
                      await invoke("history_delete", { id: it.id });
                      setItems((x) => x.filter((y) => y.id !== it.id));
                    }}
                  >
                    <X size={13} />
                  </button>
                </div>
              ))}
            </div>
          </section>
        ))}
      </div>
    </PageShell>
  );
}
