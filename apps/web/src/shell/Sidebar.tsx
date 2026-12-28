import {
  ChevronDown,
  CircleHelp,
  Inbox,
  PanelLeft,
  Plus,
  SlidersHorizontal,
  SquarePen,
  Trash2,
} from "lucide-react";
import {
  startTransition,
  useEffect,
  useRef,
  useState,
  type PointerEvent,
  type ReactNode,
} from "react";
import { useChildren, useTopic, workspace } from "../store/app";
import type { PageId } from "../store/types";
import { getUi, openPage, setUi, useUi, type Panel, type Section } from "../store/ui";
import { ChatFill, HomeFill, SparkFill } from "./icons";
import { newPage } from "./pageMenu";
import { PageRow } from "./PageRow";
import { WorkspaceMenu } from "./WorkspaceMenu";

export const SECTION_NAMES: Record<Section, string> = {
  favourites: "Favorites",
  recents: "Recents",
  pages: "Private",
};

export const mod = /Mac|iPhone|iPad/.test(navigator.platform) ? "⌘" : "Ctrl+";

/** Enough to fill a tall screen. */
const FIRST_ROWS = 40;

/** True once the page's own text had its turn, so a long list does not hold it up. */
function useHasSettled() {
  const [hasSettled, setHasSettled] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => startTransition(() => setHasSettled(true)), 600);
    return () => clearTimeout(timer);
  }, []);
  return hasSettled;
}

function SectionOf({
  name,
  ids,
  isTree,
  onAdd,
  children,
}: {
  name: Section;
  ids: readonly PageId[];
  isTree?: boolean;
  onAdd?: () => void;
  children?: ReactNode;
}) {
  const isFolded = useUi((ui) => ui.folded.includes(name));
  const isHidden = useUi((ui) => ui.hidden.includes(name));
  const hasSettled = useHasSettled();
  if (isHidden) return null;
  const toggle = () => {
    const { folded } = getUi();
    setUi({ folded: isFolded ? folded.filter((other) => other !== name) : [...folded, name] });
  };
  return (
    <section className="section">
      <div className="section-title">
        <button type="button" aria-expanded={!isFolded} onClick={toggle}>
          {SECTION_NAMES[name]}
          <ChevronDown aria-hidden="true" size={12} data-folded={isFolded} />
        </button>
        {onAdd && (
          <button type="button" className="section-add" aria-label="Add a page" onClick={onAdd}>
            <Plus aria-hidden="true" size={16} />
          </button>
        )}
      </div>
      {!isFolded && (
        <div role="tree" aria-label={SECTION_NAMES[name]}>
          {(hasSettled ? ids : ids.slice(0, FIRST_ROWS)).map((id) => (
            <PageRow key={id} id={id} isTree={isTree} />
          ))}
          {children}
        </div>
      )}
    </section>
  );
}

function Recents() {
  const ids = useTopic("recents", () => workspace.recents());
  return ids.length > 0 && <SectionOf name="recents" ids={ids} />;
}

function Favourites() {
  const ids = useTopic("favourites", () => workspace.favourites());
  return ids.length > 0 && <SectionOf name="favourites" ids={ids} />;
}

function Pages() {
  const ids = useChildren(null);
  return (
    <SectionOf name="pages" ids={ids} isTree onAdd={() => newPage()}>
      {ids.length === 0 && (
        <button type="button" className="row row-action" onClick={() => newPage()}>
          <Plus aria-hidden="true" size={18} />
          Add a page
        </button>
      )}
    </SectionOf>
  );
}

const show = (panel: Panel) => setUi({ panel, isDrawerOpen: false });

function ResizeEdge() {
  const start = useRef<{ x: number; width: number } | null>(null);
  const onMove = (event: PointerEvent) => {
    if (!start.current) return;
    const width = start.current.width + event.clientX - start.current.x;
    setUi({ sidebarWidth: Math.max(200, Math.min(480, Math.round(width))) });
  };
  return (
    <div
      className="sidebar-edge"
      role="separator"
      aria-orientation="vertical"
      aria-label="Sidebar width"
      onPointerDown={(event) => {
        event.currentTarget.setPointerCapture(event.pointerId);
        start.current = { x: event.clientX, width: getUi().sidebarWidth };
      }}
      onPointerMove={onMove}
      onPointerUp={() => {
        start.current = null;
      }}
      onDoubleClick={() => setUi({ sidebarWidth: 270 })}
    />
  );
}

export function Sidebar() {
  const isOpen = useUi((ui) => ui.isSidebarOpen);
  const isDrawerOpen = useUi((ui) => ui.isDrawerOpen);
  const width = useUi((ui) => ui.sidebarWidth);
  const name = useUi((ui) => ui.workspaceName);
  const tab = useUi((ui) => (ui.panel === "comments" || ui.panel === "ai" ? ui.panel : "home"));
  const isHome = tab === "home";
  const [menu, setMenu] = useState<Element | null>(null);

  return (
    <nav
      className="sidebar"
      aria-label="Sidebar"
      data-open={isOpen}
      data-drawer={isDrawerOpen}
      style={{ "--sidebar-width": `${width}px` } as React.CSSProperties}
      inert={!isOpen && !isDrawerOpen}
    >
      <div className="sidebar-inner">
        <div className="sidebar-top">
          <button
            type="button"
            className="icon-button"
            aria-label="Close sidebar"
            title={`Close sidebar (${mod}\\)`}
            onClick={() => setUi({ isSidebarOpen: false, isDrawerOpen: false })}
          >
            <PanelLeft aria-hidden="true" size={20} />
          </button>
          <span className="space" />
          <button
            type="button"
            className="icon-button"
            aria-label="Updates"
            title="Updates"
            onClick={() => show("updates")}
          >
            <Inbox aria-hidden="true" size={20} />
          </button>
          <button
            type="button"
            className="icon-button"
            aria-label="New page"
            title="New page (Alt+N)"
            onClick={() => newPage()}
          >
            <SquarePen aria-hidden="true" size={20} />
          </button>
        </div>
        <button type="button" className="search-box" onClick={() => show("search")}>
          Search
          <kbd>{mod}K</kbd>
        </button>
        <div className="sidebar-tabs">
          <button
            type="button"
            aria-pressed={isHome}
            aria-label="Home"
            onClick={() => (isHome ? openPage("") : setUi({ panel: null }))}
          >
            <HomeFill />
            {isHome && "Home"}
          </button>
          <button
            type="button"
            aria-pressed={tab === "ai"}
            aria-label="AI chat"
            title={`AI chat (${mod}J)`}
            onClick={() => show("ai")}
          >
            <SparkFill />
            {tab === "ai" && "AI chat"}
          </button>
          <button
            type="button"
            aria-pressed={tab === "comments"}
            aria-label="Comments"
            title="Comments"
            onClick={() => show("comments")}
          >
            <ChatFill />
            {tab === "comments" && "Comments"}
          </button>
        </div>
        <div className="sidebar-scroll">
          <Favourites />
          <Recents />
          <Pages />
        </div>
        <div className="sidebar-extra">
          <button type="button" className="row row-action" onClick={() => show("trash")}>
            <Trash2 aria-hidden="true" size={18} />
            Trash
          </button>
          <button type="button" className="row row-action" onClick={() => show("sections")}>
            <SlidersHorizontal aria-hidden="true" size={18} />
            Customize sidebar
          </button>
        </div>
        <div className="sidebar-bottom">
          <button
            type="button"
            className="workspace-button"
            onClick={(event) => setMenu(event.currentTarget)}
          >
            <span className="avatar">{name.charAt(0).toUpperCase()}</span>
            <span className="workspace-name">{name}</span>
            <ChevronDown aria-hidden="true" size={14} />
          </button>
          <button
            type="button"
            className="icon-button"
            aria-label="Keyboard shortcuts"
            title="Keyboard shortcuts"
            onClick={() => show("shortcuts")}
          >
            <CircleHelp aria-hidden="true" size={20} />
          </button>
        </div>
      </div>
      <ResizeEdge />
      {menu && <WorkspaceMenu anchor={menu} onClose={() => setMenu(null)} />}
    </nav>
  );
}
