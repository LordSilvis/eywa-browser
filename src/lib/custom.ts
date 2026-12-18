// "make it yours": the look on top of the theme. browser style presets, accent, corners, density,
// tab style, which toolbar buttons show, new tab bits and custom css (like zen's mods).
// kept in settings.custom so every eywa window and page gets the same
import type { Settings } from "./api";

export type TabStyle = "chrome" | "pills" | "floating" | "line";
export type Custom = {
  style?: string;
  /** how big the frame and popups are: auto (smaller on small screens) or a factor */
  uiScale?: "auto" | "0.8" | "0.9" | "1" | "1.1" | "1.25";
  accent?: string | null;
  corners?: "sharp" | "soft" | "round";
  density?: "compact" | "normal" | "roomy";
  tabStyle?: TabStyle;
  toolbar?: { home?: boolean; split?: boolean; reader?: boolean; star?: boolean; downloads?: boolean; shields?: boolean; ambient?: boolean; assistant?: boolean; eq?: boolean };
  newtab?: { shortcuts?: boolean; resume?: boolean; sites?: "mine" | "auto"; links?: { url: string; title: string }[]; clock?: boolean; wordmark?: boolean; news?: boolean; feeds?: string[] };
  css?: string;
  /** the frame glows in the page's own colour */
  ambient?: boolean;
  /** the sidebar assistant (a chatbot id) */
  ai?: string;
  /** which side the assistant opens on */
  aiPlace?: "left" | "right";
  /** the sidebar hides and slides in when the mouse reaches the window's right edge (brave's "auto-hide") */
  sidebarAuto?: boolean;
  /** eywa's own language: "auto" (windows'), "en", "de" */
  uiLang?: string;
  /** bookmarks bar: always, or only on the new tab (off is settings.show_bookmarks_bar) */
  bmBar?: "always" | "newtab";
  /** the address bar shows the whole address, not just the site */
  fullUrl?: boolean;
  /** what the address bar suggests while you type */
  suggest?: { history?: boolean; bookmarks?: boolean; ai?: boolean };
  /** the number of blocked things on the shields button */
  shieldCount?: boolean;
  /** javascript off on every site that isn't set to allow (rust reads it) */
  noJs?: boolean;
  /** facebook / x / linkedin on other sites (false = blocked; rust reads it) */
  social?: { facebook?: boolean; x?: boolean; linkedin?: boolean };
  /** "do not track" with every request (rust reads it) */
  dnt?: boolean;
  /** offer the wayback machine when a page is gone (rust reads it, on by default) */
  wayback?: boolean;
  /** what webrtc may tell sites about your network (rust reads it at start) */
  webrtc?: "default" | "public" | "proxy";
  /** visits older than this many days go (0 / unset: keep all; rust reads it at start) */
  historyDays?: number;
  /** ambient mode: how strong the glow is */
  ambientLevel?: "soft" | "normal" | "strong";
  /** ambient mode: glow in the site's colour too (off: only while a video plays) */
  ambientSites?: boolean;
  /** ambient mode: the glow breathes with the video */
  ambientBreathe?: boolean;
  /** how the settings page is laid out: a sidebar, a bar along the top, or just icons */
  settingsLayout?: "sidebar" | "top" | "icons";
  /** the address bar's list: brave's rows, compact, or cards */
  suggestStyle?: "brave" | "compact" | "cards";
  /** sites forgotten when eywa closes (history now, cookies and storage at the next start; rust reads it) */
  forgetSites?: string[];
  /** the tab bar and toolbar in the comet look: stars and planets' light behind them */
  spaceBar?: boolean;
  /** the comet as the mouse pointer, in eywa and on websites */
  cursor?: boolean;
  /** your own picture as the pointer instead of the comet (a 32 px png), and the point that clicks */
  cursorImg?: string | null;
  /** which ready-made pointer it is (one of the comet app icons), so the picker can mark it */
  cursorKind?: string | null;
  cursorX?: number;
  cursorY?: number;
  /** the look of panels (downloads, extensions) and prompts (pop-ups, "add to eywa?", translate …): the new tab's
   * space, the comet glow, or the theme's own (gray, xp …). unset: whatever suits the theme */
  panels?: "space" | "glow" | "theme";
  /** the whole frame like another browser: tabs, address bar, page edges (css: html[data-browser]) */
  browser?: BrowserLook;
  /** how things move: popups, menus, tabs opening and closing (css: html[data-motion]) */
  motion?: MotionLook;
};

export type BrowserLook = "eywa" | "comet" | "brave" | "zen" | "chrome" | "firefox";
/** whole styles (and how things move) also come like arc, opera gx, vivaldi, edge and safari. their frames use the
 *  closest one of the six above (arc → zen's side tabs, edge / vivaldi → chrome, opera → brave, safari → comet) */
export type StyleId = BrowserLook | "arc" | "opera" | "vivaldi" | "edge" | "safari" | "duckduckgo" | "tor" | "librewolf";
/** the newest styles move (and get their icons) like their family: duckduckgo like brave, tor + librewolf like firefox */
export type MotionLook = Exclude<StyleId, "duckduckgo" | "tor" | "librewolf">;
export const MOTION_LOOKS: [MotionLook, string][] = [
  ["eywa", "Eywa"],
  ["comet", "Comet"],
  ["brave", "Brave"],
  ["zen", "Zen"],
  ["chrome", "Chrome"],
  ["firefox", "Firefox"],
  ["arc", "Arc"],
  ["opera", "Opera GX"],
  ["vivaldi", "Vivaldi"],
  ["edge", "Edge"],
  ["safari", "Safari"],
];
export const BROWSER_LOOKS: [BrowserLook, string][] = [
  ["eywa", "Eywa"],
  ["comet", "Comet"],
  ["brave", "Brave"],
  ["zen", "Zen"],
  ["chrome", "Chrome"],
  ["firefox", "Firefox"],
];
/** frames where the page sits flush under the toolbar (no card, no rounded corners) */
export const FLUSH: BrowserLook[] = ["brave", "chrome", "firefox"];

export const CORNER_PX = { sharp: 0, soft: 10, round: 16 } as const;

/** a whole look in one click (the shape; colours stay the theme's unless it sets an accent) */
export const STYLES: { id: StyleId; name: string; hint: string; set: Partial<Custom>; layout?: Settings["tabs"]; themes?: { dark: string; light: string } }[] = [
  { id: "eywa", name: "Eywa", hint: "The comet sky: the page as a soft card, classic tabs, sky blue.", set: { accent: null, corners: "soft", density: "normal", tabStyle: "chrome", browser: "eywa", motion: "eywa", suggestStyle: "brave" }, layout: "top" },
  { id: "comet", name: "Comet", hint: "Round pill tabs, a big centred address bar, the page as a round card. Teal.", set: { accent: "#20b8cd", corners: "round", density: "normal", tabStyle: "pills", browser: "comet", motion: "comet", suggestStyle: "cards", panels: "space" }, layout: "top", themes: { dark: "comet", light: "comet-light" } },
  { id: "brave", name: "Brave", hint: "Flat tabs with lines between them, the address bar a dark box in the middle, the page right under it. Orange.", set: { accent: "#fb542b", corners: "soft", density: "normal", tabStyle: "chrome", browser: "brave", motion: "brave", suggestStyle: "brave" }, layout: "top", themes: { dark: "brave-dark", light: "brave-light" } },
  { id: "zen", name: "Zen", hint: "Tabs down the side, slim and calm, the page floating with room around it.", set: { accent: "#f6b0a0", corners: "round", density: "compact", tabStyle: "pills", browser: "zen", motion: "zen", suggestStyle: "compact" }, layout: "side", themes: { dark: "zen-dark", light: "zen-light" } },
  { id: "chrome", name: "Chrome", hint: "Tabs that grow out of the toolbar, a round address bar, the page flush.", set: { accent: "#8ab4f8", corners: "soft", density: "normal", tabStyle: "chrome", browser: "chrome", motion: "chrome", suggestStyle: "compact" }, layout: "top", themes: { dark: "chrome-dark", light: "chrome-light" } },
  { id: "firefox", name: "Firefox", hint: "Tabs floating on the bar, a slim square address bar, the page flush.", set: { accent: "#00ddff", corners: "soft", density: "normal", tabStyle: "floating", browser: "firefox", motion: "firefox", suggestStyle: "compact" }, layout: "top", themes: { dark: "firefox-dark", light: "firefox-light" } },
  { id: "arc", name: "Arc", hint: "Tabs down the side in soft colour, the page a floating card, everything springs a little.", set: { accent: "#ff6b8a", corners: "round", density: "normal", tabStyle: "pills", browser: "zen", motion: "arc", suggestStyle: "cards", panels: "space" }, layout: "side", themes: { dark: "arc-dark", light: "arc-light" } },
  { id: "opera", name: "Opera GX", hint: "Dark and sharp with a neon red edge, tabs that snap open.", set: { accent: "#fa1e4e", corners: "sharp", density: "compact", tabStyle: "chrome", browser: "brave", motion: "opera", suggestStyle: "compact" }, layout: "top", themes: { dark: "opera-gx", light: "opera-light" } },
  { id: "vivaldi", name: "Vivaldi", hint: "Tabs and toolbar in one colour, a roomy address bar, smooth fades.", set: { accent: "#ef3939", corners: "soft", density: "normal", tabStyle: "chrome", browser: "chrome", motion: "vivaldi", suggestStyle: "brave" }, layout: "top", themes: { dark: "vivaldi-dark", light: "vivaldi-light" } },
  { id: "edge", name: "Edge", hint: "Rounded tabs, a pill address bar, the fluent slide-and-fade.", set: { accent: "#3a96dd", corners: "soft", density: "normal", tabStyle: "chrome", browser: "chrome", motion: "edge", suggestStyle: "compact" }, layout: "top", themes: { dark: "edge-dark", light: "edge-light" } },
  { id: "safari", name: "Safari", hint: "Calm and light, a centred address bar, menus that blur in.", set: { accent: "#0a84ff", corners: "round", density: "compact", tabStyle: "pills", browser: "comet", motion: "safari", suggestStyle: "cards" }, layout: "top", themes: { dark: "safari-dark", light: "safari-light" } },
  { id: "duckduckgo", name: "DuckDuckGo", hint: "Friendly and round, a big soft address bar, the page flush, duck orange.", set: { accent: "#de5833", corners: "round", density: "normal", tabStyle: "chrome", browser: "chrome", motion: "brave", suggestStyle: "cards" }, layout: "top", themes: { dark: "ddg-dark", light: "ddg-light" } },
  { id: "tor", name: "Tor Browser", hint: "Firefox's frame in Tor's deep purple, the onion green as the light.", set: { accent: "#7dda58", corners: "soft", density: "normal", tabStyle: "floating", browser: "firefox", motion: "firefox", suggestStyle: "compact" }, layout: "top", themes: { dark: "tor-dark", light: "tor-light" } },
  { id: "librewolf", name: "LibreWolf", hint: "A calm Firefox in cool blue, square and quiet.", set: { accent: "#00acff", corners: "sharp", density: "compact", tabStyle: "floating", browser: "firefox", motion: "firefox", suggestStyle: "compact" }, layout: "top", themes: { dark: "librewolf-dark", light: "librewolf-light" } },
];

export const ACCENTS = ["#5fd6e4", "#8ab4f8", "#22b8cf", "#5ef0b4", "#9bd77a", "#f5cd30", "#ff9a6a", "#ff7a50", "#f47d5c", "#ff6b9a", "#c9a2ff", "#e0e0e0"];

export function customOf(s: Settings | null | undefined): Custom {
  const c = s?.custom;
  return c && typeof c === "object" ? (c as Custom) : {};
}

export const showTool = (c: Custom, k: keyof NonNullable<Custom["toolbar"]>, dflt = true) => c.toolbar?.[k] ?? dflt;

/** put it on the page: data attributes for the css, the accent, and the custom css */
export function applyCustom(c: Custom) {
  const r = document.documentElement;
  r.dataset.density = c.density ?? "normal";
  r.dataset.tabstyle = c.tabStyle ?? "chrome";
  r.dataset.corners = c.corners ?? "soft";
  r.dataset.browser = c.browser ?? "eywa";
  // which browser it copies (brave, chrome …): its own address bar list and the like (css: html[data-style])
  r.dataset.style = c.style ?? "eywa";
  r.dataset.motion = c.motion ?? c.browser ?? "eywa";
  if (c.ambient) r.dataset.ambient = "";
  else delete r.dataset.ambient;
  if (c.spaceBar) r.dataset.spacebar = "";
  else delete r.dataset.spacebar;
  if (c.cursor) r.dataset.cursor = "";
  else delete r.dataset.cursor;
  // your own picture: it replaces the comet everywhere (also over things you can click)
  if (c.cursor && c.cursorImg?.startsWith("data:image/png;base64,")) {
    const at = `${c.cursorX ?? 2} ${c.cursorY ?? 2}`;
    r.style.setProperty("--eywa-cur", `url("${c.cursorImg}") ${at}, auto`);
    r.style.setProperty("--eywa-cur-hand", `url("${c.cursorImg}") ${at}, pointer`);
  } else {
    r.style.removeProperty("--eywa-cur");
    r.style.removeProperty("--eywa-cur-hand");
  }
  if (c.accent) r.style.setProperty("--accent", c.accent);
  let tag = document.getElementById("eywa-mods") as HTMLStyleElement | null;
  if (c.css?.trim()) {
    if (!tag) {
      tag = document.createElement("style");
      tag.id = "eywa-mods";
      document.head.appendChild(tag);
    }
    tag.textContent = c.css;
  } else tag?.remove();
}
