import { CrIcon } from "@/lib/crIcons";
// tabs in a row above the toolbar (the default layout)
import { useReorder } from "./reorder";
import { useTabMotion } from "./motion";
import { useEffect, useRef } from "react";
import { Detective } from "@phosphor-icons/react";
import { invoke, tabTitle, type Tab, type TabGroup, crLook } from "@/lib/api";
import { groupHex } from "./groups";
import { openPanel } from "@/lib/panel";
import { cardEnter, cardHide, cardLeave, groupEnter } from "./tabcard";
import { usePrivateWindow, useTorWindow } from "@/lib/privateWindow";
import { TorMark } from "@/overlay/Overlay";
import { useSettings } from "@/lib/hooks";
import { LayoutGrid, VenetianMask } from "lucide-react";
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

/** the sound button on a tab: a speaker whose waves move while it plays, crossed out when muted (brave style) */
function AudioIcon({ muted }: { muted: boolean }) {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M11 5 6 9H3v6h3l5 4z" />
      {muted ? (
        <path d="M22 9l-6 6M16 9l6 6" />
      ) : (
        <>
          <path d="M15.5 8.5a5 5 0 0 1 0 7" />
          <path d="M19 5a10 10 0 0 1 0 14" />
        </>
      )}
    </svg>
  );
}

/** right-click on a tab (the menu lives in the popup layer so it can reach over the page) */
export function tabMenu(e: React.MouseEvent, t: Tab, workspaces = 1) {
  e.preventDefault();
  openPanel({ kind: "tabmenu", tab: t }, new DOMRect(e.clientX, e.clientY - 6, 0, 0), crLook() ? 290 : 230, 386 + Math.max(0, workspaces - 1) * 34, "left");
}

/** the coloured label in front of a group's tabs: click folds / unfolds, right-click edits */
export function GroupChip({ g, count, vertical = false, tabs = [] }: { g: TabGroup; count: number; vertical?: boolean; tabs?: Tab[] }) {
  return (
    <button
      onMouseEnter={(e) => g.collapsed && tabs.length > 0 && groupEnter(e, g, tabs.map((t) => ({ id: t.id, title: tabTitle(t), url: t.url })))}
      onMouseLeave={cardLeave}
      data-nodrag
      className={`grp-chip ${g.collapsed ? "folded" : ""} ${vertical ? "vertical" : ""} ${g.name ? "" : "dot"}`}
      style={{ ["--grp" as string]: groupHex(g.color) }}
      title={`${g.name || "Unnamed group"} · ${count} tab${count === 1 ? "" : "s"} · click to ${g.collapsed ? "open" : "fold"}, right-click to edit`}
      onClick={(e) => {
        e.stopPropagation();
        invoke("group_set", { id: g.id, collapsed: !g.collapsed });
      }}
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
        openPanel({ kind: "groupmenu", group: g }, e.currentTarget, 290, 292, "left");
      }}
    >
      {g.name ? <span className="grp-name">{g.name}</span> : !g.collapsed && <span className="grp-name">{count}</span>}
      {g.collapsed && <span className="grp-count">{count}</span>}
    </button>
  );
}

export function TabStrip({ tabs, active, onDrag, split, workspaces, groups = [], groupsBtn = true }: { tabs: Tab[]; active: number | null; onDrag: (e: React.MouseEvent) => void; split: [number, number] | null; workspaces: number; groups?: TabGroup[]; groupsBtn?: boolean }) {
  const gOf = (id?: number | null) => (id ? groups.find((g) => g.id === id) : undefined);
  const pinned = new Set(tabs.filter((t) => t.pinned).map((t) => t.id));
  const pw = usePrivateWindow();
  const tor = useTorWindow();
  const [settings] = useSettings();
  // closing / opening animations (any way a tab closes: it shrinks away in its spot)
  const shown = useTabMotion(tabs);
  const close = (id: number) => {
    cardHide();
    invoke("tab_close", { id });
  };
  const r = useReorder(
    tabs.map((t) => t.id),
    "x",
    (id, target) => invoke("tab_move", { id, target }),
    (id) => pinned.has(id),
    // eywa chromium: a tab pulled down onto the right half of the page opens next to the one you're on (split view)
    (id, x) => {
      if (!crLook() || id === active || x < window.innerWidth / 2) return false;
      invoke("tab_split", { other: id }).catch(() => {});
      return true;
    },
  );

  const scroller = useRef<HTMLDivElement>(null);
  // the tab you're on stays in view
  useEffect(() => {
    const el = scroller.current;
    if (!el || el.scrollWidth <= el.clientWidth) return;
    el.querySelector<HTMLElement>(".htab.on")?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [active, tabs.length]);
  return (
    <div
      data-tabstrip
      className="flex min-w-0 flex-1 items-end gap-px self-stretch pl-2 pt-1.5"
      onMouseDown={onDrag}
      // eywa chromium: right-click on the free part of the tab bar opens chromium's tab strip menu
      onContextMenu={(e) => {
        if (!crLook() || (e.target as HTMLElement).closest("[data-tab]")) return;
        e.preventDefault();
        openPanel({ kind: "stripmenu" }, new DOMRect(e.clientX, e.clientY - 6, 0, 0), 300, 190, "left");
      }}
    >
      {pw && !crLook() && (
        <span className="pw-chip mb-[7px] mr-1.5 flex h-7 shrink-0 items-center gap-1.5 self-end rounded-full pl-2 pr-3 text-[12px] font-medium" title="Private window: nothing from this window is saved">
          {tor ? <TorMark size={14} /> : <VenetianMask size={14} />} {tor ? "Tor" : "Private"}
        </span>
      )}
      {/* the groups list sits at the start of the bookmarks bar (like brave); here only when that bar is off */}
      {groupsBtn && groups.length > 0 && (
        <button
          className="ib grp-btn mb-0.5 mr-1 shrink-0 !rounded-xl"
          title="Tab groups"
          data-nodrag
          onClick={(e) => openPanel({ kind: "groups" }, e.currentTarget, 300, 120 + groups.length * 44, "left")}
        >
          {crLook() ? <CrIcon name="v:tab_groups" size={18} /> : <LayoutGrid size={16} />}
        </button>
      )}
      {/* chromium's scrolling tab strip: once every tab is at its smallest, the tabs scroll (wheel or drag) instead of
          running under the + and the window buttons */}
      <div ref={scroller} className="tab-scroll flex min-w-0 self-stretch" onWheel={(e) => {
        const el = scroller.current;
        if (el && el.scrollWidth > el.clientWidth && Math.abs(e.deltaY) > Math.abs(e.deltaX)) el.scrollLeft += e.deltaY;
      }}>
      {shown.map((t, i) => {
        const g = gOf(t.group);
        const prevG = i > 0 ? shown[i - 1].group : null;
        const chip = g && prevG !== g.id ? <GroupChip key={`g${g.id}`} g={g} count={tabs.filter((x) => x.group === g.id).length} tabs={tabs.filter((x) => x.group === g.id)} /> : null;
        // a folded group shows only its label (and the open tab, if it's in there)
        if (g?.collapsed && t.id !== active && !t.ghost) return chip;
        return [chip, (
        <div
          key={t.id}
          data-tab={t.ghost ? undefined : ""}
          {...(t.ghost ? {} : r.bind(t.id))}
          onClick={() => !t.ghost && !r.justDragged() && invoke("tab_activate", { id: t.id })}
          onMouseEnter={(e) => !t.ghost && (settings?.hover_card ?? true) && cardEnter(e, t, "below", settings?.hover_memory ?? true)}
          onMouseLeave={cardLeave}
          onMouseDown={(e) => {
            cardHide();
            if (e.button === 1) e.preventDefault();
          }}
          onAuxClick={(e) => e.button === 1 && close(t.id)}
          onContextMenu={(e) => tabMenu(e, t, workspaces)}
          data-nodrag
          className={`htab ${g ? "grouped" : ""} ${t.id === active || (split?.includes(t.id) && split.includes(active ?? -1)) ? "on" : ""} ${split?.includes(t.id) ? "split" : ""} ${t.private ? "private" : ""} ${r.dragging === t.id ? "dragging" : ""} ${t.ghost ? "closing" : ""} ${t.fresh ? "opening" : ""}`}
          style={{ ...(t.pinned ? { flex: "0 0 42px", justifyContent: "center", padding: 0 } : { flex: "1 1 220px", maxWidth: 236, minWidth: t.id === active ? 90 : 44 }), ...(g ? { ["--grp" as string]: groupHex(g.color) } : {}), ...r.style(t.id) }}
        >
          {g && <span className="grp-line" />}
          <span className="grid h-4 w-4 shrink-0 place-items-center">
            <TabIcon t={t} />
          </span>
          {!t.pinned && (
            <>
              {/* the sound button sits right after the icon, before the title (like brave) */}
              {(t.audible || t.muted) && (
                <button
                  className={`tab-audio shrink-0 ${t.muted ? "muted" : ""}`}
                  title={t.muted ? "Unmute this tab" : "Mute this tab"}
                  onMouseDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    invoke("tab_mute", { id: t.id, muted: !t.muted });
                  }}
                >
                  <AudioIcon muted={t.muted} />
                </button>
              )}
              <span className="min-w-0 flex-1 truncate text-[12.5px]">{tabTitle(t)}</span>
              <button
                className="ib x !h-6 !w-6 shrink-0 !rounded-full"
                title="Close tab (Ctrl+W)"
                onClick={(e) => {
                  e.stopPropagation();
                  close(t.id);
                }}
              >
                <IClose size={13} />
              </button>
            </>
          )}
          {t.loading && <span className="tab-load" />}
        </div>
        )];
      })}
      </div>
      <button className="ib mb-0.5 ml-1 shrink-0 !rounded-full" title="New tab (Ctrl+T)" data-nodrag onClick={() => invoke("tab_new", {})}>
        <IPlus size={16} />
      </button>
    </div>
  );
}
