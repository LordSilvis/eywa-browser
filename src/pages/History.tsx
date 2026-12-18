// eywa://history, built like chromium's history page (chrome/browser/resources/history: app, history_item):
// the toolbar with search, the list on the left ("eywa history", "delete browsing data"), then one card per day
// with the day's name as its first line, and per visit a checkbox, the time, the site's icon, the title, the site,
// and ⋮ (more from this site, remove from history). ticking visits shows chromium's selection bar (delete)
import { useEffect, useMemo, useState } from "react";
import { L } from "@/lib/crL";
import { hostOf, invoke, on, timeAgo, type HistoryItem } from "@/lib/api";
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

type Device = { id: string; name: string; app: string; at: number; tabs: { url: string; title: string }[] };

/** chromium's "tabs from other devices": one card per pc of the sync chain, with what it had open */
function OtherDevices({ q }: { q: string }) {
  const [sync, setSync] = useState<{ on: boolean } | null>(null);
  const [list, setList] = useState<Device[]>([]);
  useEffect(() => {
    invoke<{ on: boolean }>("sync_status").then(setSync).catch(() => setSync({ on: false }));
    invoke<Device[]>("sync_devices").then(setList).catch(() => {});
    const a = on<Device[]>("sync-devices", () => invoke<Device[]>("sync_devices").then(setList).catch(() => {}));
    const b = on<{ on: boolean }>("sync", setSync);
    return () => (a(), b());
  }, []);
  if (sync && !sync.on)
    return (
      <div className="cr-empty !mt-[18vh] flex flex-col items-center gap-4">
        <span>Turn on sync to see the tabs from your other PCs here</span>
        <button className="cr-btn primary" onClick={() => invoke("tab_new", { url: "eywa://settings/you" })}>
          Turn on sync
        </button>
      </div>
    );
  const needle = q.trim().toLowerCase();
  const shown = list.map((d) => ({ ...d, tabs: d.tabs.filter((t) => !needle || `${t.title} ${t.url}`.toLowerCase().includes(needle)) })).filter((d) => d.tabs.length || !needle);
  if (!shown.length) return <p className="cr-empty !mt-[22vh]">{needle ? "No search results found" : "No tabs from other devices yet. They show up after your other PCs sync."}</p>;
  return (
    <div className="mx-auto max-w-[960px]">
      {shown.map((d) => (
        <section key={d.id} className="cr-hist-card">
          <h2 className="cr-hist-day flex items-center gap-2">
            <CrIcon name="v:devices" size={18} />
            <span className="flex-1">{d.name}</span>
            <span className="text-[12px] font-normal text-fg/55">{`${d.app} · ${timeAgo(d.at)}`}</span>
            {d.tabs.length > 0 && (
              <button className="cr-btn !h-7 !px-3 text-[12px]" onClick={() => d.tabs.slice(0, 30).forEach((t) => invoke("tab_new", { url: t.url, background: true }))}>
                Open all
              </button>
            )}
          </h2>
          {!d.tabs.length && <p className="px-5 pb-3 text-[13px] text-fg/50">No open tabs</p>}
          {d.tabs.map((t, i) => (
            <div key={i} className="cr-hist-row">
              <Favicon url={t.url} size={16} />
              <button className="cr-hist-title" title={t.url} onClick={(e) => (e.ctrlKey ? invoke("tab_new", { url: t.url, background: true }) : invoke("go", { input: t.url }))}>
                <span className="truncate">{t.title || t.url}</span>
                <span className="cr-hist-site">{hostOf(t.url)}</span>
              </button>
            </div>
          ))}
        </section>
      ))}
    </div>
  );
}

export function HistoryPage() {
  const [view, setView] = useState<"history" | "groups" | "devices">(() => (location.href.includes("synced-tabs") ? "devices" : location.href.includes("grouped") ? "groups" : "history"));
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
        { id: "history", name: "Eywa history", icon: <CrIcon name="history" size={20} />, on: view === "history", go: () => setView("history") },
        { id: "groups", name: "By topic", icon: <CrIcon name="v:tab_groups" size={20} />, on: view === "groups", go: () => setView("groups") },
        { id: "devices", name: "Tabs from other devices", icon: <CrIcon name="v:devices" size={20} />, on: view === "devices", go: () => setView("devices") },
        { id: "clear", name: "Delete browsing data", icon: <CrIcon name="delete" size={20} />, out: true, go: () => invoke("tab_new", { url: "eywa://settings/privacy" }) },
      ]}
    >
      {view === "devices" ? (
        <OtherDevices q={q} />
      ) : view === "groups" ? (
        <Journeys items={items} />
      ) : (
        <>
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
        </>
      )}
    </CrShell>
  );
}

/** chromium's history "by group" (journeys): visits close together on the same site, or the same search, as one
 * card with its pages and "open all". worked out here from your history, nothing is sent anywhere */
function Journeys({ items }: { items: HistoryItem[] }) {
  const cards = useMemo(() => {
    type Card = { key: string; title: string; site: string; at: number; pages: HistoryItem[] };
    const out: Card[] = [];
    const open = new Map<string, Card>();
    const topic = (u: string) => {
      try {
        const x = new URL(u);
        const q = x.searchParams.get("q") || x.searchParams.get("query") || x.searchParams.get("search_query");
        if (q) return { key: `q:${q.toLowerCase().trim()}`, title: `“${q.trim().slice(0, 60)}”` };
        const h = x.hostname.replace(/^www\./, "");
        return { key: `h:${h}`, title: h };
      } catch {
        return { key: "other", title: "Other pages" };
      }
    };
    // newest first; a topic keeps collecting while visits are less than 3 hours apart
    for (const it of items) {
      const t = topic(it.url);
      const c = open.get(t.key);
      if (c && c.pages[c.pages.length - 1].at - it.at < 3 * 3600_000) {
        if (!c.pages.some((p) => p.url === it.url)) c.pages.push(it);
        continue;
      }
      const n = { key: `${t.key}|${it.at}`, title: t.title, site: it.url, at: it.at, pages: [it] };
      open.set(t.key, n);
      out.push(n);
    }
    return out.filter((c) => c.pages.length > 1).slice(0, 40);
  }, [items]);
  if (!cards.length) return <p className="cr-empty !mt-[22vh]">Visit a few pages on the same topic and they show up here together</p>;
  return (
    <div className="mx-auto max-w-[960px]">
      {cards.map((c) => (
        <section key={c.key} className="cr-hist-card">
          <div className="flex items-center gap-3 px-5 pb-2 pt-4">
            <Favicon url={c.site} size={20} />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[15px] font-medium">{c.title}</span>
              <span className="block text-[12px] text-fg/55">{`${c.pages.length} pages · ${dayName(c.at)}, ${new Date(c.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`}</span>
            </span>
            <button className="cr-btn" onClick={() => c.pages.slice(0, 10).forEach((p) => invoke("tab_new", { url: p.url, background: true }))}>
              Open all
            </button>
          </div>
          {c.pages.slice(0, 5).map((it) => (
            <div key={it.id} className="cr-hist-row">
              <Favicon url={it.url} size={16} />
              <button className="cr-hist-title" title={it.url} onClick={(e) => (e.ctrlKey ? invoke("tab_new", { url: it.url, background: true }) : invoke("go", { input: it.url }))}>
                <span className="truncate">{it.title || it.url}</span>
                <span className="cr-hist-site">{hostOf(it.url)}</span>
              </button>
            </div>
          ))}
          {c.pages.length > 5 && <p className="px-5 pb-3 pt-1 text-[12px] text-fg/50">{`and ${c.pages.length - 5} more`}</p>}
        </section>
      ))}
    </div>
  );
}
