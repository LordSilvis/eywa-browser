// eywa's own devtools: a panel in the frame (under or next to the page) instead of edge's window. it talks to the
// open tab's inspector (chrome devtools protocol) through rust: `cdp` calls a method, `cdp_listen` sends the page's
// events back as "cdp". elements (tree, pick, styles), console (logs, errors, run code), network (requests,
// headers, response) and storage (cookies, local / session storage), in the comet look
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import * as L from "lucide-react";
import { invoke, on } from "@/lib/api";
import { CometMark } from "@/lib/ui";
import { tr } from "@/lib/i18n";
import { useSettings } from "@/lib/hooks";
import { customOf } from "@/lib/custom";

/** which browser's devtools these look like: the style you picked (eywa and comet keep the comet look) */
type Skin = "eywa" | "chrome" | "edge" | "fox" | "safari";
function skinOf(style?: string | null): Skin {
  if (style === "edge") return "edge";
  if (style === "firefox" || style === "librewolf" || style === "tor" || style === "zen") return "fox";
  if (style === "safari") return "safari";
  if (style && style !== "eywa" && style !== "comet") return "chrome";
  return "eywa";
}

type Pane = "elements" | "console" | "network" | "storage";
export type Dock = "bottom" | "right";

const cdp = <T = Record<string, unknown>,>(tab: number, method: string, params: Record<string, unknown> = {}) => invoke<T>("cdp", { tab, method, params });

const EVENTS = [
  "Runtime.consoleAPICalled",
  "Runtime.exceptionThrown",
  "Log.entryAdded",
  "Network.requestWillBeSent",
  "Network.responseReceived",
  "Network.loadingFinished",
  "Network.loadingFailed",
  "Page.frameNavigated",
  "DOM.documentUpdated",
  "Overlay.inspectNodeRequested",
];

/** the boxes drawn over the page for the node under the mouse (content, padding, margin) */
const HL = {
  showInfo: true,
  showStyles: true,
  contentColor: { r: 111, g: 168, b: 220, a: 0.55 },
  paddingColor: { r: 147, g: 196, b: 125, a: 0.5 },
  borderColor: { r: 255, g: 229, b: 153, a: 0.6 },
  marginColor: { r: 246, g: 178, b: 107, a: 0.5 },
};

export function DevTools({ tab, url, dock, setDock, onClose }: { tab: number; url: string; dock: Dock; setDock: (d: Dock) => void; onClose: () => void }) {
  const [pane, setPane] = useState<Pane>(() => {
    try {
      return (localStorage.getItem("eywa.dt-pane") as Pane) || "elements";
    } catch {
      return "elements";
    }
  });
  const [size, setSize] = useState(() => {
    try {
      return Number(localStorage.getItem(`eywa.dt-size-${dock}`)) || (dock === "bottom" ? 300 : 460);
    } catch {
      return dock === "bottom" ? 300 : 460;
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem("eywa.dt-pane", pane);
    } catch {
      /* fine */
    }
  }, [pane]);
  const [err, setErr] = useState<string | null>(null);
  // docked on the side and slim: the parts as icons only
  const narrow = dock === "right" && size < 620;
  const [errors, setErrors] = useState(0);

  // the domains this panel needs, again for every tab it looks at
  useEffect(() => {
    setErr(null);
    let dead = false;
    (async () => {
      try {
        await invoke("cdp_listen", { tab, events: EVENTS });
        for (const d of ["Runtime.enable", "Log.enable", "Network.enable", "Page.enable", "DOM.enable", "CSS.enable", "Overlay.enable"]) await cdp(tab, d);
      } catch (e) {
        if (!dead) setErr(String(e));
      }
    })();
    return () => {
      dead = true;
      cdp(tab, "Overlay.hideHighlight").catch(() => {});
      cdp(tab, "Overlay.setInspectMode", { mode: "none", highlightConfig: HL }).catch(() => {});
    };
  }, [tab]);

  // drag the edge to make it taller / wider
  const drag = (e: React.PointerEvent) => {
    e.preventDefault();
    const start = dock === "bottom" ? e.clientY : e.clientX;
    const from = size;
    const move = (ev: PointerEvent) => {
      const d = start - (dock === "bottom" ? ev.clientY : ev.clientX);
      const max = (dock === "bottom" ? window.innerHeight : window.innerWidth) - 240;
      setSize(Math.max(160, Math.min(max, from + d)));
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      setSize((s) => {
        try {
          localStorage.setItem(`eywa.dt-size-${dock}`, String(s));
        } catch {
          /* fine */
        }
        return s;
      });
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  const [settings] = useSettings();
  const skin = skinOf(customOf(settings).style);
  // the names the real ones use: firefox calls elements "inspector", chrome and edge "application" for storage
  const PANES: [Pane, string, React.ReactNode][] = [
    ["elements", skin === "fox" ? "Inspector" : "Elements", skin === "fox" ? <L.SquareMousePointer key="e" size={14} /> : <L.Code2 key="e" size={14} />],
    ["console", "Console", <L.Terminal key="c" size={14} />],
    ["network", "Network", skin === "fox" ? <L.ArrowDownUp key="n" size={14} /> : <L.Activity key="n" size={14} />],
    ["storage", skin === "chrome" || skin === "edge" ? "Application" : "Storage", <L.Database key="s" size={14} />],
  ];
  // chrome and edge show the tabs as words (edge with its icons), firefox and safari with icons
  const showIcon = skin !== "chrome";

  return (
    <div className={`dt dt-${skin} page-frame relative flex shrink-0 flex-col overflow-hidden ${dock === "right" ? "h-full" : "w-full"}`} style={dock === "bottom" ? { height: size } : { width: size }}>
      <div className={`dt-grip ${dock === "bottom" ? "dt-grip-y" : "dt-grip-x"}`} onPointerDown={drag} />
      <div className="dt-head flex shrink-0 items-center gap-1 px-2.5">
        {skin === "eywa" && <CometMark size={15} />}
        {skin === "eywa" && !narrow && <span className="dt-title mr-3 text-[15px]">DevTools</span>}
        {skin === "safari" && <div className="flex-1" />}
        {PANES.map(([id, name, icon]) => (
          <button key={id} className={`dt-tab ${pane === id ? "on" : ""}`} title={narrow ? tr(name) : undefined} onClick={() => setPane(id)}>
            {(showIcon || narrow) && icon}
            {!narrow && name}
            {id === "console" && errors > 0 && <span className="dt-count">{errors > 99 ? "99+" : errors}</span>}
          </button>
        ))}
        <div className="flex-1" />
        <button className="ib !h-7 !w-7" title={dock === "bottom" ? "Dock to the right" : "Dock to the bottom"} onClick={() => setDock(dock === "bottom" ? "right" : "bottom")}>
          {dock === "bottom" ? <L.PanelRight size={15} /> : <L.PanelBottom size={15} />}
        </button>
        <button className="ib !h-7 !w-7" title="Close (F12)" onClick={onClose}>
          <L.X size={15} />
        </button>
      </div>
      {err ? (
        <div className="grid flex-1 place-items-center p-6 text-center text-[13px] text-fg/55">
          <div>
            <L.ShieldAlert size={26} strokeWidth={1.5} className="mx-auto mb-2 text-fg/35" />
            {err.includes("own pages") ? "Eywa's own pages can't be inspected. Open a website to look inside it." : `This page can't be inspected right now.`}
          </div>
        </div>
      ) : (
        <div className="relative min-h-0 flex-1">
          {/* all four stay mounted so the console and network keep collecting while you look at another */}
          <div className={pane === "elements" ? "h-full" : "hidden"}>
            <Elements tab={tab} wide={dock === "bottom"} />
          </div>
          <div className={pane === "console" ? "h-full" : "hidden"}>
            <Console tab={tab} onErrors={setErrors} />
          </div>
          <div className={pane === "network" ? "h-full" : "hidden"}>
            <Network tab={tab} wide={dock === "bottom"} />
          </div>
          <div className={pane === "storage" ? "h-full" : "hidden"}>
            <Storage tab={tab} url={url} active={pane === "storage"} />
          </div>
        </div>
      )}
    </div>
  );
}

/** events of this tab only */
function useCdpEvents(tab: number, cb: (method: string, params: Record<string, unknown>) => void) {
  const ref = useRef(cb);
  ref.current = cb;
  useEffect(() => on<{ tab: number; method: string; params: Record<string, unknown> }>("cdp", (e) => e.tab === tab && ref.current(e.method, e.params ?? {})), [tab]);
}

// ───────────────────────────── elements ─────────────────────────────

type DNode = {
  nodeId: number;
  backendNodeId?: number;
  nodeType: number;
  nodeName: string;
  localName?: string;
  nodeValue?: string;
  attributes?: string[];
  children?: DNode[];
  childNodeCount?: number;
  contentDocument?: DNode;
};

const visibleKids = (n: DNode) => (n.children ?? []).filter((c) => !(c.nodeType === 3 && !(c.nodeValue ?? "").trim()));

function Elements({ tab, wide }: { tab: number; wide: boolean }) {
  const [root, setRoot] = useState<DNode | null>(null);
  const [open, setOpen] = useState<Set<number>>(new Set());
  const [sel, setSel] = useState<number | null>(null);
  const [picking, setPicking] = useState(false);
  const parents = useRef(new Map<number, number>());
  const nodes = useRef(new Map<number, DNode>());

  const load = useCallback(async (then?: (r: DNode) => void) => {
    try {
      const r = await cdp<{ root: DNode }>(tab, "DOM.getDocument", { depth: -1, pierce: false });
      parents.current.clear();
      nodes.current.clear();
      const walk = (n: DNode, p?: number) => {
        nodes.current.set(n.nodeId, n);
        if (p != null) parents.current.set(n.nodeId, p);
        n.children?.forEach((c) => walk(c, n.nodeId));
      };
      walk(r.root);
      setRoot(r.root);
      // <html> and <body> open, like every devtools
      const html = r.root.children?.find((c) => c.nodeType === 1);
      const body = html?.children?.find((c) => c.localName === "body");
      setOpen(new Set([r.root.nodeId, ...(html ? [html.nodeId] : []), ...(body ? [body.nodeId] : [])]));
      then?.(r.root);
    } catch {
      setRoot(null);
    }
  }, [tab]);
  useEffect(() => {
    setSel(null);
    load();
  }, [load]);

  const reveal = (id: number) => {
    const chain: number[] = [];
    let p = parents.current.get(id);
    while (p != null) {
      chain.push(p);
      p = parents.current.get(p);
    }
    setOpen((o) => new Set([...o, ...chain]));
    setSel(id);
    setTimeout(() => document.querySelector(`[data-node="${id}"]`)?.scrollIntoView({ block: "center" }), 30);
  };

  useCdpEvents(tab, async (m, p) => {
    if (m === "DOM.documentUpdated") load();
    if (m === "Overlay.inspectNodeRequested") {
      setPicking(false);
      cdp(tab, "Overlay.setInspectMode", { mode: "none", highlightConfig: HL }).catch(() => {});
      const back = p.backendNodeId as number;
      const find = async () => {
        const r = await cdp<{ nodeIds: number[] }>(tab, "DOM.pushNodesByBackendIdsToFrontend", { backendNodeIds: [back] }).catch(() => null);
        return r?.nodeIds?.[0];
      };
      let id = await find();
      if (!id || !nodes.current.has(id)) {
        await load();
        id = await find();
      }
      if (id) reveal(id);
    }
  });

  const pick = () => {
    const on = !picking;
    setPicking(on);
    cdp(tab, "Overlay.setInspectMode", { mode: on ? "searchForNode" : "none", highlightConfig: HL }).catch(() => {});
  };
  const hover = (id: number | null) => {
    if (id == null) cdp(tab, "Overlay.hideHighlight").catch(() => {});
    else cdp(tab, "Overlay.highlightNode", { nodeId: id, highlightConfig: HL }).catch(() => {});
  };
  const remove = async () => {
    if (sel == null) return;
    await cdp(tab, "DOM.removeNode", { nodeId: sel }).catch(() => {});
    setSel(null);
    load();
  };
  const copy = async () => {
    if (sel == null) return;
    const r = await cdp<{ outerHTML: string }>(tab, "DOM.getOuterHTML", { nodeId: sel }).catch(() => null);
    if (r) navigator.clipboard?.writeText(r.outerHTML).catch(() => {});
  };

  const toggle = (id: number) => setOpen((o) => {
    const n = new Set(o);
    if (n.has(id)) n.delete(id);
    else n.add(id);
    return n;
  });

  // a breadcrumb of where the selected node sits
  const crumbs: DNode[] = [];
  if (sel != null) {
    let c: number | undefined = sel;
    while (c != null) {
      const n = nodes.current.get(c);
      if (n && n.nodeType === 1) crumbs.unshift(n);
      c = parents.current.get(c);
    }
  }

  return (
    <div className={`flex h-full min-h-0 ${wide ? "flex-row" : "flex-col"}`}>
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <div className="dt-bar">
          <button className={`dt-btn ${picking ? "on" : ""}`} title="Pick an element on the page" onClick={pick}>
            <L.SquareMousePointer size={14} />
          </button>
          <button className="dt-btn" title="Reload the tree" onClick={() => load()}>
            <L.RefreshCw size={13} />
          </button>
          <span className="dt-sep" />
          <button className="dt-btn" title="Copy its HTML" disabled={sel == null} onClick={copy}>
            <L.Copy size={13} />
          </button>
          <button className="dt-btn" title="Delete it from the page" disabled={sel == null} onClick={remove}>
            <L.Trash2 size={13} />
          </button>
        </div>
        <div className="dt-code min-h-0 flex-1 overflow-auto py-1" data-no-tr onMouseLeave={() => hover(null)} tabIndex={0} onKeyDown={(e) => e.key === "Delete" && remove()}>
          {root ? (root.children ?? []).map((c) => <TreeRow key={c.nodeId} n={c} depth={0} open={open} sel={sel} toggle={toggle} select={setSel} hover={hover} />) : <p className="p-3 text-fg/45">…</p>}
        </div>
        {crumbs.length > 0 && (
          <div className="dt-crumbs" data-no-tr>
            {crumbs.map((n) => (
              <button key={n.nodeId} onClick={() => reveal(n.nodeId)} onMouseEnter={() => hover(n.nodeId)} onMouseLeave={() => hover(null)} className={n.nodeId === sel ? "on" : ""}>
                {label(n)}
              </button>
            ))}
          </div>
        )}
      </div>
      <NodeInfo tab={tab} id={sel} node={sel != null ? nodes.current.get(sel) ?? null : null} wide={wide} />
    </div>
  );
}

function label(n: DNode) {
  const a = attrs(n);
  const id = a.find(([k]) => k === "id")?.[1];
  const cls = a.find(([k]) => k === "class")?.[1]?.trim().split(/\s+/).slice(0, 2).join(".");
  return `${n.localName ?? n.nodeName.toLowerCase()}${id ? `#${id}` : ""}${cls ? `.${cls}` : ""}`;
}
function attrs(n: DNode): [string, string][] {
  const a = n.attributes ?? [];
  const out: [string, string][] = [];
  for (let i = 0; i + 1 < a.length; i += 2) out.push([a[i], a[i + 1]]);
  return out;
}

function Tag({ n, close = false }: { n: DNode; close?: boolean }) {
  const name = n.localName ?? n.nodeName.toLowerCase();
  if (close)
    return (
      <span className="dt-tag">
        &lt;/{name}&gt;
      </span>
    );
  return (
    <span className="dt-tag">
      &lt;{name}
      {attrs(n).map(([k, v]) => (
        <span key={k}>
          {" "}
          <span className="dt-attr">{k}</span>
          {v !== "" && (
            <>
              =<span className="dt-val">"{v.length > 140 ? v.slice(0, 140) + "…" : v}"</span>
            </>
          )}
        </span>
      ))}
      &gt;
    </span>
  );
}

function TreeRow({ n, depth, open, sel, toggle, select, hover }: { n: DNode; depth: number; open: Set<number>; sel: number | null; toggle: (id: number) => void; select: (id: number) => void; hover: (id: number | null) => void }) {
  const pad = { paddingLeft: 10 + depth * 14 };
  if (n.nodeType === 3) {
    const t = (n.nodeValue ?? "").trim();
    if (!t) return null;
    return (
      <div className="dt-row dt-text" style={pad}>
        {t.length > 160 ? t.slice(0, 160) + "…" : t}
      </div>
    );
  }
  if (n.nodeType === 8)
    return (
      <div className="dt-row dt-comment" style={pad}>
        &lt;!--{(n.nodeValue ?? "").slice(0, 120)}--&gt;
      </div>
    );
  if (n.nodeType === 10)
    return (
      <div className="dt-row dt-comment" style={pad}>
        &lt;!DOCTYPE {n.nodeName}&gt;
      </div>
    );
  if (n.nodeType !== 1) return null;
  const kids = visibleKids(n);
  const isOpen = open.has(n.nodeId);
  const onlyText = kids.length === 1 && kids[0].nodeType === 3 && (kids[0].nodeValue ?? "").trim().length < 80;
  return (
    <>
      <div
        data-node={n.nodeId}
        className={`dt-row ${sel === n.nodeId ? "sel" : ""}`}
        style={pad}
        onClick={() => select(n.nodeId)}
        onDoubleClick={() => kids.length && toggle(n.nodeId)}
        onMouseEnter={() => hover(n.nodeId)}
      >
        {kids.length > 0 && !onlyText ? (
          <button className="dt-caret" onClick={(e) => (e.stopPropagation(), toggle(n.nodeId))}>
            <L.ChevronRight size={11} className={isOpen ? "rotate-90" : ""} />
          </button>
        ) : (
          <span className="dt-caret" />
        )}
        <Tag n={n} />
        {onlyText && (
          <>
            <span className="dt-inline">{(kids[0].nodeValue ?? "").trim()}</span>
            <Tag n={n} close />
          </>
        )}
        {!onlyText && kids.length > 0 && !isOpen && (
          <>
            <span className="dt-dots">…</span>
            <Tag n={n} close />
          </>
        )}
        {kids.length === 0 && !["img", "br", "hr", "input", "meta", "link", "source", "wbr", "area", "base", "col", "embed", "track"].includes(n.localName ?? "") && <Tag n={n} close />}
      </div>
      {isOpen && !onlyText && kids.length > 0 && (
        <>
          {kids.map((c) => (
            <TreeRow key={c.nodeId} n={c} depth={depth + 1} open={open} sel={sel} toggle={toggle} select={select} hover={hover} />
          ))}
          <div className="dt-row" style={pad}>
            <span className="dt-caret" />
            <Tag n={n} close />
          </div>
        </>
      )}
    </>
  );
}

/** the selected node: its computed styles (searchable), its attributes and its box */
function NodeInfo({ tab, id, node, wide }: { tab: number; id: number | null; node: DNode | null; wide: boolean }) {
  const [styles, setStyles] = useState<{ name: string; value: string }[]>([]);
  const [box, setBox] = useState<{ w: number; h: number } | null>(null);
  const [q, setQ] = useState("");
  const [part, setPart] = useState<"styles" | "attrs">("styles");
  useEffect(() => {
    setStyles([]);
    setBox(null);
    if (id == null) return;
    cdp<{ computedStyle: { name: string; value: string }[] }>(tab, "CSS.getComputedStyleForNode", { nodeId: id })
      .then((r) => setStyles(r.computedStyle ?? []))
      .catch(() => {});
    cdp<{ model: { width: number; height: number } }>(tab, "DOM.getBoxModel", { nodeId: id })
      .then((r) => setBox({ w: r.model.width, h: r.model.height }))
      .catch(() => {});
  }, [tab, id]);
  // the ones people look at first, then the rest
  const FIRST = ["display", "position", "width", "height", "margin-top", "margin-right", "margin-bottom", "margin-left", "padding-top", "padding-right", "padding-bottom", "padding-left", "color", "background-color", "font-family", "font-size", "font-weight", "line-height", "border-radius", "opacity", "z-index", "flex-direction", "gap", "overflow"];
  const shown = useMemo(() => {
    const f = q.trim().toLowerCase();
    const list = styles.filter((s) => !f || s.name.includes(f) || s.value.toLowerCase().includes(f));
    return list.sort((a, b) => {
      const ia = FIRST.indexOf(a.name);
      const ib = FIRST.indexOf(b.name);
      if (ia !== ib) return (ia < 0 ? 999 : ia) - (ib < 0 ? 999 : ib);
      return a.name.localeCompare(b.name);
    });
  }, [styles, q]);
  return (
    <div className={`dt-side flex min-h-0 flex-col ${wide ? "w-[320px] border-l" : "h-[42%] border-t"}`}>
      <div className="dt-bar">
        <button className={`dt-sub ${part === "styles" ? "on" : ""}`} onClick={() => setPart("styles")}>
          Styles
        </button>
        <button className={`dt-sub ${part === "attrs" ? "on" : ""}`} onClick={() => setPart("attrs")}>
          Attributes
        </button>
        <div className="flex-1" />
        {box && <span className="dt-dim" data-no-tr>{`${Math.round(box.w)} × ${Math.round(box.h)}`}</span>}
      </div>
      {id == null ? (
        <p className="p-3 text-[12px] text-fg/45">Pick an element to see its styles.</p>
      ) : part === "styles" ? (
        <>
          <div className="px-2 pt-1.5">
            <input className="dt-input w-full" placeholder={tr("Filter")} value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          <div className="dt-code min-h-0 flex-1 overflow-auto py-1" data-no-tr>
            {shown.map((s) => (
              <div key={s.name} className="dt-prop">
                <span className="dt-attr">{s.name}</span>: <span className="dt-val">{s.value}</span>
                {/^(rgb|#)/.test(s.value) && <span className="dt-swatch" style={{ background: s.value }} />}
              </div>
            ))}
          </div>
        </>
      ) : (
        <div className="dt-code min-h-0 flex-1 overflow-auto py-1" data-no-tr>
          {node && attrs(node).length === 0 && <p className="px-3 py-1 text-fg/45">—</p>}
          {node &&
            attrs(node).map(([k, v]) => (
              <div key={k} className="dt-prop">
                <span className="dt-attr">{k}</span>: <span className="dt-val break-all">{v || '""'}</span>
              </div>
            ))}
        </div>
      )}
    </div>
  );
}

// ───────────────────────────── console ─────────────────────────────

type RObj = { type: string; subtype?: string; value?: unknown; description?: string; className?: string; preview?: { properties?: { name: string; value?: string; type: string }[]; overflow?: boolean; subtype?: string } };
type Line = { id: number; level: "log" | "info" | "warn" | "error" | "debug" | "in" | "out"; text: string; src?: string; n?: number };

function show(o: RObj): string {
  if (!o) return "undefined";
  if (o.type === "string") return String(o.value);
  if (o.type === "undefined") return "undefined";
  if (o.subtype === "null") return "null";
  if (o.type === "number" || o.type === "boolean" || o.type === "bigint") return o.description ?? String(o.value);
  if (o.type === "function") return o.description?.split("{")[0].trim() + " { … }";
  if (o.preview?.properties) {
    const arr = o.subtype === "array";
    const inner = o.preview.properties.map((p) => (arr ? fmtPrev(p) : `${p.name}: ${fmtPrev(p)}`)).join(", ") + (o.preview.overflow ? ", …" : "");
    return arr ? `${o.description?.replace(/\[.*$/, "") ?? ""}[${inner}]`.replace(/^Array/, "") : `${o.className && o.className !== "Object" ? o.className + " " : ""}{${inner}}`;
  }
  if (o.value !== undefined) {
    try {
      return JSON.stringify(o.value);
    } catch {
      /* */
    }
  }
  return o.description ?? o.type;
}
const fmtPrev = (p: { value?: string; type: string }) => (p.type === "string" ? `"${p.value}"` : p.value ?? p.type);

let lineId = 1;

function Console({ tab, onErrors }: { tab: number; onErrors: (n: number) => void }) {
  const [lines, setLines] = useState<Line[]>([]);
  const [code, setCode] = useState("");
  const [filter, setFilter] = useState<"all" | "error" | "warn" | "log">("all");
  const [q, setQ] = useState("");
  const hist = useRef<string[]>([]);
  const hi = useRef(-1);
  const box = useRef<HTMLDivElement>(null);
  const stick = useRef(true);

  const add = (l: Omit<Line, "id">) =>
    setLines((ls) => {
      // the same message again right after: count it instead of a new line
      const last = ls[ls.length - 1];
      if (last && last.text === l.text && last.level === l.level && l.level !== "in" && l.level !== "out") return [...ls.slice(0, -1), { ...last, n: (last.n ?? 1) + 1 }];
      return [...ls.slice(-999), { ...l, id: lineId++ }];
    });

  useEffect(() => setLines([]), [tab]);
  useEffect(() => onErrors(lines.filter((l) => l.level === "error").reduce((a, l) => a + (l.n ?? 1), 0)), [lines, onErrors]);
  useEffect(() => {
    if (stick.current) box.current?.scrollTo({ top: box.current.scrollHeight });
  }, [lines]);

  useCdpEvents(tab, (m, p) => {
    if (m === "Runtime.consoleAPICalled") {
      const type = String(p.type);
      if (type === "clear") return setLines([]);
      const level: Line["level"] = type === "error" || type === "assert" ? "error" : type === "warning" ? "warn" : type === "info" ? "info" : type === "debug" ? "debug" : "log";
      const args = (p.args as RObj[]) ?? [];
      const frame = (p.stackTrace as { callFrames?: { url: string; lineNumber: number }[] } | undefined)?.callFrames?.[0];
      add({ level, text: args.map(show).join(" "), src: frame?.url ? `${frame.url.split("/").pop() || frame.url}:${frame.lineNumber + 1}` : undefined });
    } else if (m === "Runtime.exceptionThrown") {
      const d = p.exceptionDetails as { text?: string; exception?: RObj; url?: string; lineNumber?: number };
      add({ level: "error", text: d.exception?.description ?? d.text ?? "Error", src: d.url ? `${d.url.split("/").pop()}:${(d.lineNumber ?? 0) + 1}` : undefined });
    } else if (m === "Log.entryAdded") {
      const e = p.entry as { level: string; text: string; url?: string };
      add({ level: e.level === "error" ? "error" : e.level === "warning" ? "warn" : "info", text: e.text, src: e.url ? e.url.split("/").pop() : undefined });
    }
  });

  const run = async () => {
    const c = code.trim();
    if (!c) return;
    hist.current.push(c);
    hi.current = -1;
    setCode("");
    stick.current = true;
    add({ level: "in", text: c });
    try {
      const r = await cdp<{ result: RObj; exceptionDetails?: { exception?: RObj; text?: string } }>(tab, "Runtime.evaluate", { expression: c, replMode: true, generatePreview: true, awaitPromise: true, userGesture: true, includeCommandLineAPI: true });
      if (r.exceptionDetails) add({ level: "error", text: r.exceptionDetails.exception?.description ?? r.exceptionDetails.text ?? "Error" });
      else add({ level: "out", text: show(r.result) });
    } catch (e) {
      add({ level: "error", text: String(e) });
    }
  };

  const shown = lines.filter((l) => (filter === "all" || l.level === filter || (filter === "log" && (l.level === "info" || l.level === "debug" || l.level === "in" || l.level === "out"))) && (!q || l.text.toLowerCase().includes(q.toLowerCase())));
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="dt-bar">
        <button className="dt-btn" title="Clear the console" onClick={() => setLines([])}>
          <L.Ban size={13} />
        </button>
        <span className="dt-sep" />
        {(
          [
            ["all", "All"],
            ["error", "Errors"],
            ["warn", "Warnings"],
            ["log", "Logs"],
          ] as const
        ).map(([v, n]) => (
          <button key={v} className={`dt-sub ${filter === v ? "on" : ""}`} onClick={() => setFilter(v)}>
            {n}
          </button>
        ))}
        <div className="flex-1" />
        <input className="dt-input w-[180px]" placeholder={tr("Filter")} value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      <div
        ref={box}
        className="dt-code min-h-0 flex-1 overflow-auto"
        data-no-tr
        onScroll={(e) => {
          const el = e.currentTarget;
          stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 30;
        }}
      >
        {shown.map((l) => (
          <div key={l.id} className={`dt-line ${l.level}`}>
            <span className="dt-lv">
              {l.level === "error" ? <L.CircleX size={12} /> : l.level === "warn" ? <L.TriangleAlert size={12} /> : l.level === "in" ? <L.ChevronRight size={12} /> : l.level === "out" ? <L.ChevronLeft size={12} /> : l.level === "info" ? <L.Info size={12} /> : null}
            </span>
            <span className="min-w-0 flex-1 whitespace-pre-wrap break-words">{l.text}</span>
            {(l.n ?? 1) > 1 && <span className="dt-rep">{l.n}</span>}
            {l.src && <span className="dt-src">{l.src}</span>}
          </div>
        ))}
        <div className="dt-prompt">
          <L.ChevronRight size={13} className="mt-[3px] shrink-0" style={{ color: "var(--accent)" }} />
          <textarea
            rows={Math.min(6, code.split("\n").length)}
            value={code}
            spellCheck={false}
            placeholder={tr("Run JavaScript on this page")}
            onChange={(e) => setCode(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                run();
              } else if (e.key === "ArrowUp" && !code.includes("\n") && hist.current.length) {
                e.preventDefault();
                hi.current = hi.current < 0 ? hist.current.length - 1 : Math.max(0, hi.current - 1);
                setCode(hist.current[hi.current]);
              } else if (e.key === "ArrowDown" && hi.current >= 0) {
                e.preventDefault();
                hi.current = hi.current + 1;
                if (hi.current >= hist.current.length) {
                  hi.current = -1;
                  setCode("");
                } else setCode(hist.current[hi.current]);
              } else if (e.key === "l" && e.ctrlKey) {
                e.preventDefault();
                setLines([]);
              }
            }}
          />
        </div>
      </div>
    </div>
  );
}

// ───────────────────────────── network ─────────────────────────────

type Req = { id: string; url: string; method: string; type: string; start: number; status?: number; mime?: string; size?: number; end?: number; failed?: string; reqHeaders?: Record<string, string>; resHeaders?: Record<string, string>; remote?: string };
const KINDS: [string, string, (r: Req) => boolean][] = [
  ["all", "All", () => true],
  ["xhr", "Fetch/XHR", (r) => r.type === "XHR" || r.type === "Fetch"],
  ["doc", "Doc", (r) => r.type === "Document"],
  ["js", "JS", (r) => r.type === "Script"],
  ["css", "CSS", (r) => r.type === "Stylesheet"],
  ["img", "Img", (r) => r.type === "Image"],
  ["media", "Media", (r) => r.type === "Media"],
  ["font", "Font", (r) => r.type === "Font"],
  ["ws", "WS", (r) => r.type === "WebSocket"],
];
const kb = (n?: number) => (n == null ? "" : n < 1024 ? `${n} B` : n < 1024 * 1024 ? `${(n / 1024).toFixed(1)} kB` : `${(n / 1048576).toFixed(1)} MB`);
const nameOf = (u: string) => {
  try {
    const x = new URL(u);
    if (x.protocol === "data:") return u.slice(0, 40);
    const last = x.pathname.split("/").filter(Boolean).pop();
    return (last ?? x.host) + x.search.slice(0, 40);
  } catch {
    return u.slice(0, 60);
  }
};

function Network({ tab, wide }: { tab: number; wide: boolean }) {
  const [reqs, setReqs] = useState<Map<string, Req>>(new Map());
  const [kind, setKind] = useState("all");
  const [q, setQ] = useState("");
  const [keep, setKeep] = useState(false);
  const [sel, setSel] = useState<string | null>(null);
  const keepRef = useRef(keep);
  keepRef.current = keep;
  useEffect(() => {
    setReqs(new Map());
    setSel(null);
  }, [tab]);
  const upd = (id: string, f: (r: Req) => Req) =>
    setReqs((m) => {
      const r = m.get(id);
      if (!r) return m;
      const n = new Map(m);
      n.set(id, f(r));
      return n;
    });
  useCdpEvents(tab, (m, p) => {
    if (m === "Page.frameNavigated") {
      const f = p.frame as { parentId?: string };
      if (!f.parentId && !keepRef.current) {
        setReqs(new Map());
        setSel(null);
      }
    } else if (m === "Network.requestWillBeSent") {
      const rq = p.request as { url: string; method: string; headers: Record<string, string> };
      const id = String(p.requestId);
      setReqs((mm) => {
        const n = new Map(mm);
        // a redirect: the old one keeps its own row
        if (n.has(id)) n.set(`${id}~${n.size}`, { ...n.get(id)!, id: `${id}~${n.size}`, end: n.get(id)!.end ?? Date.now() });
        n.set(id, { id, url: rq.url, method: rq.method, type: String(p.type ?? "Other"), start: Number(p.timestamp) * 1000, reqHeaders: rq.headers });
        // never more than 2000 rows
        if (n.size > 2000) n.delete(n.keys().next().value as string);
        return n;
      });
    } else if (m === "Network.responseReceived") {
      const rs = p.response as { status: number; mimeType: string; headers: Record<string, string>; remoteIPAddress?: string; remotePort?: number };
      upd(String(p.requestId), (r) => ({ ...r, status: rs.status, mime: rs.mimeType, resHeaders: rs.headers, type: String(p.type ?? r.type), remote: rs.remoteIPAddress ? `${rs.remoteIPAddress}:${rs.remotePort}` : undefined }));
    } else if (m === "Network.loadingFinished") {
      upd(String(p.requestId), (r) => ({ ...r, size: Number(p.encodedDataLength), end: Number(p.timestamp) * 1000 }));
    } else if (m === "Network.loadingFailed") {
      upd(String(p.requestId), (r) => ({ ...r, failed: String(p.errorText ?? "failed"), end: Number(p.timestamp) * 1000 }));
    }
  });
  const test = KINDS.find((k) => k[0] === kind)?.[2] ?? (() => true);
  const list = [...reqs.values()].filter((r) => test(r) && (!q || r.url.toLowerCase().includes(q.toLowerCase())));
  const total = [...reqs.values()].reduce((a, r) => a + (r.size ?? 0), 0);
  const chosen = sel ? reqs.get(sel) ?? null : null;
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="dt-bar">
        <button className="dt-btn" title="Clear" onClick={() => (setReqs(new Map()), setSel(null))}>
          <L.Ban size={13} />
        </button>
        <label className="dt-check">
          <input type="checkbox" checked={keep} onChange={(e) => setKeep(e.target.checked)} /> Keep when the page changes
        </label>
        <span className="dt-sep" />
        <input className="dt-input w-[160px]" placeholder={tr("Filter")} value={q} onChange={(e) => setQ(e.target.value)} />
        <div className="flex min-w-0 gap-0.5 overflow-x-auto">
          {KINDS.map(([id, n]) => (
            <button key={id} className={`dt-sub ${kind === id ? "on" : ""}`} onClick={() => setKind(id)}>
              {n}
            </button>
          ))}
        </div>
      </div>
      <div className={`flex min-h-0 flex-1 ${wide ? "flex-row" : "flex-col"}`}>
        <div className="min-h-0 min-w-0 flex-1 overflow-auto" data-no-tr>
          <table className="dt-table">
            <thead>
              <tr>
                <th className="w-[44%]">{tr("Name")}</th>
                <th>{tr("Status")}</th>
                <th>{tr("Type")}</th>
                <th>{tr("Size")}</th>
                <th>{tr("Time")}</th>
              </tr>
            </thead>
            <tbody>
              {list.map((r) => (
                <tr key={r.id} className={`${sel === r.id ? "sel" : ""} ${r.failed || (r.status ?? 0) >= 400 ? "bad" : ""}`} onClick={() => setSel(r.id)} title={r.url}>
                  <td className="truncate">{nameOf(r.url)}</td>
                  <td>{r.failed ? r.failed.replace(/^net::/, "") : r.status ?? "…"}</td>
                  <td>{r.type.toLowerCase()}</td>
                  <td>{kb(r.size)}</td>
                  <td>{r.end ? `${Math.max(0, Math.round(r.end - r.start))} ms` : "…"}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {list.length === 0 && <p className="p-4 text-center text-[12px] text-fg/45">{tr("Reload the page to see what it loads.")}</p>}
        </div>
        {chosen && <ReqInfo tab={tab} r={chosen} wide={wide} onClose={() => setSel(null)} />}
      </div>
      <div className="dt-foot" data-no-tr>
        {`${list.length} / ${reqs.size} ${tr("requests")} · ${kb(total)} ${tr("transferred")}`}
      </div>
    </div>
  );
}

function ReqInfo({ tab, r, wide, onClose }: { tab: number; r: Req; wide: boolean; onClose: () => void }) {
  const [part, setPart] = useState<"headers" | "response">("headers");
  const [body, setBody] = useState<{ text: string; b64: boolean } | null>(null);
  useEffect(() => {
    setBody(null);
    if (part !== "response") return;
    cdp<{ body: string; base64Encoded: boolean }>(tab, "Network.getResponseBody", { requestId: r.id.split("~")[0] })
      .then((x) => setBody({ text: x.body.slice(0, 200000), b64: x.base64Encoded }))
      .catch(() => setBody({ text: "", b64: false }));
  }, [tab, r.id, part]);
  const H = ({ h }: { h?: Record<string, string> }) => (
    <>
      {Object.entries(h ?? {}).map(([k, v]) => (
        <div key={k} className="dt-prop">
          <span className="dt-attr">{k}</span>: <span className="dt-val break-all">{v}</span>
        </div>
      ))}
    </>
  );
  return (
    <div className={`dt-side flex min-h-0 flex-col ${wide ? "w-[44%] border-l" : "h-[50%] border-t"}`}>
      <div className="dt-bar">
        <button className={`dt-sub ${part === "headers" ? "on" : ""}`} onClick={() => setPart("headers")}>
          Headers
        </button>
        <button className={`dt-sub ${part === "response" ? "on" : ""}`} onClick={() => setPart("response")}>
          Response
        </button>
        <div className="flex-1" />
        <button className="dt-btn" title="Close" onClick={onClose}>
          <L.X size={13} />
        </button>
      </div>
      <div className="dt-code min-h-0 flex-1 overflow-auto py-1" data-no-tr>
        {part === "headers" ? (
          <>
            <p className="dt-h">General</p>
            <div className="dt-prop">
              <span className="dt-attr">URL</span>: <span className="dt-val break-all">{r.url}</span>
            </div>
            <div className="dt-prop">
              <span className="dt-attr">Method</span>: <span className="dt-val">{r.method}</span>
            </div>
            <div className="dt-prop">
              <span className="dt-attr">Status</span>: <span className="dt-val">{r.failed ?? r.status ?? "…"}</span>
            </div>
            {r.remote && (
              <div className="dt-prop">
                <span className="dt-attr">Remote address</span>: <span className="dt-val">{r.remote}</span>
              </div>
            )}
            {r.resHeaders && <p className="dt-h">Response headers</p>}
            <H h={r.resHeaders} />
            <p className="dt-h">Request headers</p>
            <H h={r.reqHeaders} />
          </>
        ) : body == null ? (
          <p className="px-3 py-2 text-fg/45">…</p>
        ) : body.b64 && (r.mime ?? "").startsWith("image/") ? (
          <img src={`data:${r.mime};base64,${body.text}`} alt="" className="m-3 max-h-[260px] max-w-[90%] rounded-md" />
        ) : body.b64 ? (
          <p className="px-3 py-2 text-fg/45">{`${r.mime ?? "binary"} · ${kb(Math.round((body.text.length * 3) / 4))}`}</p>
        ) : (
          <pre className="whitespace-pre-wrap break-all px-3 py-2">{pretty(body.text, r.mime)}</pre>
        )}
      </div>
    </div>
  );
}
function pretty(t: string, mime?: string) {
  if (mime?.includes("json") || /^\s*[[{]/.test(t)) {
    try {
      return JSON.stringify(JSON.parse(t), null, 2);
    } catch {
      /* not json after all */
    }
  }
  return t || "—";
}

// ───────────────────────────── storage ─────────────────────────────

type Cookie = { name: string; value: string; domain: string; path: string; expires: number; httpOnly: boolean; secure: boolean; sameSite?: string; size: number };

function Storage({ tab, url, active }: { tab: number; url: string; active: boolean }) {
  const [part, setPart] = useState<"cookies" | "local" | "session">("cookies");
  const [cookies, setCookies] = useState<Cookie[]>([]);
  const [items, setItems] = useState<[string, string][]>([]);
  const [q, setQ] = useState("");
  const load = useCallback(async () => {
    if (part === "cookies") {
      const r = await cdp<{ cookies: Cookie[] }>(tab, "Network.getCookies", { urls: [url] }).catch(() => ({ cookies: [] }));
      setCookies(r.cookies ?? []);
    } else {
      const store = part === "local" ? "localStorage" : "sessionStorage";
      const r = await cdp<{ result: { value?: string } }>(tab, "Runtime.evaluate", { expression: `(()=>{try{return JSON.stringify(Object.entries(${store}))}catch(e){return "[]"}})()`, returnByValue: true }).catch(() => null);
      try {
        setItems(JSON.parse(r?.result?.value ?? "[]"));
      } catch {
        setItems([]);
      }
    }
  }, [tab, url, part]);
  useEffect(() => {
    if (active) load();
  }, [active, load]);
  const store = part === "local" ? "localStorage" : "sessionStorage";
  const delItem = async (k: string | null) => {
    await cdp(tab, "Runtime.evaluate", { expression: k == null ? `${store}.clear()` : `${store}.removeItem(${JSON.stringify(k)})` }).catch(() => {});
    load();
  };
  const delCookie = async (c: Cookie | null) => {
    const list = c ? [c] : cookies;
    for (const x of list) await cdp(tab, "Network.deleteCookies", { name: x.name, domain: x.domain, path: x.path }).catch(() => {});
    load();
  };
  const f = q.toLowerCase();
  return (
    <div className="flex h-full min-h-0">
      <div className="dt-nav w-[170px] shrink-0 border-r py-1.5">
        {(
          [
            ["cookies", "Cookies", <L.Cookie key="c" size={14} />],
            ["local", "Local storage", <L.HardDrive key="l" size={14} />],
            ["session", "Session storage", <L.Clock key="s" size={14} />],
          ] as const
        ).map(([id, n, ic]) => (
          <button key={id} className={`dt-navrow ${part === id ? "on" : ""}`} onClick={() => setPart(id)}>
            {ic}
            {n}
          </button>
        ))}
      </div>
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <div className="dt-bar">
          <button className="dt-btn" title="Reload" onClick={load}>
            <L.RefreshCw size={13} />
          </button>
          <button className="dt-btn" title="Delete all" onClick={() => (part === "cookies" ? delCookie(null) : delItem(null))}>
            <L.Trash2 size={13} />
          </button>
          <span className="dt-sep" />
          <input className="dt-input w-[180px]" placeholder={tr("Filter")} value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <div className="min-h-0 flex-1 overflow-auto" data-no-tr>
          <table className="dt-table">
            <thead>
              <tr>
                <th className="w-[26%]">{tr("Name")}</th>
                <th>{tr("Value")}</th>
                {part === "cookies" && <th className="w-[16%]">{tr("Domain")}</th>}
                {part === "cookies" && <th className="w-[14%]">{tr("Expires")}</th>}
                <th className="w-[34px]" />
              </tr>
            </thead>
            <tbody>
              {part === "cookies"
                ? cookies
                    .filter((c) => !f || c.name.toLowerCase().includes(f) || c.value.toLowerCase().includes(f))
                    .map((c) => (
                      <tr key={c.name + c.domain + c.path}>
                        <td className="truncate">{c.name}</td>
                        <td className="truncate">{c.value}</td>
                        <td className="truncate">{c.domain}</td>
                        <td className="truncate">{c.expires > 0 ? new Date(c.expires * 1000).toLocaleDateString() : "Session"}</td>
                        <td>
                          <button className="dt-x" title={tr("Delete")} onClick={() => delCookie(c)}>
                            <L.X size={12} />
                          </button>
                        </td>
                      </tr>
                    ))
                : items
                    .filter(([k, v]) => !f || k.toLowerCase().includes(f) || v.toLowerCase().includes(f))
                    .map(([k, v]) => (
                      <tr key={k}>
                        <td className="truncate">{k}</td>
                        <td className="truncate" title={v.slice(0, 2000)}>
                          {v}
                        </td>
                        <td>
                          <button className="dt-x" title={tr("Delete")} onClick={() => delItem(k)}>
                            <L.X size={12} />
                          </button>
                        </td>
                      </tr>
                    ))}
            </tbody>
          </table>
          {(part === "cookies" ? cookies.length : items.length) === 0 && <p className="p-4 text-center text-[12px] text-fg/45">{tr("Nothing stored here.")}</p>}
        </div>
      </div>
    </div>
  );
}
