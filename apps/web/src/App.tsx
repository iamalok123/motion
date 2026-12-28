import { useEffect, useState } from "react";
import { later } from "./later";
import { Home } from "./shell/Home";
import { newPage } from "./shell/pageMenu";
import { Panels } from "./shell/Panels";
import { Sidebar } from "./shell/Sidebar";
import { TabStrip } from "./shell/TabStrip";
import { Toasts } from "./shell/toast";
import { TopBar } from "./shell/TopBar";
import { titleOf, usePage, workspace } from "./store/app";
import { HOME } from "./store/tabs";
import type { PageId } from "./store/types";
import {
  activateTab,
  closeTab,
  currentPage,
  getUi,
  openInNewTab,
  refreshAddress,
  setUi,
  useUi,
} from "./store/ui";
import { TypingReadout } from "./TypingReadout";

const PageView = later(() => import("./page/PageView").then(({ PageView }) => PageView));

const AiSettings = later(() => import("./ai/AiSettings").then(({ AiSettings }) => AiSettings));

const Account = later(() => import("./account/Account").then(({ Account }) => Account));

const debug = new URLSearchParams(window.location.search).has("debug");

/** This many pages stay ready, so that going back to one is immediate. */
const KEPT = 4;

function Pages() {
  const id = useUi(() => currentPage());
  const title = usePage(id, (page) => page.title);
  const [kept, setKept] = useState<PageId[]>([]);
  if (id !== HOME && kept[0] !== id) {
    setKept([id, ...kept.filter((other) => other !== id)].slice(0, KEPT));
  }

  useEffect(() => {
    if (id !== HOME) workspace.visit(id);
  }, [id]);
  useEffect(() => {
    void import("./page/docs").then(({ keepDocs }) => keepDocs(kept));
  }, [kept]);
  useEffect(() => {
    document.title = id === HOME ? "Motion" : titleOf(title);
    // Browsers limit how often the address may change, so not at every letter.
    const timer = setTimeout(refreshAddress, 400);
    return () => clearTimeout(timer);
  }, [id, title]);

  return (
    <>
      {id === HOME && <Home />}
      {/* In a fixed order: an element that is moved forgets how far it was scrolled. */}
      {kept.toSorted().map((page) => (
        <PageView key={page} id={page} isActive={page === id} />
      ))}
    </>
  );
}

function useShortcuts() {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const { tabs, isSidebarOpen } = getUi();
      const mod = event.ctrlKey || event.metaKey;
      const next = (by: number) => {
        const at = tabs.list.findIndex((tab) => tab.id === tabs.active) + by;
        const tab = tabs.list.at(at % tabs.list.length);
        if (tab) activateTab(tab.id);
      };
      const run = (() => {
        if (mod && !event.altKey && !event.shiftKey) {
          if (event.code === "Backslash") return () => setUi({ isSidebarOpen: !isSidebarOpen });
          // With selected text, the editor makes a link instead.
          const hasText = !document.getSelection()?.isCollapsed;
          const isEditing = document.activeElement?.closest(".bn-editor");
          if (event.key.toLowerCase() === "k" && !(hasText && isEditing)) {
            return () => setUi({ panel: "search" });
          }
        }
        if (mod && !event.altKey && !event.shiftKey && event.code === "KeyJ") {
          // Inside a text, the editor answers this itself.
          const isWriting = document.activeElement?.closest(".bn-editor[contenteditable=true]");
          const isBusy = document.querySelector("dialog[open], .popup-layer");
          if (!isWriting && !isBusy) {
            return () => setUi({ panel: getUi().panel === "ai" ? null : "ai" });
          }
        }
        if (!event.altKey || mod || event.shiftKey) return null;
        switch (event.code) {
          case "KeyN":
            return () => newPage();
          case "KeyT":
            return () => openInNewTab(HOME);
          case "KeyW":
            return () => closeTab(tabs.active);
          case "BracketRight":
            return () => next(1);
          case "BracketLeft":
            return () => next(-1);
          default:
            return null;
        }
      })();
      if (!run) return;
      event.preventDefault();
      event.stopPropagation();
      run();
    };
    document.addEventListener("keydown", onKeyDown, true);
    return () => document.removeEventListener("keydown", onKeyDown, true);
  }, []);
}

export function App() {
  useShortcuts();
  const isDrawerOpen = useUi((ui) => ui.isDrawerOpen);
  const isAiSetUpOpen = useUi((ui) => ui.isAiSetUpOpen);
  const account = useUi((ui) => ui.account);
  return (
    <div className="app">
      <Sidebar />
      {isDrawerOpen && (
        <div className="drawer-scrim" onClick={() => setUi({ isDrawerOpen: false })} />
      )}
      <div className="side">
        <TabStrip />
        <TopBar />
        <div className="stage">
          <div className="pages">
            <Pages />
          </div>
          <Panels />
        </div>
      </div>
      {isAiSetUpOpen && <AiSettings />}
      {account && <Account first={account} />}
      <Toasts />
      {debug && <TypingReadout />}
    </div>
  );
}
