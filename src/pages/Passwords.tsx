// settings → autofill and passwords: eywa's own password manager. every login, searchable, show / copy / edit / delete,
// sites you said "never" for, and adding one by hand. the passwords themselves only come out when you ask
import { tr } from "@/lib/i18n";
import { useEffect, useState } from "react";
import { L } from "@/lib/crL";
import { invoke, on } from "@/lib/api";
import { Favicon, Switch } from "@/lib/ui";
import { useSettings } from "@/lib/hooks";
import { CrShell } from "./CrToolbar";
import { CrIcon } from "../lib/crIcons";
import { Modal } from "./Account";

type Login = { id: number; site: string; url: string; user: string; created: number; used: number };
type Vault = { logins: Login[]; never: string[]; ready?: boolean };

export function PasswordManager() {
  const [v, setV] = useState<Vault | null>(null);
  const [q, setQ] = useState("");
  const [shown, setShown] = useState<Record<number, string>>({});
  const [copied, setCopied] = useState<string | null>(null);
  const [edit, setEdit] = useState<Login | "new" | null>(null);
  const load = () => invoke<Vault>("pw_list").then(setV).catch(() => setV({ logins: [], never: [] }));
  useEffect(() => {
    load();
    return on("focus-refresh", load);
  }, []);
  const toggle = async (id: number) => {
    if (shown[id] !== undefined) return setShown(({ [id]: _, ...rest }) => rest);
    const p = await invoke<string>("pw_reveal", { id }).catch(() => null);
    if (p !== null) setShown((s) => ({ ...s, [id]: p }));
  };
  const copy = async (id: number, what: "user" | "pass", l: Login) => {
    const text = what === "user" ? l.user : (shown[id] ?? (await invoke<string>("pw_reveal", { id }).catch(() => "")));
    if (!text) return;
    await navigator.clipboard.writeText(text).catch(() => {});
    setCopied(`${id}-${what}`);
    setTimeout(() => setCopied(null), 1200);
  };
  const list = (v?.logins ?? []).filter((l) => !q || `${l.site} ${l.user}`.toLowerCase().includes(q.toLowerCase()));
  return (
    <div className="mt-8">
      <div className="mb-3 flex items-center gap-3">
        <h2 className="flex-1 text-[15px] font-semibold">Passwords</h2>
        <button className="pill-outline inline-flex items-center gap-1.5" onClick={() => setEdit("new")}>
          <L.Plus size={14} /> Add password
        </button>
      </div>
      <div className="pw-hero mb-3 flex items-center gap-3 rounded-2xl px-4 py-3">
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full" style={{ background: "color-mix(in srgb, var(--accent) 16%, transparent)", color: "var(--accent)" }}>
          <L.ShieldCheck size={17} />
        </span>
        <p className="min-w-0 flex-1 text-[12.5px] leading-relaxed text-fg/60">
          {v?.ready === false
            ? "Eywa can't keep passwords on this PC: there's no system keyring to lock them with. Install one (GNOME Keyring or KWallet) and restart."
            : "Encrypted on this PC and locked to your account on it. They never leave this PC, not even with sync."}
        </p>
        <span className="text-[12px] tabular-nums text-fg/45">{v ? `${v.logins.length} saved` : ""}</span>
      </div>
      {(v?.logins.length ?? 0) > 4 && (
        <label className="cfield-soft mb-3 flex h-10 items-center gap-2.5 rounded-xl px-3.5">
          <L.Search size={15} className="text-fg/45" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search passwords" className="h-full flex-1 bg-transparent text-[13px] outline-none" />
        </label>
      )}
      <div className="card divide-y divide-fg/10">
        {v && v.logins.length === 0 && (
          <div className="flex flex-col items-center px-6 py-8 text-center">
            <span className="grid h-12 w-12 place-items-center rounded-2xl bg-fg/[0.06] text-fg/50">
              <L.KeyRound size={22} />
            </span>
            <p className="mt-3 text-[13.5px]">No passwords saved yet</p>
            <p className="mt-1 max-w-[380px] text-[12px] text-fg/50">Sign in somewhere and Eywa asks if it should remember it. Next time it fills it in for you.</p>
          </div>
        )}
        {list.map((l, i) => (
          <div key={l.id} className="pw-row stagger flex items-center gap-3 px-4 py-2.5" style={{ animationDelay: `${Math.min(i, 12) * 20}ms` }}>
            <span className="grid h-9 w-7 shrink-0 place-items-center">
              <Favicon url={l.url || `https://${l.site}/`} size={18} />
            </span>
            <div className="min-w-0 w-[34%]">
              <p className="truncate text-[13.5px]" data-no-tr>
                {l.site}
              </p>
              <button className="block max-w-full truncate text-left text-[12px] text-fg/50 hover:text-fg/80" title={tr("Copy username")} onClick={() => copy(l.id, "user", l)} data-no-tr>
                {copied === `${l.id}-user` ? "✓ copied" : l.user || "(no username)"}
              </button>
            </div>
            <span className="min-w-0 flex-1 truncate font-mono text-[12.5px] text-fg/70" data-no-tr>
              {shown[l.id] !== undefined ? shown[l.id] : "••••••••••"}
            </span>
            <button className="ib !h-8 !w-8" title={shown[l.id] !== undefined ? "Hide" : "Show"} onClick={() => toggle(l.id)}>
              {shown[l.id] !== undefined ? <L.EyeOff size={15} /> : <L.Eye size={15} />}
            </button>
            <button className="ib !h-8 !w-8" title="Copy password" onClick={() => copy(l.id, "pass", l)}>
              {copied === `${l.id}-pass` ? <L.Check size={15} style={{ color: "var(--accent)" }} /> : <L.Copy size={15} />}
            </button>
            <button className="ib !h-8 !w-8" title="Edit" onClick={() => setEdit(l)}>
              <L.Pencil size={15} />
            </button>
            <button className="ib !h-8 !w-8" title="Delete" onClick={() => invoke("pw_delete", { id: l.id }).then(load)}>
              <L.Trash2 size={15} />
            </button>
          </div>
        ))}
      </div>
      {(v?.never.length ?? 0) > 0 && (
        <>
          <h2 className="mb-3 mt-7 text-[15px] font-semibold">Never saved</h2>
          <div className="card divide-y divide-fg/10">
            {v!.never.map((site) => (
              <div key={site} className="flex items-center gap-3 px-4 py-2.5">
                <Favicon url={`https://${site}/`} size={16} />
                <span className="flex-1 text-[13px]" data-no-tr>
                  {site}
                </span>
                <button className="ib !h-8 !w-8" title="Remove (Eywa asks again)" onClick={() => invoke("pw_unnever", { site }).then(load)}>
                  <L.X size={15} />
                </button>
              </div>
            ))}
          </div>
        </>
      )}
      {edit && <EditLogin login={edit === "new" ? null : edit} onClose={() => setEdit(null)} onDone={() => (setEdit(null), load())} />}
    </div>
  );
}

function EditLogin({ login, onClose, onDone }: { login: Login | null; onClose: () => void; onDone: () => void }) {
  const [url, setUrl] = useState(login?.url ?? "");
  const [user, setUser] = useState(login?.user ?? "");
  const [pass, setPass] = useState("");
  const [see, setSee] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    if (login) invoke<string>("pw_reveal", { id: login.id }).then(setPass).catch(() => {});
  }, []);
  const save = async () => {
    setErr(null);
    try {
      if (login) await invoke("pw_edit", { id: login.id, user, password: pass });
      else await invoke("pw_add", { url, user, password: pass });
      onDone();
    } catch (e) {
      setErr(String(e));
    }
  };
  return (
    <Modal title={login ? "Edit password" : "Add password"} onClose={onClose} w={420}>
      <div className="flex flex-col gap-2.5 px-7 pb-6 pt-4">
        {login ? (
          <p className="mb-1 flex items-center justify-center gap-2 text-[13px] text-fg/60">
            <Favicon url={login.url || `https://${login.site}/`} size={16} /> {login.site}
          </p>
        ) : (
          <input className="field h-11 rounded-xl px-3.5 text-[13.5px]" placeholder="Site (e.g. discord.com)" value={url} onChange={(e) => setUrl(e.target.value)} autoFocus spellCheck={false} />
        )}
        <input className="field h-11 rounded-xl px-3.5 text-[13.5px]" placeholder="Username" value={user} onChange={(e) => setUser(e.target.value)} spellCheck={false} />
        <div className="relative">
          <input className="field h-11 w-full rounded-xl px-3.5 pr-11 text-[13.5px]" placeholder="Password" type={see ? "text" : "password"} value={pass} onChange={(e) => setPass(e.target.value)} />
          <button className="ib absolute right-1.5 top-1.5 !h-8 !w-8" title={see ? "Hide" : "Show"} onClick={() => setSee(!see)}>
            {see ? <L.EyeOff size={15} /> : <L.Eye size={15} />}
          </button>
        </div>
        {err && <p className="text-[12.5px] text-red-300">{err}</p>}
        <div className="mt-3 flex justify-end gap-2">
          <button className="btn" onClick={onClose}>
            Cancel
          </button>
          <button className="btn primary" disabled={!pass || (!login && !url.trim())} onClick={save}>
            Save
          </button>
        </div>
      </div>
    </Modal>
  );
}

/** eywa://passwords, like chromium's password manager: its toolbar, "passwords" and "settings" on the left */
export function PasswordsPage() {
  const [view, setView] = useState<"list" | "checkup" | "settings">(() => (location.hash.includes("settings") ? "settings" : location.hash.includes("checkup") ? "checkup" : "list"));
  const [s, set] = useSettings();
  return (
    <CrShell
      title="Password manager"
      className="cr-pm"
      nav={[
        { id: "list", name: "Passwords", icon: <CrIcon name="password" size={20} />, on: view === "list", go: () => setView("list") },
        { id: "checkup", name: "Checkup", icon: <CrIcon name="v:shield" size={20} />, on: view === "checkup", go: () => setView("checkup") },
        { id: "settings", name: "Settings", icon: <CrIcon name="settings" size={20} />, on: view === "settings", go: () => setView("settings") },
      ]}
    >
      <div className="mx-auto max-w-[680px]">
        {view === "list" ? (
          <PasswordManager />
        ) : view === "checkup" ? (
          <Checkup />
        ) : (
          <div className="mt-6">
            <h2 className="mb-3 text-[15px] font-medium">Settings</h2>
            <div className="card divide-y divide-fg/10">
              <label className="flex items-center gap-4 px-5 py-3.5">
                <span className="min-w-0 flex-1">
                  <span className="block text-[13px] font-medium">Offer to save passwords</span>
                  <span className="block text-[12px] text-fg/55">Eywa asks when you sign in and fills the password in next time.</span>
                </span>
                <Switch on={s?.save_passwords ?? true} onChange={(v) => set({ save_passwords: v })} />
              </label>
              <label className="flex items-center gap-4 px-5 py-3.5">
                <span className="min-w-0 flex-1">
                  <span className="block text-[13px] font-medium">Sign in automatically</span>
                  <span className="block text-[12px] text-fg/55">Fill in forms and logins you saved.</span>
                </span>
                <Switch on={s?.autofill ?? true} onChange={(v) => set({ autofill: v })} />
              </label>
            </div>
          </div>
        )}
      </div>
    </CrShell>
  );
}

/** chromium's password checkup: leaked passwords first, then the reused count. only the first 5 characters of
 * each password's sha-1 are sent (have i been pwned's range api), never the password */
function Checkup() {
  type R = { checked: number; leaked: { id: number; site: string; user: string; count: number }[]; reused: number; at: number };
  const [r, setR] = useState<R | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const run = () => {
    setBusy(true);
    setErr(null);
    invoke<R>("pw_breach")
      .then(setR)
      .catch((e) => setErr(String(e?.message ?? e)))
      .finally(() => setBusy(false));
  };
  useEffect(run, []);
  const ok = r && !r.leaked.length;
  return (
    <div className="mt-6">
      <div className="card">
        <div className="flex items-center gap-4 px-5 py-5">
          <CrIcon name={busy ? "v:shield" : ok ? "v:check_circle" : "v:warning"} size={34} className={busy ? "text-fg/50" : ok ? "text-[var(--accent)]" : "text-[#f28b82]"} />
          <span className="min-w-0 flex-1">
            <span className="block text-[15px] font-medium">{busy ? "Checking passwords…" : err ? "Couldn't check your passwords" : ok ? "No leaked passwords" : `${r?.leaked.length} leaked password${r?.leaked.length === 1 ? "" : "s"}`}</span>
            <span className="block text-[12.5px] text-fg/55">{err ?? (r ? `Checked ${r.checked} password${r.checked === 1 ? "" : "s"} just now` : "Against known data leaks")}</span>
          </span>
          <button className="cr-btn" disabled={busy} onClick={run}>
            Check again
          </button>
        </div>
        {r && (
          <div className="divide-y divide-fg/10 border-t border-fg/10">
            {r.leaked.map((l) => (
              <div key={l.id} className="flex items-center gap-4 px-5 py-3.5">
                <Favicon url={`https://${l.site}/`} size={20} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13px]">{l.site}</span>
                  <span className="block truncate text-[12px] text-fg/55">{`${l.user || "No username"} · seen in ${l.count.toLocaleString()} leaks`}</span>
                </span>
                <button className="cr-btn" onClick={() => invoke("tab_new", { url: `https://${l.site}` })}>
                  Change password
                </button>
              </div>
            ))}
            <div className="flex items-center gap-4 px-5 py-3.5">
              <CrIcon name={r.reused ? "v:warning" : "v:check_circle"} size={20} className={r.reused ? "text-amber-300" : "text-[var(--accent)]"} />
              <span className="flex-1 text-[13px]">{r.reused ? `${r.reused} passwords are reused on more than one site` : "No reused passwords"}</span>
            </div>
          </div>
        )}
      </div>
      <p className="mt-3 px-1 text-[12px] text-fg/45">Only the first 5 characters of a scrambled copy of each password are sent to Have I Been Pwned. Your passwords never leave this PC.</p>
    </div>
  );
}
