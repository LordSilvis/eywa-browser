// tabs in a row above the toolbar (the default layout)
import { useRef, useState } from "react";
import { Detective, SpeakerHigh, SpeakerSlash } from "@phosphor-icons/react";
import { invoke, tabTitle, type Tab } from "@/lib/api";
import { openPanel } from "@/lib/panel";
import { Favicon } from "@/lib/ui";
import { IClose, IPlus } from "@/lib/icons";

export function TabIcon({ t, size = 16 }: { t: Tab; size?: number }) {
  if (t.private && t.url.startsWith("eywa://")) return <Detective size={size} weight="fill" className="text-[#c9a2ff]" />;
  // a sleeping tab (memory saver) looks faded
  return (
    <span className={t.asleep ? "opacity-40 grayscale" : ""} title={t.asleep ? "Sleeping to save memory" : undefined}>
      <Favicon url={t.url} src={t.favicon} size={size} />
    </span>
  );
}

/** right-click on a tab (the menu lives in the popup layer so it can reach over the page) */
export function tabMenu(e: React.MouseEvent, t: Tab, workspaces = 1) {
  e.preventDefault();
  openPanel({ kind: "tabmenu", tab: t }, new DOMRect(e.clientX, e.clientY - 6, 0, 0), 230, 352 + Math.max(0, workspaces - 1) * 34, "left");
}

export function TabStrip({ tabs, active, onDrag, split, workspaces }: { tabs: Tab[]; active: number | null; onDrag: (e: React.MouseEvent) => void; split: [number, number] | null; workspaces: number }) {
  const [dragId, setDragId] = useState<number | null>(null);
  const strip = useRef<HTMLDivElement>(null);

  // drop: work out the new place from where the mouse is over the row
  const drop = (e: React.DragEvent) => {
    if (dragId == null || !strip.current) return;
    const els = [...strip.current.querySelectorAll<HTMLElement>("[data-tab]")];
    let to = els.findIndex((el) => e.clientX < el.getBoundingClientRect().left + el.offsetWidth / 2);
    if (to < 0) to = els.length - 1;
    invoke("tab_move", { id: dragId, to });
    setDragId(null);
  };

  return (
    <div ref={strip} data-tabstrip className="flex min-w-0 flex-1 items-end gap-px self-stretch pl-2 pt-1.5" onMouseDown={onDrag} onDragOver={(e) => e.preventDefault()} onDrop={drop}>
      {tabs.map((t) => (
        <div
          key={t.id}
          data-tab
          draggable
          onDragStart={() => setDragId(t.id)}
          onDragEnd={() => setDragId(null)}
          onClick={() => invoke("tab_activate", { id: t.id })}
          onMouseDown={(e) => e.button === 1 && e.preventDefault()}
          onAuxClick={(e) => e.button === 1 && invoke("tab_close", { id: t.id })}
          onContextMenu={(e) => tabMenu(e, t, workspaces)}
          title={tabTitle(t)}
          data-nodrag
          className={`htab ${t.id === active || (split?.includes(t.id) && split.includes(active ?? -1)) ? "on" : ""} ${split?.includes(t.id) ? "split" : ""} ${t.private ? "private" : ""} ${dragId === t.id ? "opacity-50" : ""}`}
          style={t.pinned ? { flex: "0 0 42px", justifyContent: "center", padding: 0 } : { flex: "1 1 220px", maxWidth: 236, minWidth: t.id === active ? 90 : 44 }}
        >
          <span className="grid h-4 w-4 shrink-0 place-items-center">
            <TabIcon t={t} />
          </span>
          {!t.pinned && (
            <>
              <span className="min-w-0 flex-1 truncate text-[12.5px]">{tabTitle(t)}</span>
              {(t.audible || t.muted) && (
                <button
                  className="ib !h-6 !w-6 shrink-0"
                  title={t.muted ? "Unmute tab" : "Mute tab"}
                  onClick={(e) => {
                    e.stopPropagation();
                    invoke("tab_mute", { id: t.id, muted: !t.muted });
                  }}
                >
                  {t.muted ? <SpeakerSlash size={13} /> : <SpeakerHigh size={13} />}
                </button>
              )}
              <button
                className="ib x !h-6 !w-6 shrink-0 !rounded-full"
                title="Close tab (Ctrl+W)"
                onClick={(e) => {
                  e.stopPropagation();
                  invoke("tab_close", { id: t.id });
                }}
              >
                <IClose size={13} />
              </button>
            </>
          )}
          {t.loading && <span className="tab-load" />}
        </div>
      ))}
      <button className="ib mb-0.5 ml-1 shrink-0 !rounded-full" title="New tab (Ctrl+T)" data-nodrag onClick={() => invoke("tab_new", {})}>
        <IPlus size={16} />
      </button>
    </div>
  );
}
