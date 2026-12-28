import { ChevronLeft, ChevronRight, PanelLeft, Plus, X } from "lucide-react";
import { memo, useState } from "react";
import { titleOf, usePage } from "../store/app";
import { canGo, HOME, pageOf } from "../store/tabs";
import type { PageId } from "../store/types";
import { activateTab, closeTab, goInTab, moveTab, openInNewTab, setUi, useUi } from "../store/ui";
import { mod } from "./Sidebar";

let dragged: string | null = null;

const TabButton = memo(function TabButton({
  id,
  page,
  isActive,
}: {
  id: string;
  page: PageId;
  isActive: boolean;
}) {
  const title = usePage(page, (record) => record.title);
  const [isTarget, setIsTarget] = useState(false);
  const name = page === HOME ? "Home" : titleOf(title);
  return (
    <div
      className="tab"
      data-active={isActive}
      data-target={isTarget}
      title={name}
      draggable
      onDragStart={() => {
        dragged = id;
      }}
      onDragOver={(event) => {
        if (!dragged || dragged === id) return;
        event.preventDefault();
        setIsTarget(true);
      }}
      onDragLeave={() => setIsTarget(false)}
      onDrop={() => {
        if (dragged) moveTab(dragged, id);
        setIsTarget(false);
      }}
      onDragEnd={() => {
        dragged = null;
      }}
      onAuxClick={(event) => {
        if (event.button === 1) closeTab(id);
      }}
    >
      <button
        type="button"
        role="tab"
        aria-selected={isActive}
        className="tab-name"
        // On press, not on release, so changing tabs feels immediate.
        onPointerDown={(event) => {
          if (event.button === 0) activateTab(id);
        }}
        onClick={() => activateTab(id)}
      >
        {name}
      </button>
      <button
        type="button"
        className="tab-close"
        aria-label={`Close ${name}`}
        onClick={() => closeTab(id)}
      >
        <X aria-hidden="true" size={14} />
      </button>
    </div>
  );
});

export function TabStrip() {
  const tabs = useUi((ui) => ui.tabs);
  const isSidebarOpen = useUi((ui) => ui.isSidebarOpen);
  return (
    <div className="tab-strip">
      {!isSidebarOpen && (
        <button
          type="button"
          className="icon-button"
          aria-label="Open sidebar"
          title={`Open sidebar (${mod}\\)`}
          onClick={() => setUi({ isSidebarOpen: true })}
        >
          <PanelLeft aria-hidden="true" size={20} />
        </button>
      )}
      <button
        type="button"
        className="icon-button"
        aria-label="Back"
        disabled={!canGo(tabs, -1)}
        onClick={() => goInTab(-1)}
      >
        <ChevronLeft aria-hidden="true" size={20} />
      </button>
      <button
        type="button"
        className="icon-button"
        aria-label="Forward"
        disabled={!canGo(tabs, 1)}
        onClick={() => goInTab(1)}
      >
        <ChevronRight aria-hidden="true" size={20} />
      </button>
      <div className="tabs" role="tablist" aria-label="Open pages">
        {tabs.list.map((tab) => (
          <TabButton
            key={tab.id}
            id={tab.id}
            page={pageOf(tab)}
            isActive={tab.id === tabs.active}
          />
        ))}
      </div>
      <button
        type="button"
        className="icon-button"
        aria-label="New tab"
        title="New tab (Alt+T)"
        onClick={() => openInNewTab(HOME)}
      >
        <Plus aria-hidden="true" size={18} />
      </button>
    </div>
  );
}
