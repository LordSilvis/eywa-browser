import { CometSky } from "@/lib/space";
// eywa://extensions — laid out like comet's / chrome's: a bar on top with search, a short menu on the left,
// the extensions as cards
import { IPuzzle } from "@/lib/icons";
import { useEffect, useState } from "react";
import * as L from "lucide-react";
import { crLook, invoke, on, type Extension } from "@/lib/api";
import { CrExtensionsPage } from "./CrExtensions";
import { CometMark, Switch } from "@/lib/ui";

export function ExtensionsPage() {
  return crLook() ? <CrExtensionsPage /> : <EywaExtensions />;
}

function EywaExtensions() {
  const [list, setList] = useState<Extension[] | null>(null);
  const [q, setQ] = useState("");
  const [view, setView] = useState<"mine" | "add" | "dev">("mine");
  const [link, setLink] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  useEffect(() => {
    invoke<Extension[]>("ext_list").then(setList).catch(() => setList([]));
    return on<Extension[]>("extensions", setList);
  }, []);

  const add = async () => {
    if (!link.trim()) return;
    setBusy(true);
    setMsg(null);
    try {
      const r = await invoke<{ installed: Extension[]; live: { ok?: boolean; error?: string } | null; name: string | null }>("ext_install", { input: link.trim() });
      setList(r.installed);
      setLink("");
      setMsg(r.live && r.live.ok === false ? { ok: true, text: `${r.name ?? "It"} is installed. It loads in new tabs (restart Eywa if it doesn't show up).` } : { ok: true, text: `${r.name ?? "Extension"} added.` });
    } catch (e) {
      if (String(e) !== "cancelled") setMsg({ ok: false, text: String(e) });
    }
    setBusy(false);
  };

  const shown = (list ?? []).filter((e) => !q.trim() || `${e.name} ${e.description}`.toLowerCase().includes(q.trim().toLowerCase()));
  const store = (url: string) => () => invoke("tab_new", { url });
  // comet's developer mode: a switch top right, a row of buttons under the bar, ids and versions on the cards
  const [dev, setDev] = useState(() => {
    try {
      return localStorage.getItem("eywa.ext-dev") === "1";
    } catch {
      return false;
    }
  });
  const setDevMode = (v: boolean) => {
    setDev(v);
    if (!v && view === "dev") setView("mine");
    try {
      localStorage.setItem("eywa.ext-dev", v ? "1" : "0");
    } catch {
      /* fine */
    }
  };
  const [details, setDetails] = useState<Extension | null>(null);
  const [loading, setLoading] = useState<null | "folder" | "file" | "update">(null);
  const load = async (kind: "folder" | "file") => {
    setLoading(kind);
    setMsg(null);
    try {
      const r = await invoke<{ name: string | null; live: { ok?: boolean } | null }>("ext_load_local", { kind });
      setMsg({ ok: true, text: `${r.name ?? "Your extension"} is loaded.${r.live && r.live.ok === false ? " It starts in new tabs." : ""}` });
    } catch (e) {
      if (String(e) !== "cancelled") setMsg({ ok: false, text: String(e) });
    }
    setLoading(null);
  };
  const refresh = async () => {
    setLoading("update");
    setList(await invoke<Extension[]>("ext_list").catch(() => list ?? []));
    setTimeout(() => setLoading(null), 400);
  };

  return (
    <div className="xp lib-page relative min-h-screen">
      <CometSky className="comet-sky-faint !fixed" />
      <header className="xp-head lib-head sticky top-0 z-20">
        <div className="flex h-[60px] items-center px-6">
          <p className="flex w-[300px] shrink-0 items-center gap-3">
            <CometMark size={24} />
            <span className="text-[21px] font-semibold tracking-[-0.01em]">Extensions</span>
          </p>
          <label className="xp-search mx-auto flex h-10 w-full max-w-[860px] items-center gap-2.5 px-3.5">
            <L.Search size={17} className="text-fg/55" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search extensions" className="h-full flex-1 bg-transparent text-[14px] outline-none placeholder:text-fg/45" />
          </label>
          <label className="flex w-[300px] shrink-0 items-center justify-end gap-3 text-[14px] text-fg/65">
            Developer mode
            <Switch on={dev} label="Developer mode" onChange={setDevMode} />
          </label>
        </div>
        {dev && (
          <div className="xp-devbar flex items-center gap-3 px-6 py-3">
            <button className="xp-btn" disabled={!!loading} onClick={() => load("folder")}>
              {loading === "folder" && <L.LoaderCircle size={14} className="animate-spin" />} Load unpacked
            </button>
            <button className="xp-btn" disabled={!!loading} onClick={() => load("file")}>
              {loading === "file" && <L.LoaderCircle size={14} className="animate-spin" />} Install from a file
            </button>
            <button className="xp-btn" disabled={!!loading} onClick={refresh}>
              {loading === "update" && <L.LoaderCircle size={14} className="animate-spin" />} Update
            </button>
          </div>
        )}
      </header>
      <div className="flex">
        <nav className="xp-nav sticky top-[60px] h-[calc(100vh-60px)] w-[300px] shrink-0 px-3 py-3">
          {(
            [
              ["mine", "My extensions", IPuzzle],
              ["add", "Add from a link", L.Link],
              ...(dev ? ([["dev", "Developer", L.CodeXml]] as const) : []),
            ] as const
          ).map(([id, name, Icon]) => (
            <button key={id} onClick={() => setView(id)} className="xp-navrow" data-on={view === id || undefined}>
              <Icon size={19} strokeWidth={1.75} /> {name}
            </button>
          ))}
          <div className="xp-line my-3" />
          {dev && (
            <>
              <p className="px-3 text-[14px] leading-relaxed text-fg/60">Making extensions? Eywa runs Chrome extensions (Manifest V3 and V2). Load your folder with “Load unpacked”, then “Update” after you change something.</p>
              <div className="xp-line my-3" />
            </>
          )}
          <button className="flex gap-3 px-3 text-left text-[14px] leading-relaxed text-fg/60" onClick={store("https://chromewebstore.google.com/category/extensions")}>
            <span className="mt-1 grid h-6 w-6 shrink-0 place-items-center">
              <IPuzzle size={20} className="text-fg/50" />
            </span>
            <span>
              Find more extensions and themes in the <span className="underline underline-offset-2" style={{ color: "var(--accent)" }}>Chrome Web Store</span>
            </span>
          </button>
        </nav>

        <main className="min-w-0 flex-1 px-10 pb-24 pt-10">
          <div className="mx-auto max-w-[1540px]">
            {view === "dev" && dev ? (
              <Developer />
            ) : view === "add" ? (
              <div className="xp-card max-w-[760px] p-6">
                <p className="text-[15px] font-medium">Add an extension from a link</p>
                <p className="mt-1 text-[13px] text-fg/50">Paste its page from the Chrome Web Store or Edge Add-ons.</p>
                <form
                  className="mt-4 flex gap-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    add();
                  }}
                >
                  <input className="field flex-1" value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://chromewebstore.google.com/detail/…" spellCheck={false} />
                  <button className="xp-btn primary" disabled={busy || !link.trim()}>
                    {busy ? <L.LoaderCircle size={15} className="animate-spin" /> : <L.Plus size={15} />} Add
                  </button>
                </form>
                {msg && <p className={`mt-3 text-[13px] ${msg.ok ? "text-fg/70" : "text-red-300/90"}`}>{msg.text}</p>}
              </div>
            ) : list && list.length === 0 ? (
              <p className="pt-16 text-center text-[16px] text-fg/60">
                Find extensions in the{" "}
                <button className="underline underline-offset-2" style={{ color: "var(--accent)" }} onClick={store("https://chromewebstore.google.com/category/extensions")}>
                  Chrome Web Store
                </button>
              </p>
            ) : (
              <>
                <p className="mb-4 text-[19px] font-medium">All extensions</p>
                <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 2xl:grid-cols-3">
                  {shown.map((e) => (
                    <div key={e.id} className="xp-card flex flex-col p-4 pb-3">
                      <div className="flex gap-4 px-1 pt-1">
                        <span className="grid h-11 w-11 shrink-0 place-items-center">{e.icon ? <img src={e.icon} className="h-10 w-10 object-contain" alt="" /> : <IPuzzle size={26} className="text-fg/45" />}</span>
                        <div className="min-w-0 flex-1">
                          <p className={`truncate text-[15px] font-medium ${e.enabled ? "" : "text-fg/55"}`}>
                            {e.name}
                            {dev && <span className="ml-2 text-[13px] font-normal text-fg/40">{e.version}</span>}
                          </p>
                          <p className="mt-1.5 line-clamp-3 min-h-[60px] text-[13.5px] leading-[20px] text-fg/55">{e.description || " "}</p>
                          {dev && <p className="mt-2 truncate text-[12.5px] text-fg/45">ID: {e.id}</p>}
                        </div>
                      </div>
                      <div className="mt-4 flex items-center gap-2.5">
                        <button className="xp-btn" onClick={() => setDetails(e)}>
                          Details
                        </button>
                        <button className="xp-btn" onClick={() => invoke<Extension[]>("ext_set", { id: e.id, on: null }).then(setList)}>
                          Remove
                        </button>
                        <div className="flex-1" />
                        <Switch on={e.enabled} label={`${e.name} on`} onChange={(v) => invoke<Extension[]>("ext_set", { id: e.id, on: v }).then(setList)} />
                      </div>
                    </div>
                  ))}
                </div>
              </>
            )}
            {view === "mine" && msg && <p className={`mt-4 text-[13px] ${msg.ok ? "text-fg/70" : "text-red-300/90"}`}>{msg.text}</p>}
          </div>
        </main>
      </div>
      {/* details: what chrome shows on an extension's own page, in a box */}
      {details && (
        <div className="xp-veil fixed inset-0 z-40 grid place-items-center p-6" onMouseDown={(ev) => ev.target === ev.currentTarget && setDetails(null)}>
          <div className="xp-card xp-pop w-full max-w-[560px] p-6">
            <div className="flex items-start gap-4">
              <span className="grid h-14 w-14 shrink-0 place-items-center">{details.icon ? <img src={details.icon} className="h-12 w-12 object-contain" alt="" /> : <IPuzzle size={30} />}</span>
              <div className="min-w-0 flex-1">
                <p className="text-[17px] font-semibold">{details.name}</p>
                <p className="mt-0.5 text-[13px] text-fg/50">Version {details.version}</p>
              </div>
              <button className="ib !h-8 !w-8" title="Close" onClick={() => setDetails(null)}>
                <L.X size={17} />
              </button>
            </div>
            {details.description && <p className="mt-4 text-[14px] leading-relaxed text-fg/70">{details.description}</p>}
            <div className="xp-line my-4" />
            <dl className="grid grid-cols-[110px_1fr] gap-y-2 text-[13.5px]">
              <dt className="text-fg/50">Status</dt>
              <dd>{details.enabled ? "On" : "Off"}</dd>
              <dt className="text-fg/50">ID</dt>
              <dd className="select-all truncate">{details.id}</dd>
              <dt className="text-fg/50">Window</dt>
              <dd>{details.popup ? "Opens from the toolbar" : "Has no window of its own"}</dd>
            </dl>
            <div className="mt-5 flex flex-wrap gap-2.5">
              {details.options && details.enabled && (
                <button className="xp-btn" onClick={() => invoke("ext_open", { id: details.id, page: "options", x: 0, y: 0 }).catch((err) => setMsg({ ok: false, text: String(err) }))}>
                  Extension options
                </button>
              )}
              <button className="xp-btn" onClick={store(`https://chromewebstore.google.com/detail/${details.id}`)}>
                View in Chrome Web Store
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/** developer mode: your own extension from a folder, or a package file, like chrome's "load unpacked" */
function Developer() {
  const [busy, setBusy] = useState<null | "folder" | "file">(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const load = async (kind: "folder" | "file") => {
    setBusy(kind);
    setMsg(null);
    try {
      const r = await invoke<{ name: string | null; live: { ok?: boolean } | null }>("ext_load_local", { kind });
      setMsg({ ok: true, text: `${r.name ?? "Your extension"} is loaded.${r.live && r.live.ok === false ? " It starts in new tabs." : ""}` });
    } catch (e) {
      if (String(e) !== "cancelled") setMsg({ ok: false, text: String(e) });
    }
    setBusy(null);
  };
  const card = (kind: "folder" | "file", icon: React.ReactNode, title: string, sub: string, button: string, i: number) => (
    <button className="dev-card xp-card group flex w-full items-center gap-4 p-5 text-left" style={{ animationDelay: `${i * 60}ms` }} disabled={!!busy} onClick={() => load(kind)}>
      <span className="dev-ic grid h-12 w-12 shrink-0 place-items-center rounded-2xl">{busy === kind ? <L.LoaderCircle size={22} className="animate-spin" /> : icon}</span>
      <span className="min-w-0 flex-1">
        <span className="block text-[15px] font-medium">{title}</span>
        <span className="mt-0.5 block text-[13px] leading-relaxed text-fg/55">{sub}</span>
      </span>
      <span className="pill-outline grid place-items-center">{button}</span>
    </button>
  );
  return (
    <div className="max-w-[1100px] space-y-3">
      <div className="mb-5">
        <p className="text-[24px] font-semibold tracking-[-0.01em]">Developer</p>
        <p className="mt-1 text-[14px] text-fg/55">Load an extension you're making, or one you have as a file. Eywa copies it in, so reload it here after you change something.</p>
      </div>
      {card("folder", <L.FolderOpen size={22} />, "Load unpacked", "Pick the folder your extension's manifest.json is in.", "Pick folder", 0)}
      {card("file", <L.FileArchive size={22} />, "Install from a file", "A .crx or .zip package of an extension.", "Pick file", 1)}
      {msg && <p className={`slide-in px-1 pt-2 text-[13px] ${msg.ok ? "text-fg/70" : "text-red-300/90"}`}>{msg.text}</p>}
      <p className="flex gap-2 px-1 pt-3 text-[13px] leading-relaxed text-fg/50">
        <L.Info size={15} className="mt-0.5 shrink-0" />
        Eywa runs extensions made for Chrome (Manifest V3 and V2). Some newer Chrome extension features aren't there yet, so parts of an extension may not work.
      </p>
    </div>
  );
}
