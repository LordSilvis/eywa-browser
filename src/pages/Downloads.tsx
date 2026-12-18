// eywa://downloads, built like chromium's downloads page (chrome/browser/resources/downloads: manager, item):
// the toolbar with search and "clear all", then one card per download, 680 px in the middle, the date above the
// first one of each day. a card: the file's icon, the name (a link once it's done), where it came from, what's
// happening, a progress bar while it runs, and on the right copy link / ⋮ / show in folder / remove
import { useEffect, useState } from "react";
import { L } from "@/lib/crL";
import { bytes, crLook, invoke, on, type Download } from "@/lib/api";
import { CrIcon } from "@/lib/crIcons";
import { FileIcon } from "@/lib/fileicon";
import { CrToolbar } from "./CrToolbar";
import { CometSky } from "@/lib/space";

function dayLabel(at: number) {
  const d = new Date(at);
  const today = new Date();
  const y = new Date(Date.now() - 86_400_000);
  const same = (a: Date, b: Date) => a.toDateString() === b.toDateString();
  if (same(d, today)) return "Today";
  if (same(d, y)) return "Yesterday";
  return d.toLocaleDateString(undefined, { month: "long", day: "numeric", year: d.getFullYear() === today.getFullYear() ? undefined : "numeric" });
}

export function DownloadsPage() {
  const [all, setList] = useState<Download[]>([]);
  const [q, setQ] = useState("");
  const [menu, setMenu] = useState<number | null>(null);
  const cr = crLook();
  const list = all.filter((d) => !q.trim() || `${d.name} ${d.url}`.toLowerCase().includes(q.trim().toLowerCase()));
  useEffect(() => {
    invoke<Download[]>("downloads").then(setList).catch(() => {});
    return on<Download[]>("downloads", setList);
  }, []);
  let lastDay = "";
  return (
    <div className="lib-page cr-downloads relative min-h-screen" style={{ background: "var(--strip)" }}>
      <CometSky className="comet-sky-faint !fixed" />
      <CrToolbar title="Download history" search={{ value: q, set: setQ, placeholder: "Search download history" }}>
        {cr ? (
          <button className="cr-btn" disabled={!all.some((d) => d.state !== "running")} onClick={() => invoke("downloads_clear")}>
            Remove all
          </button>
        ) : (
          <button className="btn" disabled={!all.some((d) => d.state !== "running")} onClick={() => invoke("downloads_clear")}>
            Remove all
          </button>
        )}
      </CrToolbar>
      <main className="relative pb-16">
        {!list.length &&
          (cr ? (
            <div className="cr-dl-empty">
              <CrIcon name={q ? "v:search" : "v:download"} size={64} />
              <p>{q ? "No search results found" : "Files you download appear here"}</p>
            </div>
          ) : (
            <p className="cr-empty">{q ? "No search results found" : "Files you download appear here"}</p>
          ))}
        {list.map((d) => {
          const day = dayLabel(d.at);
          const showDay = day !== lastDay;
          lastDay = day;
          const active = d.state !== "failed";
          const pct = d.total ? Math.min(100, (100 * (d.got ?? 0)) / d.total) : null;
          const from = d.url.replace(/^https?:\/\//, "");
          return (
            <section key={d.id} className="cr-dl">
              {showDay && <h2 className="cr-dl-date">{day}</h2>}
              <div className={`cr-dl-card ${active ? "is-active" : ""}`}>
                <span className="cr-dl-icon">
                  <FileIcon name={d.name} path={d.path} size={32} />
                </span>
                <div className="cr-dl-details">
                  <p className="cr-dl-title">
                    {d.state === "done" ? (
                      <button className="cr-dl-link" title={d.name} onClick={() => invoke("download_open", { path: d.path, reveal: false })}>
                        {d.name}
                      </button>
                    ) : (
                      <span className="cr-dl-name" title={d.name}>
                        {d.name}
                      </span>
                    )}
                    {d.state === "failed" && <span className="cr-dl-tag">{d.deleted ? "Deleted" : "Canceled"}</span>}
                  </p>
                  {d.state === "dangerous" && (
                    <>
                      <p className="cr-dl-desc cr-dl-warntext flex items-center gap-1.5">
                        <CrIcon name="v:warning" size={16} /> {d.danger ?? "This file can harm your device"}
                      </p>
                      <p className="mt-2 flex gap-2">
                        <button className="cr-btn primary !h-8" onClick={() => invoke("download_discard", { id: d.id })}>
                          Delete from device
                        </button>
                        <button className="cr-btn !h-8" onClick={() => invoke("download_keep", { id: d.id })}>
                          Keep dangerous file
                        </button>
                      </p>
                    </>
                  )}
                  {from && d.state === "running" && (
                    <p className="cr-dl-origin" title={d.url}>
                      {from}
                    </p>
                  )}
                  {d.state === "running" && <p className="cr-dl-desc">{d.total ? `${bytes(d.got ?? 0)} of ${bytes(d.total)}` : d.got ? `${bytes(d.got)}` : "Starting…"}</p>}
                  {d.state === "running" && (
                    <span className="cr-progress">
                      <span className={pct == null ? "indet" : ""} style={pct == null ? undefined : { width: `${pct}%` }} />
                    </span>
                  )}
                </div>
                <div className="cr-dl-actions">
                  {d.url && (
                    <button className="ib" title="Copy download link" onClick={() => navigator.clipboard.writeText(d.url).catch(() => {})}>
                      {cr ? <CrIcon name="v:link" size={20} /> : <L.Link size={18} />}
                    </button>
                  )}
                  {d.state === "done" && (
                    <button className="ib" title="Show in folder" onClick={() => invoke("download_open", { path: d.path, reveal: true })}>
                      {cr ? <CrIcon name="folderOpen" size={20} /> : <L.FolderOpen size={18} />}
                    </button>
                  )}
                  <span className={`relative ${d.state === "done" ? "hidden" : ""}`}>
                    <button className="ib" title="More actions" onClick={() => setMenu(menu === d.id ? null : d.id)}>
                      {cr ? <CrIcon name="v:more_vert" size={20} /> : <L.EllipsisVertical size={18} />}
                    </button>
                    {menu === d.id && (
                      <span className="cr-menu absolute right-0 top-9 z-30 flex w-[200px] flex-col py-1" onMouseLeave={() => setMenu(null)}>
                        {d.state === "done" && <button onClick={() => (setMenu(null), invoke("download_open", { path: d.path, reveal: true }))}>Show in folder</button>}
                        {d.state === "running" && <button onClick={() => (setMenu(null), invoke("download_cancel", { id: d.id }).catch(() => {}))}>Cancel</button>}
                        {d.state === "failed" && d.url && <button onClick={() => (setMenu(null), invoke("save_url", { url: d.url }))}>Retry</button>}
                        {d.state !== "running" && <button onClick={() => (setMenu(null), invoke("download_remove", { id: d.id }).catch(() => {}))}>Remove from list</button>}
                      </span>
                    )}
                  </span>
                  {d.state !== "running" && (
                    <button className="ib" title="Remove from history" onClick={() => invoke("download_remove", { id: d.id }).catch(() => {})}>
                      {cr ? <CrIcon name="v:close" size={20} /> : <L.X size={18} />}
                    </button>
                  )}
                </div>
              </div>
            </section>
          );
        })}
      </main>
    </div>
  );
}
