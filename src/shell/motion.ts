// tabs moving in and out: a tab that closes (whatever closed it: the x, ctrl+w, the menu, a page) stays a moment
// longer as a "ghost" that shrinks away in its old spot; a new tab grows in (like brave / comet)
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { Tab } from "@/lib/api";

export type ShownTab = Tab & { ghost?: boolean; fresh?: boolean };
type Ghost = { t: Tab; after: number | null; index: number };

export function useTabMotion(tabs: Tab[], ms = 240): ShownTab[] {
  const prev = useRef<Tab[] | null>(null);
  const born = useRef(new Map<number, number>());
  const [ghosts, setGhosts] = useState<Ghost[]>([]);

  // new ones: noticed right in the render, so the very first frame already animates
  const old = prev.current;
  if (old) {
    const had = new Set(old.map((t) => t.id));
    for (const t of tabs) if (!had.has(t.id) && !born.current.has(t.id)) born.current.set(t.id, Date.now());
  }

  // removes ghosts by id after the animation, whatever else happens to the list meanwhile
  // (rust sends a new tab list right after a close: that must not cancel the clean-up)
  const timers = useRef(new Map<number, ReturnType<typeof setTimeout>>());
  useEffect(() => () => timers.current.forEach(clearTimeout), []);
  useLayoutEffect(() => {
    const before = prev.current;
    prev.current = tabs;
    if (!before) return;
    const now = new Set(tabs.map((t) => t.id));
    const gone: Ghost[] = [];
    before.forEach((t, i) => {
      if (now.has(t.id)) return;
      let after: number | null = null;
      for (let j = i - 1; j >= 0; j--)
        if (now.has(before[j].id)) {
          after = before[j].id;
          break;
        }
      gone.push({ t, after, index: i });
    });
    // a ghost whose tab is back (reopened) goes right away
    setGhosts((g) => {
      const kept = g.filter((x) => !now.has(x.t.id) && !gone.some((y) => y.t.id === x.t.id));
      return gone.length || kept.length !== g.length ? [...kept, ...gone] : g;
    });
    for (const x of gone) {
      clearTimeout(timers.current.get(x.t.id));
      timers.current.set(
        x.t.id,
        setTimeout(() => {
          timers.current.delete(x.t.id);
          setGhosts((g) => g.filter((y) => y.t.id !== x.t.id));
        }, ms),
      );
    }
  }, [tabs]);

  const t0 = Date.now();
  const out: ShownTab[] = tabs.map((t) => {
    const b = born.current.get(t.id);
    if (b !== undefined && t0 - b > 400) born.current.delete(t.id);
    return b !== undefined && t0 - b <= 400 ? { ...t, fresh: true } : t;
  });
  for (const g of ghosts) {
    if (out.some((t) => t.id === g.t.id)) continue;
    const at = g.after === null ? 0 : out.findIndex((t) => t.id === g.after) + 1;
    out.splice(at > 0 || g.after === null ? at : Math.min(g.index, out.length), 0, { ...g.t, ghost: true });
  }
  return out;
}
