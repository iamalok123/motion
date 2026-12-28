import { useState } from "react";
import { titleOf, usePage, workspace } from "../store/app";
import type { PageId } from "../store/types";
import { PageIcon } from "./PageIcon";
import { moveFocus, Popup, type Anchor } from "./Popup";
import { say } from "./toast";

function Row({ id, onPick }: { id: PageId; onPick: () => void }) {
  const title = usePage(id, (page) => page.title);
  return (
    <button type="button" className="menu-row" data-row onClick={onPick}>
      <PageIcon id={id} />
      <span className="menu-label">{titleOf(title)}</span>
    </button>
  );
}

/** Asks for a new place for a page. */
export function MoveTo({
  id,
  anchor,
  onClose,
}: {
  id: PageId;
  anchor: Anchor;
  onClose: () => void;
}) {
  const [query, setQuery] = useState("");
  const found = workspace
    .search(query, 60)
    .filter((other) => !workspace.isInside(other, id) && !workspace.get(other)?.values)
    .slice(0, 30);
  const move = (parentId: PageId | null) => {
    workspace.move(id, parentId);
    onClose();
    const title = parentId === null ? "Private" : titleOf(workspace.get(parentId)?.title);
    say(`Moved to ${title}`);
  };
  return (
    <Popup anchor={anchor} label="Move to" className="picker" onClose={onClose}>
      <div onKeyDown={moveFocus}>
        <input
          data-autofocus
          data-row
          className="field"
          placeholder="Move page to…"
          aria-label="Move page to"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && found[0]) move(found[0]);
          }}
        />
        <div className="menu picker-list">
          {!query && (
            <button type="button" className="menu-row" data-row onClick={() => move(null)}>
              <span className="menu-label">Private pages (top level)</span>
            </button>
          )}
          {found.map((other) => (
            <Row key={other} id={other} onPick={() => move(other)} />
          ))}
          {found.length === 0 && <p className="menu-empty">No results</p>}
        </div>
      </div>
    </Popup>
  );
}
