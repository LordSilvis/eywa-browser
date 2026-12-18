// eywa://flags, laid out like chrome://flags: a warning on top, every experiment with its description, the
// systems it's on, its #name, and default / enabled / disabled. a bar at the bottom to relaunch once something changed
import { useEffect, useState } from "react";
import { inElectron, invoke } from "@/lib/api";
import { CrToolbar } from "./CrToolbar";

type Flag = { id: string; name: string; desc: string; os: string[]; canDisable: boolean; state: string; supported: boolean; changed: boolean };
const OSN: Record<string, string> = { windows: "Windows", mac: "Mac", linux: "Linux" };

export function FlagsPage() {
  const [flags, setFlags] = useState<Flag[] | null>(null);
  const [q, setQ] = useState("");
  useEffect(() => {
    if (inElectron) invoke<Flag[]>("flags_get").then(setFlags).catch(() => setFlags([]));
    // a #name in the address (eywa://flags#smooth-scrolling) scrolls to that flag
  }, []);
  useEffect(() => {
    const id = location.hash.split("#").pop();
    if (flags && id) document.getElementById(`flag-${id}`)?.scrollIntoView({ block: "center" });
  }, [flags]);
  const shown = (flags ?? []).filter((f) => !q.trim() || `${f.name} ${f.desc} ${f.id}`.toLowerCase().includes(q.trim().toLowerCase()));
  const changed = (flags ?? []).some((f) => f.changed);
  return (
    <div className="lib-page cr-flags relative min-h-screen pb-24" style={{ background: "var(--strip)" }}>
      <CrToolbar title="Experiments" search={{ value: q, set: setQ, placeholder: "Search flags" }}>
        {inElectron && (
          <button className="cr-btn" onClick={() => invoke<Flag[]>("flags_reset").then(setFlags)}>
            Reset all
          </button>
        )}
      </CrToolbar>
      <main className="mx-auto max-w-[860px] px-6 pt-6">
        {!inElectron ? (
          <p className="cr-empty">Experiments are in Eywa Chromium (the beta), which runs on the Chromium engine.</p>
        ) : (
          <>
            <div className="cr-flags-warn">
              <p className="text-[15px] font-medium text-[#f28b82]">Experimental features ahead!</p>
              <p className="mt-1.5">
                These switch Chromium's engine itself. They can break pages, use more power or make Eywa Chromium unstable. If something goes wrong, come back here and press “Reset all”. Changes take effect when Eywa Chromium starts again.
              </p>
            </div>
            <h2 className="mb-2 mt-6 text-[14px] font-medium text-fg/70">Available</h2>
            {shown.length === 0 && <p className="py-10 text-center text-[13px] text-fg/50">No matching experiments</p>}
            {shown.map((f) => (
              <div key={f.id} id={`flag-${f.id}`} className={`cr-flag ${f.state !== "default" ? "set" : ""} ${location.hash.endsWith(f.id) ? "hl" : ""}`}>
                <div className="min-w-0 flex-1">
                  <p className="cr-flag-name">{f.name}</p>
                  <p className="cr-flag-desc">
                    {f.desc} – {f.os.map((o) => OSN[o]).join(", ")}
                  </p>
                  <p className="cr-flag-id">#{f.id}</p>
                </div>
                <select
                  className="cr-select"
                  value={f.state}
                  disabled={!f.supported}
                  onChange={(e) => invoke<Flag[]>("flags_set", { id: f.id, state: e.target.value }).then(setFlags)}
                >
                  <option value="default">Default</option>
                  <option value="enabled">Enabled</option>
                  {f.canDisable && <option value="disabled">Disabled</option>}
                </select>
              </div>
            ))}
          </>
        )}
      </main>
      {changed && (
        <div className="cr-flags-bar" style={{ position: "fixed", left: 0, right: 0, bottom: 0 }}>
          <p className="flex-1">Your changes will take effect the next time you relaunch Eywa Chromium.</p>
          <button className="cr-btn primary" onClick={() => invoke("relaunch")}>
            Relaunch
          </button>
        </div>
      )}
    </div>
  );
}
