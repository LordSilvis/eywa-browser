// the four ways eywa can lay out its frame, with a small drawing of each
import { useState } from "react";
import type { Settings } from "./api";

export const LAYOUTS: { id: Settings["tabs"]; name: string; hint: string }[] = [
  { id: "top", name: "Tabs on top", hint: "The classic. Tabs above the address bar." },
  { id: "side", name: "Tabs on the left", hint: "A tab list down the side, room for long names." },
  { id: "right", name: "Tabs on the right", hint: "Same list, other side. Nice on wide screens." },
  { id: "single", name: "One row", hint: "Address bar and tabs share one slim bar." },
];

const bar = "rgb(var(--fg) / 0.14)";
const on = "var(--accent)";

/** a real screenshot of eywa in that layout (falls back to the little drawing if it can't load) */
export function LayoutPreview({ id, h = 92 }: { id: Settings["tabs"]; h?: number }) {
  const [bad, setBad] = useState(false);
  if (bad) return <LayoutDrawing id={id} h={h} />;
  return (
    <div className="layout-shot overflow-hidden rounded-md" style={{ height: h }}>
      <img src={`/previews/layout-${id}.jpg`} alt="" draggable={false} onError={() => setBad(true)} className="h-full w-full object-cover object-left-top" />
    </div>
  );
}

/** a tiny browser window drawn with boxes */
function LayoutDrawing({ id, h = 92 }: { id: Settings["tabs"]; h?: number }) {
  const list = (
    <div className="flex w-[30%] flex-col gap-[3px] p-[5px]" style={{ background: "rgb(var(--fg) / 0.05)" }}>
      {[0, 1, 2, 3].map((i) => (
        <span key={i} className="h-[7px] rounded-[2px]" style={{ background: i === 1 ? on : bar }} />
      ))}
    </div>
  );
  const page = <div className="m-[5px] mt-0 flex-1 rounded-[3px]" style={{ background: "rgb(var(--fg) / 0.07)" }} />;
  const address = (w = "auto") => <div className="m-[5px] h-[7px] rounded-full" style={{ background: bar, width: w }} />;
  return (
    <div className="flex overflow-hidden rounded-md" style={{ height: h, background: "rgb(var(--fg) / 0.04)", flexDirection: id === "right" ? "row-reverse" : "row" }}>
      {(id === "side" || id === "right") && list}
      <div className="flex min-w-0 flex-1 flex-col">
        {id === "top" && (
          <div className="flex h-[12px] items-end gap-[3px] px-[5px]">
            {[0, 1, 2].map((i) => (
              <span key={i} className="h-[8px] w-[22%] rounded-t-[2px]" style={{ background: i === 0 ? on : bar }} />
            ))}
          </div>
        )}
        {id === "single" ? (
          <div className="flex items-center gap-[3px] pr-[5px]">
            {address("38%")}
            {[0, 1, 2].map((i) => (
              <span key={i} className="h-[7px] flex-1 rounded-[2px]" style={{ background: i === 0 ? on : bar }} />
            ))}
          </div>
        ) : (
          address()
        )}
        {page}
      </div>
    </div>
  );
}
