// the new tab pictures for the blocky / brick themes. all drawn here, block by block (no game assets):
// a small canvas that the page scales up with `image-rendering: pixelated`.
const W = 320;
const H = 180;
const B = 8; // one block = 8×8 px

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}
function hex(c: string) {
  const n = parseInt(c.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function vary(c: string, amt: number) {
  const [r, g, b] = hex(c);
  const f = (v: number) => Math.max(0, Math.min(255, Math.round(v * (1 + amt))));
  return `rgb(${f(r)},${f(g)},${f(b)})`;
}

type Ctx = CanvasRenderingContext2D;

/** one block with a rough texture: 4×4 texels in shades of the colour */
function block(ctx: Ctx, x: number, y: number, c: string, r: () => number, rough = 0.14) {
  for (let i = 0; i < 4; i++)
    for (let j = 0; j < 4; j++) {
      ctx.fillStyle = vary(c, (r() - 0.5) * rough * 2);
      ctx.fillRect(x + i * 2, y + j * 2, 2, 2);
    }
}

function sky(ctx: Ctx, top: string, bottom: string, bands = 12) {
  const [a, b] = [hex(top), hex(bottom)];
  const h = Math.ceil(H / bands);
  for (let i = 0; i < bands; i++) {
    const t = i / (bands - 1);
    ctx.fillStyle = `rgb(${a.map((v, k) => Math.round(v + (b[k] - v) * t)).join(",")})`;
    ctx.fillRect(0, i * h, W, h);
  }
}

/** a height per column of blocks, smooth-ish hills */
function heights(r: () => number, base: number, rough: number, cols = W / B) {
  const out: number[] = [];
  let h = base;
  for (let i = 0; i < cols; i++) {
    h += Math.round((r() - 0.5) * rough);
    h = Math.max(base - 3, Math.min(base + 3, h));
    out.push(h);
  }
  return out;
}

function stars(ctx: Ctx, r: () => number, n: number, maxY = H) {
  for (let i = 0; i < n; i++) {
    ctx.fillStyle = r() > 0.85 ? "#fff" : "rgba(255,255,255,0.55)";
    ctx.fillRect(Math.floor(r() * W), Math.floor(r() * maxY), 1, 1);
  }
}

function overworld(ctx: Ctx) {
  const r = rng(7);
  sky(ctx, "#6f9cf0", "#bcd6ff");
  // sun
  ctx.fillStyle = "#fff7c2";
  ctx.fillRect(250, 22, 16, 16);
  ctx.fillStyle = "rgba(255,247,194,0.35)";
  ctx.fillRect(246, 18, 24, 24);
  // clouds
  for (let c = 0; c < 6; c++) {
    const x = Math.floor(r() * W);
    const y = 10 + Math.floor(r() * 40);
    ctx.fillStyle = "rgba(255,255,255,0.92)";
    for (let k = 0; k < 4; k++) ctx.fillRect(x + k * 8 - 8, y + (k % 2) * 3, 16 + Math.floor(r() * 10), 6);
  }
  const hs = heights(r, 15, 2.2);
  hs.forEach((h, i) => {
    const x = i * B;
    for (let y = h * B - 4; y < H; y += B) {
      const depth = (y - (h * B - 4)) / B;
      block(ctx, x, y, depth === 0 ? "#5aa13a" : depth < 3 ? "#866043" : "#7d7d7d", r);
      if (depth === 0) {
        ctx.fillStyle = "#866043";
        ctx.fillRect(x, y + 6, 8, 2);
      }
      if (depth > 3 && r() > 0.93) {
        ctx.fillStyle = r() > 0.5 ? "#4fd6e0" : "#e8c45a";
        ctx.fillRect(x + 2, y + 2, 2, 2);
        ctx.fillRect(x + 5, y + 4, 2, 2);
      }
    }
    // a tree now and then
    if (r() > 0.88 && i > 1 && i < hs.length - 2) {
      const top = h * B - 4;
      for (let k = 1; k <= 4; k++) block(ctx, x, top - k * B, "#6b4f2c", r, 0.1);
      for (let lx = -1; lx <= 1; lx++) for (let ly = 0; ly < 2; ly++) block(ctx, x + lx * B, top - (5 + ly) * B, "#3f7d2b", r, 0.25);
      block(ctx, x, top - 7 * B, "#3f7d2b", r, 0.25);
    }
  });
}

function nether(ctx: Ctx) {
  const r = rng(11);
  sky(ctx, "#1d0606", "#4a0f0b", 8);
  const ceil = heights(r, 3, 2.5);
  const floor = heights(r, 17, 2.5);
  ceil.forEach((h, i) => {
    for (let y = 0; y < h * B; y += B) block(ctx, i * B, y, "#6b2121", r, 0.25);
    if (r() > 0.8) block(ctx, i * B, h * B, "#f1c75a", r, 0.3);
  });
  floor.forEach((h, i) => {
    for (let y = h * B; y < H; y += B) block(ctx, i * B, y, "#6b2121", r, 0.25);
  });
  // lava lake
  for (let x = 0; x < W; x += 2)
    for (let y = 160; y < H; y += 2) {
      ctx.fillStyle = vary("#f07a1a", (r() - 0.4) * 0.5);
      ctx.fillRect(x, y, 2, 2);
    }
  const g = ctx.createLinearGradient(0, 120, 0, 165);
  g.addColorStop(0, "rgba(255,120,30,0)");
  g.addColorStop(1, "rgba(255,120,30,0.35)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 120, W, 45);
}

function end(ctx: Ctx) {
  const r = rng(23);
  sky(ctx, "#09060f", "#1e1530", 8);
  stars(ctx, r, 140);
  // pillars
  for (const [x, h] of [
    [40, 9],
    [92, 13],
    [230, 11],
    [280, 7],
  ]) {
    for (let k = 0; k < h; k++) block(ctx, x, H - 40 - k * B, "#1c1325", r, 0.3);
    ctx.fillStyle = "#e7a6ff";
    ctx.fillRect(x + 2, H - 40 - h * B + 2, 4, 4);
  }
  // the island
  const top = heights(r, 18, 1.5);
  top.forEach((h, i) => {
    const edge = Math.min(i, top.length - 1 - i);
    const start = h * B + Math.max(0, 6 - edge) * 3;
    for (let y = start; y < H; y += B) block(ctx, i * B, y, "#dcdca0", r, 0.12);
  });
}

function caves(ctx: Ctx) {
  const r = rng(31);
  for (let x = 0; x < W; x += B) for (let y = 0; y < H; y += B) block(ctx, x, y, "#6f6f6f", r, 0.18);
  // a tunnel
  ctx.fillStyle = "#18181b";
  for (let x = 0; x < W; x += B) {
    const y = 80 + Math.round(Math.sin(x / 40) * 18);
    ctx.fillRect(x, y - 16, B, 40 + Math.round(r() * 8));
  }
  // ores
  for (let i = 0; i < 60; i++) {
    const x = Math.floor(r() * (W / B)) * B;
    const y = Math.floor(r() * (H / B)) * B;
    const c = ["#5fe3ef", "#5fe3ef", "#e8c45a", "#d84040", "#3e4fd8"][Math.floor(r() * 5)];
    block(ctx, x, y, "#6f6f6f", r, 0.18);
    ctx.fillStyle = c;
    for (let k = 0; k < 3; k++) ctx.fillRect(x + 1 + Math.floor(r() * 5), y + 1 + Math.floor(r() * 5), 2, 2);
  }
  // torches
  for (let i = 0; i < 4; i++) {
    const x = 30 + i * 80;
    const y = 80 + Math.round(Math.sin(x / 40) * 18) + 10;
    ctx.fillStyle = "rgba(255,200,90,0.18)";
    ctx.fillRect(x - 10, y - 12, 22, 22);
    ctx.fillStyle = "#7a5a2e";
    ctx.fillRect(x, y, 2, 6);
    ctx.fillStyle = "#ffd36a";
    ctx.fillRect(x, y - 2, 2, 2);
  }
}

/** a brick with studs on top, lit from the top-left */
function brick(ctx: Ctx, x: number, y: number, w: number, h: number, c: string) {
  ctx.fillStyle = vary(c, -0.35);
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = c;
  ctx.fillRect(x, y, w - 1, h - 1);
  ctx.fillStyle = vary(c, 0.25);
  ctx.fillRect(x, y, w - 1, 1);
  for (let sx = x + 2; sx + 4 <= x + w - 1; sx += 6) {
    ctx.fillStyle = vary(c, -0.2);
    ctx.fillRect(sx, y - 2, 4, 2);
    ctx.fillStyle = vary(c, 0.3);
    ctx.fillRect(sx, y - 2, 3, 1);
  }
}

function studs(ctx: Ctx, y0: number, c: string) {
  ctx.fillStyle = c;
  ctx.fillRect(0, y0, W, H - y0);
  for (let y = y0 + 3; y < H; y += 6)
    for (let x = 2; x < W; x += 6) {
      ctx.fillStyle = vary(c, -0.18);
      ctx.fillRect(x, y + 1, 4, 3);
      ctx.fillStyle = vary(c, 0.18);
      ctx.fillRect(x, y, 3, 2);
    }
}

function baseplate(ctx: Ctx) {
  const r = rng(5);
  sky(ctx, "#5aa6e8", "#d7ecff", 10);
  for (let c = 0; c < 5; c++) {
    const x = Math.floor(r() * W);
    const y = 12 + Math.floor(r() * 50);
    ctx.fillStyle = "rgba(255,255,255,0.9)";
    ctx.fillRect(x, y, 30 + Math.floor(r() * 20), 7);
    ctx.fillRect(x + 6, y - 4, 16, 5);
  }
  studs(ctx, 128, "#3f8a3a");
  // a little spawn + some bricks lying around
  brick(ctx, 140, 118, 40, 10, "#a3a2a5");
  brick(ctx, 150, 112, 20, 6, "#c4281c");
  const colors = ["#c4281c", "#0d69ac", "#f5cd30", "#4b974b", "#da8541"];
  for (let i = 0; i < 9; i++) {
    const w = [12, 18, 24][Math.floor(r() * 3)];
    const x = Math.floor(r() * (W - w));
    if (x > 120 && x < 190) continue;
    brick(ctx, x, 134 + Math.floor(r() * 36), w, 6, colors[Math.floor(r() * colors.length)]);
  }
}

function obby(ctx: Ctx) {
  const r = rng(13);
  sky(ctx, "#0a0f24", "#1b2050", 8);
  stars(ctx, r, 90, 110);
  const colors = ["#0d69ac", "#f5cd30", "#4b974b", "#c4281c"];
  let x = 10;
  let y = 150;
  for (let i = 0; i < 12; i++) {
    const w = 16 + Math.floor(r() * 12);
    const kill = i % 4 === 3;
    if (kill) {
      ctx.fillStyle = "rgba(255,40,40,0.25)";
      ctx.fillRect(x - 4, y - 6, w + 8, 16);
    }
    brick(ctx, x, y, w, 6, kill ? "#ff3b30" : colors[i % colors.length]);
    x += w + 8 + Math.floor(r() * 10);
    y -= 6 + Math.floor(r() * 6);
    if (x > W - 20) break;
  }
  // the finish
  brick(ctx, W - 40, 60, 30, 8, "#f2f3f3");
  ctx.fillStyle = "#f5cd30";
  ctx.fillRect(W - 27, 40, 2, 20);
  ctx.fillRect(W - 25, 40, 10, 6);
}

function retroGray(ctx: Ctx) {
  sky(ctx, "#2b2d31", "#1b1c1f", 6);
  studs(ctx, 0, "#3a3c41");
  const g = ctx.createRadialGradient(W / 2, H / 2, 20, W / 2, H / 2, 200);
  g.addColorStop(0, "rgba(0,0,0,0)");
  g.addColorStop(1, "rgba(0,0,0,0.55)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
}

const DRAW: Record<string, (ctx: Ctx) => void> = { overworld, nether, end, caves, baseplate, obby, retroGray };
const cache = new Map<string, string>();

/** the picture for a theme, as a data url (drawn once) */
export function art(name: string): string | null {
  if (!DRAW[name]) return null;
  const hit = cache.get(name);
  if (hit) return hit;
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const ctx = c.getContext("2d");
  if (!ctx) return null;
  ctx.imageSmoothingEnabled = false;
  DRAW[name](ctx);
  const url = c.toDataURL("image/png");
  cache.set(name, url);
  return url;
}

// small repeating textures for the frame of the block themes (16×16, scaled up pixelated)
const TILE_COLORS: Record<string, [string, number]> = {
  dirt: ["#4a3624", 0.22],
  stone: ["#6b6b6b", 0.16],
  netherrack: ["#5a1d1d", 0.24],
  endstone: ["#b9b98a", 0.12],
  obsidian: ["#1b1424", 0.3],
  plank: ["#7a5a34", 0.1],
};
const tileCache = new Map<string, string>();
export function tile(name: string): string | null {
  const def = TILE_COLORS[name];
  if (!def) return null;
  const hit = tileCache.get(name);
  if (hit) return hit;
  const c = document.createElement("canvas");
  c.width = 16;
  c.height = 16;
  const ctx = c.getContext("2d");
  if (!ctx) return null;
  const r = rng(name.length * 977 + 3);
  for (let x = 0; x < 16; x++)
    for (let y = 0; y < 16; y++) {
      let amt = (r() - 0.5) * def[1] * 2;
      // planks: horizontal boards with darker seams
      if (name === "plank" && y % 4 === 3) amt -= 0.25;
      ctx.fillStyle = vary(def[0], amt);
      ctx.fillRect(x, y, 1, 1);
    }
  const url = c.toDataURL("image/png");
  tileCache.set(name, url);
  return url;
}

// smooth (not pixel) desktop pictures for the retro desktop themes. drawn here, no photos
const sceneCache = new Map<string, string>();
const SW = 1600;
const SH = 900;

function rollingHills(ctx: Ctx) {
  // a bright sky with soft clouds over green rolling hills
  const sky = ctx.createLinearGradient(0, 0, 0, SH * 0.7);
  sky.addColorStop(0, "#2f6fd6");
  sky.addColorStop(0.55, "#6fa6ec");
  sky.addColorStop(1, "#bcd8f6");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, SW, SH);
  const r = rng(42);
  for (let i = 0; i < 9; i++) {
    const x = r() * SW;
    const y = 60 + r() * 260;
    const w = 180 + r() * 260;
    const g = ctx.createRadialGradient(x, y, 10, x, y, w);
    g.addColorStop(0, "rgba(255,255,255,0.85)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(x, y, w, w * 0.32, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  const hill = (y0: number, amp: number, c1: string, c2: string, phase: number) => {
    const g = ctx.createLinearGradient(0, y0 - amp, 0, SH);
    g.addColorStop(0, c1);
    g.addColorStop(1, c2);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(0, SH);
    for (let x = 0; x <= SW; x += 10) ctx.lineTo(x, y0 - Math.sin(x / 520 + phase) * amp - Math.sin(x / 230 + phase * 2) * amp * 0.18);
    ctx.lineTo(SW, SH);
    ctx.fill();
  };
  hill(SH * 0.66, 70, "#7fc34a", "#3f8a22", 0.6);
  hill(SH * 0.8, 90, "#6db83a", "#2c6e14", 2.2);
}

function aeroGlow(ctx: Ctx) {
  // deep blue with bright soft light streaks
  const g = ctx.createLinearGradient(0, 0, SW, SH);
  g.addColorStop(0, "#0b3a78");
  g.addColorStop(0.5, "#1667b8");
  g.addColorStop(1, "#06274f");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, SW, SH);
  ctx.globalCompositeOperation = "lighter";
  const streak = (y: number, h: number, a: number, tilt: number) => {
    const lg = ctx.createLinearGradient(0, y - h, 0, y + h);
    lg.addColorStop(0, "rgba(120,200,255,0)");
    lg.addColorStop(0.5, `rgba(150,215,255,${a})`);
    lg.addColorStop(1, "rgba(120,200,255,0)");
    ctx.fillStyle = lg;
    ctx.beginPath();
    ctx.moveTo(0, y - h + tilt);
    ctx.bezierCurveTo(SW * 0.3, y - h - 120, SW * 0.7, y - h + 160, SW, y - h - tilt);
    ctx.lineTo(SW, y + h - tilt);
    ctx.bezierCurveTo(SW * 0.7, y + h + 160, SW * 0.3, y + h - 120, 0, y + h + tilt);
    ctx.fill();
  };
  streak(SH * 0.45, 70, 0.45, 60);
  streak(SH * 0.55, 30, 0.6, -40);
  streak(SH * 0.62, 120, 0.18, 90);
  const glow = ctx.createRadialGradient(SW * 0.62, SH * 0.48, 10, SW * 0.62, SH * 0.48, 420);
  glow.addColorStop(0, "rgba(200,240,255,0.55)");
  glow.addColorStop(1, "rgba(200,240,255,0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, SW, SH);
  ctx.globalCompositeOperation = "source-over";
}

const SCENES: Record<string, (ctx: Ctx) => void> = { hills: rollingHills, aero: aeroGlow };

export function scene(name: string): string | null {
  if (!SCENES[name]) return null;
  const hit = sceneCache.get(name);
  if (hit) return hit;
  const c = document.createElement("canvas");
  c.width = SW;
  c.height = SH;
  const ctx = c.getContext("2d");
  if (!ctx) return null;
  SCENES[name](ctx);
  const url = c.toDataURL("image/jpeg", 0.9);
  sceneCache.set(name, url);
  return url;
}
