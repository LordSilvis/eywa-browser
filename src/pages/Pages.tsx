// our own pages, opened in tabs as eywa://<page>
import { useEffect } from "react";
import { PAGE_TITLES } from "@/lib/api";
import { NewTab } from "./NewTab";
import { HistoryPage } from "./History";
import { BookmarksPage } from "./Bookmarks";
import { DownloadsPage } from "./Downloads";
import { SettingsPage } from "./Settings";
import { ExtensionsPage } from "./Extensions";
import { ShieldsPage } from "./ShieldsPage";
import { Welcome } from "./Welcome";

export function Pages({ page }: { page: string }) {
  useEffect(() => {
    document.title = PAGE_TITLES[page] ?? "eywa";
  }, [page]);
  switch (page) {
    case "history":
      return <HistoryPage />;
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
    default:
      return <NewTab />;
  }
}

/** the frame every page except the new tab uses */
export function PageShell({ title, sub, icon, right, children }: { title: string; sub?: string; icon: React.ReactNode; right?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="min-h-full" style={{ background: "var(--page)" }}>
      <div className="mx-auto max-w-[820px] px-8 pb-24 pt-10">
        <header className="mb-7 flex items-center gap-3">
          <span className="text-fg/70">{icon}</span>
          <div className="min-w-0 flex-1">
            <h1 className="serif text-[34px] leading-none">{title}</h1>
            {sub && <p className="text-[13px] text-fg/50">{sub}</p>}
          </div>
          {right}
        </header>
        {children}
      </div>
    </div>
  );
}
