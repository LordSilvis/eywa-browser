import { useState } from "react";
import { BookmarkSimple, Check, PencilSimple, Trash } from "@phosphor-icons/react";
import { hostOf, invoke, type Bookmark } from "@/lib/api";
import { useBookmarks } from "@/lib/hooks";
import { Favicon } from "@/lib/ui";
import { PageShell } from "./Pages";

export function BookmarksPage() {
  const all = useBookmarks();
  const [q, setQ] = useState("");
  const list = all.filter((b) => !q.trim() || `${b.title} ${b.url}`.toLowerCase().includes(q.trim().toLowerCase()));
  const [edit, setEdit] = useState<Bookmark | null>(null);
  return (
    <PageShell title="Bookmarks" sub="Star a page (Ctrl+D) and it shows up here and in the bar under the address bar." icon={<BookmarkSimple size={22} />} search={{ value: q, set: setQ, placeholder: "Search bookmarks" }}>
      {!list.length && <p className="py-16 text-center text-[14px] text-fg/40">{q ? "Nothing found." : "No bookmarks yet."}</p>}
      {list.length > 0 && (
        <div className="card p-1.5">
          {list.map((b) =>
            edit?.id === b.id ? (
              <form
                key={b.id}
                className="flex flex-wrap items-center gap-2 p-2"
                onSubmit={async (e) => {
                  e.preventDefault();
                  await invoke("bookmark_edit", { id: b.id, title: edit.title, url: edit.url });
                  setEdit(null);
                }}
              >
                <input className="field min-w-[180px] flex-1" value={edit.title} onChange={(e) => setEdit({ ...edit, title: e.target.value })} placeholder="Name" autoFocus />
                <input className="field min-w-[220px] flex-[2]" value={edit.url} onChange={(e) => setEdit({ ...edit, url: e.target.value })} placeholder="https://" />
                <button className="btn primary" type="submit">
                  <Check size={15} /> Save
                </button>
              </form>
            ) : (
              <div key={b.id} className="group row cursor-pointer" onClick={(e) => (e.ctrlKey ? invoke("tab_new", { url: b.url, background: true }) : invoke("go", { input: b.url }))}>
                <Favicon url={b.url} size={16} />
                <span className="min-w-0 flex-1 truncate text-[13.5px]">
                  {b.title || b.url}
                  <span className="ml-2 text-fg/35">{hostOf(b.url)}</span>
                </span>
                <button
                  className="ib !h-7 !w-7 opacity-0 group-hover:opacity-100"
                  title="Edit"
                  onClick={(e) => {
                    e.stopPropagation();
                    setEdit(b);
                  }}
                >
                  <PencilSimple size={14} />
                </button>
                <button
                  className="ib !h-7 !w-7 opacity-0 group-hover:opacity-100"
                  title="Delete"
                  onClick={(e) => {
                    e.stopPropagation();
                    invoke("bookmark_delete", { id: b.id });
                  }}
                >
                  <Trash size={14} />
                </button>
              </div>
            ),
          )}
        </div>
      )}
    </PageShell>
  );
}
