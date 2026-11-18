import { useRef, useState } from "react";
import { SpeakerHigh, SpeakerSlash, X, Plus } from "@phosphor-icons/react";
import { invoke, tabTitle, type Tab } from "@/lib/api";
import { TabIcon, tabMenu } from "./TabStrip";

export function TabList({ tabs, active, collapsed, split, workspaces }: { tabs: Tab[]; active: number | null; collapsed: boolean; split: [number, number] | null; workspaces: number }) {
  const pinned = tabs.filter((t) => t.pinned);
  const rest = tabs.filter((t) => !t.pinned);
  const [dragId, setDragId] = useState<number | null>(null);
  const [overIdx, setOverIdx] = useState<number | null>(null);
  const seen = useRef(new Set<number>());

  // a tab slides in once, when it first shows up
  const fresh = (id: number) => {
    if (seen.current.has(id)) return false;
    seen.current.add(id);
    return true;
  };

  const ctx = (e: React.MouseEvent, t: Tab) => tabMenu(e, t, workspaces);
  const drop = (to: number) => {
    if (dragId != null) invoke("tab_move", { id: dragId, to });
    setDragId(null);
    setOverIdx(null);
  };

  return (
    <div className="relative min-h-0 flex-1">
      <div className="h-full overflow-y-auto overflow-x-hidden px-3 pb-2">
        <button className={`tab mb-1 w-full !text-fg/60 hover:!text-fg ${collapsed ? "justify-center !px-0" : ""}`} title="New tab (Ctrl+T)" onClick={() => invoke("tab_new", {})}>
          <Plus size={16} />
          {!collapsed && <span className="text-[13.5px]">New tab</span>}
        </button>

        {pinned.length > 0 && (
          <div className={`mb-2 grid gap-1.5 ${collapsed ? "grid-cols-1" : "grid-cols-4"}`}>
            {pinned.map((t) => (
              <button
                key={t.id}
                title={tabTitle(t)}
                onClick={() => invoke("tab_activate", { id: t.id })}
                onContextMenu={(e) => ctx(e, t)}
                className={`relative grid h-10 place-items-center rounded-xl transition-colors ${t.id === active ? "bg-fg/[0.1] ring-1 ring-fg/10" : "bg-fg/[0.035] hover:bg-fg/[0.07]"}`}
              >
                <TabIcon t={t} size={17} />
                {t.loading && <span className="tab-load !bottom-1 !left-2 !right-2" />}
              </button>
            ))}
          </div>
        )}

        {pinned.length > 0 && rest.length > 0 && !collapsed && <div className="mx-2 mb-2 h-px bg-fg/[0.06]" />}

        <div className="flex flex-col gap-0.5">
          {rest.map((t, i) => {
            const index = pinned.length + i;
            return (
              <div
                key={t.id}
                draggable
                onDragStart={() => setDragId(t.id)}
                onDragEnd={() => {
                  setDragId(null);
                  setOverIdx(null);
                }}
                onDragOver={(e) => {
                  e.preventDefault();
                  setOverIdx(index);
                }}
                onDrop={() => drop(index)}
                onMouseDown={(e) => {
                  if (e.button === 1) e.preventDefault();
                }}
                onAuxClick={(e) => e.button === 1 && invoke("tab_close", { id: t.id })}
                onClick={() => invoke("tab_activate", { id: t.id })}
                onContextMenu={(e) => ctx(e, t)}
                title={collapsed ? tabTitle(t) : t.url.startsWith("eywa://") ? undefined : t.url}
                className={`tab ${t.id === active || (split?.includes(t.id) && split.includes(active ?? -1)) ? "on" : ""} ${split?.includes(t.id) ? "split" : ""} ${t.private ? "private" : ""} ${fresh(t.id) ? "tab-enter" : ""} ${collapsed ? "justify-center !px-0" : ""} ${dragId === t.id ? "opacity-40" : ""} ${overIdx === index && dragId !== t.id ? "ring-1 ring-fg/30" : ""}`}
              >
                <span className="relative grid h-4 w-4 shrink-0 place-items-center">
                  <TabIcon t={t} />
                </span>
                {!collapsed && (
                  <>
                    <span className="min-w-0 flex-1 truncate text-[13.5px]">{tabTitle(t)}</span>
                    {(t.audible || t.muted) && (
                      <button
                        className="ib !h-6 !w-6 shrink-0"
                        title={t.muted ? "Unmute tab" : "Mute tab"}
                        onClick={(e) => {
                          e.stopPropagation();
                          invoke("tab_mute", { id: t.id, muted: !t.muted });
                        }}
                      >
                        {t.muted ? <SpeakerSlash size={14} /> : <SpeakerHigh size={14} />}
                      </button>
                    )}
                    <button
                      className="ib x !h-6 !w-6 shrink-0"
                      title="Close tab (Ctrl+W)"
                      onClick={(e) => {
                        e.stopPropagation();
                        invoke("tab_close", { id: t.id });
                      }}
                    >
                      <X size={13} />
                    </button>
                  </>
                )}
                {t.loading && <span className="tab-load" />}
              </div>
            );
          })}
          {/* drop at the end */}
          <div className="h-8" onDragOver={(e) => e.preventDefault()} onDrop={() => drop(tabs.length - 1)} />
        </div>
      </div>
    </div>
  );
}
