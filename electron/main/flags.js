// eywa://flags (like chrome://flags): experiments that are real chromium switches and features. what you pick is
// kept in flags.json and set on chromium's command line at the next start (before chromium runs)
const fs = require("node:fs");
const path = require("node:path");

const ALL = ["windows", "mac", "linux"];
/** each flag: a chromium switch or feature for "enabled" (and for "disabled" where chromium has an off switch) */
const FLAGS = [
  { id: "smooth-scrolling", name: "Smooth scrolling", desc: "Animate scrolling with the mouse wheel and keys.", on: { sw: "enable-smooth-scrolling" }, off: { sw: "disable-smooth-scrolling" }, os: ALL },
  { id: "parallel-downloading", name: "Parallel downloading", desc: "Download one file over several connections at once, so big files come down faster.", on: { feat: "ParallelDownloading" }, off: { nofeat: "ParallelDownloading" }, os: ALL },
  { id: "enable-gpu-rasterization", name: "GPU rasterization", desc: "Draw page content with the graphics card.", on: { sw: "enable-gpu-rasterization" }, off: { sw: "disable-gpu-rasterization" }, os: ALL },
  { id: "enable-zero-copy", name: "Zero-copy rasterizer", desc: "Raster threads write straight into graphics memory.", on: { sw: "enable-zero-copy" }, off: { sw: "disable-zero-copy" }, os: ALL },
  { id: "ignore-gpu-blocklist", name: "Override software rendering list", desc: "Use the graphics card even on systems chromium keeps it off for. Can be unstable.", on: { sw: "ignore-gpu-blocklist" }, os: ALL },
  { id: "enable-unsafe-webgpu", name: "Unsafe WebGPU support", desc: "WebGPU on systems where it isn't switched on yet. For developers.", on: { sw: "enable-unsafe-webgpu" }, os: ALL },
  { id: "back-forward-cache", name: "Back-forward cache", desc: "Keep pages you leave in memory, so going back is instant.", on: { feat: "BackForwardCache" }, off: { nofeat: "BackForwardCache" }, os: ALL },
  { id: "enable-quic", name: "QUIC protocol", desc: "Chromium's faster connection protocol (HTTP/3).", on: { sw: "enable-quic" }, off: { sw: "disable-quic" }, os: ALL },
  { id: "force-dark-web-contents", name: "Auto dark mode for web contents", desc: "Chromium's own dark mode for every website, done by the engine.", on: { feat: "WebContentsForceDark" }, os: ALL },
  { id: "overlay-scrollbars", name: "Overlay scrollbars", desc: "Thin scrollbars that sit over the page and fade away.", on: { feat: "OverlayScrollbar" }, off: { nofeat: "OverlayScrollbar" }, os: ALL },
  { id: "fluent-overlay-scrollbars", name: "Fluent overlay scrollbars", desc: "Windows 11's overlay scrollbars.", on: { feat: "FluentOverlayScrollbar" }, off: { nofeat: "FluentOverlayScrollbar" }, os: ["windows"] },
  { id: "enable-experimental-web-platform-features", name: "Experimental Web Platform features", desc: "Web features that are still being made. For developers.", on: { sw: "enable-experimental-web-platform-features" }, os: ALL },
  { id: "vaapi-video-decode", name: "Hardware video decoding (VA-API)", desc: "Decode video with the graphics card on Linux.", on: { feat: "VaapiVideoDecodeLinuxGL,VaapiVideoDecoder" }, os: ["linux"] },
  { id: "tab-hover-card-images", name: "Tab hover card images", desc: "Chromium's tab previews: Eywa already shows them, this asks chromium for sharper pictures.", on: { feat: "TabHoverCardImages" }, os: ALL },
  { id: "partitioned-popins", name: "Partitioned popins", desc: "Sign-in popups that keep third-party cookies separated per site.", on: { feat: "PartitionedPopins" }, os: ALL },
];
const OS = process.platform === "win32" ? "windows" : process.platform === "darwin" ? "mac" : "linux";

const file = (data) => path.join(data, "flags.json");
function read(data) {
  try {
    return JSON.parse(fs.readFileSync(file(data), "utf8"));
  } catch {
    return {};
  }
}

/** put the picked flags on chromium's command line (called before app ready) */
function apply(app, data) {
  const picked = read(data);
  const en = [];
  const dis = [];
  for (const f of FLAGS) {
    const st = picked[f.id];
    const x = st === "enabled" ? f.on : st === "disabled" ? f.off : null;
    if (!x || !f.os.includes(OS)) continue;
    if (x.sw) app.commandLine.appendSwitch(x.sw);
    if (x.feat) en.push(x.feat);
    if (x.nofeat) dis.push(x.nofeat);
  }
  const merge = (sw, add) => {
    if (!add.length) return;
    const now = app.commandLine.getSwitchValue(sw);
    app.commandLine.appendSwitch(sw, [now, ...add].filter(Boolean).join(","));
  };
  merge("enable-features", en);
  merge("disable-features", dis);
  return picked;
}

function list(data, startedWith) {
  const picked = read(data);
  return FLAGS.map((f) => ({ id: f.id, name: f.name, desc: f.desc, os: f.os, canDisable: !!f.off, state: picked[f.id] ?? "default", supported: f.os.includes(OS), changed: (picked[f.id] ?? "default") !== (startedWith[f.id] ?? "default") }));
}
function set(data, id, state) {
  if (!FLAGS.some((f) => f.id === id)) return;
  const picked = read(data);
  if (state === "default") delete picked[id];
  else if (state === "enabled" || state === "disabled") picked[id] = state;
  fs.mkdirSync(data, { recursive: true });
  fs.writeFileSync(file(data), JSON.stringify(picked, null, 1));
}
function reset(data) {
  fs.rmSync(file(data), { force: true });
}

module.exports = { apply, list, set, reset, FLAGS };
