import { useEffect, useState } from "react";
import { ShieldCheck, ClockClockwise, X, CircleNotch, Check } from "@phosphor-icons/react";
import { invoke, timeAgo, type ShieldsInfo } from "@/lib/api";
import { useSettings } from "@/lib/hooks";
import { Switch } from "@/lib/ui";
import { PageShell } from "./Pages";

const LISTS = ["EasyList", "EasyPrivacy", "uBlock filters", "uBlock privacy", "uBlock badware", "uBlock unbreak", "uBlock quick fixes", "Peter Lowe's list", "Brave unbreak"];

export function ShieldsPage() {
  const [s, set] = useSettings();
  const [info, setInfo] = useState<ShieldsInfo | null>(null);
  const [busy, setBusy] = useState(false);
  const load = () => invoke<ShieldsInfo>("shields_info", {}).then(setInfo).catch(() => {});
  useEffect(() => {
    load();
  }, [s]);
  if (!s) return null;
  return (
    <PageShell title="Shields" sub="Brave's own ad blocker (adblock-rust) with the same public filter lists." icon={<ShieldCheck size={22} />}>
      <div className="card mb-8">
        <div className="flex items-center gap-4 px-5 py-5">
          <div className="min-w-0 flex-1">
            <p className="text-[15px] text-fg/90">Shields everywhere</p>
            <p className="mt-0.5 text-[12.5px] text-fg/40">Ads, trackers and known bad sites are blocked before they load.</p>
          </div>
          <Switch on={s.shields} onChange={(v) => set({ shields: v })} />
        </div>
        <div className="grid grid-cols-2 border-t border-fg/[0.05]">
          <div className="px-5 py-4">
            <p className="text-[28px] font-semibold tabular-nums tracking-[-0.03em]">{info?.filters ? info.filters.toLocaleString() : "…"}</p>
            <p className="text-[12.5px] text-fg/40">filter rules loaded</p>
          </div>
          <div className="flex items-center justify-between gap-3 border-l border-fg/[0.05] px-5 py-4">
            <div>
              <p className="text-[14px] text-fg/85">{info?.updated ? timeAgo(info.updated * 1000) : "not yet"}</p>
              <p className="text-[12.5px] text-fg/40">lists updated (every day on their own)</p>
            </div>
            <button
              className="btn"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                await invoke("shields_update").catch(() => {});
                setBusy(false);
                load();
              }}
            >
              {busy ? <CircleNotch size={15} className="animate-spin" /> : <ClockClockwise size={15} />} Update now
            </button>
          </div>
        </div>
      </div>

      <h2 className="mb-2 px-1 text-[13px] font-medium text-fg/50">Sites with shields down</h2>
      <div className="card mb-8 p-1.5">
        {!s.shields_off.length && <p className="px-4 py-5 text-[13px] text-fg/40">None. Turn shields off for a site from the shield button in the toolbar.</p>}
        {s.shields_off.map((site) => (
          <div key={site} className="row">
            <span className="flex-1 text-[13.5px]">{site}</span>
            <button className="ib !h-7 !w-7" title="Shields up again" onClick={() => invoke("shields_site", { site, on: true })}>
              <X size={13} />
            </button>
          </div>
        ))}
      </div>

      <h2 className="mb-2 px-1 text-[13px] font-medium text-fg/50">Filter lists</h2>
      <div className="grid grid-cols-2 gap-x-6 gap-y-2.5 px-1 sm:grid-cols-3">
        {LISTS.map((l) => (
          <span key={l} className="flex items-center gap-2 text-[13px] text-fg/70">
            <Check size={14} className="shrink-0 text-[var(--accent)]" />
            {l}
          </span>
        ))}
      </div>
    </PageShell>
  );
}
