// an installed site's own window (eywa chromium): chromium's app title bar in comet's grey. the app's icon and
// name, back and reload, ⋮ with "open in eywa chromium" and "copy link". the window buttons are the system's own
import { useEffect, useState } from "react";
import { invoke, on } from "@/lib/api";
import { CrIcon } from "@/lib/crIcons";
import { Favicon } from "@/lib/ui";

type S = { url: string; title: string; canBack: boolean; icon: string | null };

export function AppBar() {
  const [s, setS] = useState<S | null>(null);
  useEffect(() => {
    document.documentElement.dataset.engine = "chromium";
    document.body.style.background = "#1f2020";
    invoke<S | null>("appbar_state").then(setS).catch(() => {});
    return on<S>("appbar", setS);
  }, []);
  const act = (action: string) => invoke("appbar_action", { action });
  let host = "";
  try {
    host = s ? new URL(s.url).hostname.replace(/^www\./, "") : "";
  } catch {
    /* not yet */
  }
  return (
    <div className="cr-appbar">
      {s?.icon ? <img src={s.icon} alt="" className="h-4 w-4" /> : s ? <Favicon url={s.url} size={16} /> : null}
      <button className="cr-appbar-btn" title="Back" disabled={!s?.canBack} onClick={() => act("back")}>
        <CrIcon name="v:arrow_back" size={16} />
      </button>
      <button className="cr-appbar-btn" title="Reload" onClick={() => act("reload")}>
        <CrIcon name="v:refresh" size={16} />
      </button>
      <span className="cr-appbar-title">{s?.title || host}</span>
      {/* the page covers everything under this bar, so no dropdown: chromium's two app actions as buttons */}
      <button className="cr-appbar-btn" title="Copy link" onClick={() => act("copy")}>
        <CrIcon name="v:link" size={16} />
      </button>
      <button className="cr-appbar-btn" title="Open in Eywa Chromium" onClick={() => act("open")}>
        <CrIcon name="v:open_in_new" size={16} />
      </button>
    </div>
  );
}
