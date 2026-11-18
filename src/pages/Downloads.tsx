import { useEffect, useState } from "react";
import { CheckCircle, DownloadSimple, FolderOpen, WarningCircle, CircleNotch } from "@phosphor-icons/react";
import { invoke, on, timeAgo, type Download } from "@/lib/api";
import { PageShell } from "./Pages";

export function DownloadsPage() {
  const [all, setList] = useState<Download[]>([]);
  const [q, setQ] = useState("");
  const list = all.filter((d) => !q.trim() || `${d.name} ${d.url}`.toLowerCase().includes(q.trim().toLowerCase()));
  useEffect(() => {
    invoke<Download[]>("downloads").then(setList).catch(() => {});
    return on<Download[]>("downloads", setList);
  }, []);
  return (
    <PageShell
      title="Downloads"
      sub="Everything downloaded since eywa started."
      icon={<DownloadSimple size={22} />}
      search={{ value: q, set: setQ, placeholder: "Search downloads" }}
      right={
        <button className="btn" disabled={!list.some((d) => d.state !== "running")} onClick={() => invoke("downloads_clear")}>
          Clear list
        </button>
      }
    >
      {!list.length && <p className="py-16 text-center text-[14px] text-fg/40">Nothing downloaded since eywa started.</p>}
      {list.length > 0 && (
        <div className="card p-1.5">
          {list.map((d) => (
            <div key={d.id} className="row group">
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-fg/[0.05]">
                {d.state === "running" ? <CircleNotch size={17} className="animate-spin text-[var(--accent)]" /> : d.state === "done" ? <CheckCircle size={17} className="text-fg/70" /> : <WarningCircle size={17} className="text-red-300/80" />}
              </span>
              <div className="min-w-0 flex-1">
                <button className="block max-w-full truncate text-left text-[13.5px] hover:underline disabled:no-underline" disabled={d.state !== "done"} onClick={() => invoke("download_open", { path: d.path, reveal: false })}>
                  {d.name}
                </button>
                <p className="truncate text-[12px] text-fg/35">
                  {d.state === "running" ? "downloading…" : d.state === "failed" ? "failed" : timeAgo(d.at)} · {d.url.replace(/^https?:\/\//, "").slice(0, 80)}
                </p>
              </div>
              {d.state === "done" && (
                <button className="ib" title="Show in folder" onClick={() => invoke("download_open", { path: d.path, reveal: true })}>
                  <FolderOpen size={16} />
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </PageShell>
  );
}
