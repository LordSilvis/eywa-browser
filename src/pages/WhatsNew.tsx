// eywa://whats-new — opens by itself after an update (like chrome's "what's new"), in comet style:
// one feature at a time with a real picture of it, cards along the bottom, plays through on its own
import { useEffect, useRef, useState } from "react";
import * as L from "lucide-react";
import { crLook, invoke } from "@/lib/api";
import { CrIcon } from "@/lib/crIcons";
import { CometMark } from "@/lib/ui";
import { CometSky } from "@/lib/space";
import { AvatarArt } from "@/lib/avatars";

const PLANETS = ["tide", "ember", "rift", "lagoon", "saffron", "moss", "flare", "graphite"];

type Feature = {
  id: string;
  card: string;
  /** the headline, the second part glows */
  title: [string, string];
  text: string;
  steps: string[];
  tip?: string;
  /** what the big button does */
  try: { label: string; run: () => unknown };
  /** the card colour along the bottom */
  tint: [string, string];
  /** a real picture of that part of eywa, and the spot the camera drifts to */
  shot: string;
  focus: string;
};

const go = (input: string) => () => invoke("go", { input });

const ALL_FEATURES: Feature[] = [
  {
    id: "ask-search",
    card: "4how is your search",
    title: ["Search is 4how now,", "with sources"],
    text: "Type in the address bar and 4how answers: he searches the web, reads the best pages and writes the answer with numbered sources. Links and images are one click away, and eywa.lol/search leads to 4how too. Plugins search only Reddit, GitHub, YouTube or Roblox, deep research reads twice as many pages.",
    steps: ["Type a question in the address bar and press Enter.", "Open the sources on the right, or the Links and Images tabs.", "The + in the box: plugins, skills, projects and deep research."],
    tip: "Rather keep Google? Settings → Search engine.",
    try: { label: "Search engine", run: go("eywa://settings/search") },
    tint: ["#0b2a33", "#05060a"],
    shot: "/whatsnew/n-4how-search.jpg",
    focus: "60% 30%",
  },
  {
    id: "ask-side",
    card: "4how reads the page",
    title: ["4how reads the page", "you have open"],
    text: "Eywa now hands 4how the text of the page itself, so he also understands pages behind a login and ones that build themselves. New buttons next to every page: explain what you selected, an outline, important links, dates and prices, can I trust this, quiz me.",
    steps: ["Click Assistant in the toolbar.", "Pick a button or ask about the page.", "Select text first and ask 4how to explain it."],
    tip: "Private tabs are never shown to 4how.",
    try: { label: "Got it", run: () => {} },
    tint: ["#1a2440", "#05060a"],
    shot: "/whatsnew/n-4how-side.jpg",
    focus: "85% 40%",
  },
  {
    id: "ask-plus",
    card: "Plugins and deep research",
    title: ["More in the box:", "plugins, skills, projects"],
    text: "The + in 4how's box opens a menu like Comet's with a preview on the right: add text files, search only one site, keep a project's notes in mind, research deeper, or shape the answer as steps, a table or pros and cons. Save answers as artifacts and let questions run again every day.",
    steps: ["Click the + in 4how's box.", "Rest the mouse on a row to see what it does.", "Plugins, artifacts and automations are in the sidebar too."],
    try: { label: "Open 4how", run: go("https://eywa.lol/ask") },
    tint: ["#2a1f10", "#05060a"],
    shot: "/whatsnew/n-4how-plus.jpg",
    focus: "75% 70%",
  },
  {
    id: "you-eywa",
    card: "Settings like Comet",
    title: ["You and Eywa,", "clean and quiet"],
    text: "Your profile with its planet picture, signing in to eywa.lol and importing from another browser now sit in one quiet card like Comet's. The update box doesn't get cut off anymore, and this page only shows real pictures.",
    steps: ["Open Settings → You and Eywa.", "Pick a planet for your profile.", "Sign in to eywa.lol to sync."],
    try: { label: "Open settings", run: go("eywa://settings/you") },
    tint: ["#103038", "#05060a"],
    shot: "/whatsnew/n-settings.jpg",
    focus: "55% 30%",
  },
  {
    id: "devtools2",
    card: "DevTools in your style",
    title: ["Eywa's DevTools look like", "your browser's"],
    text: "In the Chrome, Brave, Vivaldi, Opera, DuckDuckGo and Arc styles they look like Chrome's DevTools, in Edge like Edge's, in Firefox, LibreWolf, Tor and Zen like Firefox's (with Inspector), in Safari like Safari's Web Inspector. Eywa and Comet keep the comet look.",
    steps: ["Press F12 on any website.", "Pick a browser style: the DevTools follow it."],
    try: { label: "Browser styles", run: go("eywa://settings/appearance") },
    tint: ["#1a1a1f", "#05060a"],
    shot: "/whatsnew/v-devtools.jpg",
    focus: "50% 80%",
  },
  {
    id: "eqall",
    card: "EQ on more sites, lighter",
    title: ["The equalizer works", "on a lot more sites"],
    text: "The EQ now also reaches videos and songs from other sites (when they allow it), sound pages make themselves (games, music apps) and players embedded in a page. Ambient mode doesn't lag anymore, and Eywa needs less memory: tabs of the same site share one process and background tabs sleep after 10 minutes.",
    steps: ["Click the EQ button in the toolbar.", "Pick a preset or drag the bands.", "Play something: it's in the sound right away."],
    tip: "Spotify, Netflix and other copy-protected players can't be changed by any browser's EQ: their sound is sealed off.",
    try: { label: "Performance", run: go("eywa://settings/performance") },
    tint: ["#0b2a33", "#05060a"],
    shot: "/whatsnew/v-tools.jpg",
    focus: "70% 30%",
  },
  {
    id: "tablist",
    card: "A tab list like your browser",
    title: ["The tab list", "looks like your browser's"],
    text: "The ⌄ next to the tabs now sits level with the window buttons, like in Brave, and its list is that browser's own: Brave's with Search and Organize, Chrome's round search, Firefox's list of all tabs, and a comet one in Eywa. Recently closed tabs are in it too, and Organize puts a site's tabs into a group in one click.",
    steps: ["Click ⌄ next to your tabs (or Ctrl+Shift+A).", "Type to find a tab, or reopen a closed one.", "In Brave's: Organize groups tabs by site."],
    tip: "Settings → Accessibility → Interface size makes Eywa's tabs, toolbar and menus smaller or bigger. Auto shrinks them a bit on small screens.",
    try: { label: "Interface size", run: go("eywa://settings/accessibility") },
    tint: ["#1a1340", "#05060a"],
    shot: "/whatsnew/v-tablist.jpg",
    focus: "50% 30%",
  },
  {
    id: "updater",
    card: "Updates you can watch",
    title: ["Updating looks like", "installing now"],
    text: "Restart to update and Eywa doesn't just vanish anymore: its own update window opens, shows the new version going in and opens Eywa again when it's done. The update box fits your browser style too.",
    steps: ["Click Update in the toolbar.", "Restart now: the update window takes over.", "Eywa opens again with your tabs."],
    tip: "An old What's new tab closes by itself when the new one opens.",
    try: { label: "About Eywa", run: go("eywa://settings/about") },
    tint: ["#0b2a33", "#05060a"],
    shot: "/whatsnew/v-updater.jpg",
    focus: "50% 50%",
  },
  {
    id: "updates",
    card: "Updates that show up",
    title: ["Updates show up", "and don't get stuck"],
    text: "When a new Eywa is out, the Update button shows up right away, and a note pops up when it's ready. A download that fails tries again and tells you why, instead of quietly never showing up. Eywa checks every hour now, and the update box got the comet look.",
    steps: ["Settings → About Eywa shows where an update is at.", "Click Update in the toolbar any time."],
    tip: "If an update can't be downloaded, you can always get the newest Eywa from eywa.lol/browser.",
    try: { label: "About Eywa", run: go("eywa://settings/about") },
    tint: ["#0b1a33", "#05060a"],
    shot: "/whatsnew/v-updates.jpg",
    focus: "70% 40%",
  },
  {
    id: "trust",
    card: "Check Eywa yourself",
    title: ["Every file of Eywa", "you can check yourself"],
    text: "Every release now has a fingerprint (SHA-256) for each file and virus scans by ~70 antivirus engines. eywa.lol/browser/trust shows them, and how to compare your download. The installer asks Windows for admin rights the normal way now too.",
    steps: ["Open eywa.lol/browser/trust.", "Compare the fingerprint with your download."],
    tip: "Windows says \"unknown publisher\" for every app without a paid certificate. It doesn't mean the file is unsafe.",
    try: { label: "Open the page", run: go("https://eywa.lol/browser/trust") },
    tint: ["#0b1a33", "#05060a"],
    shot: "/whatsnew/v-trust.jpg",
    focus: "50% 30%",
  },
  {
    id: "private",
    card: "Private & Tor in your style",
    title: ["Private and Tor tabs", "look like your browser"],
    text: "Pick Brave, Chrome, Edge, Firefox or Tor as your browser style and the private page is that browser's own. In the eywa style the dot comet is back, with Tor in a comet panel. Much lighter too: no more lag in private windows. And \"Not now\" on translating is remembered.",
    steps: ["Press Ctrl+Shift+N for a private window.", "Change the browser style and open one again."],
    tip: "A Tor tab never sends what you type to a search engine for suggestions: that would go past Tor.",
    try: { label: "Private window", run: () => invoke("window_private").catch(() => {}) },
    tint: ["#1a0f2e", "#05060a"],
    shot: "/whatsnew/v-private.jpg",
    focus: "50% 30%",
  },
  {
    id: "menus",
    card: "Menus like the real browsers",
    title: ["Every browser style", "has its browser's menu"],
    text: "Pick Brave, Chrome, Edge, Firefox or any other browser style and the ⋮ menu is that browser's plain list, with its names. And eywa got lighter: ambient mode doesn't lag anymore, background tabs use less memory.",
    steps: ["Pick a browser style.", "Open the menu on the right of the toolbar."],
    tip: "The eywa and comet styles keep eywa's own menu with your profile and the tiles.",
    try: { label: "Browser styles", run: go("eywa://settings/appearance") },
    tint: ["#2a1208", "#0a0a0d"],
    shot: "/whatsnew/v-menus.jpg",
    focus: "50% 20%",
  },
  {
    id: "tools",
    card: "Ambient mode & EQ everywhere",
    title: ["Ambient mode and the EQ", "in every browser style"],
    text: "The ambient mode button and the equalizer are in the toolbar of every browser style now, Brave and the one-line layout included.",
    steps: ["Pick any browser style.", "Click the glow button for ambient mode, the wave for the equalizer."],
    tip: "Hide either one in settings → make it yours → toolbar.",
    try: { label: "Toolbar", run: go("eywa://settings/appearance") },
    tint: ["#0f1a2a", "#0a0a0d"],
    shot: "/whatsnew/v-tools.jpg",
    focus: "100% 50%",
  },
  {
    id: "bars",
    card: "Address bars like the real ones",
    title: ["Every browser style", "has its own address bar"],
    text: "In Brave the list now grows right out of the address bar like in Brave, and the bookmark button sits right against it. Chrome, Edge, Vivaldi, DuckDuckGo and Opera open into a rounded list, Firefox, Tor and LibreWolf into their wide panel.",
    steps: ["Pick a browser style.", "Type something in the address bar."],
    tip: "Safari, Arc and Zen keep their floating list.",
    try: { label: "Browser styles", run: go("eywa://settings/appearance") },
    tint: ["#2a1208", "#0a0a0d"],
    shot: "/whatsnew/v-bravebar.jpg",
    focus: "50% 20%",
  },
  {
    id: "themes2",
    card: "Every theme, for real",
    title: ["Every browser theme", "shows the real thing"],
    text: "All browser themes now show a real picture of Eywa in that theme, with the real logo of that browser next to its name, Arc, DuckDuckGo and LibreWolf included.",
    steps: ["Settings → Appearance.", "Scroll to Like your old browser.", "Pick one, Eywa changes right away."],
    tip: "The style (tabs, address bar, menus) comes with it under Make it yours.",
    try: { label: "Themes", run: go("eywa://settings/appearance") },
    tint: ["#0c1a33", "#0a0a0d"],
    shot: "/whatsnew/v-themes.jpg",
    focus: "50% 30%",
  },
  {
    id: "extmenu",
    card: "Popups like your browser",
    title: ["Every popup", "fits your browser"],
    text: "When Eywa looks like Chrome, Brave, Edge, Arc or another browser, every popup looks like that browser's own: the menu, the extensions, the prompts, in its colours and its font. In the Eywa and Comet looks they keep their planet and stars.",
    steps: ["Pick a browser style.", "Open the ⋮ menu or click the puzzle piece."],
    tip: "Light themes show it light too.",
    try: { label: "Browser styles", run: go("eywa://settings/appearance") },
    tint: ["#1a1a1f", "#0a0a0d"],
    shot: "/whatsnew/v-extmenu.jpg",
    focus: "50% 20%",
  },
  {
    id: "brave",
    card: "Brave, like the real one",
    title: ["A new photo", "on every tab"],
    text: "The Brave style's new tab now looks like Brave: a new photo every time, your sites in frosted tiles, and statistics, news and a Tor window along the bottom. The toolbar has Brave's sizes and the orange shield.",
    steps: ["Settings → Make it yours: pick Brave.", "Open a new tab.", "Click the photographer's name for another photo."],
    tip: "Every other style brings its own new tab too: Chrome, Firefox and Edge.",
    try: { label: "Browser styles", run: go("eywa://settings/appearance") },
    tint: ["#3a1408", "#0b0a0c"],
    shot: "/whatsnew/v-brave.jpg",
    focus: "50% 70%",
  },
  {
    id: "newtabs2",
    card: "New tabs like your old browser",
    title: ["Chrome, Firefox and Edge", "new tab pages"],
    text: "Each browser style brings its own new tab page now, and picking the style picks it for you. The address bar list doesn't lag or jump anymore.",
    steps: ["Settings → Make it yours: pick a browser style.", "Or on the new tab: Customize → Layout."],
    try: { label: "Browser styles", run: go("eywa://settings/appearance") },
    tint: ["#0b1a33", "#05060c"],
    shot: "/whatsnew/v-newtabs.jpg",
    focus: "50% 40%",
  },
  {
    id: "notify",
    card: "Notifications",
    title: ["Notifications like", "Windows draws them"],
    text: "A finished download, being your default browser and the notifications of sites come as cards like Windows 11's own, with buttons right in them. Back after a search result works again too.",
    steps: ["Download something: Open or Show in folder right in the card.", "Sites that send notifications show them the same way."],
    try: { label: "Downloads", run: go("eywa://downloads") },
    tint: ["#2a1a3a", "#0b0a0c"],
    shot: "/whatsnew/v-notify.jpg",
    focus: "80% 80%",
  },
  {
    id: "menus",
    card: "Icons & menus",
    title: ["Every browser style with", "its own icons and menus"],
    text: "Chrome's material icons and flat menus, Edge's frosted menus, Opera GX's neon line, Safari's blue rows. Plus new DuckDuckGo, Tor Browser and LibreWolf styles.",
    steps: ["Settings → Make it yours.", "Pick a browser style.", "Open the menu (top right) to see it."],
    try: { label: "Browser styles", run: go("eywa://settings/appearance") },
    tint: ["#0a2238", "#05060c"],
    shot: "/whatsnew/v-menus.jpg",
    focus: "85% 30%",
  },
  {
    id: "fxthemes",
    card: "Effect themes",
    title: ["Deep fried, pixel,", "sepia and more"],
    text: "Seven new themes made from the ERROR bot's picture effects, all on Eywa's comet sky: Deep fried, Sepia, Inverted (a light one), Pixel sky, Needs more JPEG, Noir and Dream. Each one colours the whole browser to match and comes with its own new tab.",
    steps: ["Settings → Themes.", "Scroll down to “Effects”.", "Pick one, the new tab changes right away."],
    tip: "Like the picture but not the layout? Change the new tab under “Customize this page”.",
    try: { label: "Themes", run: go("eywa://settings/appearance") },
    tint: ["#00083a", "#05060c"],
    shot: "/whatsnew/fxthemes.jpg",
    focus: "30% 30%",
  },
  {
    id: "oldbrowser",
    card: "Like your old browser",
    title: ["Feels like the browser", "you came from"],
    text: "Coming from Brave, Chrome, Firefox, Zen or Comet? Their colours are now themes, dark and light, and picking a browser style brings its colours along. The Brave style looks much more like Brave now: flat tabs with lines between them and the address bar as a dark box in the middle. After importing your bookmarks, Eywa offers to look like the browser you came from in one click. Right-click on pictures finds more of them too (pictures behind see-through layers or set as a background), and Linux gets an .rpm for Fedora and openSUSE.",
    steps: ["Settings → Themes: “Like your old browser”.", "Or Settings → Make it yours: pick a browser style.", "Importing from Brave & co: “Make it feel like Brave”."],
    tip: "Change the colours any time, the style stays.",
    try: { label: "Themes", run: go("eywa://settings/appearance") },
    tint: ["#2a1410", "#0b0a0c"],
    shot: "/whatsnew/oldbrowser.jpg",
    focus: "40% 30%",
  },
  {
    id: "popfix",
    card: "Pop-ups & downloads",
    title: ["New tabs and", "downloads work again"],
    text: "Buttons that open a new tab after your click open it again, also when the page waits a moment before it does. Pop-ups a page opens on its own ask again: block, allow once or always allow. And a tab a page opens just for a download (Discord's download button) now stays until the file is saved, then closes, so the download doesn't stop halfway anymore.",
    steps: ["Click something that opens a new tab: it opens.", "A page opens a pop-up by itself: Eywa asks under the address bar.", "Download from Discord: the file lands in Downloads."],
    tip: "Changed your mind about a site? Its pop-up setting is in the site settings.",
    try: { label: "Site settings", run: go("eywa://settings/privacy") },
    tint: ["#0b2a3a", "#05080e"],
    shot: "/whatsnew/popups.jpg",
    focus: "20% 20%",
  },
  {
    id: "redcursor",
    card: "Red & the cursor",
    title: ["Red themes", "and a comet cursor"],
    text: "Two red themes: Scarlet, deep red with white, and Red & White, a red bar over a white window. Turn on the Eywa cursor and the comet is your mouse pointer, in Eywa and on websites, or pick your own picture for it. Shields now follows your panel look too (space, comet glow or plain), like the equalizer.",
    steps: ["Themes: Settings → Themes and new tab → Colour.", "Cursor: Settings → Make it yours → Eywa cursor.", "Panel look: Make it yours → Panels and pop-ups."],
    tip: "Open pages pick up the cursor when you reload them.",
    try: { label: "Make it yours", run: go("eywa://settings/customize") },
    tint: ["#5a0c18", "#140306"],
    shot: "/whatsnew/redcursor.jpg",
    focus: "50% 20%",
  },
  {
    id: "xmasicon",
    card: "Christmas icon",
    title: ["The comet", "in a santa hat"],
    text: "Two Christmas app icons for the window, the taskbar and your shortcuts: the comet with a santa hat and lights along its tail, alone or on the night badge. Eywa also got a lot lighter: tab icons are shrunk before they reach the tab bar, so pages full of blocked ads don't slow the window down anymore.",
    steps: ["Open Settings → Themes and new tab.", "Under “App icon”, pick one from “Christmas”.", "The taskbar and your shortcuts change right away."],
    try: { label: "Pick an icon", run: go("eywa://settings/appearance") },
    tint: ["#3a1820", "#0a0c14"],
    shot: "/whatsnew/xmasicon.jpg",
    focus: "50% 40%",
  },
  {
    id: "media",
    card: "Songs and videos",
    title: ["Songs and videos", "play right away"],
    text: "A link straight to a song or a video (.ogg, .mp3, .mp4 …) opens in Eywa's own player instead of a black page: play and pause, seek, volume, speed, repeat and save.",
    steps: ["Click a link to a song or a video file.", "It plays in Eywa's player.", "Save it or open the plain file at the bottom right."],
    tip: "Space plays and pauses, the arrow keys jump 5 seconds or change the volume.",
    try: { label: "Downloads", run: go("eywa://downloads") },
    tint: ["#2a3566", "#0c1020"],
    shot: "/whatsnew/media.jpg",
    focus: "50% 50%",
  },
  {
    id: "icons",
    card: "Browser icons",
    title: ["Every browser", "with its own icon"],
    text: "Chrome, Comet and Zen show their own icons now: next to their browser style and when you bring your bookmarks, history and extensions over.",
    steps: ["Open Settings → You and Eywa.", "Open “Import from another browser”.", "Pick your old browser and import."],
    tip: "Passwords stay where they are, Eywa only takes bookmarks, history and extensions.",
    try: { label: "Import", run: go("eywa://settings/you") },
    tint: ["#1f3a5a", "#0a1420"],
    shot: "/whatsnew/icons.jpg",
    focus: "60% 75%",
  },
  {
    id: "stylepics",
    card: "Style previews",
    title: ["See every style", "before you pick"],
    text: "The browser styles show a real picture of Eywa in that style, with the browser's own icon next to its name, so you see the tabs, the address bar and the page edges before you switch.",
    steps: ["Open Settings → Make it yours.", "Look through the pictures under “Browser style”.", "Click the one you like."],
    tip: "The cards also fit a narrow window now, like in split view.",
    try: { label: "Make it yours", run: go("eywa://settings/customize") },
    tint: ["#2b3d66", "#0c1222"],
    shot: "/whatsnew/styles.jpg",
    focus: "60% 40%",
  },
  {
    id: "devtools",
    card: "DevTools",
    title: ["Eywa's own", "DevTools"],
    text: "F12 opens Eywa's DevTools under the page instead of Edge's window: the page's elements with their styles, the console, everything it loads and what it stores. In the comet look, docked at the bottom or on the side.",
    steps: ["Open a website and press F12.", "Pick an element, or switch to Console, Network or Storage.", "Dock it to the side with the button at the top right."],
    tip: "Run JavaScript on the page right in the console, with ↑ for what you typed before.",
    try: { label: "Try it on eywa.lol", run: go("https://eywa.lol") },
    tint: ["#24406e", "#0b1426"],
    shot: "/whatsnew/devtools.jpg",
    focus: "50% 80%",
  },
  {
    id: "looks",
    card: "Browser styles",
    title: ["Feels like", "your old browser"],
    text: "Make Eywa look and move like Comet, Brave, Zen, Chrome or Firefox: where the tabs go, the address bar, the page edges and the animations of popups, menus and new tabs.",
    steps: ["Open Settings → Make it yours.", "Pick a style under “Browser style”.", "Change “Animations like” on its own under Motion."],
    tip: "Your theme's colours stay, only the shape and the movement change.",
    try: { label: "Make it yours", run: go("eywa://settings/customize") },
    tint: ["#3a3070", "#120e26"],
    shot: "/whatsnew/looks.jpg",
    focus: "70% 40%",
  },
  {
    id: "adwall",
    card: "Ad blocker walls",
    title: ["Sites that want", "the ad blocker off"],
    text: "When a site puts up a box asking you to turn off your ad blocker, Eywa notices and asks: lower the shields just for that site, keep them up, or never ask there again.",
    steps: ["Open a site that asks you to turn off your ad blocker.", "Eywa asks under the shield.", "Pick “Turn off here” or keep them up."],
    tip: "Every other site stays protected. Turn them back on with the shield in the toolbar.",
    try: { label: "Open privacy", run: go("eywa://settings/privacy") },
    tint: ["#5a2a1c", "#1e0d08"],
    shot: "/whatsnew/adwall.jpg",
    focus: "75% 20%",
  },
  {
    id: "newtabs",
    card: "New tabs",
    title: ["Your clicks open,", "pop-ups ask"],
    text: "Buttons that open a new tab open it again, also when the page fills it in a moment later. A tab that only starts a download closes by itself, and sign-in windows close when you're done.",
    steps: ["Click a button that opens a new tab.", "A pop-up the page opens by itself waits for you.", "Pick Block, Allow once or Always allow."],
    tip: "Sign-in windows no longer show Edge's passkey box. The site's passkey button still works with Windows Hello.",
    try: { label: "Site settings", run: go("eywa://settings/privacy") },
    tint: ["#1f4f6e", "#0a1824"],
    shot: "/whatsnew/newtabs.jpg",
    focus: "20% 20%",
  },
  {
    id: "palette",
    card: "Command palette",
    title: ["Everything with", "one shortcut"],
    text: "Press Ctrl+Shift+P and type: actions, open tabs, bookmarks, pages and every part of the settings show up in one list. Menus, the address bar's list and the palette take the comet look too.",
    steps: ["Press Ctrl+Shift+P.", "Type what you're looking for.", "Press Enter or click it."],
    tip: "Settings → Make it yours has new layouts for the settings page and for the address bar's list.",
    try: { label: "Make it yours", run: go("eywa://settings/customize") },
    tint: ["#2b3a6e", "#0c1229"],
    shot: "/whatsnew/palette.jpg",
    focus: "50% 30%",
  },
  {
    id: "shields",
    card: "Shields per site",
    title: ["Shields for", "just this site"],
    text: "The shields panel now sets things for the site you're on: block its scripts, or forget it when Eywa closes. The settings for every site sit folded in below.",
    steps: ["Click the shield in the toolbar.", "Switch what you want for this site.", "Open “For every site” for the rest."],
    tip: "Adding extensions works again, from the store and from a link.",
    try: { label: "Open privacy", run: go("eywa://settings/privacy") },
    tint: ["#1d5a6a", "#0a1c22"],
    shot: "/whatsnew/shields.jpg",
    focus: "90% 20%",
  },
  {
    id: "spacebar",
    card: "Comet look",
    title: ["Space for", "the whole frame"],
    text: "Your tabs and toolbar can sit in the comet sky now, with stars and the planets' light. Downloads, extensions and pop-ups take the space look, the comet glow or your theme's own. Ambient mode got its own settings too.",
    steps: ["Open Settings → Make it yours.", "Switch on “Comet look for the bars”.", "Under “Panels and pop-ups”, pick a look."],
    tip: "Downloads show a picture of each file, how far along it is and how long it still takes.",
    try: { label: "Make it yours", run: go("eywa://settings/customize") },
    tint: ["#2a3f7a", "#0d1530"],
    shot: "/whatsnew/spacebar.jpg",
    focus: "70% 10%",
  },
  {
    id: "privacy",
    card: "Brave's settings",
    title: ["More control,", "like in Brave"],
    text: "Block JavaScript, keep Facebook and X off other sites, send Do Not Track, choose how long your history stays, and get the Wayback Machine when a page is gone.",
    steps: ["Open Settings → Privacy and security.", "Scroll to “Social media on other sites” and “More privacy”.", "Switch on what you want."],
    tip: "Pop-ups ask now too: block, allow once or always allow.",
    try: { label: "Open privacy", run: go("eywa://settings/privacy") },
    tint: ["#1f4f7a", "#0b1d34"],
    shot: "/whatsnew/privacy.jpg",
    focus: "40% 40%",
  },
  {
    id: "eq",
    card: "Equalizer",
    title: ["Make it sound", "your way"],
    text: "Eywa has its own equalizer now, like an extension: ten bands, presets like Bass boost and Vocals, and a volume boost up to 400 % for everything you play.",
    steps: ["Click the equalizer button in the toolbar.", "Pick a preset or drag the bands yourself.", "Turn it off with the switch at the top."],
    tip: "Works on YouTube, SoundCloud and most players. Copy-protected music (like Spotify) plays as it is.",
    try: { label: "Got it", run: () => {} },
    tint: ["#1f6f7a", "#0b2d33"],
    shot: "/whatsnew/eq.jpg",
    focus: "38% 20%",
  },
  {
    id: "menu",
    card: "A faster menu",
    title: ["Submenus that", "fly out"],
    text: "Rest the mouse on History, Bookmarks, Extensions or More tools and its submenu opens right beside the menu, with your bookmarks and recently closed tabs in it.",
    steps: ["Open the ⋮ menu.", "Rest the mouse on a row with an arrow.", "Pick what you need, no extra clicks."],
    try: { label: "Got it", run: () => {} },
    tint: ["#5b3a8f", "#2a1846"],
    shot: "/whatsnew/menu.jpg",
    focus: "82% 30%",
  },
  {
    id: "prompts",
    card: "Eywa asks first",
    title: ["Pop-ups and translations,", "your call"],
    text: "Pop-ups a page opens by itself are held back until you say so, and pages in another language ask whether to translate them, every time.",
    steps: ["A page tries a pop-up: open it or keep it blocked.", "A page in another language: translate it, or say never for that language or site.", "Change your choices in the site's settings."],
    try: { label: "Got it", run: () => {} },
    tint: ["#2d5a8f", "#0d1f38"],
    shot: "/whatsnew/prompts.jpg",
    focus: "30% 18%",
  },
  {
    id: "omnibox",
    card: "Smarter address bar",
    title: ["Every site gets its", "icon"],
    text: "Suggestions in the address bar now show each site's icon, with the part you typed in bold. The address bar shows the site's icon too, and its buttons stay put while you type.",
    steps: ["Start typing in the address bar.", "Arrow keys pick a suggestion, Enter opens it.", "Hover the icon left of the address for the site's settings."],
    tip: "Eywa keeps the icons of sites you visit on this PC, so it never has to ask a site for them.",
    try: { label: "Got it", run: () => {} },
    tint: ["#1f5f7a", "#0d2a38"],
    shot: "/whatsnew/omnibox.jpg",
    focus: "30% 20%",
  },
  {
    id: "groups",
    card: "Tab groups",
    title: ["Keep your tabs in", "groups"],
    text: "Put tabs that belong together under one coloured label. Name it, pick a colour, fold it away when you don't need it.",
    steps: ["Right-click a tab and pick “Add tab to new group”, or press Shift+Alt+P.", "Click the label to fold or open the group.", "Right-click the label to rename it, change its colour or close the whole group."],
    tip: "The grid button left of your tabs lists every group.",
    try: { label: "Got it", run: () => {} },
    tint: ["#1f7a7a", "#0b3434"],
    shot: "/whatsnew/groups.jpg",
    focus: "9% 3%",
  },
  {
    id: "passwords",
    card: "Passwords and passkeys",
    title: ["Your own", "password manager"],
    text: "Eywa offers to remember a password when you sign in and fills it in next time. Passkeys saved on your PC show up in Eywa's own list too.",
    steps: ["Sign in somewhere and press “Save” in the box that comes up.", "Next time, click the field and pick your login.", "See, edit or delete them in Settings → Autofill and passwords."],
    tip: "Passwords are encrypted and locked to your Windows account. They never leave this PC.",
    try: { label: "Open passwords", run: go("eywa://settings/autofill") },
    tint: ["#2d5a8f", "#0d1f38"],
    shot: "/whatsnew/passwords.jpg",
    focus: "70% 40%",
  },
  {
    id: "german",
    card: "More languages",
    title: ["Eywa speaks", "your language"],
    text: "Eywa's menus, settings and pages now come in German, Spanish, French, Italian, Portuguese, Polish and Turkish too. It picks your language by itself, or you choose one.",
    steps: ["Open Settings → Languages.", "Pick a language under “Eywa's language”.", "Eywa reloads its pages in that language."],
    try: { label: "Open languages", run: go("eywa://settings/languages") },
    tint: ["#7a1f4f", "#340b20"],
    shot: "/whatsnew/german.jpg",
    focus: "50% 30%",
  },
];
// newest first; only the last few updates are shown (28 cards along the bottom didn't fit)
const FEATURES = ALL_FEATURES.slice(0, 8);

export function WhatsNew() {
  return crLook() ? <CrWhatsNew /> : <EywaWhatsNew />;
}

/** eywa chromium: chromium's what's-new page (a title with the version, one big feature, then cards with a picture
 * each and a link to try it), in comet's grey and teal */
function CrWhatsNew() {
  const [version, setVersion] = useState("");
  useEffect(() => {
    invoke<{ version: string }>("app_info")
      .then((v) => setVersion(v.version))
      .catch(() => {});
  }, []);
  const [hero, ...rest] = ALL_FEATURES.slice(0, 9);
  const tryIt = (f: Feature) => (
    <button className="cr-wn-try" onClick={() => f.try.run()}>
      {f.try.label === "Got it" ? "Got it" : `Try it: ${f.try.label}`}
      <CrIcon name="v:arrow_forward" size={16} />
    </button>
  );
  return (
    <div className="cr-wn min-h-screen">
      <main className="mx-auto max-w-[1000px] px-8 pb-20 pt-14">
        <div className="mb-10 flex items-center gap-4">
          <CometMark size={44} />
          <div>
            <h1 className="text-[28px] font-medium leading-tight text-white">What's new in Eywa Chromium</h1>
            <p className="mt-1 text-[14px] text-[#9b9e9d]">{version ? `Version ${version}` : "\u00a0"}</p>
          </div>
        </div>
        <article className="cr-wn-hero">
          <img src={hero.shot} alt="" draggable={false} />
          <div className="cr-wn-hero-text">
            <p className="cr-wn-eyebrow">{hero.card}</p>
            <h2>
              {hero.title[0]} {hero.title[1]}
            </h2>
            <p className="cr-wn-body">{hero.text}</p>
            {tryIt(hero)}
          </div>
        </article>
        <div className="cr-wn-grid">
          {rest.map((f) => (
            <article key={f.id} className="cr-wn-card">
              <img src={f.shot} alt="" draggable={false} loading="lazy" />
              <div className="p-5">
                <p className="cr-wn-eyebrow">{f.card}</p>
                <h3>
                  {f.title[0]} {f.title[1]}
                </h3>
                <p className="cr-wn-body line-clamp-4">{f.text}</p>
                {tryIt(f)}
              </div>
            </article>
          ))}
        </div>
        <div className="mt-10 flex justify-center">
          <button className="cr-btn" onClick={go("https://eywa.lol/browser/changelog")}>
            See all updates
          </button>
        </div>
      </main>
    </div>
  );
}

function EywaWhatsNew() {
  const [i, setI] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [version, setVersion] = useState("");
  const strip = useRef<HTMLDivElement>(null);
  const f = FEATURES[i];
  useEffect(() => {
    invoke<{ version: string }>("app_info")
      .then((v) => setVersion(v.version))
      .catch(() => {});
    // the pictures are ready before you click through
    FEATURES.forEach((x) => (new Image().src = x.shot));
  }, []);
  // plays through on its own, like a slideshow
  useEffect(() => {
    if (!playing) return;
    // each picture stays 9 s
    const t = setTimeout(() => setI((n) => (n + 1) % FEATURES.length), 9000);
    return () => clearTimeout(t);
  }, [i, playing]);
  useEffect(() => {
    strip.current?.querySelector<HTMLElement>(`[data-i="${i}"]`)?.scrollIntoView({ behavior: "smooth", inline: "nearest", block: "nearest" });
  }, [i]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") pick(i + 1);
      else if (e.key === "ArrowLeft") pick(i - 1);
      else if (e.key === " ") setPlaying((p) => !p);
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  });
  const pick = (n: number) => {
    setI((n + FEATURES.length) % FEATURES.length);
    setPlaying(false);
  };
  return (
    <div className="wn relative flex min-h-screen flex-col overflow-hidden text-white" style={{ background: "#05060a" }}>
      {/* the installer's sky: teal haze, an olive glow, grain, three thin coloured orbits, and its dark red planet
          rising behind the picture */}
      <CometSky />
      <span aria-hidden className="wn-redplanet pointer-events-none absolute" />

      <header className="relative z-20 flex h-[64px] items-center gap-4 px-7">
        <CometMark size={24} />
        <span className="serif text-[28px] leading-none tracking-[-0.01em]">
          What's <em className="text-[#cfe0ff]">new</em>
        </span>
        <span className="h-6 w-px bg-white/15" />
        <span className="text-[13.5px] text-white/60">{version ? `Eywa was updated to ${version}` : "Eywa was updated"}</span>
        <button className="ml-auto text-[12.5px] text-white/55 underline-offset-4 hover:text-white hover:underline" onClick={go("https://eywa.lol/browser/changelog")}>
          All updates
        </button>
        <span className="rounded-full bg-white/[0.07] px-3 py-1.5 text-[12px] text-white/55 ring-1 ring-white/10 backdrop-blur">
          {i + 1} / {FEATURES.length}
        </span>
      </header>

      <main className="relative z-10 mx-auto grid w-full max-w-[1320px] flex-1 grid-cols-[minmax(300px,420px)_1fr] items-center gap-12 px-10 py-6">
        <div key={f.id} className="wn-text">
          <p className="wn-eyebrow mb-4">
            New in Eywa <span className="mx-1.5 text-white/25">/</span> <span className="text-white/80">{f.card}</span>
          </p>
          <h1 className="serif text-[60px] font-normal leading-[0.98] tracking-[-0.02em]">
            {f.title[0]} <em className="wn-em">{f.title[1]}</em>
          </h1>
          <p className="mt-4 text-[14.5px] leading-relaxed text-white/70">{f.text}</p>
          <ol className="wn-steps mt-6">
            {f.steps.map((s, n) => (
              <li key={n} className="wn-step flex items-start gap-3 px-4 py-3 text-[13.5px] leading-relaxed text-white/85" style={{ animationDelay: `${120 + n * 70}ms` }}>
                <span className="wn-num">{n + 1}</span>
                {s}
              </li>
            ))}
          </ol>
          {f.tip && (
            <p className="wn-step mt-5 flex gap-2.5 rounded-2xl bg-white/[0.05] px-4 py-3 text-[13px] leading-relaxed text-white/65 ring-1 ring-white/10 backdrop-blur" style={{ animationDelay: "380ms" }}>
              <L.Lightbulb size={16} className="mt-0.5 shrink-0 text-[#cfe0ff]" />
              {f.tip}
            </p>
          )}
          <div className="wn-step mt-7 flex gap-2.5" style={{ animationDelay: "440ms" }}>
            <button className="wn-pill" onClick={() => f.try.run()}>
              {f.try.label}
              {f.try.label !== "Got it" && <L.ArrowUpRight size={16} />}
            </button>
            <button className="wn-ghost" onClick={() => pick(i + 1)}>
              Next <L.ArrowRight size={15} />
            </button>
          </div>
        </div>

        <div className="wn-stage relative">
          <div className="wn-glow absolute -inset-[8%] rounded-[50%] blur-[60px]" style={{ background: "radial-gradient(closest-side, rgba(46,112,120,0.55), transparent)" }} />
          <svg className="wn-orbit pointer-events-none absolute -inset-[10%] h-[120%] w-[120%]" viewBox="0 0 100 100" preserveAspectRatio="none" fill="none">
            <ellipse cx="50" cy="52" rx="49" ry="30" stroke="rgba(165,200,255,0.18)" strokeWidth="0.15" />
          </svg>
          <span className="wn-comet pointer-events-none absolute" />
          <div key={f.id} className="wn-frame relative aspect-[16/10] w-full overflow-hidden rounded-[22px]">
            {/* a real picture of it in eywa (recordings didn't always load or play, so pictures only) */}
            <img src={f.shot} alt={f.card} draggable={false} className="wn-shot absolute inset-0 h-full w-full select-none object-cover" style={{ transformOrigin: f.focus, animationPlayState: playing ? "running" : "paused" }} />
            {f.focus !== "50% 50%" && <span className="wn-spot absolute h-24 w-24 -translate-x-1/2 -translate-y-1/2 rounded-full" style={{ left: f.focus.split(" ")[0], top: f.focus.split(" ")[1] }} />}
            <span className="pointer-events-none absolute inset-0 rounded-[22px] ring-1 ring-inset ring-white/15" />
            <span className="pointer-events-none absolute inset-0 bg-[linear-gradient(160deg,rgba(255,255,255,0.08),transparent_35%)]" />
          </div>
          <button className="absolute -left-5 -top-5 z-10 grid h-12 w-12 place-items-center rounded-full bg-black/45 text-white ring-1 ring-white/15 backdrop-blur transition hover:bg-black/60" title={playing ? "Pause (space)" : "Play (space)"} onClick={() => setPlaying(!playing)}>
            {playing ? <L.Pause size={17} fill="currentColor" /> : <L.Play size={17} fill="currentColor" />}
            {playing && (
              <svg key={i} className="wn-ring absolute inset-0" viewBox="0 0 48 48">
                <circle cx="24" cy="24" r="22.5" fill="none" stroke="rgba(255,255,255,.9)" strokeWidth="2" strokeDasharray="142" strokeLinecap="round" />
              </svg>
            )}
          </button>
        </div>
      </main>

      <footer className="relative z-10 flex items-center gap-3 px-10 pb-7 pt-2">
        <div ref={strip} className="wn-strip -mt-2 flex min-w-0 flex-1 gap-3 overflow-x-auto pb-1 pt-2">
          {FEATURES.map((x, n) => (
            <button
              key={x.id}
              data-i={n}
              onClick={() => pick(n)}
              className={`wn-card relative flex h-[96px] w-[268px] shrink-0 flex-col items-start overflow-hidden rounded-[20px] p-4 text-left ${n === i ? "on" : ""}`}
              style={{ ["--t" as string]: x.tint[0], animationDelay: `${n * 50}ms` }}
            >
              {/* every update gets its own little planet, like comet's profile planets */}
              <span className="relative z-[1] mb-1.5">
                <AvatarArt id={PLANETS[n % PLANETS.length]} size={22} />
              </span>
              <span className="relative z-[1] max-w-[120px] text-[13.5px] font-medium leading-snug text-white">{x.card}</span>
              <img src={x.shot} alt="" draggable={false} className="wn-mini absolute -bottom-4 right-3 h-[78px] w-[124px] rounded-[10px] object-cover object-left-top ring-1 ring-white/20" />
              {n === i && playing && <span key={i} className="wn-progress absolute bottom-0 left-0 h-[3px] bg-white/85" />}
            </button>
          ))}
        </div>
        <button className="wn-arrow" title="Back (←)" onClick={() => pick(i - 1)}>
          <L.ChevronLeft size={20} />
        </button>
        <button className="wn-arrow" title="Next (→)" onClick={() => pick(i + 1)}>
          <L.ChevronRight size={20} />
        </button>
      </footer>
    </div>
  );
}
