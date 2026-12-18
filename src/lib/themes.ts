// browser themes. colours for the frame + a picture for the new tab page.
// `art` is a picture made in art.ts, "comet" is eywa's sky photo, anything else is a css background
import { useEffect, useState } from "react";
import { art, scene, tile } from "./art";
import { invoke, on, type Settings } from "./api";
import { applyCustom, customOf } from "./custom";

export type Theme = {
  id: string;
  name: string;
  group: "Comet" | "Eywa" | "Like your old browser" | "Retro desktop" | "Game worlds" | "Plain" | "Colour" | "Block worlds" | "Brick worlds" | "Effects";
  /** tab strip, toolbar (+ active tab), address field, page background, popups */
  strip: string;
  toolbar: string;
  field: string;
  page: string;
  panel: string;
  /** text colour as "r g b" */
  fg: string;
  accent: string;
  art: string;
  /** blocky font for the new tab clock */
  pixel?: boolean;
  /** a whole different frame style: "block" = pixel game menus, "classic06" = a 2006 website */
  skin?: "block" | "classic06" | "xp" | "seven" | "w98";
  /** the new tab layout this theme comes with (when the new tab is set to "like the theme") */
  newtab?: "launch" | "focus" | "clock" | "orbit";
  /** stars, planets and shooting stars moving on the new tab */
  sky?: boolean;
  /** the installer's sky behind the new tab (teal haze, a soft glow, grain, thin orbits), in this mood */
  installer?: "teal" | "dusk" | "ember" | "aurora" | "ocean" | "sand";
  /** snow falling on the new tab (the christmas themes) */
  snow?: boolean;
  /** texture for the tab strip / toolbar (block skin) */
  stripTile?: string;
  toolbarTile?: string;
  /** one picture painted across the whole top (tab strip + toolbar), like firefox's colourful themes */
  frameArt?: string;
};

const dark = { fg: "236 238 242" };
const light = { fg: "24 26 32" };

export const THEMES: Theme[] = [
  { id: "eywa", name: "Eywa", group: "Eywa", strip: "#0b0d0e", toolbar: "#151819", field: "#0e1112", page: "#0c0e0f", panel: "#1a1e1f", accent: "#22b8cf", art: "comet", ...dark },
  { id: "xp", name: "XP Luna", group: "Retro desktop", strip: "#0b52d6", toolbar: "#ece9d8", field: "#ffffff", page: "#ffffff", panel: "#ffffff", accent: "#316ac5", art: "hills", skin: "xp", ...light },
  { id: "seven", name: "Seven Aero", group: "Retro desktop", strip: "#5d8fc7", toolbar: "#dbe7f5", field: "#ffffff", page: "#ffffff", panel: "#f5f9fd", accent: "#2b78d6", art: "aero", skin: "seven", ...light },
  { id: "w98", name: "Classic 98", group: "Retro desktop", strip: "#000080", toolbar: "#c0c0c0", field: "#ffffff", page: "#ffffff", panel: "#c0c0c0", accent: "#000080", art: "#008080", skin: "w98", ...light },
  { id: "blockworld", name: "Block World", group: "Game worlds", strip: "#2a1f15", toolbar: "#3a3a3a", field: "#000000", page: "#1d1a16", panel: "#100010", accent: "#ffff55", art: "overworld", pixel: true, skin: "block", stripTile: "dirt", toolbarTile: "plank", ...dark },
  { id: "classic06", name: "Classic 2006", group: "Game worlds", strip: "#1d4f9c", toolbar: "#e7eaf0", field: "#ffffff", page: "#ffffff", panel: "#ffffff", accent: "#0b5cc4", art: "baseplate", skin: "classic06", ...light },
  // the main theme: comet's flat grey, comet's teal, a faint teal light at the top of the new tab
  { id: "comet", name: "Comet", group: "Comet", newtab: "launch", strip: "#18191a", toolbar: "#1f2020", field: "#262727", page: "#1f2020", panel: "#2b2c2c", accent: "#20b8cd", art: "radial-gradient(70% 45% at 50% 0%,rgba(32,184,205,.10),transparent 70%),#1f2020", installer: "teal", ...dark },
  { id: "comet-midnight", name: "Midnight", group: "Comet", newtab: "launch", strip: "#0d0f14", toolbar: "#14171d", field: "#1a1e26", page: "#13161c", panel: "#1d222b", accent: "#5b8cff", art: "radial-gradient(70% 45% at 50% 0%,rgba(91,140,255,.10),transparent 70%),#13161c", installer: "ocean", ...dark },
  { id: "comet-ocean", name: "Ocean", group: "Comet", newtab: "launch", strip: "#10181d", toolbar: "#172128", field: "#1e2b34", page: "#162027", panel: "#1f2d37", accent: "#3fb6e8", art: "radial-gradient(70% 45% at 50% 0%,rgba(63,182,232,.10),transparent 70%),#162027", installer: "ocean", ...dark },
  { id: "comet-forest", name: "Forest", group: "Comet", newtab: "launch", strip: "#111814", toolbar: "#17211b", field: "#1e2b23", page: "#16201a", panel: "#1f2c24", accent: "#3ccf8e", art: "radial-gradient(70% 45% at 50% 0%,rgba(60,207,142,.10),transparent 70%),#16201a", installer: "aurora", ...dark },
  { id: "comet-plum", name: "Plum", group: "Comet", newtab: "launch", strip: "#18131d", toolbar: "#201a27", field: "#2a2233", page: "#1f1925", panel: "#2b2335", accent: "#b48cff", art: "radial-gradient(70% 45% at 50% 0%,rgba(180,140,255,.10),transparent 70%),#1f1925", installer: "dusk", ...dark },
  { id: "comet-ember", name: "Ember", group: "Comet", newtab: "launch", strip: "#1c1411", toolbar: "#271c17", field: "#33251f", page: "#251b16", panel: "#342720", accent: "#ff8a4c", art: "radial-gradient(70% 45% at 50% 0%,rgba(255,138,76,.10),transparent 70%),#251b16", installer: "ember", ...dark },
  { id: "comet-rose", name: "Rose", group: "Comet", newtab: "launch", strip: "#1c1317", toolbar: "#271b20", field: "#33232a", page: "#251a1f", panel: "#34242b", accent: "#ff7aa8", art: "radial-gradient(70% 45% at 50% 0%,rgba(255,122,168,.10),transparent 70%),#251a1f", installer: "dusk", ...dark },
  { id: "comet-gold", name: "Gold", group: "Comet", newtab: "launch", strip: "#1b1912", toolbar: "#262319", field: "#322e22", page: "#242118", panel: "#332f23", accent: "#e8c25a", art: "radial-gradient(70% 45% at 50% 0%,rgba(232,194,90,.10),transparent 70%),#242118", installer: "sand", ...dark },
  { id: "comet-slate", name: "Slate", group: "Comet", newtab: "launch", strip: "#141619", toolbar: "#1b1e22", field: "#24282d", page: "#1a1d21", panel: "#262a30", accent: "#8fa3bf", art: "radial-gradient(70% 45% at 50% 0%,rgba(143,163,191,.10),transparent 70%),#1a1d21", installer: "teal", ...dark },
  { id: "comet-mono", name: "Mono", group: "Comet", newtab: "launch", strip: "#141414", toolbar: "#1c1c1c", field: "#262626", page: "#1b1b1b", panel: "#282828", accent: "#e8e8e8", art: "radial-gradient(70% 45% at 50% 0%,rgba(232,232,232,.10),transparent 70%),#1b1b1b", ...dark },
  // light comet: chromium's pages and menus in white (chromium-light.css)
  { id: "comet-day", name: "Day", group: "Comet", newtab: "launch", strip: "#e8eae7", toolbar: "#f7f8f6", field: "#ffffff", page: "#f7f8f6", panel: "#ffffff", accent: "#127b89", art: "radial-gradient(70% 45% at 50% 0%,rgba(18,123,137,.12),transparent 70%),#f7f8f6", installer: "teal", ...light },
  { id: "comet-paper", name: "Paper", group: "Comet", newtab: "launch", strip: "#ebe5da", toolbar: "#faf7f1", field: "#ffffff", page: "#faf7f1", panel: "#ffffff", accent: "#b4622a", art: "radial-gradient(70% 45% at 50% 0%,rgba(180,98,42,.12),transparent 70%),#faf7f1", installer: "sand", ...light },
  { id: "nova", name: "Nova", group: "Eywa", newtab: "launch", strip: "#191a1a", toolbar: "#202222", field: "#2a2c2c", page: "#191a1a", panel: "#242626", accent: "#20b8cd", art: "radial-gradient(70% 60% at 50% 0%,rgba(32,184,205,.16),transparent 70%),radial-gradient(60% 50% at 85% 100%,rgba(140,90,255,.12),transparent 70%),#191a1a", ...dark },
  // the colours of the browsers people come from (with the matching browser style it feels like home, without their logos)
  { id: "brave-dark", name: "Brave dark", group: "Like your old browser", strip: "#1f1f23", toolbar: "#39393b", field: "#1c1c1d", page: "#1f1f23", panel: "#2c2c2f", accent: "#fb542b", art: "radial-gradient(70% 55% at 50% 0%,rgba(251,84,43,.16),transparent 70%),radial-gradient(60% 50% at 85% 100%,rgba(140,70,255,.14),transparent 70%),#1e1f25", ...dark },
  { id: "brave-light", name: "Brave light", group: "Like your old browser", strip: "#e7e8ee", toolbar: "#ffffff", field: "#f0f1f5", page: "#f6f7fa", panel: "#ffffff", accent: "#fb542b", art: "radial-gradient(70% 55% at 50% 0%,rgba(251,84,43,.10),transparent 70%),#f6f7fa", ...light },
  { id: "chrome-dark", name: "Chrome dark", group: "Like your old browser", strip: "#1f1f1f", toolbar: "#333537", field: "#282a2c", page: "#202124", panel: "#2d2f31", accent: "#8ab4f8", art: "#202124", ...dark },
  { id: "chrome-light", name: "Chrome light", group: "Like your old browser", strip: "#dde3ea", toolbar: "#ffffff", field: "#eef1f4", page: "#ffffff", panel: "#ffffff", accent: "#0b57d0", art: "#ffffff", ...light },
  { id: "firefox-dark", name: "Firefox dark", group: "Like your old browser", strip: "#1c1b22", toolbar: "#2b2a33", field: "#1c1b22", page: "#2b2a33", panel: "#42414d", accent: "#00ddff", art: "radial-gradient(70% 55% at 50% 0%,rgba(0,221,255,.08),transparent 70%),#2b2a33", ...dark },
  { id: "firefox-light", name: "Firefox light", group: "Like your old browser", strip: "#f0f0f4", toolbar: "#f9f9fb", field: "#ffffff", page: "#f9f9fb", panel: "#ffffff", accent: "#0061e0", art: "#f9f9fb", ...light },
  { id: "firefox-dusk", name: "Firefox dusk", group: "Like your old browser", strip: "#29213d", toolbar: "#2e2540", field: "#1c1b22", page: "#1c1b22", panel: "#2b2a33", accent: "#b9a2ff", frameArt: "linear-gradient(90deg,#251f3d 0%,#2f2547 38%,#3a2442 68%,#4a2631 100%)", art: "radial-gradient(70% 55% at 50% 0%,rgba(185,162,255,.14),transparent 70%),#1c1b22", ...dark },
  { id: "firefox-dawn", name: "Firefox dawn", group: "Like your old browser", strip: "#efe6fb", toolbar: "#f7f1ff", field: "#ffffff", page: "#ffffff", panel: "#ffffff", accent: "#7542e5", frameArt: "linear-gradient(90deg,#e9defd 0%,#f3dcf2 55%,#fde2d8 100%)", art: "radial-gradient(70% 55% at 50% 0%,rgba(117,66,229,.10),transparent 70%),#ffffff", ...light },
  { id: "zen-dark", name: "Zen dark", group: "Like your old browser", strip: "#1b1b1b", toolbar: "#1b1b1b", field: "#2a2a2a", page: "#1f1f1f", panel: "#262626", accent: "#f6b0a0", art: "radial-gradient(80% 60% at 30% 0%,rgba(246,176,160,.14),transparent 70%),#1b1b1b", ...dark },
  { id: "zen-light", name: "Zen light", group: "Like your old browser", strip: "#f2ede6", toolbar: "#f2ede6", field: "#ffffff", page: "#fbf8f4", panel: "#ffffff", accent: "#de7f68", art: "radial-gradient(80% 60% at 30% 0%,rgba(222,127,104,.12),transparent 70%),#f2ede6", ...light },
  { id: "comet-light", name: "Comet light", group: "Like your old browser", strip: "#f1f2ef", toolbar: "#fcfcf9", field: "#ffffff", page: "#fcfcf9", panel: "#ffffff", accent: "#20808d", art: "radial-gradient(60% 45% at 50% 0%,rgba(32,128,141,.10),transparent 70%),#fcfcf9", ...light },
  { id: "arc-dark", name: "Arc dark", group: "Like your old browser", strip: "#1d1a2b", toolbar: "#1d1a2b", field: "#2a2640", page: "#16141f", panel: "#262236", accent: "#ff6b8a", art: "radial-gradient(70% 60% at 20% 0%,rgba(255,107,138,.20),transparent 70%),radial-gradient(60% 50% at 90% 100%,rgba(120,90,255,.18),transparent 70%),#1d1a2b", ...dark },
  { id: "arc-light", name: "Arc light", group: "Like your old browser", strip: "#e9e3f7", toolbar: "#e9e3f7", field: "#ffffff", page: "#ffffff", panel: "#ffffff", accent: "#e5486b", art: "radial-gradient(70% 60% at 20% 0%,rgba(229,72,107,.14),transparent 70%),#e9e3f7", ...light },
  { id: "opera-gx", name: "Opera GX", group: "Like your old browser", strip: "#0e0b14", toolbar: "#17121f", field: "#0e0b14", page: "#120e19", panel: "#1c1626", accent: "#fa1e4e", art: "radial-gradient(70% 55% at 50% 0%,rgba(250,30,78,.22),transparent 70%),linear-gradient(180deg,#17121f,#0b0910)", ...dark },
  { id: "opera-light", name: "Opera light", group: "Like your old browser", strip: "#eceef3", toolbar: "#ffffff", field: "#f1f3f7", page: "#f7f8fb", panel: "#ffffff", accent: "#e0123f", art: "#f7f8fb", ...light },
  { id: "vivaldi-dark", name: "Vivaldi dark", group: "Like your old browser", strip: "#2b2b31", toolbar: "#2b2b31", field: "#1f1f23", page: "#232327", panel: "#323238", accent: "#ef3939", art: "radial-gradient(70% 55% at 50% 0%,rgba(239,57,57,.12),transparent 70%),#232327", ...dark },
  { id: "vivaldi-light", name: "Vivaldi light", group: "Like your old browser", strip: "#e6e6ea", toolbar: "#e6e6ea", field: "#ffffff", page: "#f5f5f7", panel: "#ffffff", accent: "#d32f2f", art: "#f5f5f7", ...light },
  { id: "edge-dark", name: "Edge dark", group: "Like your old browser", strip: "#1c1c1c", toolbar: "#2b2b2b", field: "#1f1f1f", page: "#202020", panel: "#2c2c2c", accent: "#3a96dd", art: "radial-gradient(70% 55% at 50% 0%,rgba(58,150,221,.14),transparent 70%),radial-gradient(60% 50% at 90% 100%,rgba(30,200,160,.10),transparent 70%),#202020", ...dark },
  { id: "edge-light", name: "Edge light", group: "Like your old browser", strip: "#e9eef4", toolbar: "#f7f7f7", field: "#ffffff", page: "#ffffff", panel: "#ffffff", accent: "#0f6cbd", art: "#ffffff", ...light },
  { id: "safari-dark", name: "Safari dark", group: "Like your old browser", strip: "#1e1e1e", toolbar: "#2a2a2c", field: "#3a3a3c", page: "#1c1c1e", panel: "#2c2c2e", accent: "#0a84ff", art: "#1c1c1e", ...dark },
  { id: "safari-light", name: "Safari light", group: "Like your old browser", strip: "#e8e8ea", toolbar: "#f6f6f6", field: "#e3e3e5", page: "#ffffff", panel: "#ffffff", accent: "#007aff", art: "#ffffff", ...light },
  { id: "ddg-dark", name: "DuckDuckGo dark", group: "Like your old browser", strip: "#161616", toolbar: "#282828", field: "#333333", page: "#1c1c1c", panel: "#2a2a2a", accent: "#de5833", art: "radial-gradient(70% 55% at 50% 0%,rgba(222,88,51,.16),transparent 70%),radial-gradient(60% 50% at 85% 100%,rgba(101,188,70,.10),transparent 70%),#1c1c1c", ...dark },
  { id: "ddg-light", name: "DuckDuckGo light", group: "Like your old browser", strip: "#eeeeee", toolbar: "#ffffff", field: "#f2f2f2", page: "#ffffff", panel: "#ffffff", accent: "#de5833", art: "radial-gradient(70% 55% at 50% 0%,rgba(222,88,51,.10),transparent 70%),#ffffff", ...light },
  { id: "tor-dark", name: "Tor dark", group: "Like your old browser", strip: "#1c1b22", toolbar: "#2b2a33", field: "#1c1b22", page: "#211c2c", panel: "#3a2f4a", accent: "#7dda58", art: "radial-gradient(70% 55% at 50% 0%,rgba(125,70,152,.35),transparent 70%),radial-gradient(50% 45% at 85% 100%,rgba(125,218,88,.12),transparent 70%),#1b1525", ...dark },
  { id: "tor-light", name: "Tor light", group: "Like your old browser", strip: "#ece6f2", toolbar: "#f9f7fb", field: "#ffffff", page: "#f9f7fb", panel: "#ffffff", accent: "#7d4698", art: "radial-gradient(70% 55% at 50% 0%,rgba(125,70,152,.14),transparent 70%),#f9f7fb", ...light },
  { id: "librewolf-dark", name: "LibreWolf dark", group: "Like your old browser", strip: "#16181d", toolbar: "#22252c", field: "#16181d", page: "#1b1e24", panel: "#2a2e36", accent: "#00acff", art: "radial-gradient(70% 55% at 50% 0%,rgba(0,172,255,.14),transparent 70%),#1b1e24", ...dark },
  { id: "librewolf-light", name: "LibreWolf light", group: "Like your old browser", strip: "#e9edf2", toolbar: "#f8fafc", field: "#ffffff", page: "#ffffff", panel: "#ffffff", accent: "#0089d1", art: "#ffffff", ...light },
  { id: "midnight", name: "Midnight", group: "Plain", strip: "#000000", toolbar: "#111111", field: "#050505", page: "#0a0a0a", panel: "#161616", accent: "#ffffff", art: "linear-gradient(180deg,#0b0b0b,#000)", ...dark },
  { id: "graphite", name: "Graphite", group: "Plain", strip: "#1c1d21", toolbar: "#2a2b30", field: "#1c1d21", page: "#202125", panel: "#2d2e33", accent: "#8ab4f8", art: "linear-gradient(160deg,#2a2b30,#17181b)", ...dark },
  { id: "paper", name: "Paper", group: "Plain", strip: "#e4e6ea", toolbar: "#fbfbfc", field: "#eef0f3", page: "#f6f7f9", panel: "#ffffff", accent: "#3b6fd8", art: "linear-gradient(180deg,#f6f7f9,#e8ebf0)", ...light },
  { id: "sand", name: "Sand", group: "Plain", strip: "#e8e0d2", toolbar: "#f7f2ea", field: "#efe7da", page: "#f4eee4", panel: "#fffaf2", accent: "#b86b2e", art: "linear-gradient(180deg,#f4eee4,#e6dac6)", ...light },
  // red and white (asked for by a friend): a dark red with white, and white with a red bar
  { id: "scarlet", name: "Scarlet", group: "Colour", strip: "#1a0508", toolbar: "#2a0a10", field: "#20070c", page: "#150407", panel: "#341018", accent: "#ffffff", art: "radial-gradient(70% 55% at 50% 0%,rgba(255,60,80,.30),transparent 70%),radial-gradient(50% 45% at 90% 100%,rgba(255,255,255,.08),transparent 70%),linear-gradient(180deg,#2a0810,#0d0204)", ...dark },
  { id: "redwhite", name: "Red & White", group: "Colour", strip: "#c8102e", toolbar: "#ffffff", field: "#f7eeef", page: "#fffafa", panel: "#ffffff", accent: "#c8102e", art: "radial-gradient(70% 55% at 50% 0%,rgba(200,16,46,.16),transparent 70%),linear-gradient(180deg,#ffffff,#fbeef0)", ...light },
  { id: "aurora", name: "Aurora", group: "Colour", strip: "#05110f", toolbar: "#0b1d1a", field: "#061412", page: "#07130f", panel: "#0f2420", accent: "#5ef0b4", art: "radial-gradient(80% 60% at 30% 10%,rgba(94,240,180,.35),transparent 60%),radial-gradient(70% 60% at 80% 20%,rgba(150,90,255,.35),transparent 60%),#04100d", ...dark },
  { id: "sunset", name: "Sunset", group: "Colour", strip: "#1a0b10", toolbar: "#2a121a", field: "#1d0c12", page: "#170a0e", panel: "#2f1520", accent: "#ff9a6a", art: "linear-gradient(180deg,#2b0f2e 0%,#7a2a3c 45%,#e0784a 80%,#f6b26b 100%)", ...dark },
  { id: "ocean", name: "Deep sea", group: "Colour", strip: "#03101c", toolbar: "#0a1b2c", field: "#04121f", page: "#05111c", panel: "#0d2135", accent: "#56c2ff", art: "radial-gradient(90% 70% at 50% 0%,rgba(86,194,255,.28),transparent 65%),linear-gradient(180deg,#06243a,#020a12)", ...dark },
  { id: "sakura", name: "Sakura", group: "Colour", strip: "#f3dde4", toolbar: "#fff4f7", field: "#f8e6ec", page: "#fdf0f4", panel: "#ffffff", accent: "#d6457a", art: "radial-gradient(60% 50% at 20% 20%,#ffd1df,transparent 70%),radial-gradient(60% 50% at 85% 70%,#ffe4ec,transparent 70%),#fdf0f4", ...light },
  { id: "nebula", name: "Nebula", group: "Eywa", newtab: "launch", sky: true, strip: "#120c1f", toolbar: "#1b1430", field: "#150f26", page: "#0f0a1a", panel: "#211936", accent: "#c492ff", art: "radial-gradient(55% 45% at 30% 20%,rgba(196,146,255,.28),transparent 70%),radial-gradient(50% 45% at 80% 75%,rgba(255,122,198,.2),transparent 70%),#0c0816", ...dark },
  { id: "dusk", name: "Dusk", group: "Colour", strip: "#1a1020", toolbar: "#261830", field: "#1d1226", page: "#170e1c", panel: "#2c1c36", accent: "#ff9e7a", art: "linear-gradient(180deg,#2a1840 0%,#6b2d5c 45%,#e07a5f 85%,#f2b880 100%)", ...dark },
  { id: "matcha", name: "Matcha", group: "Colour", strip: "#dfe6d3", toolbar: "#f4f7ee", field: "#e8eedf", page: "#f1f4ea", panel: "#ffffff", accent: "#5f8a3a", art: "radial-gradient(60% 50% at 20% 20%,#dbe9c4,transparent 70%),radial-gradient(60% 50% at 85% 75%,#eef3e2,transparent 70%),#f1f4ea", ...light },
  { id: "arctic", name: "Arctic", group: "Colour", strip: "#dbe6f0", toolbar: "#f3f7fb", field: "#e6eef6", page: "#eff4f9", panel: "#ffffff", accent: "#2f7fd1", art: "linear-gradient(180deg,#f4f8fc,#d6e5f3)", ...light },
  { id: "synth", name: "Neon night", group: "Colour", strip: "#0d0820", toolbar: "#170f33", field: "#100a26", page: "#0b061a", panel: "#1d1440", accent: "#ff4fd8", art: "linear-gradient(180deg,#0b061a 0%,#2a0e4a 55%,#ff4fd8 85%,#ffb86b 100%)", ...dark },
  { id: "coffee", name: "Coffee", group: "Colour", strip: "#18110c", toolbar: "#241a13", field: "#1c140e", page: "#16100b", panel: "#2b1f17", accent: "#d9a36a", art: "radial-gradient(70% 60% at 50% 0%,rgba(217,163,106,.18),transparent 70%),linear-gradient(180deg,#2a1d14,#120c08)", ...dark },
  { id: "rose", name: "Rosé", group: "Colour", strip: "#1d1216", toolbar: "#2a1a20", field: "#211419", page: "#1a1014", panel: "#311e25", accent: "#ff8fb1", art: "radial-gradient(60% 50% at 70% 10%,rgba(255,143,177,.25),transparent 70%),#1a1014", ...dark },
  { id: "slate", name: "Slate", group: "Plain", strip: "#1e2329", toolbar: "#2a3038", field: "#20262d", page: "#1b2026", panel: "#2f363f", accent: "#7cc4ff", art: "linear-gradient(160deg,#2a3038,#151a1f)", ...dark },
  { id: "forest", name: "Forest", group: "Colour", strip: "#0b130c", toolbar: "#152017", field: "#0d150e", page: "#0c140d", panel: "#18251a", accent: "#9bd77a", art: "linear-gradient(180deg,#1a2e1c,#0a120b)", ...dark },
  { id: "overworld", name: "Overworld", group: "Block worlds", strip: "#2f5a22", toolbar: "#3d6e2d", field: "#2a4e1e", page: "#1d2a17", panel: "#2e4a24", accent: "#b6f07a", art: "overworld", pixel: true, skin: "block", stripTile: "dirt", toolbarTile: "plank", ...dark },
  { id: "caves", name: "Deep caves", group: "Block worlds", strip: "#2b2b2e", toolbar: "#3a3a3e", field: "#242427", page: "#1c1c1f", panel: "#36363b", accent: "#5fe3ef", art: "caves", pixel: true, skin: "block", stripTile: "stone", toolbarTile: "stone", ...dark },
  { id: "nether", name: "Nether", group: "Block worlds", strip: "#2a0909", toolbar: "#3d0f0f", field: "#260808", page: "#1a0606", panel: "#3a1010", accent: "#ff8a3d", art: "nether", pixel: true, skin: "block", stripTile: "netherrack", toolbarTile: "obsidian", ...dark },
  { id: "end", name: "The End", group: "Block worlds", strip: "#0b0712", toolbar: "#17111f", field: "#0d0915", page: "#0b0812", panel: "#1d1528", accent: "#e7a6ff", art: "end", pixel: true, skin: "block", stripTile: "obsidian", toolbarTile: "endstone", ...dark },
  { id: "baseplate", name: "Baseplate", group: "Brick worlds", strip: "#2f6f2b", toolbar: "#3d8a38", field: "#2c6528", page: "#1d3a1b", panel: "#2f5f2c", accent: "#f5cd30", art: "baseplate", pixel: true, ...dark },
  { id: "obby", name: "Night obby", group: "Brick worlds", strip: "#070b1d", toolbar: "#10163a", field: "#080d24", page: "#080c1d", panel: "#141b44", accent: "#f5cd30", art: "obby", pixel: true, ...dark },
  { id: "supernova", name: "Supernova", group: "Eywa", newtab: "orbit", sky: true, strip: "#170f0a", toolbar: "#221710", field: "#1a110b", page: "#120c08", panel: "#2a1c13", accent: "#ffb05c", art: "radial-gradient(50% 40% at 50% 0%,rgba(255,176,92,.26),transparent 70%),radial-gradient(45% 40% at 85% 90%,rgba(255,90,90,.16),transparent 70%),#0e0906", ...dark },
  { id: "deepspace", name: "Deep space", group: "Eywa", newtab: "clock", sky: true, strip: "#070a14", toolbar: "#0e1322", field: "#0a0e1a", page: "#060912", panel: "#141a2c", accent: "#7aa2ff", art: "radial-gradient(60% 45% at 20% 10%,rgba(122,162,255,.22),transparent 70%),radial-gradient(50% 40% at 90% 85%,rgba(94,240,220,.12),transparent 70%),#05070e", ...dark },
  { id: "eclipse", name: "Eclipse", group: "Eywa", newtab: "orbit", sky: true, strip: "#0a0a0b", toolbar: "#141416", field: "#0e0e10", page: "#08080a", panel: "#1a1a1d", accent: "#ffd27a", art: "radial-gradient(30% 25% at 50% 30%,rgba(255,210,122,.22),transparent 70%),#060607", ...dark },
  { id: "halley", name: "Halley", group: "Eywa", newtab: "launch", sky: true, strip: "#080b12", toolbar: "#0f1420", field: "#0b0f19", page: "#070a11", panel: "#141a28", accent: "#a5c8ff", art: "radial-gradient(45% 40% at 18% 10%,rgba(165,200,255,.30),transparent 70%),linear-gradient(120deg,transparent 40%,rgba(165,200,255,.10) 50%,transparent 60%),#05070c", ...dark },
  { id: "meteor", name: "Meteor shower", group: "Eywa", newtab: "launch", sky: true, strip: "#0c0a1a", toolbar: "#141128", field: "#0f0d20", page: "#0a0816", panel: "#1a1633", accent: "#8b9cff", art: "radial-gradient(40% 35% at 80% 0%,rgba(139,156,255,.30),transparent 70%),radial-gradient(35% 30% at 10% 90%,rgba(196,146,255,.20),transparent 70%),#080613", ...dark },
  { id: "aurora-comet", name: "Aurora comet", group: "Eywa", newtab: "orbit", sky: true, strip: "#06110f", toolbar: "#0c1b18", field: "#081613", page: "#050e0c", panel: "#10221e", accent: "#4ade80", art: "radial-gradient(60% 40% at 30% 0%,rgba(74,222,128,.22),transparent 70%),radial-gradient(45% 40% at 85% 85%,rgba(34,184,207,.18),transparent 70%),#040a09", ...dark },
  { id: "rose-comet", name: "Rose comet", group: "Eywa", newtab: "orbit", sky: true, strip: "#140a10", toolbar: "#21111a", field: "#190c14", page: "#10080d", panel: "#2a1621", accent: "#f472b6", art: "radial-gradient(50% 40% at 70% 0%,rgba(244,114,182,.26),transparent 70%),radial-gradient(40% 35% at 10% 90%,rgba(253,186,116,.14),transparent 70%),#0c060a", ...dark },
  { id: "solar-flare", name: "Solar flare", group: "Eywa", newtab: "orbit", sky: true, strip: "#140806", toolbar: "#22100b", field: "#1a0c08", page: "#100705", panel: "#2c150e", accent: "#ff6b3d", art: "radial-gradient(45% 45% at 50% 100%,rgba(255,107,61,.30),transparent 70%),radial-gradient(40% 30% at 85% 0%,rgba(255,210,122,.16),transparent 70%),#0c0504", ...dark },
  { id: "void", name: "Void", group: "Eywa", newtab: "launch", sky: true, strip: "#000000", toolbar: "#07060b", field: "#040306", page: "#000000", panel: "#0d0b14", accent: "#c4b5fd", art: "radial-gradient(25% 20% at 50% 40%,rgba(196,181,253,.16),transparent 70%),#000000", ...dark },
  { id: "starlight", name: "Starlight", group: "Eywa", newtab: "launch", sky: false, strip: "#e6ebf5", toolbar: "#f6f8fc", field: "#ffffff", page: "#f9fbff", panel: "#ffffff", accent: "#3f6fd8", art: "radial-gradient(50% 40% at 20% 0%,rgba(63,111,216,.14),transparent 70%),radial-gradient(40% 35% at 90% 100%,rgba(196,146,255,.12),transparent 70%),#f4f7fd", ...light },
  { id: "lavender", name: "Lavender", group: "Colour", strip: "#e6e0f3", toolbar: "#f6f3fc", field: "#ece6f7", page: "#f4f0fb", panel: "#ffffff", accent: "#7a5af5", art: "radial-gradient(60% 50% at 20% 15%,#e2d8ff,transparent 70%),radial-gradient(55% 50% at 85% 80%,#f3e8ff,transparent 70%),#f4f0fb", ...light },
  { id: "mint", name: "Mint", group: "Colour", strip: "#08140f", toolbar: "#10211a", field: "#0a1812", page: "#08130e", panel: "#16281f", accent: "#4fe3a8", art: "radial-gradient(70% 55% at 50% 0%,rgba(79,227,168,.2),transparent 70%),#07110c", ...dark },
  { id: "cherry", name: "Cherry", group: "Colour", strip: "#1a080b", toolbar: "#270d12", field: "#1e090d", page: "#160709", panel: "#301118", accent: "#ff5c7a", art: "radial-gradient(60% 50% at 80% 10%,rgba(255,92,122,.25),transparent 70%),linear-gradient(180deg,#260b11,#120507)", ...dark },
  // the ERROR bot's /image effects, on eywa's comet sky (asked for after seeing them in the changelog)
  { id: "fx-deepfry", name: "Deep fried", group: "Effects", newtab: "launch", strip: "#000318", toolbar: "#00083a", field: "#000526", page: "#00020f", panel: "#001055", accent: "#00e1ff", art: "/wallpapers/fx-deepfry.jpg", ...dark },
  { id: "fx-sepia", name: "Sepia", group: "Effects", newtab: "launch", strip: "#17120b", toolbar: "#241c12", field: "#1b150d", page: "#120e09", panel: "#2c2216", accent: "#e9c48a", art: "/wallpapers/fx-sepia.jpg", ...dark },
  { id: "fx-invert", name: "Inverted", group: "Effects", newtab: "launch", strip: "#ece2d0", toolbar: "#fbf6ec", field: "#f2e9da", page: "#fbf5ea", panel: "#ffffff", accent: "#a8641c", art: "/wallpapers/fx-invert.jpg", ...light },
  { id: "fx-pixel", name: "Pixel sky", group: "Effects", newtab: "clock", pixel: true, strip: "#0a0f18", toolbar: "#141c2a", field: "#0d1320", page: "#090d15", panel: "#182234", accent: "#9cc2ff", art: "/wallpapers/fx-pixel.jpg", ...dark },
  { id: "fx-jpeg", name: "Needs more JPEG", group: "Effects", newtab: "launch", strip: "#0d0d10", toolbar: "#1b1a22", field: "#121117", page: "#0b0b0d", panel: "#221f2c", accent: "#b49cff", art: "/wallpapers/fx-jpeg.jpg", ...dark },
  { id: "fx-noir", name: "Noir", group: "Effects", newtab: "launch", strip: "#0a0a0a", toolbar: "#161616", field: "#0f0f0f", page: "#090909", panel: "#1c1c1c", accent: "#e8e8e8", art: "/wallpapers/fx-noir.jpg", ...dark },
  { id: "fx-dream", name: "Dream", group: "Effects", newtab: "focus", strip: "#070c16", toolbar: "#0f1726", field: "#0b111d", page: "#070b14", panel: "#16203a", accent: "#8fb8ff", art: "/wallpapers/fx-dream.jpg", ...dark },
  { id: "retro", name: "Retro gray", group: "Brick worlds", strip: "#202124", toolbar: "#34363b", field: "#26282c", page: "#1f2023", panel: "#383a40", accent: "#e0e0e0", art: "retroGray", pixel: true, ...dark },
];

/** what the theme picker offers: comet's themes, and of the old ones only windows and minecraft */
export const PICKER: { label: string; ids: string[] }[] = [
  { label: "Comet", ids: ["comet", "comet-midnight", "comet-ocean", "comet-forest", "comet-plum", "comet-ember", "comet-rose", "comet-gold", "comet-slate", "comet-mono", "comet-day", "comet-paper"] },
  { label: "Windows", ids: ["xp", "seven", "w98"] },
  { label: "Minecraft", ids: ["blockworld", "overworld", "caves", "nether", "end"] },
];
export const PICKER_IDS = new Set(PICKER.flatMap((g) => g.ids));

export function themeById(id: string | undefined): Theme {
  return THEMES.find((t) => t.id === id) ?? THEMES[0];
}

const WALL_KEY = "eywa.wallpaper";
/** your own new tab picture (kept in this computer's browser storage) */
export function getWallpaper(): string | null {
  try {
    return localStorage.getItem(WALL_KEY);
  } catch {
    return null;
  }
}
export function setWallpaper(dataUrl: string | null) {
  try {
    if (dataUrl) localStorage.setItem(WALL_KEY, dataUrl);
    else localStorage.removeItem(WALL_KEY);
    window.dispatchEvent(new Event("eywa-wallpaper"));
  } catch {
    /* storage full: the picture just isn't kept */
  }
}

/** the css background of the new tab page */
export function background(t: Theme, wallpaper: string | null): { css: string; pixelated: boolean } {
  // "css:none" = no picture, "css:#123456" / "css:linear-gradient(…)" = a colour you picked on the new tab
  if (wallpaper === "css:none") return { css: t.page, pixelated: false };
  if (wallpaper?.startsWith("css:")) return { css: wallpaper.slice(4), pixelated: false };
  if (wallpaper) return { css: `url("${wallpaper}") center / cover no-repeat`, pixelated: false };
  if (t.art === "comet") return { css: `url("/comet-sky.jpg") center 35% / cover no-repeat`, pixelated: false };
  // the two retro desktops get their real wallpapers (seven's without the logo in the middle)
  if (t.art === "hills") return { css: `url("/wallpapers/xp.jpg") center / cover no-repeat`, pixelated: false };
  if (t.art === "aero") return { css: `url("/wallpapers/seven.jpg") center / cover no-repeat`, pixelated: false };
  // the effect themes: a picture in public/wallpapers (the pixel one stays crisp)
  if (t.art.startsWith("/wallpapers/")) return { css: `url("${t.art}") center 35% / cover no-repeat`, pixelated: t.art.includes("pixel") };
  const sc = scene(t.art);
  if (sc) return { css: `url("${sc}") center / cover no-repeat`, pixelated: false };
  const a = art(t.art);
  if (a) return { css: `url("${a}") center bottom / cover no-repeat`, pixelated: true };
  return { css: t.art, pixelated: false };
}

// eywa chromium with one of eywa's own themes (eywa, comet, nova): comet's flat grey frame (strip, toolbar and pages one grey, teal accent)
const COMET_GREY = { strip: "#18191a", toolbar: "#1f2020", field: "#262727", page: "#1f2020", panel: "#2b2c2c", accent: "#20b8cd" };
function apply(t0: Theme) {
  const r = document.documentElement;
  const t = r.dataset.engine === "chromium" && ["eywa", "nova"].includes(t0.id) ? { ...t0, ...COMET_GREY } : t0;
  if (r.dataset.engine === "chromium" && (t !== t0 || t0.group === "Comet")) r.dataset.crframe = "1";
  else delete r.dataset.crframe;
  r.dataset.theme = t.id;
  r.style.setProperty("--strip", t.strip);
  r.style.setProperty("--toolbar", t.toolbar);
  r.style.setProperty("--field", t.field);
  r.style.setProperty("--page", t.page);
  r.style.setProperty("--panel", t.panel);
  r.style.setProperty("--fg", t.fg);
  r.style.setProperty("--accent", t.accent);
  r.style.colorScheme = t.fg === light.fg ? "light" : "dark";
  // css: comet's sky only in dark themes (html[data-scheme])
  r.dataset.scheme = t.fg === light.fg ? "light" : "dark";
  if (t.skin) r.dataset.skin = t.skin;
  else delete r.dataset.skin;
  // christmas themes: the comet everywhere in eywa wears a santa hat (css: .xmas-only)
  if (t.snow) r.dataset.xmas = "1";
  else delete r.dataset.xmas;
  const st = t.stripTile ? tile(t.stripTile) : null;
  const tt = t.toolbarTile ? tile(t.toolbarTile) : null;
  r.style.setProperty("--strip-img", st ? `url("${st}")` : "none");
  r.style.setProperty("--toolbar-img", tt ? `url("${tt}")` : "none");
  if (t.frameArt) {
    r.style.setProperty("--frame-art", t.frameArt);
    r.dataset.frameart = "";
  } else {
    r.style.removeProperty("--frame-art");
    delete r.dataset.frameart;
  }
}

/** follows the theme setting in every eywa window / page */
export function useTheme(): Theme {
  const [t, setT] = useState<Theme>(() => {
    let id: string | undefined;
    try {
      id = localStorage.getItem("eywa.theme") ?? undefined;
    } catch {
      /* no storage */
    }
    const th = themeById(id);
    apply(th);
    return th;
  });
  useEffect(() => {
    const use = (s: Settings) => {
      document.documentElement.dataset.anim = s.animations ?? "lively";
      // older and slower pcs (4 cores or less, 4 gb or less): the endless decoration (twinkling stars, drifting
      // planets, blinking lights) stops, everything you click still animates
      const nav = navigator as Navigator & { deviceMemory?: number };
      const weak = (navigator.hardwareConcurrency || 8) <= 4 || (nav.deviceMemory ?? 8) <= 4;
      document.documentElement.toggleAttribute("data-lite", weak);
      const th = themeById(s.theme);
      apply(th);
      const c = customOf(s);
      applyCustom(c);
      // the frame tells rust the colours, for pages rust draws itself (the error page)
      if (location.hash.startsWith("#/shell")) invoke("theme_sync", { page: th.page, fg: th.fg, accent: c.accent ?? th.accent }).catch(() => {});
      setT(th);
      try {
        localStorage.setItem("eywa.theme", th.id);
      } catch {
        /* no storage */
      }
    };
    invoke<Settings>("settings_get").then(use).catch(() => {});
    return on<Settings>("settings", use);
  }, []);
  return t;
}

export function useWallpaper(): string | null {
  const [w, setW] = useState(getWallpaper);
  useEffect(() => {
    const f = () => setW(getWallpaper());
    window.addEventListener("eywa-wallpaper", f);
    window.addEventListener("storage", f);
    return () => {
      window.removeEventListener("eywa-wallpaper", f);
      window.removeEventListener("storage", f);
    };
  }, []);
  return w;
}

// ───── new tab look: keep a theme's layout, swap its background (or the other way round) ─────

export type NtLayout = "theme" | "eywa" | "launch" | "spotlight" | "feed" | "focus" | "clock" | "orbit" | "xp" | "seven" | "w98" | "block" | "classic06" | "photo" | "chrome" | "firefox" | "edge";
export const NT_LAYOUTS: { id: NtLayout; name: string }[] = [
  { id: "theme", name: "Same as theme" },
  { id: "eywa", name: "Eywa" },
  { id: "photo", name: "Brave (new photo every tab)" },
  { id: "chrome", name: "Chrome" },
  { id: "firefox", name: "Firefox" },
  { id: "edge", name: "Edge (photo)" },
  { id: "launch", name: "Launch pad" },
  { id: "spotlight", name: "Spotlight" },
  { id: "feed", name: "Feed" },
  { id: "focus", name: "Just search" },
  { id: "clock", name: "Clock" },
  { id: "orbit", name: "Orbit" },
  { id: "xp", name: "XP desktop" },
  { id: "seven", name: "Seven desktop" },
  { id: "w98", name: "98 desktop" },
  { id: "block", name: "Game menu" },
  { id: "classic06", name: "2006 site" },
];
/** bg = id of the theme whose picture to use (null = the current theme's own) */
export type Look = { layout: NtLayout; bg: string | null };
const LOOK_KEY = "eywa.look";

function getLook(): Look {
  try {
    const v = JSON.parse(localStorage.getItem(LOOK_KEY) ?? "null");
    if (v && typeof v === "object") return { layout: NT_LAYOUTS.some((l) => l.id === v.layout) ? v.layout : "theme", bg: typeof v.bg === "string" ? v.bg : null };
  } catch {
    /* nothing kept */
  }
  return { layout: "theme", bg: null };
}
export function setLook(patch: Partial<Look>) {
  try {
    localStorage.setItem(LOOK_KEY, JSON.stringify({ ...getLook(), ...patch }));
    window.dispatchEvent(new Event("eywa-look"));
  } catch {
    /* no storage */
  }
}
export function useLook(): Look {
  const [l, setL] = useState(getLook);
  useEffect(() => {
    const f = () => setL(getLook());
    window.addEventListener("eywa-look", f);
    window.addEventListener("storage", f);
    return () => {
      window.removeEventListener("eywa-look", f);
      window.removeEventListener("storage", f);
    };
  }, []);
  return l;
}
/** which layout the new tab really uses */
export function ntLayout(theme: Theme, look: Look): Exclude<NtLayout, "theme"> {
  if (look.layout !== "theme") return look.layout;
  return theme.newtab ?? theme.skin ?? "eywa";
}
