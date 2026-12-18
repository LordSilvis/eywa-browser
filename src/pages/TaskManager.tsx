// eywa://taskmanager: chromium's task manager (its new webui one): every tab, extension and part of eywa with how
// much memory and processor it uses right now, sorted by memory, refreshed every 2 seconds. "end process" stops a
// tab that hangs (it shows eywa's crash page, reload brings it back). eywa chromium only: the old eywa's engine
// doesn't tell this per tab
import { useEffect, useState } from "react";
import * as L from "lucide-react";
import { inElectron, invoke } from "@/lib/api";
import { Favicon } from "@/lib/ui";
import { CrToolbar } from "./CrToolbar";
import { CrIcon } from "../lib/crIcons";

type Row = { kind: "tab" | "extension" | "browser" | "system"; title: string; icon: string | null; pid: number; id: number | null; memory: number; cpu: number };
const FILTERS = [
  ["all", "All", "apps"],
  ["tab", "Tabs", "tab"],
  ["extension", "Extensions", "extension"],
  ["eywa", "Eywa", "settings"],
] as const;

const mb = (b: number) => `${(b / 1024 / 1024).toFixed(b < 100 * 1024 * 1024 ? 1 : 0)} MB`;

export function TaskManagerPage() {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [q, setQ] = useState("");
  const [f, setF] = useState<(typeof FILTERS)[number][0]>("all");
  const [sel, setSel] = useState<number | null>(null);
  useEffect(() => {
    if (!inElectron) return setRows([]);
    const load = () => invoke<Row[]>("task_list").then(setRows).catch(() => setRows([]));
    load();
    const t = setInterval(load, 2000);
    return () => clearInterval(t);
  }, []);
  const shown = (rows ?? []).filter((r) => (f === "all" || (f === "eywa" ? r.kind === "browser" || r.kind === "system" : r.kind === f)) && (!q.trim() || r.title.toLowerCase().includes(q.trim().toLowerCase())));
  const total = (rows ?? []).reduce((n, r) => n + r.memory, 0);
  const picked = shown.find((r) => r.pid === sel && r.kind === "tab");
  return (
    <div className="lib-page cr-tasks relative min-h-screen" style={{ background: "var(--strip)" }}>
      <CrToolbar title="Task manager" search={{ value: q, set: setQ, placeholder: "Search tasks" }}>
        <button className="btn primary" disabled={!picked} onClick={() => picked?.id != null && invoke("task_end", { id: picked.id })}>
          End process
        </button>
      </CrToolbar>
      <div className="flex">
        <nav className="sticky top-[56px] h-[calc(100vh-56px)] w-[266px] shrink-0 py-2.5">
          {FILTERS.map(([id, name, icon]) => (
            <button key={id} onClick={() => setF(id)} className={`row mb-0.5 w-full text-left text-[14px] ${f === id ? "sel" : ""}`}>
              <CrIcon name={icon} size={20} /> {name}
            </button>
          ))}
        </nav>
        <main className="min-w-0 flex-1 px-8 pb-16 pt-6">
          {!inElectron && <p className="cr-empty !mt-[20vh]">The task manager is in Eywa Chromium (the beta).</p>}
          {inElectron && (
            <div className="cr-task-card">
              <div className="cr-task-head">
                <span className="flex-1">Task</span>
                <span className="w-[150px] text-right">Memory footprint</span>
                <span className="w-[90px] text-right">CPU</span>
                <span className="w-[90px] text-right">Process ID</span>
              </div>
              {shown.map((r) => (
                <button key={`${r.pid}-${r.id ?? r.title}`} className={`cr-task-row ${sel === r.pid ? "sel" : ""}`} onClick={() => setSel(r.pid)} onDoubleClick={() => r.id != null && invoke("tab_activate", { id: r.id })}>
                  <span className="flex min-w-0 flex-1 items-center gap-3">
                    {r.kind === "tab" ? <Favicon url={r.icon ?? ""} src={r.icon ?? undefined} size={16} /> : r.kind === "extension" ? <CrIcon name="extension" size={16} /> : <L.Cpu size={16} className="text-fg/60" />}
                    <span className="truncate">{r.title}</span>
                  </span>
                  <span className="w-[150px] text-right tabular-nums">{mb(r.memory)}</span>
                  <span className="w-[90px] text-right tabular-nums">{r.cpu.toFixed(1)}</span>
                  <span className="w-[90px] text-right tabular-nums text-fg/55">{r.pid}</span>
                </button>
              ))}
              <div className="cr-task-foot">
                <span className="flex-1">All of Eywa</span>
                <span className="w-[150px] text-right tabular-nums">{mb(total)}</span>
                <span className="w-[180px]" />
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
