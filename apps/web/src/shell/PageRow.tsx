import { ChevronRight, Ellipsis, Plus } from "lucide-react";
import { memo, useState, type DragEvent, type MouseEvent } from "react";
import { preloadPage } from "../page/preload";
import { titleOf, useChildren, usePage, workspace } from "../store/app";
import { addressOf } from "../store/address";
import type { PageId } from "../store/types";
import { currentPage, getUi, openInNewTab, openPage, setUi, useUi } from "../store/ui";
import { PageIcon } from "./PageIcon";
import { newPage, pageEntries } from "./pageMenu";
import { MoveTo } from "./PagePicker";
import { Menu, Popup, type Anchor } from "./Popup";

/** The page being dragged. Only one can be, so it needs no state. */
let dragged: PageId | null = null;
type Drop = "before" | "inside" | "after";

export const preventMiddleClickScroll = (event: MouseEvent) => {
  if (event.button === 1) event.preventDefault();
};

/** A link to a page: opens in this tab, or in a new one with Ctrl or the middle button. */
export function followLink(event: MouseEvent, id: PageId): void {
  event.preventDefault();
  if (event.ctrlKey || event.metaKey || event.button === 1) openInNewTab(id, true);
  else openPage(id);
}

function Rename({ id, anchor, onClose }: { id: PageId; anchor: Anchor; onClose: () => void }) {
  const [title, setTitle] = useState(workspace.get(id)?.title ?? "");
  const done = () => {
    workspace.update(id, { title: title.trim() });
    onClose();
  };
  return (
    <Popup anchor={anchor} label="Rename" className="rename" onClose={done}>
      <input
        data-autofocus
        className="field"
        aria-label="Page title"
        value={title}
        onFocus={(event) => event.target.select()}
        onChange={(event) => setTitle(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter") done();
        }}
      />
    </Popup>
  );
}

/** One page in the sidebar. Redraws only when its own title, icon or list of pages changes. */
export const PageRow = memo(function PageRow({
  id,
  depth = 0,
  isTree = false,
}: {
  id: PageId;
  depth?: number;
  /** In the page tree, where pages open to show what is inside and can be dragged. */
  isTree?: boolean;
}) {
  const title = usePage(id, (page) => page.title);
  const isDatabase = usePage(id, (page) => page.database !== undefined);
  const isCurrent = useUi(() => currentPage() === id);
  // A database shows its rows on its own page; there may be thousands.
  const canExpand = isTree && !isDatabase;
  const isExpanded = useUi((ui) => canExpand && ui.expanded.includes(id));
  const [open, setOpen] = useState<{ what: "menu" | "rename" | "move"; anchor: Anchor } | null>(
    null,
  );
  const [drop, setDrop] = useState<Drop | null>(null);
  if (title === undefined) return null;

  const close = () => setOpen(null);
  const toggle = () => {
    const { expanded } = getUi();
    setUi({ expanded: isExpanded ? expanded.filter((other) => other !== id) : [...expanded, id] });
  };

  const whereTo = (event: DragEvent): Drop | null => {
    if (!isTree || !dragged || workspace.isInside(id, dragged)) return null;
    const box = event.currentTarget.getBoundingClientRect();
    const at = (event.clientY - box.top) / box.height;
    return at < 0.25 ? "before" : at > 0.75 && !isExpanded ? "after" : "inside";
  };
  const onDrop = () => {
    if (dragged && drop === "inside") {
      workspace.move(dragged, id);
      if (isDatabase) workspace.update(dragged, { values: {} });
      if (canExpand && !isExpanded) toggle();
    } else if (dragged) {
      const parentId = workspace.get(id)?.parentId ?? null;
      const siblings = workspace.children(parentId).filter((other) => other !== dragged);
      const next = drop === "before" ? id : siblings[siblings.indexOf(id) + 1];
      workspace.move(dragged, parentId, next);
    }
    setDrop(null);
  };

  return (
    <>
      <div
        className="row"
        data-current={isCurrent}
        data-open={open !== null}
        data-drop={drop}
        style={{ paddingLeft: 9 + depth * 18 }}
        role="treeitem"
        aria-selected={isCurrent}
        aria-expanded={canExpand ? isExpanded : undefined}
        aria-level={depth + 1}
        draggable={isTree}
        onDragStart={(event) => {
          event.stopPropagation();
          dragged = id;
          event.dataTransfer.effectAllowed = "move";
          event.dataTransfer.setData("text/plain", title);
        }}
        onDragEnd={() => {
          dragged = null;
        }}
        onDragOver={(event) => {
          const next = whereTo(event);
          if (next) event.preventDefault();
          setDrop(next);
        }}
        onDragLeave={() => setDrop(null)}
        onDrop={onDrop}
        onContextMenu={(event) => {
          event.preventDefault();
          setOpen({ what: "menu", anchor: { x: event.clientX, y: event.clientY } });
        }}
        onPointerEnter={() => preloadPage(id)}
      >
        <a
          href={addressOf(id, title)}
          draggable={false}
          aria-current={isCurrent ? "page" : undefined}
          onPointerDown={() => preloadPage(id)}
          onMouseDown={preventMiddleClickScroll}
          onClick={(event) => followLink(event, id)}
          onAuxClick={(event) => {
            if (event.button === 1) followLink(event, id);
          }}
        >
          <span className="row-icon">
            <PageIcon id={id} />
          </span>
          <span className="row-title">{titleOf(title)}</span>
        </a>
        {canExpand && (
          <button
            type="button"
            className="row-toggle"
            data-expanded={isExpanded}
            aria-label={isExpanded ? "Close" : "Open"}
            onClick={toggle}
          >
            <ChevronRight aria-hidden="true" size={14} />
          </button>
        )}
        <span className="row-buttons">
          <button
            type="button"
            aria-label={`Actions for ${titleOf(title)}`}
            title="Delete, duplicate, and more…"
            onClick={(event) => setOpen({ what: "menu", anchor: event.currentTarget })}
          >
            <Ellipsis aria-hidden="true" size={16} />
          </button>
          {isTree && (
            <button
              type="button"
              aria-label={`Add a page inside ${titleOf(title)}`}
              title="Add a page inside"
              onClick={() => {
                if (canExpand && !isExpanded) toggle();
                const inside = newPage(id);
                if (isDatabase) workspace.update(inside, { values: {} });
              }}
            >
              <Plus aria-hidden="true" size={16} />
            </button>
          )}
        </span>
      </div>
      {isExpanded && <Inside id={id} depth={depth + 1} />}
      {open?.what === "menu" && (
        <Menu
          anchor={open.anchor}
          label={titleOf(title)}
          onClose={close}
          entries={pageEntries(id, {
            rename: () => setTimeout(() => setOpen({ what: "rename", anchor: open.anchor })),
            moveTo: () => setTimeout(() => setOpen({ what: "move", anchor: open.anchor })),
          })}
        />
      )}
      {open?.what === "rename" && <Rename id={id} anchor={open.anchor} onClose={close} />}
      {open?.what === "move" && <MoveTo id={id} anchor={open.anchor} onClose={close} />}
    </>
  );
});

function Inside({ id, depth }: { id: PageId; depth: number }) {
  const children = useChildren(id);
  if (children.length === 0) {
    return (
      <p className="row-empty" style={{ paddingLeft: 38 + depth * 18 - 8 }}>
        No pages inside
      </p>
    );
  }
  return children.map((child) => <PageRow key={child} id={child} depth={depth} isTree />);
}
