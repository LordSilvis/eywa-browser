import { useState } from "react";
import { BookmarkSimple, Check, PencilSimple, Trash } from "@phosphor-icons/react";
import { crLook, hostOf, inElectron, invoke, type Bookmark } from "@/lib/api";
import { useBookmarkFolders, useBookmarks } from "@/lib/hooks";
import { Favicon } from "@/lib/ui";
import { CrIcon } from "@/lib/crIcons";
import { CrShell } from "./CrToolbar";
import { PageShell } from "./Pages";

export function BookmarksPage() {
  return inElectron && crLook() ? <CrBookmarks /> : <OwnBookmarks />;
}

/** chromium's bookmark manager (eywa chromium): the folders on the left, the open folder's folders and bookmarks
 * in one card, a ⋮ menu per row (edit, move, delete), "add new folder" up top */
function CrBookmarks() {
  const all = useBookmarks();
  const folders = useBookmarkFolders();
  const [q, setQ] = useState("");
  // eywa://bookmarks/<folder> opens that folder (the new tab's folder chips)
  const [at, setAt] = useState(() => {
    try {
      return decodeURIComponent(location.hash.split("/bookmarks/")[1] ?? "");
    } catch {
      return "";
    }
  }); // "" = bookmarks bar
  const [menu, setMenu] = useState<string | null>(null);
  const [edit, setEdit] = useState<{ kind: "bm"; b: Bookmark } | { kind: "folder"; id: number | null; name: string } | null>(null);
  const [err, setErr] = useState("");
  const known = new Set(folders.map((f) => f.name));
  const where = (b: Bookmark) => (b.folder && known.has(b.folder) ? b.folder : "");
  const needle = q.trim().toLowerCase();
  const list = needle ? all.filter((b) => `${b.title} ${b.url}`.toLowerCase().includes(needle)) : all.filter((b) => where(b) === at);
  const subfolders = needle || at ? [] : folders;
  const go = (url: string, bg = false) => (bg ? invoke("tab_new", { url, background: true }) : invoke("go", { input: url }));
  const saveEdit = async () => {
    if (!edit) return;
    setErr("");
    try {
      if (edit.kind === "bm") await invoke("bookmark_edit", { id: edit.b.id, title: edit.b.title.trim(), url: edit.b.url.trim() });
      else if (edit.id == null) await invoke("bookmark_folder_new", { name: edit.name.trim() || "New folder" });
      else await invoke("bookmark_folder_rename", { id: edit.id, name: edit.name.trim() });
      setEdit(null);
    } catch (e) {
      setErr(String(e).replace(/^Error:\s*/, ""));
    }
  };
  return (
    <CrShell
      title="Bookmarks"
      className="cr-bm"
      search={{ value: q, set: setQ, placeholder: "Search bookmarks" }}
      right={
        <button className="cr-btn" onClick={() => setEdit({ kind: "folder", id: null, name: "" })}>
          Add new folder
        </button>
      }
      nav={[
        { id: "", name: "Bookmarks bar", icon: <CrIcon name={at === "" ? "folderOpen" : "folderOpen"} size={20} />, on: !needle && at === "", go: () => (setQ(""), setAt("")) },
        ...folders.map((f) => ({ id: `f${f.id}`, name: f.name, icon: <CrIcon name="folderOpen" size={20} />, on: !needle && at === f.name, go: () => (setQ(""), setAt(f.name)) })),
      ]}
    >
      <div className="mx-auto max-w-[960px]">
        {!list.length && !subfolders.length && <p className="cr-empty !mt-[22vh]">{needle ? "No search results found" : at ? "This folder is empty" : "No bookmarks yet. Star a page (Ctrl+D) and it shows up here."}</p>}
        {(list.length > 0 || subfolders.length > 0) && (
          <section className="cr-hist-card">
            <h2 className="cr-hist-day">{needle ? `Search results for “${q.trim()}”` : at || "Bookmarks bar"}</h2>
            {subfolders.map((f) => {
              const n = all.filter((b) => b.folder === f.name).length;
              const k = `f${f.id}`;
              return (
                <div key={k} className="cr-hist-row group" onDoubleClick={() => setAt(f.name)}>
                  <span className="grid w-4 place-items-center text-fg/70">
                    <CrIcon name="folderOpen" size={18} />
                  </span>
                  <button className="cr-hist-title" onClick={() => setAt(f.name)}>
                    <span className="truncate">{f.name}</span>
                    <span className="cr-hist-site">{`${n} bookmark${n === 1 ? "" : "s"}`}</span>
                  </button>
                  <span className="relative">
                    <button className="ib" title="More actions" onClick={() => setMenu(menu === k ? null : k)}>
                      <CrIcon name="v:more_vert" size={20} />
                    </button>
                    {menu === k && (
                      <span className="cr-menu absolute right-0 top-9 z-30 flex w-[220px] flex-col py-1" onMouseLeave={() => setMenu(null)}>
                        <button onClick={() => (setMenu(null), setEdit({ kind: "folder", id: f.id, name: f.name }))}>Rename</button>
                        <button onClick={() => (setMenu(null), all.filter((b) => b.folder === f.name).slice(0, 30).forEach((b) => go(b.url, true)))}>Open all ({n})</button>
                        <button onClick={() => (setMenu(null), invoke("bookmark_folder_delete", { id: f.id }))}>Delete folder (bookmarks stay)</button>
                      </span>
                    )}
                  </span>
                </div>
              );
            })}
            {list.map((b) => {
              const k = `b${b.id}`;
              return (
                <div key={k} className="cr-hist-row group">
                  <Favicon url={b.url} size={16} />
                  <button className="cr-hist-title" title={b.url} onClick={(e) => go(b.url, e.ctrlKey)} onAuxClick={(e) => e.button === 1 && go(b.url, true)}>
                    <span className="truncate">{b.title || b.url}</span>
                    <span className="cr-hist-site">{needle && where(b) ? `${hostOf(b.url)} · ${where(b)}` : hostOf(b.url)}</span>
                  </button>
                  <span className="relative">
                    <button className="ib" title="More actions" onClick={() => setMenu(menu === k ? null : k)}>
                      <CrIcon name="v:more_vert" size={20} />
                    </button>
                    {menu === k && (
                      <span className="cr-menu absolute right-0 top-9 z-30 flex max-h-[320px] w-[240px] flex-col overflow-y-auto py-1" onMouseLeave={() => setMenu(null)}>
                        <button onClick={() => (setMenu(null), setEdit({ kind: "bm", b }))}>Edit</button>
                        <button onClick={() => (setMenu(null), navigator.clipboard.writeText(b.url).catch(() => {}))}>Copy URL</button>
                        <button onClick={() => (setMenu(null), go(b.url, true))}>Open in new tab</button>
                        <span className="cr-menu-sep" />
                        {where(b) !== "" && <button onClick={() => (setMenu(null), invoke("bookmark_move", { id: b.id, folder: "" }))}>Move to Bookmarks bar</button>}
                        {folders
                          .filter((f) => f.name !== where(b))
                          .map((f) => (
                            <button key={f.id} onClick={() => (setMenu(null), invoke("bookmark_move", { id: b.id, folder: f.name }))}>
                              Move to {f.name}
                            </button>
                          ))}
                        <span className="cr-menu-sep" />
                        <button onClick={() => (setMenu(null), invoke("bookmark_delete", { id: b.id }))}>Delete</button>
                      </span>
                    )}
                  </span>
                </div>
              );
            })}
          </section>
        )}
      </div>
      {/* chromium's edit dialog */}
      {edit && (
        <div className="cr-dialog-veil" style={{ position: "fixed", inset: 0, zIndex: 50 }} onMouseDown={(e) => e.target === e.currentTarget && setEdit(null)}>
          <form
            className="cr-dialog"
            role="dialog"
            onSubmit={(e) => {
              e.preventDefault();
              void saveEdit();
            }}
          >
            <h2>{edit.kind === "bm" ? "Edit bookmark" : edit.id == null ? "Add new folder" : "Rename folder"}</h2>
            {edit.kind === "bm" ? (
              <>
                <label className="cr-dialog-label">Name</label>
                <input className="cr-input w-full" autoFocus value={edit.b.title} onChange={(e) => setEdit({ kind: "bm", b: { ...edit.b, title: e.target.value } })} />
                <label className="cr-dialog-label">URL</label>
                <input className="cr-input w-full" value={edit.b.url} onChange={(e) => setEdit({ kind: "bm", b: { ...edit.b, url: e.target.value } })} />
              </>
            ) : (
              <>
                <label className="cr-dialog-label">Name</label>
                <input className="cr-input w-full" autoFocus value={edit.name} placeholder="New folder" onChange={(e) => setEdit({ ...edit, name: e.target.value })} />
              </>
            )}
            {err && <p className="mt-3 text-[13px] text-[#f28b82]">{err}</p>}
            <div className="cr-dialog-buttons">
              <button type="button" className="cr-btn" onClick={() => setEdit(null)}>
                Cancel
              </button>
              <button type="submit" className="cr-btn primary">
                Save
              </button>
            </div>
          </form>
        </div>
      )}
    </CrShell>
  );
}

function OwnBookmarks() {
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
