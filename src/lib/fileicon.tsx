// a downloaded file's icon: windows' own (like brave's list), else the line icon of its type
import { useEffect, useState } from "react";
import * as L from "lucide-react";
import { invoke } from "./api";

// windows' own icon for each file (like brave), asked once per type; the line icon until it's there or if it can't
const winIcons = new Map<string, Promise<string | null>>();
function useWinIcon(path?: string) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    if (!path) return;
    const ext = path.split(".").pop()?.toLowerCase() ?? "";
    const key = ["exe", "lnk", "ico", "msi", "url"].includes(ext) ? path.toLowerCase() : `.${ext}`;
    let p = winIcons.get(key);
    if (!p) {
      p = invoke<string | null>("file_icon", { path }).catch(() => null);
      winIcons.set(key, p);
    }
    let live = true;
    p.then((v) => live && setSrc(v));
    return () => {
      live = false;
    };
  }, [path]);
  return src;
}

export function FileIcon({ name, path, size = 30 }: { name: string; path?: string; size?: number }) {
  const win = useWinIcon(path);
  const [bad, setBad] = useState(false);
  if (win && !bad) return <img src={win} alt="" width={size} height={size} className="shrink-0" style={{ width: size, height: size }} onError={() => setBad(true)} draggable={false} />;
  // windows couldn't give one: the line icons from before, by file type
  const ext = name.split(".").pop()?.toLowerCase() ?? "";
  const p = { size: Math.round(size * 0.62), strokeWidth: 1.6, className: "shrink-0 text-fg/70" };
  const I = ["zip", "rar", "7z", "tar", "gz"].includes(ext)
    ? L.FileArchive
    : ["png", "jpg", "jpeg", "gif", "webp", "svg", "avif"].includes(ext)
      ? L.FileImage
      : ["mp4", "webm", "mov", "mkv"].includes(ext)
        ? L.FileVideo
        : ["mp3", "wav", "ogg", "flac", "m4a"].includes(ext)
          ? L.FileAudio
          : ["exe", "msi"].includes(ext)
            ? L.AppWindow
            : ["pdf", "txt", "doc", "docx", "md"].includes(ext)
              ? L.FileText
              : L.File;
  return (
    <span className="grid shrink-0 place-items-center" style={{ width: size, height: size }}>
      <I {...p} />
    </span>
  );
}
