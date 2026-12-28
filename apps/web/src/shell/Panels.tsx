import { RotateCcw, Trash2 } from "lucide-react";
import { useState } from "react";
import { later } from "../later";
import { titleOf, usePage, useTopic, workspace } from "../store/app";
import { HOME } from "../store/tabs";
import type { PageId } from "../store/types";
import {
  currentPage,
  dropMissing,
  getUi,
  openPage,
  setUi,
  useUi,
  type Section,
  isPhone,
} from "../store/ui";
import { PageIcon } from "./PageIcon";
import { closePanel, Dialog, Panel } from "./Panel";
import { mod, SECTION_NAMES } from "./Sidebar";
import { CommentField, Thread } from "./Thread";
import { ago, dayGroup } from "./time";

const Chat = later(() => import("../ai/Chat").then(({ Chat }) => Chat));
const Search = later(() => import("./Search").then(({ Search }) => Search));

function PageName({ id }: { id: PageId }) {
  const title = usePage(id, (page) => page.title);
  return (
    <>
      <PageIcon id={id} />
      <span className="menu-label">{titleOf(title)}</span>
    </>
  );
}

function Comments() {
  const page = useUi(() => currentPage());
  const [where, setWhere] = useState<"page" | "all">(page === HOME ? "all" : "page");
  const [isResolved, setIsResolved] = useState(false);
  const about = useUi((ui) => (ui.newComment?.pageId === page ? ui.newComment : null));
  const isAll = where === "all" || page === HOME;
  const key = useTopic(isAll ? "comments" : `comments:${page}`, () =>
    workspace
      .threads(isAll ? undefined : page)
      .filter((id) => {
        const thread = workspace.comment(id);
        return thread && !!thread.resolvedAt === isResolved && !workspace.isTrashed(thread.pageId);
      })
      .join(" "),
  );
  const threads = key.split(" ").filter(Boolean);
  const show = (id: string) => {
    const thread = workspace.comment(id);
    if (!thread) return;
    openPage(thread.pageId);
    if (isPhone()) closePanel();
    const { blockId } = thread;
    // The page may still be opening.
    const find = (tries: number) => {
      const block =
        blockId &&
        document.querySelector(`.page-view:not([hidden]) [data-id="${CSS.escape(blockId)}"]`);
      if (block) block.scrollIntoView({ block: "center", behavior: "smooth" });
      else if (blockId && tries > 0) setTimeout(() => find(tries - 1), 100);
    };
    find(20);
  };
  return (
    <Panel title="Comments">
      <div className="panel-tabs">
        {page !== HOME && (
          <button type="button" aria-pressed={!isAll} onClick={() => setWhere("page")}>
            This page
          </button>
        )}
        <button type="button" aria-pressed={isAll} onClick={() => setWhere("all")}>
          All pages
        </button>
        <span className="space" />
        <button type="button" aria-pressed={isResolved} onClick={() => setIsResolved(!isResolved)}>
          Resolved
        </button>
      </div>
      {about && (
        <div className="panel-thread thread" key={about.blockId}>
          {about.about && <blockquote>{about.about}</blockquote>}
          <CommentField
            placeholder="Add a comment…"
            autoFocus
            onSend={(body) => {
              workspace.addComment({ ...about, body });
              setUi({ newComment: null });
            }}
          />
        </div>
      )}
      {!isAll && !isResolved && !about && (
        <CommentField
          key={page}
          placeholder="Comment on this page…"
          onSend={(body) => workspace.addComment({ pageId: page, body })}
        />
      )}
      {threads.map((id) => (
        <div key={id} className="panel-thread">
          <button type="button" className="panel-link" onClick={() => show(id)}>
            <PageName id={workspace.comment(id)?.pageId ?? ""} />
          </button>
          <Thread id={id} />
        </div>
      ))}
      {threads.length === 0 && (
        <p className="panel-empty">
          {isResolved ? "No resolved comments" : "No open comments"}
          {!isResolved && <small>Use a block’s ⋮⋮ menu to comment on it.</small>}
        </p>
      )}
    </Panel>
  );
}

function Updates() {
  const key = useTopic("tree", () =>
    workspace
      .all()
      .filter((page) => !workspace.isTrashed(page.id))
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .slice(0, 60)
      .map((page) => page.id)
      .join(" "),
  );
  const ids = key.split(" ").filter(Boolean);
  const timeOf = (id: PageId | undefined) => (id && workspace.get(id)?.updatedAt) || 0;
  return (
    <Panel title="Updates">
      {ids.map((id, i) => {
        const group = dayGroup(timeOf(id));
        const page = workspace.get(id);
        const isNew = page && page.updatedAt - page.createdAt < 60_000;
        return (
          <div key={id}>
            {(i === 0 || dayGroup(timeOf(ids[i - 1])) !== group) && (
              <p className="results-title">{group}</p>
            )}
            <button
              type="button"
              className="update"
              onClick={() => {
                openPage(id);
                if (isPhone()) closePanel();
              }}
            >
              <PageName id={id} />
              <small>
                {isNew ? "Created" : "Edited"} {ago(timeOf(id))}
              </small>
            </button>
          </div>
        );
      })}
      {ids.length === 0 && <p className="panel-empty">Pages you change appear here</p>}
    </Panel>
  );
}

function Trash() {
  const ids = useTopic("trash", () => workspace.trashed());
  const [query, setQuery] = useState("");
  const [asking, setAsking] = useState<PageId | null>(null);
  const wanted = query.trim().toLowerCase();
  const found = ids.filter((id) =>
    titleOf(workspace.get(id)?.title).toLowerCase().includes(wanted),
  );
  return (
    <Panel title="Trash">
      <input
        className="field"
        placeholder="Search pages in Trash"
        aria-label="Search pages in Trash"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
      />
      {found.map((id) => (
        <div key={id} className="trash-row">
          <button type="button" className="update" onClick={() => openPage(id)}>
            <PageName id={id} />
          </button>
          <button
            type="button"
            className="icon-button"
            aria-label="Restore"
            title="Restore"
            onClick={() => workspace.restore(id)}
          >
            <RotateCcw aria-hidden="true" size={16} />
          </button>
          <button
            type="button"
            className="icon-button"
            aria-label="Delete permanently"
            title="Delete permanently"
            onClick={() => setAsking(id)}
          >
            <Trash2 aria-hidden="true" size={16} />
          </button>
          {asking === id && (
            <div className="ask" role="alertdialog" aria-label="Delete permanently">
              <p>Delete this page and everything inside it? This cannot be undone.</p>
              <button
                type="button"
                className="text-button"
                autoFocus
                onClick={() => setAsking(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="danger-button"
                onClick={() => {
                  void workspace.deleteForever(id);
                  dropMissing((page) => workspace.get(page) !== undefined);
                }}
              >
                Delete
              </button>
            </div>
          )}
        </div>
      ))}
      {found.length === 0 && (
        <p className="panel-empty">{wanted ? "No results" : "Trash is empty"}</p>
      )}
    </Panel>
  );
}

const SHORTCUTS: [string, string][] = [
  ["Search", `${mod}K`],
  ["New page", "Alt+N"],
  ["New tab", "Alt+T"],
  ["Close tab", "Alt+W"],
  ["Next or previous tab", "Alt+] / Alt+["],
  ["Open or close the sidebar", `${mod}\\`],
  ["Ask AI to write or change", `${mod}J, or Space on an empty line`],
  ["AI chat", `${mod}J outside the text`],
  ["Add a block", "/"],
  ["Mention a page or date", "@"],
  ["Bold, italic, underline", `${mod}B / I / U`],
  ["Inline code", `${mod}E`],
  ["Duplicate a block", `${mod}D`],
  ["Move a block", `${mod}Shift+↑ / ↓`],
  ["Select whole blocks", "Drag beside the text, or Esc"],
  ["Select more blocks", "Shift+↑ / ↓, or Shift+click"],
  ["Undo, redo", `${mod}Z / ${mod}Shift+Z`],
];

function Shortcuts() {
  return (
    <Dialog label="Keyboard shortcuts" className="shortcuts">
      <h2>Keyboard shortcuts</h2>
      <dl>
        {SHORTCUTS.map(([what, keys]) => (
          <div key={what}>
            <dt>{what}</dt>
            <dd>
              <kbd>{keys}</kbd>
            </dd>
          </div>
        ))}
      </dl>
      <p className="popup-note">
        Type #, ##, -, 1., [], &gt;, &quot; or ``` and a space to start a block of that kind.
      </p>
    </Dialog>
  );
}

function Sections() {
  const hidden = useUi((ui) => ui.hidden);
  const toggle = (section: Section) => {
    const now = getUi().hidden;
    setUi({
      hidden: now.includes(section) ? now.filter((other) => other !== section) : [...now, section],
    });
  };
  return (
    <Dialog label="Customize sidebar" className="sections">
      <h2>Customize sidebar</h2>
      {(Object.keys(SECTION_NAMES) as Section[]).map((section) => (
        <button
          key={section}
          type="button"
          role="switch"
          aria-checked={!hidden.includes(section)}
          className="menu-row"
          onClick={() => toggle(section)}
        >
          <span className="menu-label">{SECTION_NAMES[section]}</span>
          <span className="switch" data-on={!hidden.includes(section)} />
        </button>
      ))}
    </Dialog>
  );
}

export function Panels() {
  const panel = useUi((ui) => ui.panel);
  if (panel === "ai") return <Chat />;
  if (panel === "comments") return <Comments />;
  if (panel === "updates") return <Updates />;
  if (panel === "trash") return <Trash />;
  if (panel === "shortcuts") return <Shortcuts />;
  if (panel === "sections") return <Sections />;
  if (panel === "search") {
    return <Search />;
  }
  return null;
}
