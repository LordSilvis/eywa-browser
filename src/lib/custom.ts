// "make it yours": the look on top of the theme. browser style presets, accent, corners, density,
// tab style, which toolbar buttons show, new tab bits and custom css (like zen's mods).
// kept in settings.custom so every eywa window and page gets the same
import type { Settings } from "./api";

export type TabStyle = "chrome" | "pills" | "floating" | "line";
export type Custom = {
  style?: string;
  accent?: string | null;
  corners?: "sharp" | "soft" | "round";
  density?: "compact" | "normal" | "roomy";
  tabStyle?: TabStyle;
  toolbar?: { home?: boolean; split?: boolean; reader?: boolean; star?: boolean; downloads?: boolean; shields?: boolean; ambient?: boolean; assistant?: boolean; eq?: boolean };
  newtab?: { shortcuts?: boolean; sites?: "mine" | "auto"; links?: { url: string; title: string }[]; clock?: boolean; wordmark?: boolean; news?: boolean; feeds?: string[] };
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
  /** sites forgotten when eywa closes (history now, cookies and storage at the next start; rust reads it) */
  forgetSites?: string[];
  /** the tab bar and toolbar in the comet look: stars and planets' light behind them */
  spaceBar?: boolean;
  /** the look of panels (downloads, extensions) and prompts (pop-ups, "add to eywa?", translate …): the new tab's
   * space, the comet glow, or the theme's own (gray, xp …). unset: whatever suits the theme */
  panels?: "space" | "glow" | "theme";
};

export const CORNER_PX = { sharp: 0, soft: 10, round: 16 } as const;

/** a whole look in one click (the shape; colours stay the theme's unless it sets an accent) */
export const STYLES: { id: string; name: string; hint: string; set: Partial<Custom>; layout?: Settings["tabs"] }[] = [
  { id: "eywa", name: "Comet", hint: "eywa's own: soft corners, classic tabs, sky blue.", set: { accent: null, corners: "soft", density: "normal", tabStyle: "chrome" }, layout: "top" },
  { id: "chrome", name: "Classic", hint: "Tabs that grow out of the toolbar.", set: { accent: "#8ab4f8", corners: "soft", density: "normal", tabStyle: "chrome" }, layout: "top" },
  { id: "brave", name: "Ember", hint: "Classic tabs with a warm glow.", set: { accent: "#ff7a50", corners: "soft", density: "normal", tabStyle: "chrome" }, layout: "top" },
  { id: "comet", name: "Orbit", hint: "Pill tabs, round corners, teal.", set: { accent: "#22b8cf", corners: "round", density: "normal", tabStyle: "pills" }, layout: "top" },
  { id: "firefox", name: "Float", hint: "Tabs that float on the bar.", set: { accent: "#00ddff", corners: "soft", density: "normal", tabStyle: "floating" }, layout: "top" },
  { id: "zen", name: "Drift", hint: "Tabs down the side, slim and round.", set: { accent: "#f47d5c", corners: "round", density: "compact", tabStyle: "pills" }, layout: "side" },
];

export const ACCENTS = ["#a5c8ff", "#8ab4f8", "#22b8cf", "#5ef0b4", "#9bd77a", "#f5cd30", "#ff9a6a", "#ff7a50", "#f47d5c", "#ff6b9a", "#c9a2ff", "#e0e0e0"];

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
  if (c.ambient) r.dataset.ambient = "";
  else delete r.dataset.ambient;
  if (c.spaceBar) r.dataset.spacebar = "";
  else delete r.dataset.spacebar;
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
