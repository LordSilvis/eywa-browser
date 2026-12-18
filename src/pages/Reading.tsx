// eywa://reading: the reading list (⋮ → cast, save and share → add to reading list). eywa chromium keeps each page
// as one file too, so it opens offline
import { useSettings } from "@/lib/hooks";
import { inElectron, invoke } from "@/lib/api";
import { Favicon } from "@/lib/ui";
import * as L from "lucide-react";
import { PageShell } from "./Pages";

type Item = { url: string; title: string; at: number; file: string | null; read: boolean };

export function ReadingPage() {
  const [s] = useSettings();
  const list = ((s?.custom as { readingList?: Item[] } | undefined)?.readingList ?? []) as Item[];
  const part = (read: boolean) => list.filter((x) => x.read === read);
  const rows = (items: Item[]) => (
    <div className="card p-1.5">
      {items.map((it) => (
        <div key={it.url} className="row group">
          <Favicon url={it.url} size={16} />
          <button className="min-w-0 flex-1 truncate text-left" onClick={() => invoke("reading_open", { url: it.url, offline: false })}>
            {it.title || it.url}
          </button>
          {it.file && (
            <button className="ib" title="Open the saved copy (works offline)" onClick={() => invoke("reading_open", { url: it.url, offline: true })}>
              <L.HardDriveDownload size={16} />
            </button>
          )}
          <button className="ib" title="Remove" onClick={() => invoke("reading_remove", { url: it.url })}>
            <L.X size={15} />
          </button>
        </div>
      ))}
    </div>
  );
  return (
    <PageShell title="Reading list">
      {!inElectron && <p className="py-16 text-center text-fg/50">The reading list is in Eywa Chromium (the beta).</p>}
      {inElectron && !list.length && <p className="py-16 text-center text-fg/50">Pages you add to your reading list appear here. ⋮ → Cast, save and share → Add to reading list.</p>}
      {part(false).length > 0 && (
        <>
          <h2 className="mb-2 mt-2">Unread</h2>
          {rows(part(false))}
        </>
      )}
      {part(true).length > 0 && (
        <>
          <h2 className="mb-2 mt-6">Read</h2>
          {rows(part(true))}
        </>
      )}
    </PageShell>
  );
}
