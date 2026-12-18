// eywa://history, built like chromium's history page (chrome/browser/resources/history: app, history_item):
// the toolbar with search, the list on the left ("eywa history", "delete browsing data"), then one card per day
// with the day's name as its first line, and per visit a checkbox, the time, the site's icon, the title, the site,
// and ⋮ (more from this site, remove from history). ticking visits shows chromium's selection bar (delete)
import { useEffect, useMemo, useState } from "react";
import * as L from "lucide-react";
import { hostOf, invoke, type HistoryItem } from "@/lib/api";
import { Favicon } from "@/lib/ui";
import { CrShell } from "./CrToolbar";
import { CrIcon } from "../lib/crIcons";

function dayName(ms: number) {
  const d = new Date(ms);
  const today = new Date();
  const y = new Date(Date.now() - 86_400_000);
  const full = d.toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  if (d.toDateString() === today.toDateString()) return `Today - ${full}`;
  if (d.toDateString() === y.toDateString()) return `Yesterday - ${full}`;
  return full;
}

export function HistoryPage() {
  const [q, setQ] = useState("");
  const [items, setItems] = useState<HistoryItem[]>([]);
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const [menu, setMenu] = useState<number | null>(null);
  const load = (s = q) => invoke<HistoryItem[]>("history", { q: s, limit: 500 }).then(setItems).catch(() => {});
  useEffect(() => {
    const t = setTimeout(() => load(q), 120);
    return () => clearTimeout(t);
  }, [q]);
  const groups = useMemo(() => {
    const m = new Map<string, HistoryItem[]>();
    for (const it of items) {
      const k = dayName(it.at);
      const l = m.get(k);
      if (l) l.push(it);
      else m.set(k, [it]);
    }
    return [...m.entries()];
  }, [items]);
  const pick = (id: number) =>
    setPicked((p) => {
      const n = new Set(p);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const removePicked = async () => {
    for (const id of picked) await invoke("history_delete", { id }).catch(() => {});
    setItems((x) => x.filter((y) => !picked.has(y.id)));
    setPicked(new Set());
  };
  return (
    <CrShell
      title="History"
      search={{ value: q, set: setQ, placeholder: "Search history" }}
      nav={[
        { id: "history", name: "Eywa history", icon: <CrIcon name="history" size={20} />, on: true, go: () => {} },
        { id: "clear", name: "Delete browsing data", icon: <CrIcon name="delete" size={20} />, out: true, go: () => invoke("tab_new", { url: "eywa://settings/privacy" }) },
      ]}
    >
      {picked.size > 0 && (
        <div className="cr-selbar">
          <button className="ib" title="Clear selection" onClick={() => setPicked(new Set())}>
            <L.X size={18} />
          </button>
          <span className="flex-1">{picked.size} selected</span>
          <button className="btn" onClick={() => setPicked(new Set())}>
            Cancel
          </button>
          <button className="btn primary" onClick={removePicked}>
            Delete
          </button>
        </div>
      )}
      {!items.length && <p className="cr-empty !mt-[22vh]">{q ? "No search results found" : "Your browsing history appears here"}</p>}
      <div className="mx-auto max-w-[960px]">
        {groups.map(([label, list]) => (
          <section key={label} className="cr-hist-card">
            <h2 className="cr-hist-day">{label}</h2>
            {list.map((it) => (
              <div key={it.id} className={`cr-hist-row group ${picked.has(it.id) ? "sel" : ""}`}>
                <input type="checkbox" className="cr-check" checked={picked.has(it.id)} onChange={() => pick(it.id)} aria-label="Select" />
                <span className="cr-hist-time">{new Date(it.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</span>
                <Favicon url={it.url} size={16} />
                <button className="cr-hist-title" title={it.url} onClick={(e) => (e.ctrlKey ? invoke("tab_new", { url: it.url, background: true }) : invoke("go", { input: it.url }))} onAuxClick={(e) => e.button === 1 && invoke("tab_new", { url: it.url, background: true })}>
                  <span className="truncate">{it.title || it.url}</span>
                  <span className="cr-hist-site">{hostOf(it.url)}</span>
                </button>
                <span className="relative">
                  <button className="ib" title="More actions" onClick={() => setMenu(menu === it.id ? null : it.id)}>
                    <L.EllipsisVertical size={18} />
                  </button>
                  {menu === it.id && (
                    <span className="cr-menu absolute right-0 top-9 z-30 flex w-[220px] flex-col py-1" onMouseLeave={() => setMenu(null)}>
                      <button onClick={() => (setMenu(null), setQ(hostOf(it.url)))}>More from this site</button>
                      <button
                        onClick={async () => {
                          setMenu(null);
                          await invoke("history_delete", { id: it.id });
                          setItems((x) => x.filter((y) => y.id !== it.id));
                        }}
                      >
                        Remove from history
                      </button>
                    </span>
                  )}
                </span>
              </div>
            ))}
          </section>
        ))}
      </div>
    </CrShell>
  );
}
