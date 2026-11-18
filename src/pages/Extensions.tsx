import { useEffect, useState } from "react";
import { ArrowSquareOut, PuzzlePiece, Trash, CircleNotch, Plus } from "@phosphor-icons/react";
import { invoke, on, type Extension } from "@/lib/api";
import { Switch } from "@/lib/ui";
import { PageShell } from "./Pages";

export function ExtensionsPage() {
  const [list, setList] = useState<Extension[]>([]);
  const [link, setLink] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  useEffect(() => {
    invoke<Extension[]>("ext_list").then(setList).catch(() => {});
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
      setMsg(r.live && r.live.ok === false ? { ok: true, text: `${r.name ?? "It"} is installed. It loads in new tabs (restart eywa if it doesn't show up).` } : { ok: true, text: `${r.name ?? "Extension"} added.` });
    } catch (e) {
      setMsg({ ok: false, text: String(e) });
    }
    setBusy(false);
  };

  return (
    <PageShell
      title="Extensions"
      sub="Open an extension in Edge Add-ons or the Chrome Web Store and click “Add to eywa” in the address bar. Edge Add-ons work best."
      icon={<PuzzlePiece size={22} />}
      right={
        <div className="flex gap-2">
          <button className="btn" onClick={() => invoke("tab_new", { url: "https://microsoftedge.microsoft.com/addons/Microsoft-Edge-Extensions-Home" })}>
            <ArrowSquareOut size={15} /> Edge Add-ons
          </button>
          <button className="btn" onClick={() => invoke("tab_new", { url: "https://chromewebstore.google.com/category/extensions" })}>
            <ArrowSquareOut size={15} /> Chrome Web Store
          </button>
        </div>
      }
    >
      <div className="card mb-8 p-5">
        <p className="text-[14px] text-fg/90">Add an extension</p>
        <p className="mt-0.5 text-[12.5px] text-fg/40">Or paste a link from Edge Add-ons / the Chrome Web Store here.</p>
        <form
          className="mt-4 flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            add();
          }}
        >
          <input className="field flex-1" value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://microsoftedge.microsoft.com/addons/detail/…" spellCheck={false} />
          <button className="btn primary" disabled={busy || !link.trim()}>
            {busy ? <CircleNotch size={15} className="animate-spin" /> : <Plus size={15} weight="bold" />} Add
          </button>
        </form>
        {msg && <p className={`mt-3 text-[13px] ${msg.ok ? "text-fg/70" : "text-red-300/90"}`}>{msg.text}</p>}
      </div>

      {list.length > 0 && (
        <div className="card divide-y divide-fg/[0.05]">
          {list.map((e) => (
            <div key={e.id} className="flex items-center gap-4 px-5 py-4">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-fg/[0.05]">{e.icon ? <img src={e.icon} className="h-6 w-6" alt="" /> : <PuzzlePiece size={20} className="text-fg/45" />}</span>
              <div className="min-w-0 flex-1">
                <p className={`truncate text-[14px] ${e.enabled ? "text-fg/90" : "text-fg/45"}`}>
                  {e.name} <span className="ml-1 text-[12px] text-fg/30">{e.version}</span>
                </p>
                {e.description && <p className="mt-0.5 line-clamp-2 text-[12.5px] text-fg/40">{e.description}</p>}
              </div>
              {e.options && e.enabled && (
                <button className="btn !h-8" onClick={() => invoke("ext_open", { id: e.id, page: "options", x: 0, y: 0 }).catch((err) => setMsg({ ok: false, text: String(err) }))}>
                  Settings
                </button>
              )}
              <Switch on={e.enabled} label={`${e.name} on`} onChange={(v) => invoke<Extension[]>("ext_set", { id: e.id, on: v }).then(setList)} />
              <button className="ib" title="Remove" onClick={() => invoke<Extension[]>("ext_set", { id: e.id, on: null }).then(setList)}>
                <Trash size={16} />
              </button>
            </div>
          ))}
        </div>
      )}
    </PageShell>
  );
}
