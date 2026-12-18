// eywa://player — a media player for files on this pc: music and videos, a playlist, speed, volume,
// loop and shuffle, picture-in-picture for videos. files are played straight from disk, nothing is uploaded
import { useEffect, useRef, useState } from "react";
import * as L from "lucide-react";
import { CometMark } from "@/lib/ui";
import { CometSky } from "@/lib/space";
import { Select } from "@/lib/Select";

type Item = { name: string; url: string; video: boolean; size: number };

const SPEEDS = ["0.5", "0.75", "1", "1.25", "1.5", "1.75", "2"] as const;
const time = (s: number) => (isFinite(s) ? `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}` : "0:00");

export function PlayerPage() {
  const [list, setList] = useState<Item[]>([]);
  const [i, setI] = useState(-1);
  const [playing, setPlaying] = useState(false);
  const [t, setT] = useState(0);
  const [dur, setDur] = useState(0);
  const [vol, setVol] = useState(0.9);
  const [muted, setMuted] = useState(false);
  const [speed, setSpeed] = useState<(typeof SPEEDS)[number]>("1");
  const [loop, setLoop] = useState<"off" | "all" | "one">("all");
  const [shuffle, setShuffle] = useState(false);
  const [drag, setDrag] = useState(false);
  const media = useRef<HTMLVideoElement>(null);
  const file = useRef<HTMLInputElement>(null);
  const cur = list[i];

  const add = (files: FileList | File[]) => {
    const items = Array.from(files)
      .filter((f) => /^(audio|video)\//.test(f.type) || /\.(mp3|m4a|aac|flac|wav|ogg|opus|webm|mp4|m4v|mov|mkv)$/i.test(f.name))
      .map((f) => ({ name: f.name.replace(/\.[^.]+$/, ""), url: URL.createObjectURL(f), video: f.type.startsWith("video/") || /\.(mp4|m4v|mov|mkv|webm)$/i.test(f.name), size: f.size }));
    if (!items.length) return;
    setList((l) => {
      if (i < 0) setI(l.length);
      return [...l, ...items];
    });
  };
  const next = (d = 1) => {
    if (!list.length) return;
    if (shuffle && d > 0 && list.length > 1) {
      let n = i;
      while (n === i) n = Math.floor(Math.random() * list.length);
      return setI(n);
    }
    const n = i + d;
    if (n >= list.length) return loop === "all" ? setI(0) : setPlaying(false);
    setI(Math.max(0, n));
  };

  useEffect(() => {
    const m = media.current;
    if (!m || !cur) return;
    m.src = cur.url;
    m.playbackRate = Number(speed);
    m.play().then(() => setPlaying(true)).catch(() => setPlaying(false));
    document.title = `${cur.name} · Eywa player`;
  }, [cur?.url]);
  useEffect(() => {
    if (media.current) media.current.playbackRate = Number(speed);
  }, [speed]);
  useEffect(() => {
    if (media.current) {
      media.current.volume = vol;
      media.current.muted = muted;
    }
  }, [vol, muted]);
  // keys: space play/pause, arrows seek / volume, n / p next / previous
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const m = media.current;
      if (!m || (e.target as HTMLElement).closest("input")) return;
      if (e.key === " ") (m.paused ? m.play() : m.pause(), e.preventDefault());
      else if (e.key === "ArrowRight") m.currentTime += 5;
      else if (e.key === "ArrowLeft") m.currentTime -= 5;
      else if (e.key === "ArrowUp") setVol((v) => Math.min(1, v + 0.05));
      else if (e.key === "ArrowDown") setVol((v) => Math.max(0, v - 0.05));
      else if (e.key === "n") next(1);
      else if (e.key === "p") next(-1);
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  });

  const toggle = () => {
    const m = media.current;
    if (!m || !cur) return file.current?.click();
    m.paused ? m.play() : m.pause();
  };

  return (
    <div
      className="player relative flex h-screen overflow-hidden text-fg"
      onDragOver={(e) => (e.preventDefault(), setDrag(true))}
      onDragLeave={() => setDrag(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDrag(false);
        add(e.dataTransfer.files);
      }}
    >
      <CometSky className="comet-sky-faint" />
      <span className="player-glow" />
      {/* playlist */}
      <aside className="relative z-10 flex w-[300px] shrink-0 flex-col border-r" style={{ borderColor: "var(--line)" }}>
        <div className="flex h-16 items-center gap-2.5 px-5">
          <CometMark size={20} />
          <span className="flex-1 text-[17px] font-semibold">Player</span>
          <button className="ib" title="Add files" onClick={() => file.current?.click()}>
            <L.Plus size={18} />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-3">
          {list.length === 0 && <p className="px-3 py-6 text-[12.5px] leading-relaxed text-fg/45">Music and videos from your PC go here. Drop them anywhere on this page or use +.</p>}
          {list.map((it, n) => (
            <button key={it.url} onClick={() => setI(n)} className={`row group mb-0.5 w-full text-left ${n === i ? "sel" : ""}`}>
              <span className="grid w-6 shrink-0 place-items-center text-fg/50">{n === i && playing ? <span className="eq"><i /><i /><i /></span> : it.video ? <L.Film size={15} /> : <L.Music size={15} />}</span>
              <span className={`min-w-0 flex-1 truncate text-[13px] ${n === i ? "font-semibold" : ""}`} style={n === i ? { color: "var(--accent)" } : undefined}>
                {it.name}
              </span>
              <span
                role="button"
                title="Remove"
                className="ib !h-6 !w-6 opacity-0 group-hover:opacity-100"
                onClick={(e) => {
                  e.stopPropagation();
                  URL.revokeObjectURL(it.url);
                  setList((l) => l.filter((_, k) => k !== n));
                  if (n < i) setI(i - 1);
                  else if (n === i) setI(list.length > 1 ? Math.min(i, list.length - 2) : -1);
                }}
              >
                <L.X size={12} />
              </span>
            </button>
          ))}
        </div>
      </aside>

      {/* stage + controls */}
      <main className="relative z-10 flex min-w-0 flex-1 flex-col">
        <div className="relative grid min-h-0 flex-1 place-items-center p-8">
          <video
            ref={media}
            className={cur?.video ? "max-h-full max-w-full rounded-2xl shadow-[0_30px_80px_-30px_rgba(0,0,0,0.8)]" : "hidden"}
            onClick={toggle}
            onTimeUpdate={(e) => setT(e.currentTarget.currentTime)}
            onDurationChange={(e) => setDur(e.currentTarget.duration)}
            onPlay={() => setPlaying(true)}
            onPause={() => setPlaying(false)}
            onEnded={() => (loop === "one" && media.current ? (media.current.currentTime = 0, media.current.play()) : next(1))}
          />
          {!cur?.video && (
            <div className="flex flex-col items-center text-center">
              <span className={`player-disc relative grid h-56 w-56 place-items-center rounded-full ${playing ? "spin" : ""}`}>
                <CometMark size={64} />
              </span>
              <p className="mt-8 max-w-[520px] truncate text-[22px] font-semibold">{cur?.name ?? "Nothing playing"}</p>
              <p className="mt-1 text-[13px] text-fg/50">{cur ? "From your PC" : "Add music or videos to start"}</p>
              {!cur && (
                <button className="pill mt-6" onClick={() => file.current?.click()}>
                  <span className="pill-c">
                    <L.FolderOpen size={17} />
                  </span>
                  Open files
                </button>
              )}
            </div>
          )}
          {drag && (
            <div className="absolute inset-4 grid place-items-center rounded-3xl border-2 border-dashed text-[15px]" style={{ borderColor: "var(--accent)", background: "color-mix(in srgb, var(--accent) 8%, transparent)" }}>
              Drop to add to the playlist
            </div>
          )}
        </div>

        <div className="player-bar mx-6 mb-6 rounded-[22px] px-5 py-4">
          <div className="flex items-center gap-3 text-[11.5px] tabular-nums text-fg/55">
            <span className="w-10 text-right">{time(t)}</span>
            <input type="range" className="seek flex-1" min={0} max={dur || 0} step={0.1} value={t} onChange={(e) => media.current && (media.current.currentTime = Number(e.target.value))} style={{ ["--p" as string]: `${dur ? (t / dur) * 100 : 0}%` }} />
            <span className="w-10">{time(dur)}</span>
          </div>
          <div className="mt-3 flex items-center gap-1.5">
            <button className={`ib ${shuffle ? "text-[var(--accent)]" : ""}`} title="Shuffle" onClick={() => setShuffle(!shuffle)}>
              <L.Shuffle size={17} />
            </button>
            <button className="ib" title="Previous (P)" onClick={() => next(-1)}>
              <L.SkipBack size={18} />
            </button>
            <button className="grid h-11 w-11 place-items-center rounded-full" style={{ background: "var(--accent)", color: "var(--page)" }} title="Play / pause (space)" onClick={toggle}>
              {playing ? <L.Pause size={20} fill="currentColor" /> : <L.Play size={20} fill="currentColor" className="ml-0.5" />}
            </button>
            <button className="ib" title="Next (N)" onClick={() => next(1)}>
              <L.SkipForward size={18} />
            </button>
            <button className={`ib ${loop !== "off" ? "text-[var(--accent)]" : ""}`} title={loop === "one" ? "Repeat this one" : loop === "all" ? "Repeat the list" : "No repeat"} onClick={() => setLoop(loop === "off" ? "all" : loop === "all" ? "one" : "off")}>
              {loop === "one" ? <L.Repeat1 size={17} /> : <L.Repeat size={17} />}
            </button>
            <div className="flex-1" />
            <Select value={speed} width={110} options={SPEEDS.map((s) => ({ id: s, name: `${s}×` }))} onChange={setSpeed} />
            <button className="ib" title={muted ? "Sound on" : "Mute"} onClick={() => setMuted(!muted)}>
              {muted || vol === 0 ? <L.VolumeX size={17} /> : vol < 0.5 ? <L.Volume1 size={17} /> : <L.Volume2 size={17} />}
            </button>
            <input type="range" className="seek w-28" min={0} max={1} step={0.01} value={muted ? 0 : vol} onChange={(e) => (setVol(Number(e.target.value)), setMuted(false))} style={{ ["--p" as string]: `${(muted ? 0 : vol) * 100}%` }} />
            {cur?.video && (
              <>
                <button className="ib" title="Mini player (picture in picture)" onClick={() => media.current?.requestPictureInPicture?.().catch(() => {})}>
                  <L.PictureInPicture2 size={17} />
                </button>
                <button className="ib" title="Full screen" onClick={() => media.current?.requestFullscreen?.().catch(() => {})}>
                  <L.Maximize size={16} />
                </button>
              </>
            )}
          </div>
        </div>
      </main>
      <input ref={file} type="file" multiple accept="audio/*,video/*,.mkv,.flac,.opus" hidden onChange={(e) => (e.target.files && add(e.target.files), (e.target.value = ""))} />
    </div>
  );
}
