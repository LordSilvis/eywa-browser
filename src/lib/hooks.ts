import { useEffect, useState } from "react";
import { inElectron, invoke, on, type Bookmark, type Settings, type TabState } from "./api";

export function useTabs(): TabState {
  const [s, setS] = useState<TabState>({ tabs: [], active: null, fullscreen: false, split: null, workspace: 1 });
  useEffect(() => {
    invoke<TabState>("state").then(setS).catch(() => {});
    return on<TabState>("tabs", setS);
  }, []);
  return s;
}

export function useSettings(): [Settings | null, (patch: Partial<Settings>) => void] {
  const [s, setS] = useState<Settings | null>(null);
  useEffect(() => {
    invoke<Settings>("settings_get").then(setS).catch(() => {});
    return on<Settings>("settings", setS);
  }, []);
  const set = (patch: Partial<Settings>) => {
    setS((cur) => {
      if (!cur) return cur;
      const next = { ...cur, ...patch };
      invoke("settings_set", { settings: next }).catch(() => {});
      return next;
    });
  };
  return [s, set];
}

export function useBookmarks(): Bookmark[] {
  const [b, setB] = useState<Bookmark[]>([]);
  useEffect(() => {
    invoke<Bookmark[]>("bookmarks").then(setB).catch(() => {});
    return on<Bookmark[]>("bookmarks", setB);
  }, []);
  return b;
}

/** bookmark folders (eywa chromium): the folders on the bookmarks bar. none in eywa */
export type BookmarkFolder = { id: number; name: string; pos: number };
export function useBookmarkFolders(): BookmarkFolder[] {
  const [f, setF] = useState<BookmarkFolder[]>([]);
  useEffect(() => {
    if (!inElectron) return;
    invoke<BookmarkFolder[]>("bookmark_folders").then(setF).catch(() => {});
    return on<BookmarkFolder[]>("bookmark-folders", setF);
  }, []);
  return f;
}

/** a remote image that hides itself when it can't load */
export function useImgOk(src: string | null | undefined) {
  const [ok, setOk] = useState(true);
  useEffect(() => setOk(true), [src]);
  return [ok && !!src, () => setOk(false)] as const;
}
