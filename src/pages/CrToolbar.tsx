// chromium's page toolbar (cr-toolbar): eywa's logo and the page's name on the left, the search field in the
// middle (as wide as the page's cards), the page's own buttons on the right. used by the pages chromium shows
// without a side list (downloads)
import * as L from "lucide-react";
import { CometMark } from "@/lib/ui";

export function CrToolbar({ title, search, children }: { title: string; search?: { value: string; set: (v: string) => void; placeholder: string }; children?: React.ReactNode }) {
  return (
    <header className="cr-toolbar lib-head sticky top-0 z-20 flex h-[56px] items-center px-4">
      <p className="flex w-[260px] shrink-0 items-center gap-3">
        <CometMark size={22} />
        <span className="text-[20px] font-medium">{title}</span>
      </p>
      {search ? (
        <label className="mx-auto flex h-9 w-full max-w-[680px] items-center gap-2.5 rounded-lg px-3">
          <L.Search size={17} className="text-fg/60" />
          <input value={search.value} onChange={(e) => search.set(e.target.value)} placeholder={search.placeholder} autoFocus className="h-full flex-1 bg-transparent text-[13px] outline-none placeholder:text-fg/50" />
          {search.value && (
            <button className="ib !h-6 !w-6" title="Clear search" onClick={() => search.set("")}>
              <L.X size={14} />
            </button>
          )}
        </label>
      ) : (
        <div className="flex-1" />
      )}
      <div className="flex w-[260px] shrink-0 justify-end gap-2">{children}</div>
    </header>
  );
}

/** a chromium page with its list on the left (history, password manager, task manager): toolbar, list, content */
export function CrShell({ title, search, right, nav, children, className = "" }: { title: string; search?: { value: string; set: (v: string) => void; placeholder: string }; right?: React.ReactNode; nav: { id: string; name: string; icon: React.ReactNode; on?: boolean; out?: boolean; go: () => void }[]; children: React.ReactNode; className?: string }) {
  return (
    <div className={`lib-page cr-shell relative min-h-screen ${className}`} style={{ background: "var(--strip)" }}>
      <CrToolbar title={title} search={search}>
        {right}
      </CrToolbar>
      <div className="flex">
        <nav className="sticky top-[56px] h-[calc(100vh-56px)] w-[266px] shrink-0 py-2.5">
          {nav.map((x) => (
            <button key={x.id} onClick={x.go} className={`row mb-0.5 w-full text-left text-[14px] ${x.on ? "sel" : ""}`}>
              {x.icon} <span className="flex-1">{x.name}</span>
              {x.out && <L.ExternalLink size={15} className="text-fg/50" />}
            </button>
          ))}
        </nav>
        <main className="min-w-0 flex-1 px-8 pb-16 pt-5">{children}</main>
      </div>
    </div>
  );
}
