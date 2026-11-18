// our own colour picker (windows' colour box looks like 1995): a field for shade, a rainbow bar for the hue,
// a hex box and the colours you used last
import { useEffect, useRef, useState } from "react";

type HSV = { h: number; s: number; v: number };

function hexToHsv(hex: string): HSV {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  const n = m ? parseInt(m[1], 16) : 0xa5c8ff;
  const r = ((n >> 16) & 255) / 255,
    g = ((n >> 8) & 255) / 255,
    b = (n & 255) / 255;
  const max = Math.max(r, g, b),
    min = Math.min(r, g, b),
    d = max - min;
  let h = 0;
  if (d) h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return { h: (h * 60 + 360) % 360, s: max ? d / max : 0, v: max };
}
function hsvToHex({ h, s, v }: HSV): string {
  const f = (k: number) => {
    const x = (k + h / 60) % 6;
    return v - v * s * Math.max(0, Math.min(x, 4 - x, 1));
  };
  return "#" + [f(5), f(3), f(1)].map((c) => Math.round(c * 255).toString(16).padStart(2, "0")).join("");
}

const RECENT = "eywa.colors";
function recent(): string[] {
  try {
    return JSON.parse(localStorage.getItem(RECENT) ?? "[]").slice(0, 8);
  } catch {
    return [];
  }
}
function remember(c: string) {
  try {
    localStorage.setItem(RECENT, JSON.stringify([c, ...recent().filter((x) => x !== c)].slice(0, 8)));
  } catch {
    /* fine */
  }
}

/** drag inside a box: x and y from 0 to 1 */
function useDrag(onMove: (x: number, y: number) => void) {
  const ref = useRef<HTMLDivElement>(null);
  const down = (e: React.PointerEvent) => {
    const el = ref.current;
    if (!el) return;
    el.setPointerCapture(e.pointerId);
    const go = (ev: { clientX: number; clientY: number }) => {
      const r = el.getBoundingClientRect();
      onMove(Math.min(1, Math.max(0, (ev.clientX - r.left) / r.width)), Math.min(1, Math.max(0, (ev.clientY - r.top) / r.height)));
    };
    go(e);
    const move = (ev: PointerEvent) => go(ev);
    const up = () => {
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
    };
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
  };
  return { ref, onPointerDown: down };
}

export function ColorPicker({ value, onChange, onDone }: { value: string; onChange: (hex: string) => void; onDone?: () => void }) {
  const [hsv, setHsv] = useState(() => hexToHsv(value));
  const [text, setText] = useState(value);
  const hex = hsvToHex(hsv);
  useEffect(() => setText(hex), [hex]);
  const set = (n: HSV) => {
    setHsv(n);
    onChange(hsvToHex(n));
  };
  const field = useDrag((x, y) => set({ ...hsv, s: x, v: 1 - y }));
  const hue = useDrag((x) => set({ ...hsv, h: x * 359.9 }));
  const [list] = useState(recent);
  return (
    <div className="cp w-[248px] rounded-2xl p-3" onPointerUp={() => remember(hex)}>
      <div {...field} className="relative h-[150px] cursor-crosshair touch-none overflow-hidden rounded-xl" style={{ background: `linear-gradient(to top, #000, transparent), linear-gradient(to right, #fff, hsl(${hsv.h} 100% 50%))` }}>
        <span className="pointer-events-none absolute h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow-[0_0_0_1px_rgba(0,0,0,0.4),0_2px_6px_rgba(0,0,0,0.5)]" style={{ left: `${hsv.s * 100}%`, top: `${(1 - hsv.v) * 100}%`, background: hex }} />
      </div>
      <div {...hue} className="relative mt-3 h-3 cursor-pointer touch-none rounded-full" style={{ background: "linear-gradient(90deg,#f00,#ff0,#0f0,#0ff,#00f,#f0f,#f00)" }}>
        <span className="pointer-events-none absolute top-1/2 h-[18px] w-[18px] -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow-[0_1px_4px_rgba(0,0,0,0.5)]" style={{ left: `${(hsv.h / 360) * 100}%`, background: `hsl(${hsv.h} 100% 50%)` }} />
      </div>
      <div className="mt-3 flex items-center gap-2">
        <span className="h-8 w-8 shrink-0 rounded-lg ring-1 ring-fg/15" style={{ background: hex }} />
        <input
          value={text}
          spellCheck={false}
          onChange={(e) => {
            setText(e.target.value);
            const v = e.target.value.trim();
            if (/^#?[0-9a-f]{6}$/i.test(v)) set(hexToHsv(v.startsWith("#") ? v : `#${v}`));
          }}
          className="h-8 min-w-0 flex-1 rounded-lg bg-fg/[0.06] px-2.5 font-mono text-[12.5px] uppercase outline-none ring-1 ring-fg/10 focus:ring-[var(--accent)]"
        />
        {onDone && (
          <button
            className="h-8 rounded-lg px-3 text-[12.5px] font-semibold text-black"
            style={{ background: hex }}
            onClick={() => {
              remember(hex);
              onDone();
            }}
          >
            Done
          </button>
        )}
      </div>
      {list.length > 0 && (
        <div className="mt-3 flex gap-1.5">
          {list.map((c) => (
            <button key={c} title={c} className="h-5 w-5 rounded-full ring-1 ring-fg/15" style={{ background: c }} onClick={() => set(hexToHsv(c))} />
          ))}
        </div>
      )}
    </div>
  );
}

/** a round "any colour" button that opens our picker next to it */
export function ColorButton({ value, onChange, title = "Any colour" }: { value: string | null; onChange: (hex: string) => void; title?: string }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const f = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    const k = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("mousedown", f);
    window.addEventListener("keydown", k);
    return () => {
      window.removeEventListener("mousedown", f);
      window.removeEventListener("keydown", k);
    };
  }, [open]);
  return (
    <div ref={box} className="relative">
      <button type="button" title={title} onClick={() => setOpen(!open)} className={`h-6 w-6 rounded-full ${open ? "ring-2 ring-fg/80 ring-offset-2 ring-offset-[var(--page)]" : ""}`} style={{ background: "conic-gradient(red, yellow, lime, cyan, blue, magenta, red)" }} />
      {open && (
        <div className="pop-in absolute right-0 top-9 z-50">
          <ColorPicker value={value ?? "#a5c8ff"} onChange={onChange} onDone={() => setOpen(false)} />
        </div>
      )}
    </div>
  );
}
