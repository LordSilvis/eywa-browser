import { CrIcon } from "../lib/crIcons";
import { CometSky } from "@/lib/space";
// our own pages, opened in tabs as eywa://<page>
import { useEffect } from "react";
import { L } from "@/lib/crL";
import { crLook, invoke, PAGE_TITLES } from "@/lib/api";
import { CrShell } from "./CrToolbar";
import { CometMark } from "@/lib/ui";
import { NewTab } from "./NewTab";
import { HistoryPage } from "./History";
import { BookmarksPage } from "./Bookmarks";
import { DownloadsPage } from "./Downloads";
import { SettingsPage } from "./Settings";
import { ExtensionsPage } from "./Extensions";
import { ShieldsPage } from "./ShieldsPage";
import { Welcome } from "./Welcome";
import { TorPage } from "./PrivateStart";
import { PlayerPage } from "./Player";
import { WhatsNew } from "./WhatsNew";
import { PdfPage } from "./Pdf";
import { MediaPage } from "./Media";
import { PasswordsPage } from "./Passwords";
import { TaskManagerPage } from "./TaskManager";
import { GpuPage } from "./Gpu";
import { ReadingPage } from "./Reading";
import { UrlsPage, VersionPage } from "./Version";
import { FlagsPage } from "./Flags";
import { SwitchPage } from "./Switch";
import { ProfilePicker } from "./ProfilePicker";
import { AppBar } from "./AppBar";

export function Pages({ page }: { page: string }) {
  useEffect(() => {
    document.title = PAGE_TITLES[page] ?? "Eywa";
  }, [page]);
  switch (page) {
    case "history":
      return <HistoryPage />;
    case "gpu":
      return <GpuPage />;
    case "reading":
      return <ReadingPage />;
    case "version":
      return <VersionPage />;
    case "urls":
      return <UrlsPage />;
    case "flags":
      return <FlagsPage />;
    case "switch":
      return <SwitchPage />;
    case "profile-picker":
      return <ProfilePicker />;
    case "appbar":
      return <AppBar />;
    case "taskmanager":
      return <TaskManagerPage />;
    case "passwords":
      return <PasswordsPage />;
    case "bookmarks":
      return <BookmarksPage />;
    case "downloads":
      return <DownloadsPage />;
    case "settings":
      return <SettingsPage />;
    case "extensions":
      return <ExtensionsPage />;
    case "shields":
      return <ShieldsPage />;
    case "welcome":
      return <Welcome />;
    case "tor":
      return <TorPage />;
    case "player":
      return <PlayerPage />;
    case "whats-new":
      return <WhatsNew />;
    case "pdf":
      return <PdfPage />;
    case "media":
      return <MediaPage />;
    default:
      return <NewTab />;
  }
}

const LIBRARY = [
  { id: "history", name: "History", icon: "history" },
  { id: "bookmarks", name: "Bookmarks", icon: "bookmark" },
  { id: "downloads", name: "Downloads", icon: "download" },
  { id: "reading", name: "Reading list", icon: "star" },
  { id: "shields", name: "Shields", icon: "shield" },
] as const;

/** the frame for history, bookmarks, downloads and shields: comet style, a bar on top with the title and a search,
 * the other library pages on the left, the content in the middle sliding in */
export function PageShell({ title, sub, right, children, search }: { title: string; sub?: string; icon?: React.ReactNode; right?: React.ReactNode; children: React.ReactNode; search?: { value: string; set: (v: string) => void; placeholder: string } }) {
  const here = location.hash.replace(/^#\/?/, "").split(/[?/]/)[0];
  // eywa chromium: chromium's page frame (cr-toolbar on top, the list on the left, cards in the middle), comet's grey
  if (crLook())
    return (
      <CrShell
        title={title}
        search={search}
        right={right}
        nav={[
          ...LIBRARY.map((x) => ({ id: x.id, name: x.name, icon: <CrIcon name={x.icon} size={20} />, on: here === x.id, go: () => void invoke("go", { input: `eywa://${x.id}` }) })),
          { id: "settings", name: "Settings", icon: <CrIcon name="settings" size={20} />, out: true, go: () => void invoke("go", { input: "eywa://settings" }) },
        ]}
      >
        <div className="mx-auto max-w-[680px]">
          {sub && <p className="cr-sub mb-4 text-[13px] text-fg/60">{sub}</p>}
          {children}
        </div>
      </CrShell>
    );
  return (
    <div className="lib-page relative min-h-screen" style={{ background: "var(--strip)" }}>
      {/* comet's sky behind the library, a different mood on every page */}
      <CometSky className="comet-sky-faint !fixed" />
      <header className="lib-head sticky top-0 z-20 flex h-[64px] items-center border-b px-6" style={{ background: "var(--strip)", borderColor: "var(--line)" }}>
        <p className="flex w-[250px] shrink-0 items-center gap-2.5">
          <CometMark size={22} />
          <span className="text-[19px] font-semibold tracking-[-0.01em]">{title}</span>
        </p>
        {search ? (
          <label className="mx-auto flex h-10 w-full max-w-[720px] items-center gap-2.5 rounded-xl px-3.5 ring-1 ring-fg/10 focus-within:ring-2" style={{ background: "var(--field)", ["--tw-ring-color" as string]: "color-mix(in srgb, var(--accent) 60%, transparent)" }}>
            <L.Search size={16} className="text-fg/50" />
            <input value={search.value} onChange={(e) => search.set(e.target.value)} placeholder={search.placeholder} autoFocus className="h-full flex-1 bg-transparent text-[13.5px] outline-none placeholder:text-fg/40" />
            {search.value && (
              <button className="ib !h-6 !w-6" title="Clear" onClick={() => search.set("")}>
                <L.X size={13} />
              </button>
            )}
          </label>
        ) : (
          <div className="flex-1" />
        )}
        <div className="flex w-[250px] shrink-0 justify-end">{right}</div>
      </header>
      <div className="flex">
        <nav className="sticky top-[64px] h-[calc(100vh-64px)] w-[270px] shrink-0 px-3 py-4">
          {LIBRARY.map((x) => (
            <button key={x.id} onClick={() => invoke("go", { input: `eywa://${x.id}` })} className={`row mb-0.5 w-full text-left text-[14px] ${here === x.id ? "sel font-semibold" : ""}`} style={here === x.id ? { color: "var(--accent)" } : undefined}>
              <CrIcon name={x.icon} size={20} /> {x.name}
            </button>
          ))}
          <div className="mx-3 my-3 h-px" style={{ background: "var(--line)" }} />
          <button onClick={() => invoke("go", { input: "eywa://settings" })} className="row mb-0.5 w-full text-left text-[14px]">
            <CrIcon name="settings" size={20} /> Settings
          </button>
        </nav>
        <main className="min-w-0 flex-1 px-10 pb-24 pt-8">
          <div className="page-in mx-auto max-w-[860px]">
            {sub && <p className="mb-6 text-[13.5px] text-fg/55">{sub}</p>}
            {children}
          </div>
        </main>
      </div>
    </div>
  );
}
