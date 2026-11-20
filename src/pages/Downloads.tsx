import { useEffect, useState } from "react";
import { DownloadSimple, FolderOpen } from "@phosphor-icons/react";
import { bytes, invoke, on, timeAgo, type Download } from "@/lib/api";
import { FileIcon } from "@/lib/fileicon";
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
      sub="Everything downloaded since Eywa started."
      icon={<DownloadSimple size={22} />}
      search={{ value: q, set: setQ, placeholder: "Search downloads" }}
      right={
        <button className="btn" disabled={!list.some((d) => d.state !== "running")} onClick={() => invoke("downloads_clear")}>
          Clear list
        </button>
      }
    >
      {!list.length && <p className="py-16 text-center text-[14px] text-fg/40">Nothing downloaded since Eywa started.</p>}
      {list.length > 0 && (
        <div className="card p-1.5">
          {list.map((d) => (
            <div key={d.id} className="row group">
              <span className={`shrink-0 px-1 ${d.state === "failed" ? "opacity-50 grayscale" : ""}`}>
                <FileIcon name={d.name} path={d.path} size={32} />
              </span>
              <div className="min-w-0 flex-1">
                <button className="block max-w-full truncate text-left text-[13.5px] hover:underline disabled:no-underline" disabled={d.state !== "done"} onClick={() => invoke("download_open", { path: d.path, reveal: false })}>
                  {d.name}
                </button>
                {d.state === "running" && d.total ? (
                  <span className="dl-track mt-1.5 block h-[3px] max-w-[420px] overflow-hidden rounded-full">
                    <span className="dl-fill block h-full rounded-full" style={{ width: `${Math.min(100, (100 * (d.got ?? 0)) / d.total)}%` }} />
                  </span>
                ) : null}
                <p className="truncate text-[12px] text-fg/40">
                  <span>{d.state === "running" ? (d.total ? `${bytes(d.got ?? 0)} of ${bytes(d.total)}` : `downloading…`) : d.state === "failed" ? `failed` : timeAgo(d.at)}</span>
                  <span>{` · `}</span>
                  <span data-no-tr>{d.url.replace(/^https?:\/\//, "").slice(0, 80)}</span>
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
