// drag tabs around like in chrome: the tab follows the mouse and the others slide out of the way.
// done with pointer events on purpose: html drag and drop goes to the window's own file-drop handler
// on windows and never reaches the page
import { useEffect, useRef, useState, type CSSProperties } from "react";

type Drag = { id: number; delta: number; to: number; from: number; active: boolean };
type Box = { start: number; end: number };

export function useReorder(ids: number[], axis: "x" | "y", onMove: (id: number, target: number) => void, group: (id: number) => unknown = () => 0, onDropOut?: (id: number, x: number, y: number) => boolean) {
  const els = useRef(new Map<number, HTMLElement>());
  const [drag, setDrag] = useState<Drag | null>(null);
  const live = useRef<{ start: number; boxes: Map<number, Box>; order: number[]; y0?: number; out?: { x: number; y: number } } | null>(null);
  const dragged = useRef(false);
  const cur = useRef<Drag | null>(null);
  cur.current = drag;
  const latest = useRef({ ids, onMove, group, onDropOut });
  latest.current = { ids, onMove, group, onDropOut };

  const pos = (e: PointerEvent | React.PointerEvent) => (axis === "x" ? e.clientX : e.clientY);

  useEffect(() => {
    if (!drag) return;
    const move = (e: PointerEvent) => {
      const l = live.current;
      const d = cur.current;
      if (!l || !d) return;
      // pulled down out of the tab bar (onto the page): a drop there is for onDropOut (split view)
      l.out = l.y0 != null && e.clientY - l.y0 > 70 ? { x: e.clientX, y: e.clientY } : undefined;
      let delta = pos(e) - l.start;
      if (!d.active && Math.abs(delta) < 5) return;
      const me = l.boxes.get(d.id)!;
      // only between tabs of the same kind (pinned with pinned)
      const mates = l.order.filter((id) => latest.current.group(id) === latest.current.group(d.id));
      const first = l.boxes.get(mates[0])!;
      const last = l.boxes.get(mates[mates.length - 1])!;
      delta = Math.max(first.start - me.start, Math.min(last.end - me.end, delta));
      let to = d.from;
      // walk past every neighbour whose middle we crossed
      for (const id of mates) {
        if (id === d.id) continue;
        const b = l.boxes.get(id)!;
        const c = (b.start + b.end) / 2;
        const i = l.order.indexOf(id);
        // a neighbour gives way once the dragged tab's front edge passes its middle
        if (i > d.from && me.end + delta > c) to = Math.max(to, i);
        if (i < d.from && me.start + delta < c) to = Math.min(to, i);
      }
      setDrag({ ...d, delta, to, active: true });
    };
    const up = () => {
      const d = cur.current;
      const l = live.current;
      if (d && l?.out && latest.current.onDropOut?.(d.id, l.out.x, l.out.y)) {
        dragged.current = true;
        setTimeout(() => (dragged.current = false), 0);
      } else if (d?.active && l) {
        dragged.current = true;
        setTimeout(() => (dragged.current = false), 0);
        if (d.to !== d.from) latest.current.onMove(d.id, l.order[d.to]);
      }
      live.current = null;
      setDrag(null);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("blur", up);
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("blur", up);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drag != null]);

  const bind = (id: number) => ({
    ref: (el: HTMLElement | null) => {
      if (el) els.current.set(id, el);
      else els.current.delete(id);
    },
    onPointerDown: (e: React.PointerEvent) => {
      if (e.button !== 0 || (e.target as HTMLElement).closest("button")) return;
      const boxes = new Map<number, Box>();
      for (const i of latest.current.ids) {
        const r = els.current.get(i)?.getBoundingClientRect();
        if (r) boxes.set(i, axis === "x" ? { start: r.left, end: r.right } : { start: r.top, end: r.bottom });
      }
      const order = latest.current.ids.filter((i) => boxes.has(i));
      const from = order.indexOf(id);
      if (from < 0) return;
      live.current = { start: pos(e), boxes, order, y0: e.clientY };
      setDrag({ id, delta: 0, to: from, from, active: false });
    },
  });

  /** where each tab should sit right now */
  const style = (id: number): CSSProperties | undefined => {
    const l = live.current;
    if (!drag?.active || !l) return undefined;
    const t = axis === "x" ? "translateX" : "translateY";
    if (id === drag.id) return { transform: `${t}(${drag.delta}px)`, zIndex: 5, position: "relative", transition: "none", cursor: "grabbing" };
    const i = l.order.indexOf(id);
    const me = l.boxes.get(drag.id)!;
    const after = l.boxes.get(l.order[drag.from + 1]);
    const before = l.boxes.get(l.order[drag.from - 1]);
    const gap = after ? after.start - me.end : before ? me.start - before.end : 0;
    const size = me.end - me.start + Math.max(0, gap);
    let shift = 0;
    if (drag.to > drag.from && i > drag.from && i <= drag.to) shift = -size;
    if (drag.to < drag.from && i < drag.from && i >= drag.to) shift = size;
    return { transform: `${t}(${shift}px)`, transition: "transform 160ms cubic-bezier(.2,.8,.2,1)" };
  };

  return { bind, style, dragging: drag?.active ? drag.id : null, justDragged: () => dragged.current };
}
