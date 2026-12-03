// the eywa comet made of tiny dots: they fly in from everywhere, settle into the comet and keep shimmering.
// drawn on a canvas, our own shape (the star + tail of the logo)
import { useEffect, useRef } from "react";

type P = { x: number; y: number; tx: number; ty: number; d: number; a: number };

function shape(size: number): { x: number; y: number; a: number }[] {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const g = c.getContext("2d")!;
  const s = size / 64;
  // the tail: a wide soft stroke from bottom left to the star
  const grad = g.createLinearGradient(6 * s, 58 * s, 42 * s, 22 * s);
  grad.addColorStop(0, "rgba(255,255,255,0)");
  grad.addColorStop(1, "rgba(255,255,255,1)");
  g.strokeStyle = grad;
  g.lineCap = "round";
  g.lineWidth = 9 * s;
  g.beginPath();
  g.moveTo(6 * s, 58 * s);
  g.lineTo(40 * s, 24 * s);
  g.stroke();
  g.lineWidth = 4 * s;
  g.beginPath();
  g.moveTo(14 * s, 60 * s);
  g.lineTo(42 * s, 30 * s);
  g.stroke();
  // the four-pointed star
  g.fillStyle = "#fff";
  const cx = 45 * s,
    cy = 19 * s,
    r = 15 * s,
    k = 3.2 * s;
  g.beginPath();
  g.moveTo(cx, cy - r);
  g.quadraticCurveTo(cx + k * 0.4, cy - k * 0.4, cx + r, cy);
  g.quadraticCurveTo(cx + k * 0.4, cy + k * 0.4, cx, cy + r);
  g.quadraticCurveTo(cx - k * 0.4, cy + k * 0.4, cx - r, cy);
  g.quadraticCurveTo(cx - k * 0.4, cy - k * 0.4, cx, cy - r);
  g.fill();
  const data = g.getImageData(0, 0, size, size).data;
  const out: { x: number; y: number; a: number }[] = [];
  const step = 4;
  for (let y = 0; y < size; y += step)
    for (let x = 0; x < size; x += step) {
      const a = data[(y * size + x) * 4 + 3] / 255;
      if (a > 0.05 && Math.random() < 0.35 + a * 0.65) out.push({ x, y, a });
    }
  return out;
}

export function ParticleComet({ size = 380, color = "255,255,255" }: { size?: number; color?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    const dpr = window.devicePixelRatio || 1;
    cv.width = size * dpr;
    cv.height = size * dpr;
    const g = cv.getContext("2d")!;
    g.scale(dpr, dpr);
    const pts: P[] = shape(size).map((p) => ({ x: Math.random() * size, y: Math.random() * size, tx: p.x, ty: p.y, d: Math.random() * 600, a: p.a }));
    // loose dust around it
    for (let i = 0; i < 110; i++) {
      const ang = Math.random() * Math.PI * 2;
      const r = size * (0.18 + Math.random() * 0.34);
      const tx = size * 0.7 + Math.cos(ang) * r * 0.8;
      const ty = size * 0.3 + Math.sin(ang) * r * 0.8;
      if (tx > 0 && ty > 0 && tx < size && ty < size) pts.push({ x: Math.random() * size, y: Math.random() * size, tx, ty, d: Math.random() * 900, a: 0.25 + Math.random() * 0.5 });
    }
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const t0 = performance.now();
    let raf = 0;
    let last = 0;
    const draw = (now: number) => {
      // 30 fps while the dots fly in, then 12 (it only shimmers: nobody sees the difference, the pc does), and
      // nothing at all while the window is hidden
      if (document.hidden || now - last < (now - t0 > 3000 ? 83 : 33)) {
        raf = requestAnimationFrame(draw);
        return;
      }
      last = now;
      const t = now - t0;
      g.clearRect(0, 0, size, size);
      for (const p of pts) {
        const k = still ? 1 : Math.min(1, Math.max(0, (t - p.d) / 1400));
        const e = 1 - Math.pow(1 - k, 3);
        const wob = still ? 0 : Math.sin(t / 700 + p.tx * 0.05 + p.ty * 0.03) * 0.8;
        const x = p.x + (p.tx - p.x) * e + wob;
        const y = p.y + (p.ty - p.y) * e + wob * 0.6;
        const tw = still ? 1 : 0.75 + 0.25 * Math.sin(t / 450 + p.tx);
        g.fillStyle = `rgba(${color},${(p.a * tw * (0.3 + 0.7 * e)).toFixed(3)})`;
        g.fillRect(x, y, 2, 2);
      }
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [size, color]);
  return <canvas ref={ref} style={{ width: size, height: size }} aria-hidden />;
}
