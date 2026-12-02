// "make eywa look like the browser you come from": the browser style (tabs, address bar, page edges, motion)
// plus its colours, in the dark or light version, whichever the theme is now
import type { Settings } from "./api";
import { customOf, STYLES, type StyleId } from "./custom";
import { THEMES, setLook, type NtLayout } from "./themes";

/** the new tab each browser style comes with (the page you see when you open a tab) */
const NEWTAB: Partial<Record<StyleId, NtLayout>> = { brave: "photo", chrome: "chrome", vivaldi: "chrome", firefox: "firefox", tor: "firefox", librewolf: "firefox", edge: "edge" };

export function lookLike(s: Settings, id: StyleId): Partial<Settings> | null {
  const st = STYLES.find((x) => x.id === id);
  if (!st) return null;
  const c = customOf(s);
  const light = THEMES.find((t) => t.id === s.theme)?.fg === "24 26 32";
  const theme = st.themes ? (light ? st.themes.light : st.themes.dark) : null;
  setLook({ layout: NEWTAB[id] ?? "theme" });
  return { custom: { ...c, ...st.set, ...(theme ? { accent: null } : {}), style: st.id }, ...(st.layout ? { tabs: st.layout } : {}), ...(theme ? { theme } : {}) };
}

/** which style fits a browser found on the pc */
export function styleFor(browserKey: string): StyleId | null {
  const k = browserKey.split(":")[0];
  if (k === "brave" || k === "firefox" || k === "zen" || k === "chrome" || k === "comet" || k === "arc" || k === "vivaldi" || k === "edge" || k === "safari") return k;
  if (k === "opera" || k === "operagx") return "opera";
  if (k === "chromium") return "chrome";
  if (k === "duckduckgo" || k === "ddg") return "duckduckgo";
  if (k === "tor" || k === "torbrowser") return "tor";
  if (k === "librewolf") return "librewolf";
  return null;
}
