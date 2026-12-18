// eywa://switch — switch between eywa and eywa chromium (the beta), like discord's stable and ptb. the same page in
// both. laid out like chromium's settings pages (toolbar, the list on the left, sections with cards of rows, chrome's
// about card on top) in comet's colours. it wears chromium's design in eywa too: the page sets data-engine itself
import { useEffect, useRef, useState } from "react";
import { invoke } from "@/lib/api";
import { CometMark, Switch } from "@/lib/ui";
import { CrIcon } from "@/lib/crIcons";
import { CrShell } from "./CrToolbar";

type S = { engine: "classic" | "chromium"; use: "classic" | "chromium"; chromium: boolean; classic: boolean; chromiumVersion?: string | null };

const GET = "https://eywa.lol/browser";

const WHAT: [string, string, string][] = [
  ["v:extension", "Real Chrome extensions", "The Chrome Web Store, with popups, side panels, right-click items, shortcuts, bookmarks and downloads for extensions"],
  ["v:settings", "Chromium's pages and menus", "Settings, extensions, downloads, history and every menu laid out like Chromium, in Comet's colours"],
  ["v:shield", "Shields in Rust", "Brave's ad blocker in Rust, about a microsecond per request, with the same lists as Eywa"],
  ["v:tab_groups", "Chromium's tabs", "Tab groups you can save, tab search, memory saver and Chromium's tab strip"],
  ["password", "Password manager", "Saves and fills logins, encrypted with your PC's own keyring"],
  ["v:sync", "Your stuff comes along", "Settings, history, bookmarks and open tabs are copied over on the first start"],
];

/** eywa://switch on its own (chromium's settings layout with the list on the left) */
export function SwitchPage() {
  return <SwitchBody />;
}

/** the switch page's sections inside settings (settings → eywa chromium) */
export function SwitchSettings() {
  return <SwitchBody embedded />;
}

function SwitchBody({ embedded = false }: { embedded?: boolean }) {
  const [s, setS] = useState<S | null>(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [sec, setSec] = useState("switch");
  const rSwitch = useRef<HTMLElement>(null);
  const rWhat = useRef<HTMLElement>(null);
  const rAbout = useRef<HTMLElement>(null);

  // chromium's design on this page, also in eywa (its pages run in their own document)
  useEffect(() => {
    if (embedded) return;
    const h = document.documentElement;
    const was = h.dataset.engine;
    h.dataset.engine = "chromium";
    return () => {
      if (was) h.dataset.engine = was;
      else delete h.dataset.engine;
    };
  }, []);

  const load = () =>
    invoke<S>("switch_state")
      .then(setS)
      .catch((e) => setErr(String(e)));
  useEffect(() => {
    load();
  }, []);

  const onChromium = s?.engine === "chromium";
  const want = s?.use === "chromium";
  const set = (to: "classic" | "chromium") =>
    invoke("switch_set", { to })
      .then(load)
      .catch((e) => setErr(String(e)));
  const go = () => {
    setBusy(true);
    setErr("");
    invoke("switch_launch")
      .catch((e) => setErr(String(e)))
      .finally(() => setBusy(false));
  };
  const open = (url: string) => invoke("tab_new", { url }).catch(() => {});
  const jump = (k: string, r: React.RefObject<HTMLElement | null>) => {
    setSec(k);
    r.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  // the button in the first card
  const action: { label: string; sub: string; run: () => void; primary: boolean } | null = !s
    ? null
    : onChromium
      ? s.classic
        ? { label: want ? "Open Eywa" : "Switch back", sub: want ? "Opens Eywa next to this one" : "Eywa opens and Eywa Chromium closes", run: go, primary: !want }
        : { label: "Get Eywa", sub: "Eywa isn't installed on this PC", run: () => open(GET), primary: false }
      : s.chromium
        ? { label: want ? "Switch now" : "Open", sub: want ? "Eywa Chromium opens and Eywa closes" : "Opens Eywa Chromium next to this one", run: go, primary: want }
        : { label: "Download", sub: "Install it, start it once, then come back here", run: () => open(GET), primary: true };

  const body = (
      <div className="sw-cr-col">
        <section ref={rSwitch} className="sw-cr-sec">
          <h2 className="sw-cr-h">{onChromium ? "Switch back" : "Eywa Chromium"}</h2>
          <div className="sw-cr-card">
            {/* chrome's about card: the logo, the name and where things stand */}
            <div className="sw-cr-about">
              <span className="sw-cr-logo">
                <CometMark size={30} />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-[15px] font-medium">
                  Eywa Chromium <span style={{ color: "var(--accent, #20b8cd)" }}>Beta</span>
                </p>
                <p className="sw-cr-sub">{onChromium ? "You're on Eywa Chromium. Eywa stays installed next to it." : "Eywa on the full Chromium engine, with its own data next to Eywa."}</p>
              </div>
            </div>
            <div className="sw-cr-row">
              <div className="min-w-0 flex-1">
                <p>Open Eywa Chromium instead of Eywa</p>
                <p className="sw-cr-sub">{want ? "Starting Eywa, a link or the taskbar icon opens Eywa Chromium" : "Eywa opens like always, Eywa Chromium only when you start it"}</p>
              </div>
              <Switch on={!!want} label="Open Eywa Chromium instead of Eywa" onChange={(v) => (!onChromium && v && s && !s.chromium ? open(GET) : set(v ? "chromium" : "classic"))} />
            </div>
            <div className="sw-cr-row">
              <div className="min-w-0 flex-1">
                <p>{onChromium ? "Eywa" : s?.chromium ? "Eywa Chromium is installed" : "Eywa Chromium isn't installed yet"}</p>
                <p className="sw-cr-sub">{action?.sub ?? " "}</p>
              </div>
              {action && (
                <button className={`cr-btn ${action.primary ? "primary" : ""}`} disabled={busy} onClick={action.run}>
                  {action.label}
                </button>
              )}
            </div>
            {s?.chromiumVersion && (
              <div className="sw-cr-row">
                <p className="flex-1">Version</p>
                <span className="sw-cr-sub !mt-0">{s.chromiumVersion}</span>
              </div>
            )}
          </div>
          {err && <p className="mt-2 px-1 text-[12.5px] text-[#f28b82]">{err}</p>}
        </section>

        <section ref={rWhat} className="sw-cr-sec">
          <h2 className="sw-cr-h">What's different</h2>
          <div className="sw-cr-card">
            {WHAT.map(([ic, t, d]) => (
              <div key={t} className="sw-cr-row">
                <span className="sw-cr-ic">
                  <CrIcon name={ic} size={20} />
                </span>
                <div className="min-w-0 flex-1">
                  <p>{t}</p>
                  <p className="sw-cr-sub">{d}</p>
                </div>
              </div>
            ))}
          </div>
        </section>

        <section ref={rAbout} className="sw-cr-sec">
          <h2 className="sw-cr-h">About the beta</h2>
          <div className="sw-cr-card">
            <div className="sw-cr-row">
              <div className="min-w-0 flex-1">
                <p>Both stay installed</p>
                <p className="sw-cr-sub">Each one keeps its own data. Switching never deletes anything</p>
              </div>
            </div>
            <button className="sw-cr-row sw-cr-link" onClick={() => open("https://eywa.lol/browser/changelog")}>
              <p className="flex-1 text-left">What's new</p>
              <CrIcon name="v:open_in_new" size={20} className="text-fg/70" />
            </button>
            <button className="sw-cr-row sw-cr-link" onClick={() => open("https://eywa.lol/discord")}>
              <div className="min-w-0 flex-1 text-left">
                <p>Report a problem</p>
                <p className="sw-cr-sub">Something broken in the beta? Tell us on Discord</p>
              </div>
              <CrIcon name="v:open_in_new" size={20} className="text-fg/70" />
            </button>
          </div>
        </section>
      </div>
  );
  if (embedded) return <div className="sw-cr sw-embedded">{body}</div>;
  return (
    <CrShell
      title="Eywa Chromium"
      className="sw-cr"
      nav={[
        { id: "switch", name: onChromium ? "Switch back" : "Switch to Eywa Chromium", icon: <CrIcon name="v:select_window" size={20} />, on: sec === "switch", go: () => jump("switch", rSwitch) },
        { id: "what", name: "What's different", icon: <CrIcon name="v:extension" size={20} />, on: sec === "what", go: () => jump("what", rWhat) },
        { id: "about", name: "About the beta", icon: <CrIcon name="v:info" size={20} />, on: sec === "about", go: () => jump("about", rAbout) },
        { id: "web", name: "Eywa on eywa.lol", icon: <CrIcon name="web" size={20} />, out: true, go: () => open(GET) },
      ]}
    >
      {body}
    </CrShell>
  );
}
