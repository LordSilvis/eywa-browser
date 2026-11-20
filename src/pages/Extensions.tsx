// eywa://extensions — laid out like comet's / chrome's: a bar on top with search, a short menu on the left,
// the extensions as cards
import { IPuzzle } from "@/lib/icons";
import { useEffect, useState } from "react";
import * as L from "lucide-react";
import { invoke, on, type Extension } from "@/lib/api";
import { CometMark, Switch } from "@/lib/ui";

export function ExtensionsPage() {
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

  return (
    <div className="min-h-screen" style={{ background: "var(--strip)" }}>
      <header className="sticky top-0 z-20 flex h-[64px] items-center border-b px-6" style={{ background: "var(--strip)", borderColor: "var(--line)" }}>
        <p className="flex w-[250px] shrink-0 items-center gap-2.5">
          <CometMark size={22} />
          <span className="text-[19px] font-semibold tracking-[-0.01em]">Extensions</span>
        </p>
        <label className="mx-auto flex h-10 w-full max-w-[720px] items-center gap-2.5 rounded-xl px-3.5 ring-1 ring-fg/10 focus-within:ring-2" style={{ background: "var(--field)" }}>
          <L.Search size={16} className="text-fg/50" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search extensions" className="h-full flex-1 bg-transparent text-[13.5px] outline-none placeholder:text-fg/40" />
        </label>
        <div className="w-[250px] shrink-0" />
      </header>
      <div className="flex">
        <nav className="sticky top-[64px] h-[calc(100vh-64px)] w-[270px] shrink-0 px-3 py-4">
          {(
            [
              ["mine", "My extensions", IPuzzle],
              ["add", "Add from a link", L.Link],
              ["dev", "Developer", L.CodeXml],
            ] as const
          ).map(([id, name, Icon]) => (
            <button key={id} onClick={() => setView(id)} className={`row mb-0.5 w-full text-left text-[14px] ${view === id ? "sel font-semibold" : ""}`} style={view === id ? { color: "var(--accent)" } : undefined}>
              <Icon size={18} strokeWidth={1.75} /> {name}
            </button>
          ))}
          <div className="mx-3 my-3 h-px" style={{ background: "var(--line)" }} />
          <div className="flex gap-3 px-3 text-[13px] leading-relaxed text-fg/55">
            <L.Store size={18} strokeWidth={1.75} className="mt-0.5 shrink-0" />
            <p>
              Find more in{" "}
              <button className="underline underline-offset-2" style={{ color: "var(--accent)" }} onClick={store("https://chromewebstore.google.com/category/extensions")}>
                Chrome Web Store
              </button>{" "}
              or{" "}
              <button className="underline underline-offset-2" style={{ color: "var(--accent)" }} onClick={store("https://microsoftedge.microsoft.com/addons/Microsoft-Edge-Extensions-Home")}>
                Edge Add-ons
              </button>
              , then hit “Add to Eywa” in the address bar.
            </p>
          </div>
        </nav>

        <main className="min-w-0 flex-1 px-10 pb-24 pt-8">
          <div className="mx-auto max-w-[900px]">
            {view === "dev" ? (
              <Developer />
            ) : view === "add" ? (
              <div className="card p-5">
                <p className="text-[14px]">Add an extension from a link</p>
                <p className="mt-0.5 text-[12.5px] text-fg/45">Paste its page from the Chrome Web Store or Edge Add-ons.</p>
                <form
                  className="mt-4 flex gap-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    add();
                  }}
                >
                  <input className="field flex-1" value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://chromewebstore.google.com/detail/…" spellCheck={false} />
                  <button className="btn primary" disabled={busy || !link.trim()}>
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
              <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
                {shown.map((e) => (
                  <div key={e.id} className="card flex flex-col p-4">
                    <div className="flex gap-3.5">
                      <span className="grid h-10 w-10 shrink-0 place-items-center">{e.icon ? <img src={e.icon} className="h-9 w-9 object-contain" alt="" /> : <IPuzzle size={24} className="text-fg/45" />}</span>
                      <div className="min-w-0 flex-1">
                        <p className={`truncate text-[14px] font-medium ${e.enabled ? "" : "text-fg/50"}`}>
                          {e.name} <span className="ml-1 text-[12px] font-normal text-fg/35">{e.version}</span>
                        </p>
                        <p className="mt-1 line-clamp-2 min-h-[36px] text-[12.5px] leading-[18px] text-fg/50">{e.description || " "}</p>
                      </div>
                    </div>
                    <div className="mt-4 flex items-center gap-2">
                      {e.options && e.enabled && (
                        <button className="btn !h-8" onClick={() => invoke("ext_open", { id: e.id, page: "options", x: 0, y: 0 }).catch((err) => setMsg({ ok: false, text: String(err) }))}>
                          Options
                        </button>
                      )}
                      <button className="btn !h-8" onClick={() => invoke<Extension[]>("ext_set", { id: e.id, on: null }).then(setList)}>
                        Remove
                      </button>
                      <div className="flex-1" />
                      <Switch on={e.enabled} label={`${e.name} on`} onChange={(v) => invoke<Extension[]>("ext_set", { id: e.id, on: v }).then(setList)} />
                    </div>
                  </div>
                ))}
              </div>
            )}
            {view === "mine" && msg && !msg.ok && <p className="mt-4 text-[13px] text-red-300/90">{msg.text}</p>}
          </div>
        </main>
      </div>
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
  const card = (kind: "folder" | "file", icon: React.ReactNode, title: string, sub: string, button: string) => (
    <button className="dev-card card group flex w-full items-center gap-4 p-5 text-left" disabled={!!busy} onClick={() => load(kind)}>
      <span className="dev-ic grid h-12 w-12 shrink-0 place-items-center rounded-2xl">{busy === kind ? <L.LoaderCircle size={22} className="animate-spin" /> : icon}</span>
      <span className="min-w-0 flex-1">
        <span className="block text-[14.5px] font-medium">{title}</span>
        <span className="mt-0.5 block text-[12.5px] leading-relaxed text-fg/50">{sub}</span>
      </span>
      <span className="pill-outline grid place-items-center">{button}</span>
    </button>
  );
  return (
    <div className="space-y-3">
      <div className="mb-5">
        <p className="text-[22px] font-semibold tracking-[-0.01em]">Developer</p>
        <p className="mt-1 text-[13px] text-fg/55">Load an extension you're making, or one you have as a file. Eywa copies it in, so reload it here after you change something.</p>
      </div>
      {card("folder", <L.FolderOpen size={22} />, "Load unpacked", "Pick the folder your extension's manifest.json is in.", "Pick folder")}
      {card("file", <L.FileArchive size={22} />, "Install from a file", "A .crx or .zip package of an extension.", "Pick file")}
      {msg && <p className={`slide-in px-1 pt-2 text-[13px] ${msg.ok ? "text-fg/70" : "text-red-300/90"}`}>{msg.text}</p>}
      <p className="flex gap-2 px-1 pt-3 text-[12px] leading-relaxed text-fg/45">
        <L.Info size={14} className="mt-0.5 shrink-0" />
        Eywa runs extensions made for Chrome (Manifest V3 and V2). Some newer Chrome extension features aren't there yet, so parts of an extension may not work.
      </p>
    </div>
  );
}
