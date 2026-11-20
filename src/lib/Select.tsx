// our own dropdown (the windows one looks like 2009): a pill that opens a soft list, with a tick on the pick,
// keyboard friendly (arrows, enter, esc)
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown } from "lucide-react";

export function Select<T extends string>({ value, options, onChange, width = 190 }: { value: T; options: { id: T; name: string }[]; onChange: (v: T) => void; width?: number }) {
  const [open, setOpen] = useState(false);
  const [hi, setHi] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  // the list lives on top of the whole page (in a card it went under the cards after it), right under the
  // button, or above it when there's no room below
  const [at, setAt] = useState<{ left: number; top: number; width: number; up: boolean } | null>(null);
  useLayoutEffect(() => {
    if (!open || !box.current) return setAt(null);
    const r = box.current.getBoundingClientRect();
    const h = Math.min(320, options.length * 36 + 14);
    const up = r.bottom + 8 + h > window.innerHeight - 8 && r.top - 8 - h > 8;
    const width = Math.max(r.width, 200);
    setAt({ left: Math.max(8, r.right - width), top: up ? r.top - 6 - h : r.bottom + 6, width, up });
    const close = () => setOpen(false);
    window.addEventListener("resize", close);
    window.addEventListener("scroll", close, true);
    return () => {
      window.removeEventListener("resize", close);
      window.removeEventListener("scroll", close, true);
    };
  }, [open]);
  const cur = options.find((o) => o.id === value) ?? options[0];
  useEffect(() => {
    if (!open) return;
    setHi(Math.max(0, options.findIndex((o) => o.id === value)));
    const out = (e: MouseEvent) => !box.current?.contains(e.target as Node) && !list.current?.contains(e.target as Node) && setOpen(false);
    window.addEventListener("mousedown", out);
    return () => window.removeEventListener("mousedown", out);
  }, [open]);
  const key = (e: React.KeyboardEvent) => {
    if (!open && (e.key === "Enter" || e.key === " " || e.key === "ArrowDown")) {
      e.preventDefault();
      return setOpen(true);
    }
    if (!open) return;
    if (e.key === "Escape") setOpen(false);
    else if (e.key === "ArrowDown") setHi((h) => Math.min(options.length - 1, h + 1));
    else if (e.key === "ArrowUp") setHi((h) => Math.max(0, h - 1));
    else if (e.key === "Enter") {
      onChange(options[hi].id);
      setOpen(false);
    } else return;
    e.preventDefault();
  };
  return (
    <div ref={box} className="relative" style={{ width }} onKeyDown={key}>
      <button type="button" onClick={() => setOpen(!open)} className={`sel-btn flex h-9 w-full items-center gap-2 rounded-full pl-4 pr-3 text-left text-[13px] ${open ? "is-open" : ""}`}>
        <span className="min-w-0 flex-1 truncate">{cur?.name}</span>
        <ChevronDown size={15} className={`shrink-0 text-fg/55 transition-transform duration-200 ${open ? "rotate-180" : ""}`} />
      </button>
      {open &&
        at &&
        createPortal(
        <div ref={list} onKeyDown={key} className="sel-list pop-in fixed z-[1000] max-h-[320px] overflow-y-auto rounded-2xl p-1.5" style={{ left: at.left, top: at.top, width: at.width, transformOrigin: at.up ? "bottom" : "top" }}>
          {options.map((o, i) => (
            <button
              key={o.id}
              type="button"
              onMouseEnter={() => setHi(i)}
              onClick={() => {
                onChange(o.id);
                setOpen(false);
              }}
              className={`flex h-9 w-full items-center gap-2 rounded-xl px-3 text-left text-[13px] transition-colors ${i === hi ? "bg-fg/[0.07]" : ""}`}
              style={o.id === value ? { color: "var(--accent)" } : undefined}
            >
              <span className="min-w-0 flex-1 truncate">{o.name}</span>
              {o.id === value && <Check size={15} />}
            </button>
          ))}
        </div>,
        document.body,
      )}
    </div>
  );
}
