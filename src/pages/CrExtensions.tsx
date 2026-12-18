// eywa://extensions in eywa chromium: chromium's extensions page (chrome/browser/resources/extensions), in comet's
// colours. a bar with search and developer mode, "my extensions" and "keyboard shortcuts" on the left, the
// extensions as 400 px cards, and each one's details as its own page (not a box over the page)
import { useEffect, useMemo, useRef, useState } from "react";
import { invoke, on, type Extension } from "@/lib/api";
import { CrIcon } from "@/lib/crIcons";
import { Switch } from "@/lib/ui";
import { CrToolbar } from "./CrToolbar";

type View = { kind: "list" } | { kind: "shortcuts" } | { kind: "details"; id: string };
const STORE = "https://chromewebstore.google.com/category/extensions";

// chromium's words for the permissions it warns about (the common ones)
const PERM: Record<string, string> = {
  tabs: "Read your browsing history",
  history: "Read and change your browsing history",
  bookmarks: "Read and change your bookmarks",
  downloads: "Manage your downloads",
  notifications: "Display notifications",
  clipboardRead: "Read data you copy and paste",
  clipboardWrite: "Modify data you copy and paste",
  geolocation: "Detect your physical location",
  management: "Manage your apps, extensions and themes",
  privacy: "Change your privacy-related settings",
  proxy: "Read and change all your data on all websites",
  webNavigation: "Read your browsing history",
  declarativeNetRequest: "Block content on any page",
  declarativeNetRequestWithHostAccess: "Block content on any page you visit",
  cookies: "Read and change cookies",
  nativeMessaging: "Communicate with cooperating native applications",
  topSites: "Read a list of your most frequently visited websites",
  contentSettings: "Change your settings that control websites' access to features such as cookies, JavaScript, plugins, geolocation, microphone, camera etc.",
  pageCapture: "Read and change all your data on all websites",
  debugger: "Access the page debugger backend",
  sessions: "Read your browsing history on all your signed-in devices",
  tts: "Read all text spoken using synthesised speech",
};

const fmtSize = (n: number) => (n < 1024 ? `${n} B` : n < 1024 * 1024 ? `${(n / 1024).toFixed(1)} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`);

function useDev(): [boolean, (v: boolean) => void] {
  const [dev, setDev] = useState(() => {
    try {
      return localStorage.getItem("eywa.ext-dev") === "1";
    } catch {
      return false;
    }
  });
  return [
    dev,
    (v) => {
      setDev(v);
      try {
        localStorage.setItem("eywa.ext-dev", v ? "1" : "0");
      } catch {
        /* fine */
      }
    },
  ];
}

export function CrExtensionsPage() {
  const [list, setList] = useState<Extension[] | null>(null);
  const [q, setQ] = useState("");
  const [dev, setDev] = useDev();
  const [view, setView] = useState<View>(() => (location.pathname.endsWith("/shortcuts") || location.hash === "#shortcuts" ? { kind: "shortcuts" } : { kind: "list" }));
  const [toast, setToast] = useState<string | null>(null);
  const [busy, setBusy] = useState<null | "load" | "update">(null);
  const [packing, setPacking] = useState(false);
  const [dropping, setDropping] = useState(false);
  useEffect(() => {
    invoke<Extension[]>("ext_list").then(setList).catch(() => setList([]));
    return on<Extension[]>("extensions", setList);
  }, []);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(t);
  }, [toast]);

  const shown = (list ?? []).filter((e) => !q.trim() || `${e.name} ${e.description}`.toLowerCase().includes(q.trim().toLowerCase()));
  const setOn = (id: string, v: boolean | null) => invoke<Extension[]>("ext_set", { id, on: v }).then(setList);
  const open = (url: string) => invoke("tab_new", { url });
  const loadUnpacked = async () => {
    setBusy("load");
    try {
      const r = await invoke<{ name: string | null }>("ext_load_local", { kind: "folder" });
      setToast(`Loaded ${r.name ?? "your extension"}`);
    } catch (e) {
      if (String(e).indexOf("cancelled") < 0) setToast(String(e).replace(/^Error:\s*/, ""));
    }
    setBusy(null);
  };
  const update = async () => {
    setBusy("update");
    setToast("Updating…");
    setList(await invoke<Extension[]>("ext_reload").catch(() => invoke<Extension[]>("ext_list")));
    setBusy(null);
    setToast("Updated");
  };
  const details = view.kind === "details" ? (list ?? []).find((e) => e.id === view.id) : undefined;

  return (
    <div
      className="lib-page cr-shell cr-ext relative min-h-screen"
      style={{ background: "var(--strip)" }}
      // chrome: with developer mode on, drop a .crx or .zip on the page to install it
      onDragOver={(e) => {
        if (!dev || !e.dataTransfer.types.includes("Files")) return;
        e.preventDefault();
        setDropping(true);
      }}
      onDragLeave={(e) => e.currentTarget === e.target && setDropping(false)}
      onDrop={async (e) => {
        if (!dev) return;
        e.preventDefault();
        setDropping(false);
        const f = e.dataTransfer.files[0];
        if (!f) return;
        if (!/\.(crx|zip)$/i.test(f.name)) return setToast("Drop a .crx or .zip extension package");
        setToast(`Installing ${f.name}…`);
        try {
          const r = await invoke<{ name: string | null }>("ext_install_file", { name: f.name, data: new Uint8Array(await f.arrayBuffer()) });
          setToast(`Installed ${r.name ?? f.name}`);
        } catch (err) {
          setToast(String(err).replace(/^Error:\s*/, "").replace(/^Error invoking remote method[^:]*:\s*(Error:\s*)?/, ""));
        }
      }}
    >
      {dropping && (
        <div className="cr-ext-drop" style={{ position: "fixed", inset: 0 }}>
          <CrIcon name="v:extension" size={48} />
          <p>Drop to install</p>
        </div>
      )}
      <CrToolbar title="Extensions" search={{ value: q, set: setQ, placeholder: "Search extensions" }}>
        <label className="flex shrink-0 items-center gap-3 text-[13px] text-fg/80">
          Developer mode
          <Switch on={dev} label="Developer mode" onChange={setDev} />
        </label>
      </CrToolbar>
      {dev && (
        <div className="cr-ext-devbar flex items-center gap-2 px-5 py-3" style={{ position: "sticky", top: 56 }}>
          <button className="cr-btn" disabled={!!busy} onClick={loadUnpacked}>
            Load unpacked
          </button>
          <button className="cr-btn" disabled={!!busy} onClick={() => setPacking(true)}>
            Pack extension
          </button>
          <button className="cr-btn" disabled={!!busy} onClick={update}>
            Update
          </button>
        </div>
      )}
      <div className="flex">
        <nav className="w-[266px] shrink-0" style={{ position: "sticky", top: dev ? 113 : 56, height: `calc(100vh - ${dev ? 113 : 56}px)` }}>
          <button className={`row mb-0.5 w-full text-left ${view.kind !== "shortcuts" ? "sel" : ""}`} onClick={() => setView({ kind: "list" })}>
            <CrIcon name="extension" /> <span className="flex-1">My extensions</span>
          </button>
          <button className={`row mb-0.5 w-full text-left ${view.kind === "shortcuts" ? "sel" : ""}`} onClick={() => setView({ kind: "shortcuts" })}>
            <CrIcon name="keyboard" /> <span className="flex-1">Keyboard shortcuts</span>
          </button>
          <div className="cr-ext-line" />
          {dev && (
            <>
              <p className="cr-ext-devnote">
                Making extensions? Eywa Chromium runs Chrome extensions, so the{" "}
                <button className="cr-ext-link underline" onClick={() => open("https://developer.chrome.com/docs/extensions")}>
                  Chrome extension docs
                </button>{" "}
                cover everything.
              </p>
              <div className="cr-ext-line" />
            </>
          )}
          <button className="cr-ext-discover" onClick={() => open(STORE)}>
            <span className="cr-ext-bag">
              <img src="/webstore.png" width={20} height={20} alt="" />
            </span>
            <span>
              Discover more extensions and themes on the <span className="cr-ext-link">Chrome Web Store</span>
            </span>
          </button>
        </nav>
        <main className="min-w-0 flex-1 px-6 pb-16 pt-6">
          {view.kind === "shortcuts" ? (
            <Shortcuts list={list ?? []} onList={setList} />
          ) : view.kind === "details" && details ? (
            <Details e={details} dev={dev} back={() => setView({ kind: "list" })} setOn={setOn} open={open} onRemoved={() => setView({ kind: "list" })} />
          ) : list && list.length === 0 ? (
            <div className="cr-ext-empty">
              <p>Find extensions and themes in the</p>
              <button className="cr-ext-link" onClick={() => open(STORE)}>
                Chrome Web Store
              </button>
            </div>
          ) : (
            <>
              {q.trim() && shown.length === 0 && <p className="cr-ext-empty">No search results found</p>}
              <div className="cr-ext-wrap">
              {!q.trim() && <h2 className="cr-ext-h">All extensions</h2>}
              <div className="cr-ext-grid">
                {shown.map((e) => (
                  <article key={e.id} className={`cr-ext-card ${dev ? "dev" : ""}`}>
                    <div className="cr-ext-main">
                      <span className={`cr-ext-icon ${e.enabled ? "" : "off"}`}>{e.icon ? <img src={e.icon} alt="" /> : <CrIcon name="extension" size={30} />}</span>
                      <div className="cr-ext-content">
                        <p className="cr-ext-name">
                          <span className="truncate">{e.name}</span>
                          {dev && <span className="cr-ext-ver">{e.version}</span>}
                        </p>
                        <p className="cr-ext-desc">{e.description}</p>
                        {dev && (
                          <>
                            <p className="cr-ext-id">ID: {e.id}</p>
                            <p className="cr-ext-id">
                              Inspect views{" "}
                              {e.worker && e.enabled ? (
                                <button className="cr-ext-link" onClick={() => invoke("ext_inspect", { id: e.id }).catch((err) => setToast(String(err).replace(/^Error:\s*/, "")))}>
                                  {e.worker}
                                </button>
                              ) : (
                                <span>{e.worker ? `${e.worker} (inactive)` : "none"}</span>
                              )}
                            </p>
                          </>
                        )}
                      </div>
                    </div>
                    <div className="cr-ext-buttons">
                      <button className="cr-btn" onClick={() => setView({ kind: "details", id: e.id })}>
                        Details
                      </button>
                      <button className="cr-btn" onClick={() => setOn(e.id, null)}>
                        Remove
                      </button>
                      <span className="flex-1" />
                      <Switch on={e.enabled} label={`${e.name} on`} onChange={(v) => setOn(e.id, v)} />
                    </div>
                  </article>
                ))}
              </div>
              </div>
            </>
          )}
        </main>
      </div>
      {packing && <PackDialog close={() => setPacking(false)} />}
      {toast && <div className="cr-toast">{toast}</div>}
    </div>
  );
}

/** an extension's own page (chrome://extensions/?id=…): every row of chromium's details view we can fill */
function Details({ e, dev, back, setOn, open, onRemoved }: { e: Extension; dev: boolean; back: () => void; setOn: (id: string, v: boolean | null) => Promise<void>; open: (url: string) => void; onRemoved: () => void }) {
  const [size, setSize] = useState<number | null>(null);
  useEffect(() => {
    invoke<number>("ext_size", { id: e.id })
      .then(setSize)
      .catch(() => setSize(null));
  }, [e.id]);
  const perms = useMemo(() => [...new Set((e.permissions ?? []).map((p) => PERM[p]).filter(Boolean))], [e.permissions]);
  const allSites = (e.hosts ?? []).some((h) => h === "<all_urls>" || /^\*:\/\/\*\/\*$|^https?:\/\/\*\/\*$/.test(h));
  return (
    <div className="cr-ext-details">
      <div className="cr-ext-dhead">
        <button className="cr-icon-btn" title="Back" onClick={back}>
          <CrIcon name="v:arrow_back" size={20} />
        </button>
        <span className={`cr-ext-icon small ${e.enabled ? "" : "off"}`}>{e.icon ? <img src={e.icon} alt="" /> : <CrIcon name="extension" size={20} />}</span>
        <span className="text-[16px]">{e.name}</span>
      </div>
      <div className="cr-ext-dcard">
        <div className="cr-ext-drow">
          <span className="flex-1 text-[13px]">{e.enabled ? "On" : "Off"}</span>
          <Switch on={e.enabled} label={`${e.name} on`} onChange={(v) => setOn(e.id, v)} />
        </div>
        <Field label="Description">{e.description || "No description"}</Field>
        <Field label="Version">{e.version}</Field>
        <Field label="Size">{size == null ? "…" : fmtSize(size)}</Field>
        <Field label="ID">{e.id}</Field>
        {dev && (
          <Field label="Inspect views">
            {e.worker && e.enabled ? (
              <button className="cr-ext-link" onClick={() => invoke("ext_inspect", { id: e.id })}>
                {e.worker}
              </button>
            ) : (
              "No active views"
            )}
          </Field>
        )}
        <Field label="Permissions">
          {perms.length ? (
            <ul className="cr-ext-ul">
              {perms.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
          ) : (
            "This extension requires no special permissions"
          )}
        </Field>
        <Field label="Site access">
          {allSites ? (
            "This extension can read and change your data on all sites"
          ) : e.hosts?.length ? (
            <>
              This extension can read and change your data on these sites:
              <ul className="cr-ext-ul">
                {e.hosts.slice(0, 12).map((h) => (
                  <li key={h}>{h}</li>
                ))}
              </ul>
            </>
          ) : (
            "This extension doesn't need access to any sites"
          )}
        </Field>
        <Field label="Private tabs">Extensions are always off in Eywa's private and Tor tabs.</Field>
        {e.options && e.enabled && <LinkRow label="Extension options" onClick={() => invoke("ext_open", { id: e.id, page: "options", x: 0, y: 0 })} external />}
        {e.source !== "unpacked" && <LinkRow label="View in Chrome Web Store" onClick={() => open(`https://chromewebstore.google.com/detail/${e.id}`)} external />}
        <Field label="Source">
          {e.source === "unpacked" ? (
            <>
              Unpacked extension
              <br />
              Loaded from: <span className="select-all">{e.path}</span>
            </>
          ) : (
            "Chrome Web Store"
          )}
        </Field>
        <LinkRow
          label="Remove extension"
          onClick={() => {
            setOn(e.id, null).then(onRemoved);
          }}
        />
      </div>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="cr-ext-field">
      <p className="cr-ext-flabel">{label}</p>
      <div className="cr-ext-fval">{children}</div>
    </div>
  );
}
function LinkRow({ label, onClick, external }: { label: string; onClick: () => void; external?: boolean }) {
  return (
    <button className="cr-ext-linkrow" onClick={onClick}>
      <span className="flex-1 text-left">{label}</span>
      <CrIcon name={external ? "openInNew" : "v:arrow_forward"} size={external ? 20 : 18} className="text-fg/70" />
    </button>
  );
}

/** chrome://extensions/shortcuts: each extension's commands with a field that records a key combination */
function Shortcuts({ list, onList }: { list: Extension[]; onList: (l: Extension[]) => void }) {
  const withKeys = list.filter((e) => e.enabled && e.commands?.length);
  if (!withKeys.length)
    return (
      <div className="cr-ext-shortcuts">
        <p className="cr-ext-empty !pt-10">None of your extensions have keyboard shortcuts.</p>
      </div>
    );
  return (
    <div className="cr-ext-shortcuts">
      {withKeys.map((e) => (
        <section key={e.id} className="cr-ext-dcard mb-4">
          <div className="cr-ext-shead">
            <span className="cr-ext-icon small">{e.icon ? <img src={e.icon} alt="" /> : <CrIcon name="extension" size={20} />}</span>
            <span className="text-[14px] font-medium">{e.name}</span>
          </div>
          {e.commands!.map((c) => (
            <div key={c.name} className="cr-ext-srow">
              <span className="flex-1 text-[13px]">{c.description}</span>
              <KeyField value={c.key} onSet={(key) => invoke<Extension[]>("ext_key_set", { id: e.id, name: c.name, key }).then(onList)} />
            </div>
          ))}
        </section>
      ))}
    </div>
  );
}

/** chromium's shortcut input: shows the keys, the pencil starts recording, escape stops, backspace clears */
function KeyField({ value, onSet }: { value: string; onSet: (key: string) => void }) {
  const [rec, setRec] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (rec) ref.current?.focus();
  }, [rec]);
  const onKey = (ev: React.KeyboardEvent) => {
    ev.preventDefault();
    ev.stopPropagation();
    const k = ev.key;
    if (k === "Escape") return setRec(false);
    if (k === "Backspace" || k === "Delete") {
      onSet("");
      return setRec(false);
    }
    if (["Control", "Shift", "Alt", "Meta"].includes(k)) return;
    if (!ev.ctrlKey && !ev.altKey && !ev.metaKey) return setErr("Include either Ctrl or Alt");
    const named: Record<string, string> = { ArrowUp: "Up", ArrowDown: "Down", ArrowLeft: "Left", ArrowRight: "Right", " ": "Space", ",": "Comma", ".": "Period" };
    const parts = [ev.ctrlKey || ev.metaKey ? "Ctrl" : "", ev.altKey ? "Alt" : "", ev.shiftKey ? "Shift" : "", named[k] ?? (k.length === 1 ? k.toUpperCase() : k)].filter(Boolean);
    setErr(null);
    onSet(parts.join("+"));
    setRec(false);
  };
  return (
    <div className="flex flex-col items-end">
      <div className={`cr-keyfield ${rec ? "rec" : ""} ${err ? "err" : ""}`}>
        <div ref={ref} tabIndex={0} className="cr-keyfield-in" onKeyDown={rec ? onKey : undefined} onBlur={() => setRec(false)}>
          {rec ? <span className="text-fg/55">Type a shortcut</span> : value ? value.replace(/\+/g, " + ") : <span className="text-fg/55">Not set</span>}
        </div>
        <button className="cr-icon-btn" title={rec ? "Stop" : "Edit shortcut"} onMouseDown={(ev) => ev.preventDefault()} onClick={() => (setErr(null), setRec(!rec))}>
          <CrIcon name={rec ? "v:close" : "edit"} size={18} />
        </button>
      </div>
      {err && <p className="mt-1 text-[12px] text-red-300">{err}</p>}
    </div>
  );
}

/** chromium's "pack extension" dialog: the folder, the key (optional), then where the files went */
function PackDialog({ close }: { close: () => void }) {
  const [dir, setDir] = useState("");
  const [pem, setPem] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [done, setDone] = useState<{ crx: string; pem: string; id: string } | null>(null);
  const pick = async (kind: "folder" | "pem") => {
    const p = await invoke<string | null>("pick_path", { kind }).catch(() => null);
    if (p) (kind === "pem" ? setPem : setDir)(p);
  };
  const go = async () => {
    setErr(null);
    try {
      setDone(await invoke<{ crx: string; pem: string; id: string }>("ext_pack", { dir, pem: pem || null }));
    } catch (e) {
      setErr(String(e).replace(/^Error:\s*/, "").replace(/^Error invoking remote method[^:]*:\s*(Error:\s*)?/, ""));
    }
  };
  return (
    <div className="cr-dialog-veil" style={{ position: "fixed", inset: 0 }} onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <div className="cr-dialog" role="dialog">
        {done ? (
          <>
            <h2>Extension packed</h2>
            <p className="cr-dialog-text">The following files have been created:</p>
            <p className="cr-dialog-text select-all">
              Extension: {done.crx}
              <br />
              Key file: {done.pem}
            </p>
            <p className="cr-dialog-text">Keep your key file in a safe place. You'll need it to make new versions of your extension (ID {done.id}).</p>
            <div className="cr-dialog-buttons">
              <button className="cr-btn primary" onClick={close}>
                OK
              </button>
            </div>
          </>
        ) : (
          <>
            <h2>Pack extension</h2>
            <label className="cr-dialog-label">Extension root directory</label>
            <div className="flex gap-2">
              <input className="cr-input flex-1" value={dir} onChange={(e) => setDir(e.target.value)} spellCheck={false} />
              <button className="cr-btn" onClick={() => pick("folder")}>
                Browse
              </button>
            </div>
            <label className="cr-dialog-label">Private key file (optional)</label>
            <div className="flex gap-2">
              <input className="cr-input flex-1" value={pem} onChange={(e) => setPem(e.target.value)} spellCheck={false} />
              <button className="cr-btn" onClick={() => pick("pem")}>
                Browse
              </button>
            </div>
            {err && <p className="mt-3 text-[13px] text-[#f28b82]">{err}</p>}
            <div className="cr-dialog-buttons">
              <button className="cr-btn" onClick={close}>
                Cancel
              </button>
              <button className="cr-btn primary" disabled={!dir.trim()} onClick={go}>
                Pack extension
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
