// chromium's profile picker (chrome://profile-picker) in comet's grey: "who's using eywa?", a card per profile
// with its colour and first letter, "add", and "show on startup" at the bottom. shown before the window when
// there's more than one profile; also eywa://profile-picker from the profile menu
import { useEffect, useState } from "react";
import { inElectron, invoke, on } from "@/lib/api";
import { CrIcon } from "@/lib/crIcons";
import { CometMark } from "@/lib/ui";

type Profile = { id: string; name: string; color: string };

export function ProfilePicker() {
  const [p, setP] = useState<{ current: string; list: Profile[]; colors: string[] } | null>(null);
  const [show, setShow] = useState(true);
  const [inPicker, setInPicker] = useState(false);
  const [current, setCurrent] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [menu, setMenu] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const load = () => invoke<{ current: string; list: Profile[]; colors: string[] }>("profiles_list").then(setP).catch(() => {});
  useEffect(() => {
    document.documentElement.dataset.engine = "chromium";
    document.title = "Eywa Chromium";
    if (!inElectron) return;
    load();
    invoke<{ show: boolean; inPicker: boolean; current: string | null }>("picker_get").then((r) => (setShow(r.show), setInPicker(r.inPicker), setCurrent(r.current))).catch(() => {});
    return on("profiles", load);
  }, []);
  const pick = (id: string) => invoke("picker_pick", { id }).catch(() => {});
  const add = () =>
    invoke("profile_new", { name: name.trim() })
      .then(() => (inPicker ? invoke("picker_close") : load()))
      .catch(() => {})
      .finally(() => (setAdding(false), setName("")));
  return (
    <div className="cr-pp" onClick={() => setMenu(null)}>
      {inPicker && (
        <div className="cr-pp-drag">
          <button className="cr-pp-win" title="Minimize" onClick={() => invoke("picker_min")}>
            <svg width="10" height="10" viewBox="0 0 10 10"><path d="M0 5h10" stroke="currentColor" /></svg>
          </button>
          <button className="cr-pp-win close" title="Close" onClick={() => invoke("picker_close")}>
            <svg width="10" height="10" viewBox="0 0 10 10"><path d="M0 0l10 10M10 0L0 10" stroke="currentColor" /></svg>
          </button>
        </div>
      )}
      <div className="cr-pp-main">
        <CometMark size={52} />
        <h1>Who's using Eywa?</h1>
        <div className="cr-pp-grid">
          {(p?.list ?? []).map((x) => (
            <div key={x.id} className="cr-pp-card" role="button" tabIndex={0} onClick={() => editing !== x.id && pick(x.id)} onKeyDown={(e) => e.key === "Enter" && pick(x.id)}>
              <span className="cr-pp-banner" style={{ ["--pc" as string]: x.color }} />
              <span className="cr-pp-av" style={{ background: x.color }}>
                {x.name.trim()[0]?.toUpperCase() ?? "P"}
              </span>
              {editing === x.id ? (
                <form className="w-full" onClick={(e) => e.stopPropagation()} onSubmit={(e) => (e.preventDefault(), invoke("profile_edit", { id: x.id, name }).then(load).finally(() => setEditing(null)))}>
                  <input autoFocus value={name} onChange={(e) => setName(e.target.value)} onBlur={() => setEditing(null)} maxLength={40} className="cr-pp-input" />
                </form>
              ) : (
                <span className="cr-pp-name">{x.name}</span>
              )}
              {current === x.id && <span className="cr-pp-here">This window</span>}
              <button
                className="cr-pp-more"
                title="More actions"
                onClick={(e) => {
                  e.stopPropagation();
                  setMenu(menu === x.id ? null : x.id);
                }}
              >
                <CrIcon name="v:more_vert" size={18} />
              </button>
              {menu === x.id && (
                <span className="cr-menu cr-pp-menu" onClick={(e) => e.stopPropagation()}>
                  <button onClick={() => (setMenu(null), setName(x.name), setEditing(x.id))}>Edit name</button>
                  {x.id !== "default" && x.id !== current && (
                    <button onClick={() => (setMenu(null), invoke("profile_delete", { id: x.id }).then(load).catch(() => {}))}>Delete</button>
                  )}
                </span>
              )}
            </div>
          ))}
          {adding ? (
            <form className="cr-pp-card" onSubmit={(e) => (e.preventDefault(), add())}>
              <span className="cr-pp-banner" />
              <span className="cr-pp-av cr-pp-add">
                <CrIcon name="v:person_add" size={30} />
              </span>
              <input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="Name" maxLength={40} className="cr-pp-input" onKeyDown={(e) => e.key === "Escape" && setAdding(false)} />
            </form>
          ) : (
            <button className="cr-pp-card cr-pp-addcard" onClick={() => (setName(""), setAdding(true))}>
              <span className="cr-pp-banner" />
              <span className="cr-pp-av cr-pp-add">
                <CrIcon name="v:add" size={30} />
              </span>
              <span className="cr-pp-name">Add</span>
            </button>
          )}
        </div>
      </div>
      <div className="cr-pp-foot">
        <button className="cr-pp-guest" onClick={() => invoke("picker_guest")}>
          <CrIcon name="v:incognito" size={18} /> Guest mode
        </button>
        <span className="flex-1" />
        <label className="flex items-center gap-2.5">
          <input type="checkbox" checked={show} onChange={(e) => (setShow(e.target.checked), invoke("picker_set", { show: e.target.checked }))} />
          <span>Show on startup</span>
        </label>
      </div>
    </div>
  );
}
