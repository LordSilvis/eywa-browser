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
