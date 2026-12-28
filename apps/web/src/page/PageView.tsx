import {
  MotionEditor,
  type EditorAi,
  type EditorHost,
  type MotionEditorInstance,
} from "@motion/editor";
import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { isHidden } from "../ai/context";
import { isReady } from "../ai/settings";
import { later } from "../later";
import { PageIcon } from "../shell/PageIcon";
import { say } from "../shell/toast";
import { titleOf, usePage, useTopic, workspace } from "../store/app";
import { addressOf } from "../store/address";
import type { PageId } from "../store/types";
import { openInNewTab, openPage, setUi, useUi } from "../store/ui";
import { useDoc, type OpenDoc } from "./docs";
import { Outline } from "./Outline";
import { PageCover, PageHeader } from "./PageHeader";

const DatabaseView = later(
  () => import("../database/DatabaseView").then((part) => part.default),
  <div className="database-wait" />,
);
const RowProperties = later(() => import("../database/RowProperties").then((part) => part.default));

function LinkedDatabase({ id }: { id: string }) {
  return <DatabaseView id={id} isInline />;
}

function PageName({ id }: { id: string }) {
  const title = usePage(id, (page) => page.title);
  const isTrashed = useTopic("tree", () => workspace.isTrashed(id));
  if (title === undefined) return <span className="page-gone">Deleted page</span>;
  return (
    <span className="page-name" data-trashed={isTrashed}>
      <PageIcon id={id} size={20} />
      <span>{titleOf(title)}</span>
    </span>
  );
}

/** What the editor may ask of the app around it. */
function hostOf(id: PageId): EditorHost {
  return {
    PageName,
    Database: LinkedDatabase,
    pageAddress: (other) => addressOf(other, workspace.get(other)?.title ?? ""),
    // This is only asked for AI, which must not learn the names of hidden pages.
    pageTitle: (other) =>
      isHidden(workspace, other) ? "Page" : titleOf(workspace.get(other)?.title),
    ai: aiOf(id),
    findPages: (query) =>
      workspace
        .search(query, 8)
        .filter((other) => other !== id)
        .map((other) => ({ id: other, title: titleOf(workspace.get(other)?.title) })),
    createPage: (title = "") => workspace.create({ parentId: id, title }),
    createDatabase: async (look) => {
      const { newDatabase } = await import("../database/newDatabase");
      return newDatabase(id, look);
    },
    openPage: (other, inNewTab) => (inNewTab ? openInNewTab(other) : openPage(other)),
    comment: (blockId, about) =>
      setUi({
        panel: "comments",
        newComment: { pageId: id, blockId, about: about.trim().slice(0, 200) },
      }),
    say,
  };
}

/** Its larger part is fetched when something is asked. */
function aiOf(id: PageId): EditorAi {
  const load = () => import("../ai/editorAi");
  return {
    isReady,
    setUp: () => setUi({ isAiSetUpOpen: true }),
    write: async function* (request, signal) {
      yield* (await load()).write(id, request, signal);
    },
    createDatabase: async (description, signal) =>
      (await load()).createDatabase(id, description, signal),
  };
}

const PROBLEMS = {
  failed: "This device’s storage is full or blocked. New changes are not being saved.",
};

function goIntoText(editor: MotionEditorInstance, rest: string | null) {
  const first = editor.document[0];
  if (!first) return;
  const isEmpty = first.type === "paragraph" && first.content.length === 0;
  if (rest || (rest === "" && !isEmpty)) {
    editor.insertBlocks([{ type: "paragraph", content: rest }], first, "before");
  }
  const target = editor.document[0];
  if (target) editor.setTextCursorPosition(target, "start");
  editor.focus();
}

/** Marks the blocks that have open comments. */
function CommentMarks({ id }: { id: PageId }) {
  const blocks = useTopic(`comments:${id}`, () =>
    workspace
      .threads(id)
      .map((thread) => workspace.comment(thread))
      .filter((thread) => thread?.blockId && !thread.resolvedAt)
      .map(
        (thread) =>
          `[data-id="${CSS.escape(thread?.blockId ?? "")}"] > .bn-block > .bn-block-content .bn-inline-content`,
      )
      .join(),
  );
  return (
    blocks && (
      <style>{`${blocks} { background: var(--motion-comment); box-shadow: 0 2px 0 var(--motion-comment-line); }`}</style>
    )
  );
}

function Text({ id, doc, canEdit }: { id: PageId; doc: OpenDoc; canEdit: boolean }) {
  const host = useMemo(() => hostOf(id), [id]);
  const isDark = useUi((ui) => ui.isDark);
  return (
    <>
      <CommentMarks id={id} />
      <MotionEditor editor={doc.editor} host={host} isEditable={canEdit} isDark={isDark} />
    </>
  );
}

const isTouch = () => matchMedia("(pointer: coarse)").matches;

/** One page. The last few stay ready but hidden, so going back to them is immediate. */
export const PageView = memo(function PageView({
  id,
  isActive,
}: {
  id: PageId;
  isActive: boolean;
}) {
  const isDatabase = usePage(id, (page) => page.database !== undefined);
  const isRow = usePage(id, (page) => page.values !== undefined);
  const isLocked = usePage(id, (page) => page.isLocked) ?? false;
  const isWide = usePage(id, (page) => page.isWide) ?? false;
  const isSmall = usePage(id, (page) => page.isSmall) ?? false;
  const font = usePage(id, (page) => page.font) ?? "default";
  const isTrashed = useTopic("tree", () => workspace.isTrashed(id));
  const state = useDoc(isDatabase ? null : id);
  const doc = typeof state === "object" ? state : null;
  const [isNew] = useState(() => {
    const page = workspace.get(id);
    return !!page && !page.title && Date.now() - page.createdAt < 3000 && !isTouch();
  });
  const scroller = useRef<HTMLDivElement>(null);
  const top = useRef(0);
  const canEdit = !isLocked && !isTrashed;

  useLayoutEffect(() => {
    // A hidden element forgets how far it was scrolled.
    if (isActive && scroller.current) scroller.current.scrollTop = top.current;
  }, [isActive]);

  // A long wait shows shapes; a short one shows nothing, so there is no flicker.
  const [isSlow, setIsSlow] = useState(false);
  useEffect(() => {
    if (state !== "loading") return;
    const timer = setTimeout(() => setIsSlow(true), 400);
    return () => clearTimeout(timer);
  }, [state]);

  if (isDatabase === undefined) return null;
  return (
    <div
      ref={scroller}
      className="page-view bn-scroll-container"
      hidden={!isActive}
      data-font={font}
      data-small={isSmall}
      data-wide={isWide || isDatabase}
      onScroll={(event) => {
        if (isActive) top.current = event.currentTarget.scrollTop;
      }}
    >
      {doc && doc.status !== "saved" && (
        <p role="alert" className="status">
          {PROBLEMS[doc.status]}
        </p>
      )}
      {isTrashed && (
        <p className="trash-note">
          This page is in Trash.
          <button type="button" onClick={() => workspace.restore(id)}>
            Restore page
          </button>
        </p>
      )}
      <PageCover id={id} canEdit={canEdit} />
      <main className="page">
        <PageHeader
          id={id}
          canEdit={canEdit}
          autoFocus={isNew && isActive}
          onEnter={doc && !isDatabase ? (rest) => goIntoText(doc.editor, rest) : undefined}
        />
        {isRow && <RowProperties id={id} canEdit={canEdit} />}
        {isDatabase && <DatabaseView id={id} />}
        {!isDatabase && doc && <Text id={id} doc={doc} canEdit={canEdit} />}
        {!isDatabase && state === "loading" && isSlow && (
          <div className="wait" aria-label="Loading">
            <i />
            <i />
            <i />
          </div>
        )}
        {state === "damaged" && (
          <p className="damaged">
            This page’s text could not be read. It has not been changed or deleted.
          </p>
        )}
        {/* Clicking below the text goes on writing at its end. */}
        {!isDatabase && doc && canEdit && (
          <div
            className="page-end"
            onClick={() => {
              const { editor } = doc;
              const last = editor.document.at(-1);
              if (!last) return;
              const isEmpty = last.type === "paragraph" && last.content.length === 0;
              const target = isEmpty
                ? last
                : editor.insertBlocks([{ type: "paragraph" }], last, "after")[0];
              if (target) editor.setTextCursorPosition(target, "end");
              editor.focus();
            }}
          />
        )}
      </main>
      {isActive && doc && !isDatabase && <Outline editor={doc.editor} />}
    </div>
  );
});
