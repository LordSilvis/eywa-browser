// tabs in a row above the toolbar (the default layout)
import { useRef, useState } from "react";
import { useReorder } from "./reorder";
import { Detective } from "@phosphor-icons/react";
import { invoke, tabTitle, type Tab } from "@/lib/api";
import { openPanel } from "@/lib/panel";
import { cardEnter, cardHide, cardLeave } from "./tabcard";
import { usePrivateWindow } from "@/lib/privateWindow";
import { useSettings } from "@/lib/hooks";
import { VenetianMask } from "lucide-react";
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
  openPanel({ kind: "tabmenu", tab: t }, new DOMRect(e.clientX, e.clientY - 6, 0, 0), 230, 386 + Math.max(0, workspaces - 1) * 34, "left");
}

export function TabStrip({ tabs, active, onDrag, split, workspaces }: { tabs: Tab[]; active: number | null; onDrag: (e: React.MouseEvent) => void; split: [number, number] | null; workspaces: number }) {
  const pinned = new Set(tabs.filter((t) => t.pinned).map((t) => t.id));
  const pw = usePrivateWindow();
  const [settings] = useSettings();
  // closing: the tab shrinks and fades first (like brave / comet), then it really goes
  const [closing, setClosing] = useState<number[]>([]);
  const close = (id: number) => {
    cardHide();
    if (closing.includes(id)) return;
    setClosing((c) => [...c, id]);
    setTimeout(() => {
      invoke("tab_close", { id });
      setClosing((c) => c.filter((x) => x !== id));
    }, 170);
  };
  const r = useReorder(
    tabs.map((t) => t.id),
    "x",
    (id, target) => invoke("tab_move", { id, target }),
    (id) => pinned.has(id),
  );

  return (
    <div data-tabstrip className="flex min-w-0 flex-1 items-end gap-px self-stretch pl-2 pt-1.5" onMouseDown={onDrag}>
      {pw && (
        <span className="pw-chip mb-[7px] mr-1.5 flex h-7 shrink-0 items-center gap-1.5 self-end rounded-full pl-2 pr-3 text-[12px] font-medium" title="Private window: nothing from this window is saved">
          <VenetianMask size={14} /> Private
        </span>
      )}
      {tabs.map((t) => (
        <div
          key={t.id}
          data-tab
          {...r.bind(t.id)}
          onClick={() => !r.justDragged() && invoke("tab_activate", { id: t.id })}
          onMouseEnter={(e) => (settings?.hover_card ?? true) && cardEnter(e, t, "below", settings?.hover_memory ?? true)}
          onMouseLeave={cardLeave}
          onMouseDown={(e) => {
            cardHide();
            if (e.button === 1) e.preventDefault();
          }}
          onAuxClick={(e) => e.button === 1 && close(t.id)}
          onContextMenu={(e) => tabMenu(e, t, workspaces)}
          data-nodrag
          className={`htab ${t.id === active || (split?.includes(t.id) && split.includes(active ?? -1)) ? "on" : ""} ${split?.includes(t.id) ? "split" : ""} ${t.private ? "private" : ""} ${r.dragging === t.id ? "dragging" : ""} ${closing.includes(t.id) ? "closing" : ""}`}
          style={{ ...(t.pinned ? { flex: "0 0 42px", justifyContent: "center", padding: 0 } : { flex: "1 1 220px", maxWidth: 236, minWidth: t.id === active ? 90 : 44 }), ...r.style(t.id) }}
        >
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
      ))}
      <button className="ib mb-0.5 ml-1 shrink-0 !rounded-full" title="New tab (Ctrl+T)" data-nodrag onClick={() => invoke("tab_new", {})}>
        <IPlus size={16} />
      </button>
    </div>
  );
}
