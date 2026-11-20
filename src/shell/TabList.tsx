import { useRef } from "react";
import { useReorder } from "./reorder";
import { SpeakerHigh, SpeakerSlash, X, Plus } from "@phosphor-icons/react";
import { invoke, tabTitle, type Tab, type TabGroup } from "@/lib/api";
import { GroupChip, TabIcon, tabMenu } from "./TabStrip";
import { groupHex } from "./groups";
import { useTabMotion } from "./motion";

export function TabList({ tabs, active, collapsed, split, workspaces, groups = [] }: { tabs: Tab[]; active: number | null; collapsed: boolean; split: [number, number] | null; workspaces: number; groups?: TabGroup[] }) {
  const gOf = (id?: number | null) => (id ? groups.find((g) => g.id === id) : undefined);
  const pinned = tabs.filter((t) => t.pinned);
  const rest = tabs.filter((t) => !t.pinned);
  const move = (id: number, target: number) => invoke("tab_move", { id, target });
  const r = useReorder(rest.map((t) => t.id), "y", move);
  // a tab that closes (any way) shrinks away in its spot
  const shownRest = useTabMotion(rest);
  const close = (id: number) => invoke("tab_close", { id });
  const rp = useReorder(pinned.map((t) => t.id), collapsed ? "y" : "x", move);
  const seen = useRef(new Set<number>());

  // a tab slides in once, when it first shows up
  const fresh = (id: number) => {
    if (seen.current.has(id)) return false;
    seen.current.add(id);
    return true;
  };

  const ctx = (e: React.MouseEvent, t: Tab) => tabMenu(e, t, workspaces);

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
              <div
                role="button"
                key={t.id}
                title={tabTitle(t)}
                {...rp.bind(t.id)}
                style={rp.style(t.id)}
                onClick={() => !rp.justDragged() && invoke("tab_activate", { id: t.id })}
                onContextMenu={(e) => ctx(e, t)}
                className={`relative grid h-10 place-items-center rounded-xl transition-colors ${t.id === active ? "bg-fg/[0.1] ring-1 ring-fg/10" : "bg-fg/[0.035] hover:bg-fg/[0.07]"}`}
              >
                <TabIcon t={t} size={17} />
                {t.loading && <span className="tab-load !bottom-1 !left-2 !right-2" />}
              </div>
            ))}
          </div>
        )}

        {pinned.length > 0 && rest.length > 0 && !collapsed && <div className="mx-2 mb-2 h-px bg-fg/[0.06]" />}

        <div className="flex flex-col gap-0.5">
          {shownRest.map((t, i) => {
            const g = gOf(t.group);
            const chip = g && (i === 0 || shownRest[i - 1].group !== g.id) ? <GroupChip key={`g${g.id}`} g={g} count={tabs.filter((x) => x.group === g.id).length} vertical /> : null;
            if (g?.collapsed && t.id !== active && !t.ghost) return chip;
            return [chip, (
              <div
                key={t.id}
                {...(t.ghost ? {} : r.bind(t.id))}
                style={{ ...(t.ghost ? {} : r.style(t.id)), ...(g ? { ["--grp" as string]: groupHex(g.color) } : {}) }}
                onMouseDown={(e) => {
                  if (e.button === 1) e.preventDefault();
                }}
                onAuxClick={(e) => e.button === 1 && close(t.id)}
                onClick={() => !t.ghost && !r.justDragged() && invoke("tab_activate", { id: t.id })}
                onContextMenu={(e) => !t.ghost && ctx(e, t)}
                title={collapsed ? tabTitle(t) : t.url.startsWith("eywa://") ? undefined : t.url}
                className={`tab ${g ? "grouped" : ""} ${t.id === active || (split?.includes(t.id) && split.includes(active ?? -1)) ? "on" : ""} ${split?.includes(t.id) ? "split" : ""} ${t.private ? "private" : ""} ${fresh(t.id) ? "tab-enter" : ""} ${collapsed ? "justify-center !px-0" : ""} ${r.dragging === t.id ? "dragging" : ""} ${t.ghost ? "side-tab closing" : ""}`}
              >
                {g && <span className="grp-line" />}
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
                        close(t.id);
                      }}
                    >
                      <X size={13} />
                    </button>
                  </>
                )}
                {t.loading && <span className="tab-load" />}
              </div>
            )];
          })}
        </div>
      </div>
    </div>
  );
}
