// eywa://media?src=…: a song or a video opened straight from a link (.ogg, .mp3, .mp4 …). edge showed a black page
// for some of these; this is eywa's own player in the comet look: the sky behind, the file's name in the serif,
// a big play button, a bar to seek, volume, speed, loop, save and "open the plain file"
import { useEffect, useRef, useState } from "react";
import * as L from "lucide-react";
import { invoke } from "@/lib/api";
import { tr } from "@/lib/i18n";
import { Sky } from "./Welcome";
import { CometMark } from "@/lib/ui";

function srcFromHash() {
  const q = location.hash.split("?")[1] ?? "";
  const src = new URLSearchParams(q).get("src") ?? "";
  // only real web / file addresses: never javascript:, data: … (this page can talk to the browser)
  return /^(https?|file):/i.test(src) ? src : "";
}
function fileName(src: string) {
  try {
    const u = new URL(src);
    return decodeURIComponent(u.pathname.split("/").filter(Boolean).pop() ?? "") || u.hostname;
  } catch {
    return "Media";
  }
}
const VIDEO = /\.(mp4|m4v|webm|mov|ogv)$/i;
const time = (s: number) => {
  if (!Number.isFinite(s)) return "0:00";
  const m = Math.floor(s / 60);
  const h = Math.floor(m / 60);
  const ss = String(Math.floor(s % 60)).padStart(2, "0");
  return h ? `${h}:${String(m % 60).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
};

export function MediaPage() {
  const src = srcFromHash();
  const name = fileName(src);
  const host = (() => {
    try {
      return new URL(src).hostname.replace(/^www\./, "");
    } catch {
      return "";
    }
  })();
  let path = "";
  try {
    path = new URL(src).pathname;
  } catch {
    /* */
  }
  const [video, setVideo] = useState(VIDEO.test(path));
  const ref = useRef<HTMLMediaElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [cur, setCur] = useState(0);
  const [dur, setDur] = useState(0);
  const [vol, setVol] = useState(1);
  const [muted, setMuted] = useState(false);
  const [rate, setRate] = useState(1);
  const [loop, setLoop] = useState(false);
  const [err, setErr] = useState(false);

  useEffect(() => {
    document.title = name;
  }, [name]);
  // space plays / pauses, the arrows jump 5 seconds or change the volume
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const m = ref.current;
      if (!m || (e.target as HTMLElement)?.tagName === "INPUT") return;
      if (e.key === " " || e.key === "k") {
        e.preventDefault();
        if (m.paused) m.play().catch(() => {});
        else m.pause();
      } else if (e.key === "ArrowRight") m.currentTime = Math.min(m.duration || 0, m.currentTime + 5);
      else if (e.key === "ArrowLeft") m.currentTime = Math.max(0, m.currentTime - 5);
      else if (e.key === "ArrowUp") m.volume = Math.min(1, m.volume + 0.1);
      else if (e.key === "ArrowDown") m.volume = Math.max(0, m.volume - 0.1);
      else if (e.key === "m") m.muted = !m.muted;
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, []);

  const bind = {
    src: src || undefined,
    autoPlay: true,
    preload: "auto" as const,
    loop,
    onPlay: () => setPlaying(true),
    onPause: () => setPlaying(false),
    onTimeUpdate: (e: React.SyntheticEvent<HTMLMediaElement>) => setCur(e.currentTarget.currentTime),
    onLoadedMetadata: (e: React.SyntheticEvent<HTMLMediaElement>) => {
      setDur(e.currentTarget.duration);
      // a "song" that turns out to have a picture: show it as a video
      if (!video && (e.currentTarget as HTMLVideoElement).videoWidth > 0) setVideo(true);
    },
    onVolumeChange: (e: React.SyntheticEvent<HTMLMediaElement>) => {
      setVol(e.currentTarget.volume);
      setMuted(e.currentTarget.muted);
    },
    onError: () => setErr(true),
  };
  const m = ref.current;
  const toggle = () => (m?.paused ? m.play().catch(() => {}) : m?.pause());
  const pct = dur ? (cur / dur) * 100 : 0;

  return (
    <div className="media-page relative grid min-h-screen place-items-center overflow-hidden px-6 py-10" style={{ background: "#05060a" }}>
      <div className="absolute inset-0 opacity-90">
        <Sky planets={!video} />
      </div>
      {/* a comet passing now and then, and eywa's name in the corner */}
      <span aria-hidden className="media-comet pointer-events-none absolute" />
      <div className="absolute left-7 top-6 flex items-center gap-2.5 text-white/80">
        <CometMark size={20} />
        <span className="serif text-[22px]">Eywa</span>
      </div>
      <div className="relative w-full max-w-[760px]">
        {video ? (
          <div className="overflow-hidden rounded-[22px] bg-black shadow-[0_40px_120px_-40px_rgba(0,0,0,0.95),0_0_0_1px_rgba(255,255,255,0.08)]">
            <video ref={(el) => void (ref.current = el)} {...bind} controls playsInline className="block max-h-[70vh] w-full bg-black" />
          </div>
        ) : (
          <audio ref={(el) => void (ref.current = el)} {...bind} className="hidden" />
        )}

        <div className="media-card relative mt-6 overflow-hidden rounded-[24px] px-7 pb-6 pt-7 sm:px-9">
          <span aria-hidden className="pointer-events-none absolute -left-24 -top-28 h-64 w-64 rounded-full bg-[#a5c8ff]/[0.12] blur-3xl" />
          <span aria-hidden className="pointer-events-none absolute -bottom-32 -right-20 h-64 w-64 rounded-full bg-[#c9a2ff]/[0.08] blur-3xl" />
          <span aria-hidden className="pointer-events-none absolute inset-x-10 top-0 h-px bg-gradient-to-r from-transparent via-white/45 to-transparent" />
          <div className="flex items-center gap-5">
            {!video && (
              <span className="relative shrink-0">
                {/* rings breathing out of the button while it plays (like the comet buttons on eywa.lol) */}
                {playing && (
                  <>
                    <span aria-hidden className="media-ring" />
                    <span aria-hidden className="media-ring" style={{ animationDelay: "0.9s" }} />
                  </>
                )}
                <button onClick={toggle} title={playing ? tr("Pause") : tr("Play")} className="media-play relative grid h-16 w-16 place-items-center rounded-full bg-white text-black transition active:scale-95">
                  {playing ? <L.Pause size={26} fill="currentColor" strokeWidth={0} /> : <L.Play size={26} fill="currentColor" strokeWidth={0} className="ml-1" />}
                </button>
              </span>
            )}
            <div className="min-w-0 flex-1">
              <p className="truncate font-mono text-[11px] uppercase tracking-[0.2em] text-[#a5c8ff]/80" data-no-tr>
                {host}
              </p>
              <h1 className="serif mt-1 truncate text-[34px] leading-tight text-white" data-no-tr title={name}>
                {name}
              </h1>
            </div>
            {!video && playing && (
              <div aria-hidden className="media-bars flex h-8 items-end gap-[3px]">
                {[0, 1, 2, 3, 4].map((i) => (
                  <span key={i} style={{ animationDelay: `${i * 0.13}s` }} />
                ))}
              </div>
            )}
          </div>

          {err ? (
            <p className="mt-6 rounded-xl border border-red-400/20 bg-red-500/[0.07] px-4 py-3 text-[13.5px] text-red-200">{tr("This file can't be played here. Save it or open the plain file.")}</p>
          ) : (
            !video && (
              <div className="mt-6">
                <div className="media-seek group relative h-2 cursor-pointer rounded-full bg-white/[0.08]" onClick={(e) => {
                  const r = e.currentTarget.getBoundingClientRect();
                  if (m && dur) m.currentTime = ((e.clientX - r.left) / r.width) * dur;
                }}>
                  <span className="absolute inset-y-0 left-0 rounded-full bg-gradient-to-r from-[#6f92d6] via-[#a5c8ff] to-white" style={{ width: `${pct}%` }} />
                  <span className="absolute top-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white opacity-0 shadow-[0_0_12px_rgba(165,200,255,0.8)] transition-opacity group-hover:opacity-100" style={{ left: `${pct}%` }} />
                </div>
                <div className="mt-2 flex justify-between font-mono text-[11.5px] text-white/45" data-no-tr>
                  <span>{time(cur)}</span>
                  <span>{time(dur)}</span>
                </div>
              </div>
            )
          )}

          <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-white/[0.07] pt-5">
            {!video && (
              <>
                <button className="ib" title={muted || vol === 0 ? tr("Unmute") : tr("Mute")} onClick={() => m && (m.muted = !m.muted)}>
                  {muted || vol === 0 ? <L.VolumeX size={17} /> : <L.Volume2 size={17} />}
                </button>
                <input type="range" min={0} max={1} step={0.01} value={muted ? 0 : vol} onChange={(e) => m && ((m.volume = Number(e.target.value)), (m.muted = false))} className="media-range w-28" aria-label={tr("Volume")} />
                <button className={`ib ${loop ? "on-state" : ""}`} title={tr("Repeat")} onClick={() => setLoop(!loop)}>
                  <L.Repeat size={16} />
                </button>
                <button
                  className="h-8 rounded-lg px-2.5 font-mono text-[12px] text-fg/70 hover:bg-fg/10"
                  title={tr("Speed")}
                  onClick={() => {
                    const next = rate >= 2 ? 0.5 : rate + 0.25;
                    setRate(next);
                    if (m) m.playbackRate = next;
                  }}
                >
                  {rate}×
                </button>
              </>
            )}
            <div className="flex-1" />
            <button className="flex h-9 items-center gap-2 rounded-full px-3.5 text-[13px] text-fg/75 hover:bg-fg/10" onClick={() => invoke("go", { input: `${src}#eywa-raw` })}>
              <L.FileAudio size={15} /> {tr("Plain file")}
            </button>
            <button className="flex h-9 items-center gap-2 rounded-full bg-white px-4 text-[13px] font-semibold text-black hover:bg-white/90" onClick={() => invoke("save_url", { url: src }).catch(() => {})}>
              <L.Download size={15} /> {tr("Save")}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
