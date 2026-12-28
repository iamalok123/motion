import { FileText, Search as SearchIcon, Sparkles } from "lucide-react";
import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { isReady } from "../ai/settings";
import { later } from "../later";
import { preloadPage } from "../page/preload";
import { repo, titleOf, usePage, workspace } from "../store/app";
import type { PageId } from "../store/types";
import { openInNewTab, openPage, setUi } from "../store/ui";
import { newPage } from "./pageMenu";
import { PageIcon } from "./PageIcon";
import { closePanel, Dialog } from "./Panel";
import { mod } from "./Sidebar";
import { dayGroup } from "./time";

type PreviewLine = { kind: string; text: string };

/** The first lines of a page, without starting the editor. */
function toLines(blocks: object[]): PreviewLine[] {
  const lines: PreviewLine[] = [];
  const visit = (list: object[]) => {
    for (const block of list as {
      type?: string;
      props?: { level?: number };
      content?: unknown;
      children?: object[];
    }[]) {
      if (lines.length >= 40) return;
      const parts = typeof block.content === "string" ? [{ text: block.content }] : block.content;
      const text = Array.isArray(parts)
        ? (parts as { text?: string; content?: { text?: string }[] }[])
            .map((part) => part.text ?? part.content?.map((inner) => inner.text).join("") ?? "")
            .join("")
        : "";
      if (text || block.type === "divider") {
        lines.push({ kind: `${block.type}${block.props?.level ?? ""}`, text });
      }
      visit(block.children ?? []);
    }
  };
  visit(blocks);
  return lines;
}

const SearchAnswer = later(() => import("../ai/SearchAnswer").then((part) => part.SearchAnswer));

function Preview({ id }: { id: PageId }) {
  const [lines, setLines] = useState<{ id: PageId; lines: PreviewLine[] } | null>(null);
  const title = usePage(id, (page) => page.title);
  useEffect(() => {
    let isCurrent = true;
    void repo.loadDoc(id).then((doc) => {
      if (isCurrent) setLines({ id, lines: toLines(doc?.blocks ?? []) });
    });
    return () => {
      isCurrent = false;
    };
  }, [id]);
  return (
    <div className="preview" aria-hidden="true">
      <h3>{titleOf(title)}</h3>
      {lines?.id === id &&
        lines.lines.map((line, i) => (
          <div key={i} data-kind={line.kind}>
            {line.text}
          </div>
        ))}
    </div>
  );
}

function Result({
  id,
  isSelected,
  onSelect,
  onOpen,
}: {
  id: PageId;
  isSelected: boolean;
  onSelect: () => void;
  onOpen: (inNewTab: boolean) => void;
}) {
  const title = usePage(id, (page) => page.title);
  const path = workspace.path(id).slice(0, -1);
  const row = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (isSelected) row.current?.scrollIntoView({ block: "nearest" });
  }, [isSelected]);
  return (
    <div
      ref={row}
      id={`result-${id}`}
      role="option"
      aria-selected={isSelected}
      className="result"
      onPointerMove={onSelect}
      onClick={(event) => onOpen(event.ctrlKey || event.metaKey)}
    >
      <PageIcon id={id} />
      <span className="result-title">{titleOf(title)}</span>
      {path.length > 0 && (
        <span className="result-path">
          — {path.map((step) => titleOf(workspace.get(step)?.title)).join(" / ")}
        </span>
      )}
    </div>
  );
}

export function Search() {
  const [query, setQuery] = useState("");
  const wanted = useDeferredValue(query.trim());
  const [chosen, setChosen] = useState(0);
  const found = useMemo(() => {
    if (wanted) return workspace.search(wanted);
    return workspace
      .all()
      .filter((page) => page.visitedAt !== null && !workspace.isTrashed(page.id))
      .sort((a, b) => (b.visitedAt ?? 0) - (a.visitedAt ?? 0))
      .slice(0, 50)
      .map((page) => page.id);
  }, [wanted]);
  const at = Math.min(chosen, found.length - 1);
  const selected = found[at];
  useEffect(() => {
    if (selected) preloadPage(selected);
  }, [selected]);

  const [asked, setAsked] = useState<string | null>(null);
  const ask = () => {
    if (!query.trim()) return;
    if (isReady()) setAsked(query.trim());
    else setUi({ isAiSetUpOpen: true });
  };

  const open = (id: PageId, inNewTab: boolean) => {
    closePanel();
    if (inNewTab) openInNewTab(id);
    else openPage(id);
  };
  const create = () => {
    closePanel();
    workspace.update(newPage(), { title: query.trim() });
  };

  return (
    <Dialog label="Search" className="search">
      <div className="search-field">
        <SearchIcon aria-hidden="true" size={22} />
        <input
          autoFocus
          role="combobox"
          aria-expanded
          aria-controls="results"
          aria-activedescendant={selected && `result-${selected}`}
          aria-label="Search pages"
          placeholder="Search pages, or ask a question…"
          autoComplete="off"
          spellCheck={false}
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setChosen(0);
            setAsked(null);
          }}
          onKeyDown={(event) => {
            if (event.key === "ArrowDown" || event.key === "ArrowUp") {
              event.preventDefault();
              const step = event.key === "ArrowDown" ? 1 : -1;
              setChosen(Math.max(0, Math.min(at + step, found.length - 1)));
            } else if (event.key === "Enter") {
              if (event.shiftKey) ask();
              else if (asked) return;
              else if (selected) open(selected, event.ctrlKey || event.metaKey);
              else if (query.trim()) create();
            }
          }}
        />
      </div>
      {asked ? (
        <SearchAnswer key={asked} question={asked} onOpen={(id) => open(id, false)} />
      ) : (
        <div className="search-body">
          <div className="results" id="results" role="listbox" aria-label="Pages">
            {wanted && (
              <button type="button" className="result result-new" onClick={ask}>
                <Sparkles aria-hidden="true" size={18} className="ask-ai-spark" />
                <span className="result-title">Ask AI “{wanted}”</span>
                <kbd>Shift ↵</kbd>
              </button>
            )}
            {found.map((id, i) => {
              const group = wanted ? "Best matches" : dayGroup(workspace.get(id)?.visitedAt ?? 0);
              const before = found[i - 1];
              const isNew =
                !before || (!wanted && dayGroup(workspace.get(before)?.visitedAt ?? 0) !== group);
              return (
                <div key={id}>
                  {isNew && <p className="results-title">{group}</p>}
                  <Result
                    id={id}
                    isSelected={i === at}
                    onSelect={() => setChosen(i)}
                    onOpen={(inNewTab) => open(id, inNewTab)}
                  />
                </div>
              );
            })}
            {found.length === 0 && (
              <p className="menu-empty">{wanted ? "No results" : "Pages you open appear here"}</p>
            )}
            {wanted && (
              <button type="button" className="result result-new" onClick={create}>
                <FileText aria-hidden="true" size={18} />
                New page “{wanted}”
              </button>
            )}
          </div>
          {selected && <Preview id={selected} />}
        </div>
      )}
      <footer className="search-foot">
        <span>↑↓ Select</span>
        <span>↵ Open</span>
        <span>{mod}↵ Open in new tab</span>
        <span>Shift ↵ Ask AI</span>
      </footer>
    </Dialog>
  );
}
