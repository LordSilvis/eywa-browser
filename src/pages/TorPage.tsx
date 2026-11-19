// eywa://tor — the start page of a private tab with tor, comet style: the sky moving behind, how far tor is
// (top left, like a little toast), one big search, and what tor does (bottom left, can be closed)
import { useEffect, useRef, useState } from "react";
import * as L from "lucide-react";
import { invoke, on } from "@/lib/api";
import { TorMark } from "@/overlay/Overlay";
import { Sky } from "./Welcome";

type Status = { running: boolean; progress: number; ready: boolean; error: string | null; step?: string };

const SEEN = "eywa.tor-info-seen";

export function TorPage() {
  const [st, setSt] = useState<Status | null>(null);
  const [q, setQ] = useState("");
  const [info, setInfo] = useState(() => {
    try {
      return !localStorage.getItem(SEEN);
    } catch {
      return true;
    }
  });
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    invoke<Status>("tor_status").then(setSt).catch(() => {});
    return on<Status>("tor", setSt);
  }, []);
  useEffect(() => {
    if (!st?.ready) return;
    input.current?.focus();
    // opened for a link ("open link in private tab with tor"): go there now that tor is up
    invoke<string | null>("tor_take_next").then((u) => u && invoke("go", { input: u })).catch(() => {});
  }, [st?.ready]);
  const p = st?.progress ?? 0;
  const ready = !!st?.ready;
  return (
    <div className="tor-page relative h-screen overflow-hidden text-[#f3ecff]">
      <div className="absolute inset-0 opacity-80">
        <Sky planets={false} />
      </div>
      <span className="tor-orb tor-orb-a" />
      <span className="tor-orb tor-orb-b" />

      {/* how far tor is */}
      {!ready && (
        <div className="tor-toast welcome-rise absolute left-6 top-6 z-20 flex items-center gap-3 rounded-2xl px-4 py-3">
          {st?.error ? <L.CircleAlert size={18} className="text-red-300" /> : <L.LoaderCircle size={18} className="animate-spin text-[#d6b4ff]" />}
          <div className="min-w-0">
            <p className="text-[13.5px] font-semibold">{st?.error ? "Tor couldn't connect" : `Tor is connecting… ${p}%`}</p>
            <p className="max-w-[260px] truncate text-[12px] text-[#f3ecff]/60">{st?.error ?? st?.step ?? "Starting"}</p>
          </div>
        </div>
      )}
      {ready && (
        <div className="tor-toast welcome-rise absolute left-6 top-6 z-20 flex items-center gap-2.5 rounded-2xl px-4 py-2.5">
          <span className="h-2 w-2 rounded-full bg-[#5ef0b4] shadow-[0_0_10px_#5ef0b4]" />
          <p className="text-[13px] font-medium">Connected to Tor</p>
        </div>
      )}

      <div className="relative z-10 flex h-full flex-col items-center justify-center px-6 pb-16">
        <span className="welcome-rise relative grid place-items-center">
          <span className="tor-halo absolute h-36 w-36 rounded-full" />
          <span className="welcome-float relative grid h-[84px] w-[84px] place-items-center rounded-full bg-[#7d4698]/35 text-[#ecd6ff] ring-1 ring-[#e3b8ff]/30 backdrop-blur-sm">
            <TorMark size={42} />
          </span>
        </span>
        <h1 className="serif welcome-rise mt-8 text-[56px] leading-none" style={{ animationDelay: "0.06s" }}>
          Private with <em className="text-[#d6b4ff]">Tor</em>
        </h1>
        <p className="welcome-rise mt-3 text-[14.5px] text-[#f3ecff]/60" style={{ animationDelay: "0.1s" }}>
          Sites and your internet provider don't see your IP address.
        </p>

        <form
          className="welcome-rise mt-9 w-full max-w-[640px]"
          style={{ animationDelay: "0.16s" }}
          onSubmit={(e) => {
            e.preventDefault();
            const t = q.trim();
            if (!t || !ready) return;
            invoke("go", { input: /^[\w-]+(\.[\w-]+)+(\/.*)?$/.test(t) || /^https?:\/\//.test(t) ? t : `https://duckduckgo.com/?q=${encodeURIComponent(t)}` });
          }}
        >
          <label className={`tor-search flex h-[58px] items-center gap-3 rounded-[20px] px-5 transition ${ready ? "" : "opacity-55"}`}>
            <L.Search size={19} className="text-[#f3ecff]/60" />
            <input ref={input} disabled={!ready} value={q} onChange={(e) => setQ(e.target.value)} placeholder={ready ? "Search privately or type an address" : "Waiting for Tor…"} className="h-full flex-1 bg-transparent text-[16px] text-white outline-none placeholder:text-[#f3ecff]/45" />
            <button type="submit" disabled={!ready} className="grid h-10 w-10 place-items-center rounded-full bg-[#c48bff] text-[#1a0b2a] transition-opacity disabled:opacity-40" title="Search">
              <L.ArrowRight size={18} strokeWidth={2.4} />
            </button>
          </label>
        </form>
        {!ready && (
          <div className="mt-5 h-1 w-full max-w-[640px] overflow-hidden rounded-full bg-white/10">
            <div className="h-full rounded-full bg-gradient-to-r from-[#9b6bff] to-[#e3b8ff] transition-all duration-700" style={{ width: `${Math.max(4, p)}%` }} />
          </div>
        )}
      </div>

      {/* what tor does (once, can be closed) */}
      {info && (
        <div className="tor-toast welcome-rise absolute bottom-6 left-6 z-20 w-[330px] rounded-2xl p-5" style={{ animationDelay: "0.3s" }}>
          <button
            className="absolute right-3 top-3 grid h-7 w-7 place-items-center rounded-full text-[#f3ecff]/55 hover:bg-white/10 hover:text-white"
            title="Close"
            onClick={() => {
              setInfo(false);
              try {
                localStorage.setItem(SEEN, "1");
              } catch {
                /* fine */
              }
            }}
          >
            <L.X size={14} />
          </button>
          <p className="pr-6 text-[14px] font-semibold">Private tab with Tor</p>
          <p className="mt-2 text-[12.5px] leading-relaxed text-[#f3ecff]/65">
            Eywa keeps nothing from this tab, and the Tor network hides your real IP address from the sites you visit. Extensions are off here. Pages load slower, and sites can still tell Eywa apart more easily than the Tor Browser: if your safety depends on staying anonymous, use the Tor Browser.
          </p>
        </div>
      )}
    </div>
  );
}
