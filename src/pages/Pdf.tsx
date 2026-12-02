// eywa://pdf?src=…: eywa's own pdf viewer (pdf.js inside, comet outside) instead of edge's.
// eywa fetches the file itself, the page draws it: pages with selectable text and working links,
// thumbnails on the left, a floating glass bar with pages, zoom, rotate, search and save
import { useEffect, useRef, useState } from "react";
import * as L from "lucide-react";
import { inTauri, invoke } from "@/lib/api";
import { CometMark } from "@/lib/ui";
import "pdfjs-dist/web/pdf_viewer.css";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";

type Lib = typeof import("pdfjs-dist");
type Viewer = typeof import("pdfjs-dist/web/pdf_viewer.mjs");
type Doc = Awaited<ReturnType<Lib["getDocument"]>["promise"]>;

function srcFromHash() {
  const q = location.hash.split("?")[1] ?? "";
  const src = new URLSearchParams(q).get("src") ?? "";
  // only real web / file addresses: never javascript:, data: … (this page can talk to the browser)
  return /^(https?|file):/i.test(src) ? src : "";
}
function fileName(src: string) {
  try {
    const u = new URL(src);
    const last = decodeURIComponent(u.pathname.split("/").filter(Boolean).pop() ?? "");
    return last || u.hostname;
  } catch {
    return "Document";
  }
}

let libs: Promise<{ lib: Lib; v: Viewer }> | null = null;
function loadLibs() {
  libs ??= (async () => {
    const lib = await import("pdfjs-dist");
    lib.GlobalWorkerOptions.workerSrc = workerUrl;
    (globalThis as unknown as { pdfjsLib: Lib }).pdfjsLib = lib;
    const v = await import("pdfjs-dist/web/pdf_viewer.mjs");
    return { lib, v };
  })();
  return libs;
}

async function fetchPdf(src: string): Promise<ArrayBuffer> {
  if (!inTauri) return (await fetch(src)).arrayBuffer();
  return invoke<ArrayBuffer>("pdf_fetch", { src });
}

export function PdfPage() {
  const src = srcFromHash();
  const name = fileName(src);
  const box = useRef<HTMLDivElement>(null);
  const viewerRef = useRef<InstanceType<Viewer["PDFViewer"]> | null>(null);
  const findRef = useRef<InstanceType<Viewer["PDFFindController"]> | null>(null);
  const busRef = useRef<InstanceType<Viewer["EventBus"]> | null>(null);
  const [doc, setDoc] = useState<Doc | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [pageText, setPageText] = useState("1");
  const [scale, setScale] = useState(1);
  const [thumbs, setThumbs] = useState(true);
  const [find, setFind] = useState<string | null>(null);
  const [found, setFound] = useState<{ cur: number; total: number } | null>(null);
  const [more, setMore] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    document.title = name;
    let dead = false;
    (async () => {
      try {
        const [{ lib, v }, data] = await Promise.all([loadLibs(), fetchPdf(src)]);
        if (dead || !box.current) return;
        const bus = new v.EventBus();
        const link = new v.PDFLinkService({ eventBus: bus, externalLinkTarget: v.LinkTarget.BLANK });
        const findCtl = new v.PDFFindController({ eventBus: bus, linkService: link });
        const viewer = new v.PDFViewer({ container: box.current, eventBus: bus, linkService: link, findController: findCtl, removePageBorders: true });
        link.setViewer(viewer);
        // fits the width, but never giant: dark sky stays visible around the pages
        bus.on("pagesinit", () => {
          viewer.currentScaleValue = "page-width";
          if (viewer.currentScale > 1.25) viewer.currentScale = 1.25;
        });
        bus.on("pagechanging", (e: { pageNumber: number }) => {
          setPage(e.pageNumber);
          setPageText(String(e.pageNumber));
        });
        bus.on("scalechanging", (e: { scale: number }) => setScale(e.scale));
        bus.on("updatefindmatchescount", (e: { matchesCount: { current: number; total: number } }) => setFound({ cur: e.matchesCount.current, total: e.matchesCount.total }));
        bus.on("updatefindcontrolstate", (e: { matchesCount?: { current: number; total: number } }) => e.matchesCount && setFound({ cur: e.matchesCount.current, total: e.matchesCount.total }));
        const pdf = await lib.getDocument({ data: new Uint8Array(data), enableXfa: false }).promise;
        if (dead) return void pdf.cleanup();
        viewer.setDocument(pdf);
        link.setDocument(pdf, null);
        viewerRef.current = viewer;
        findRef.current = findCtl;
        busRef.current = bus;
        setDoc(pdf);
        const meta = await pdf.getMetadata().catch(() => null);
        const t = (meta?.info as { Title?: string } | undefined)?.Title?.trim();
        if (t) document.title = t;
      } catch (e) {
        if (!dead) setErr(String((e as Error)?.message ?? e));
      }
    })();
    return () => {
      dead = true;
    };
  }, [src]);

  const zoom = (f: number) => {
    const v = viewerRef.current;
    if (v) v.currentScale = Math.min(5, Math.max(0.25, Math.round(v.currentScale * f * 100) / 100));
  };
  const fit = () => {
    const v = viewerRef.current;
    if (!v) return;
    v.currentScaleValue = v.currentScaleValue === "page-width" ? "page-fit" : "page-width";
  };
  const rotate = () => viewerRef.current && (viewerRef.current.pagesRotation = (viewerRef.current.pagesRotation + 90) % 360);
  const go = (n: number) => {
    if (!doc || !viewerRef.current) return;
    viewerRef.current.currentPageNumber = Math.min(doc.numPages, Math.max(1, n));
  };
  const search = (q: string, again = false, back = false) => {
    busRef.current?.dispatch("find", { source: null, type: again ? "again" : "", query: q, caseSensitive: false, entireWord: false, highlightAll: true, findPrevious: back, matchDiacritics: false });
  };
  const raw = () => invoke("go", { input: `${src.split("#")[0]}#eywa-raw` }).catch(() => {
    if (/^https?:/i.test(src)) location.href = src;
  });

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const c = e.ctrlKey || e.metaKey;
      if (c && e.key.toLowerCase() === "f") {
        e.preventDefault();
        setFind((f) => f ?? "");
      }
      if (e.target instanceof HTMLInputElement) return;
      if (e.key === "ArrowRight" && !c) go(page + 1);
      if (e.key === "ArrowLeft" && !c) go(page - 1);
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  });

  return (
    <div className="pdf-page fixed inset-0 overflow-hidden">
      <div aria-hidden className="pdf-glow" />
      {/* the bar */}
      <div className="pdf-bar">
        <button className={`ib ${thumbs ? "on-state" : ""}`} title="Pages" onClick={() => setThumbs(!thumbs)}>
          <L.PanelLeft size={16} />
        </button>
        <span className="flex min-w-0 items-center gap-2 px-1">
          <CometMark size={15} />
          <span className="max-w-[260px] truncate text-[13px] font-medium" title={src}>
            {name}
          </span>
        </span>
        <span className="pdf-sep" />
        <span className="flex items-center gap-1 text-[12.5px] text-fg/70">
          <input
            className="pdf-num"
            value={pageText}
            onChange={(e) => setPageText(e.target.value.replace(/\D/g, ""))}
            onKeyDown={(e) => e.key === "Enter" && go(Number(pageText) || 1)}
            onBlur={() => setPageText(String(page))}
          />
          <span>/ {doc?.numPages ?? "–"}</span>
        </span>
        <span className="pdf-sep" />
        <button className="ib" title="Zoom out" onClick={() => zoom(1 / 1.15)}>
          <L.Minus size={15} />
        </button>
        <button className="pdf-zoom" title="Fit to width" onClick={fit}>
          {Math.round(scale * 100)} %
        </button>
        <button className="ib" title="Zoom in" onClick={() => zoom(1.15)}>
          <L.Plus size={15} />
        </button>
        <button className="ib" title="Rotate" onClick={rotate}>
          <L.RotateCw size={15} />
        </button>
        <span className="pdf-sep" />
        <button className={`ib ${find !== null ? "on-state" : ""}`} title="Search (Ctrl+F)" onClick={() => setFind(find === null ? "" : null)}>
          <L.Search size={15} />
        </button>
        <button className="ib" title="Save" onClick={() => invoke("save_url", { url: src }).catch(() => {})}>
          <L.Download size={15} />
        </button>
        <div className="relative">
          <button className="ib" title="More" onClick={() => setMore(!more)}>
            <L.EllipsisVertical size={15} />
          </button>
          {more && (
            <div className="pop pop-in absolute right-0 top-10 z-30 w-[230px] p-1.5" onMouseLeave={() => setMore(false)}>
              <button className="row w-full text-left text-[13px]" onClick={() => (setMore(false), raw())}>
                <L.Printer size={15} /> Print (basic viewer)
              </button>
              <button
                className="row w-full text-left text-[13px]"
                onClick={() => {
                  navigator.clipboard.writeText(src).then(() => setCopied(true));
                  setTimeout(() => (setCopied(false), setMore(false)), 900);
                }}
              >
                {copied ? <L.Check size={15} /> : <L.Link size={15} />} {copied ? "Copied" : "Copy link"}
              </button>
              <button className="row w-full text-left text-[13px]" onClick={() => (setMore(false), raw())}>
                <L.FileText size={15} /> Open in basic viewer
              </button>
            </div>
          )}
        </div>
      </div>

      {find !== null && (
        <div className="pdf-find">
          <L.Search size={14} className="text-fg/50" />
          <input
            autoFocus
            value={find}
            placeholder="Find in document"
            onChange={(e) => {
              setFind(e.target.value);
              search(e.target.value);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") search(find, true, e.shiftKey);
              if (e.key === "Escape") setFind(null);
            }}
          />
          <span className="text-[11.5px] tabular-nums text-fg/45">{find && found ? `${found.cur} / ${found.total}` : ""}</span>
          <button className="ib !h-7 !w-7" title="Previous" onClick={() => search(find, true, true)}>
            <L.ChevronUp size={14} />
          </button>
          <button className="ib !h-7 !w-7" title="Next" onClick={() => search(find, true)}>
            <L.ChevronDown size={14} />
          </button>
        </div>
      )}

      {doc && thumbs && <Thumbs doc={doc} page={page} go={go} />}

      <div ref={box} className={`pdf-scroll absolute inset-0 overflow-auto ${doc && thumbs ? "with-thumbs" : ""}`}>
        <div className="pdfViewer" />
      </div>

      {!doc && !err && (
        <div className="pdf-state">
          <span className="pdf-loader">
            <CometMark size={34} />
          </span>
          <p className="mt-4 font-serif text-[24px]">Opening {name}</p>
          <p className="mt-1 text-[12.5px] text-fg/50">Eywa's PDF viewer</p>
        </div>
      )}
      {err && (
        <div className="pdf-state">
          <span className="grid h-14 w-14 place-items-center rounded-2xl bg-fg/[0.06] text-fg/60">
            <L.FileWarning size={26} />
          </span>
          <p className="mt-4 font-serif text-[24px]">This PDF didn't open here</p>
          <p className="mt-1 max-w-[420px] text-center text-[12.5px] text-fg/50">{err}</p>
          <button className="ext-launch-go mt-5 px-5" onClick={raw}>
            Open in basic viewer
          </button>
        </div>
      )}
    </div>
  );
}

/** the pages, small, on the left. drawn when they scroll into view */
function Thumbs({ doc, page, go }: { doc: Doc; page: number; go: (n: number) => void }) {
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    list.current?.querySelector(`[data-p="${page}"]`)?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [page]);
  return (
    <div ref={list} className="pdf-thumbs">
      {Array.from({ length: doc.numPages }, (_, i) => (
        <Thumb key={i} doc={doc} n={i + 1} on={page === i + 1} go={go} />
      ))}
    </div>
  );
}

function Thumb({ doc, n, on, go }: { doc: Doc; n: number; on: boolean; go: (n: number) => void }) {
  const cv = useRef<HTMLCanvasElement>(null);
  const [ratio, setRatio] = useState(1.3);
  useEffect(() => {
    const el = cv.current;
    if (!el) return;
    let done = false;
    const io = new IntersectionObserver(async ([e]) => {
      if (!e?.isIntersecting || done) return;
      done = true;
      io.disconnect();
      const p = await doc.getPage(n);
      const vp0 = p.getViewport({ scale: 1 });
      const vp = p.getViewport({ scale: 220 / vp0.width });
      setRatio(vp.height / vp.width);
      el.width = vp.width;
      el.height = vp.height;
      const ctx = el.getContext("2d");
      if (ctx) await p.render({ canvasContext: ctx, viewport: vp, canvas: el }).promise.catch(() => {});
    }, { rootMargin: "300px" });
    io.observe(el);
    return () => io.disconnect();
  }, [doc, n]);
  return (
    <button data-p={n} className={`pdf-thumb ${on ? "on" : ""}`} onClick={() => go(n)}>
      <canvas ref={cv} style={{ aspectRatio: `1 / ${ratio}` }} />
      <span>{n}</span>
    </button>
  );
}
