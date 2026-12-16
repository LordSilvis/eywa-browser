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
      {!list.length && (
        // a little heap of file types, tumbling a bit (like comet's empty downloads page)
        <div className="dl-empty flex flex-col items-center py-24 text-center">
          <svg width="150" height="150" viewBox="0 0 150 150" aria-hidden className="text-fg/45">
            <g className="dl-empty-a" transform="rotate(8 70 40)">
              <path d="M58 18h18l12 12v28a4 4 0 0 1-4 4H58a4 4 0 0 1-4-4V22a4 4 0 0 1 4-4Z" fill="currentColor" />
              <path d="M76 18v12h12" fill="none" style={{ stroke: "var(--page)" }} strokeWidth="3" />
            </g>
            <g className="dl-empty-b" transform="rotate(32 110 70)">
              <rect x="92" y="52" width="38" height="38" rx="6" fill="currentColor" />
              <path d="m100 82 9-12 6 8 4-5 7 9Z" style={{ fill: "var(--page)" }} />
            </g>
            <g className="dl-empty-c" transform="rotate(-24 42 92)">
              <rect x="24" y="74" width="38" height="38" rx="7" fill="currentColor" />
              <path d="M43 83a10 10 0 1 0 10 10h-8" fill="none" style={{ stroke: "var(--page)" }} strokeWidth="4" strokeLinecap="round" />
            </g>
            <g className="dl-empty-d" transform="rotate(-8 90 122)">
              <rect x="70" y="108" width="40" height="30" rx="4" fill="currentColor" />
              <path d="M70 108l6-8h8l-6 8m6 0 6-8h8l-6 8m6 0 6-8h4v8" fill="currentColor" />
            </g>
          </svg>
          <p className="mt-4 text-[15px] text-fg/55">Downloaded files show up here</p>
        </div>
      )}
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
