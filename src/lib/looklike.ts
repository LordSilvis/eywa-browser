// "make eywa look like the browser you come from": the browser style (tabs, address bar, page edges, motion)
// plus its colours, in the dark or light version, whichever the theme is now
import type { Settings } from "./api";
import { customOf, STYLES, type BrowserLook } from "./custom";
import { THEMES } from "./themes";

export function lookLike(s: Settings, id: BrowserLook): Partial<Settings> | null {
  const st = STYLES.find((x) => x.id === id);
  if (!st) return null;
  const c = customOf(s);
  const light = THEMES.find((t) => t.id === s.theme)?.fg === "24 26 32";
  const theme = st.themes ? (light ? st.themes.light : st.themes.dark) : null;
  return { custom: { ...c, ...st.set, ...(theme ? { accent: null } : {}), style: st.id }, ...(st.layout ? { tabs: st.layout } : {}), ...(theme ? { theme } : {}) };
}

/** which style fits a browser found on the pc (edge, opera, vivaldi and arc are chromium: the chrome style) */
export function styleFor(browserKey: string): BrowserLook | null {
  const k = browserKey.split(":")[0];
  if (k === "brave" || k === "firefox" || k === "zen" || k === "chrome" || k === "comet") return k;
  if (["edge", "opera", "operagx", "vivaldi", "arc", "chromium"].includes(k)) return "chrome";
  return null;
}
