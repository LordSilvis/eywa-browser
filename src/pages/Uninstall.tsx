// eywa's own uninstaller (eywa.exe --uninstall, what "uninstall" in windows settings opens): comet style,
// asks whether to keep your bookmarks & co., then hands over to the real one
import { useState } from "react";
import * as L from "lucide-react";
import { invoke } from "@/lib/api";
import { CometMark } from "@/lib/ui";
import { Sky } from "./Welcome";

export function Uninstall() {
  const [keep, setKeep] = useState(true);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  return (
    <div className="h-screen p-2" style={{ background: "transparent" }}>
      <div className="relative flex h-full flex-col overflow-hidden rounded-[22px] text-white ring-1 ring-white/10" style={{ background: "radial-gradient(70% 60% at 50% 0%, rgba(34,184,207,.18), transparent 70%), #0d0f11" }}>
        <div className="absolute inset-0 opacity-70">
          <Sky planets={false} />
        </div>
        <div data-tauri-drag-region className="relative z-10 flex h-12 items-center gap-2 px-5">
          <CometMark size={18} />
          <span data-tauri-drag-region className="flex-1 text-[13px] font-semibold">Eywa</span>
          <button className="grid h-8 w-8 place-items-center rounded-full text-white/60 hover:bg-white/10 hover:text-white" title="Close" onClick={() => invoke("uninstall_cancel")}>
            <L.X size={16} />
          </button>
        </div>
        <div className="relative z-10 flex flex-1 flex-col items-center px-10 pb-8 text-center">
          <span className="welcome-rise relative mt-2 grid place-items-center">
            <span className="welcome-halo absolute h-24 w-24 rounded-full" />
            <CometMark size={54} className="welcome-float relative" />
          </span>
          <h1 className="serif welcome-rise mt-6 text-[40px] leading-none" style={{ animationDelay: "0.06s" }}>
            Leaving already?
          </h1>
          <p className="welcome-rise mt-3 max-w-[380px] text-[14px] leading-relaxed text-white/60" style={{ animationDelay: "0.12s" }}>
            Eywa will be removed from this PC. Close it first if it's still open.
          </p>
          <label className="welcome-rise mt-6 flex w-full max-w-[400px] cursor-pointer items-center gap-3 rounded-2xl bg-white/[0.05] px-4 py-3 text-left ring-1 ring-white/10" style={{ animationDelay: "0.18s" }}>
            <input type="checkbox" className="h-4 w-4 accent-[#22b8cf]" checked={keep} onChange={(e) => setKeep(e.target.checked)} />
            <span className="flex-1">
              <span className="block text-[13.5px]">Keep my bookmarks, history and settings</span>
              <span className="block text-[12px] text-white/45">So they're back if you install Eywa again.</span>
            </span>
          </label>
          {err && <p className="mt-3 text-[12.5px] text-red-300">{err}</p>}
          <div className="welcome-rise mt-auto flex items-center gap-3 pt-6" style={{ animationDelay: "0.24s" }}>
            <button className="welcome-ghost h-12 rounded-full px-6 text-[14.5px]" onClick={() => invoke("uninstall_cancel")}>
              Keep Eywa
            </button>
            <button
              className="pill !text-[15px]"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                setErr(null);
                try {
                  await invoke("uninstall_go", { keepData: keep });
                } catch (e) {
                  setErr(String(e));
                  setBusy(false);
                }
              }}
            >
              <span className="pill-c">{busy ? <L.LoaderCircle size={17} className="animate-spin" /> : <L.Trash2 size={17} />}</span>
              {busy ? "Removing…" : "Uninstall"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
