// tabs moving in and out: a tab that closes (whatever closed it: the x, ctrl+w, the menu, a page) stays a moment
// longer as a "ghost" that shrinks away in its old spot; a new tab grows in (like brave / comet)
import { useLayoutEffect, useRef, useState } from "react";
import type { Tab } from "@/lib/api";

export type ShownTab = Tab & { ghost?: boolean; fresh?: boolean };
type Ghost = { t: Tab; after: number | null; index: number };

export function useTabMotion(tabs: Tab[], ms = 190): ShownTab[] {
  const prev = useRef<Tab[] | null>(null);
  const born = useRef(new Map<number, number>());
  const [ghosts, setGhosts] = useState<Ghost[]>([]);

  // new ones: noticed right in the render, so the very first frame already animates
  const old = prev.current;
  if (old) {
    const had = new Set(old.map((t) => t.id));
    for (const t of tabs) if (!had.has(t.id) && !born.current.has(t.id)) born.current.set(t.id, Date.now());
  }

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
    if (!gone.length) return;
    setGhosts((g) => [...g.filter((x) => !now.has(x.t.id) && !gone.some((y) => y.t.id === x.t.id)), ...gone]);
    const timer = setTimeout(() => setGhosts((g) => g.filter((x) => !gone.includes(x))), ms);
    return () => clearTimeout(timer);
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
