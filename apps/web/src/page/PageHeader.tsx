import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { later } from "../later";
import { CommentFill, PhotoFill, SmileFill } from "../shell/icons";
import { PageIcon } from "../shell/PageIcon";
import { Popup, type Anchor } from "../shell/Popup";
import { CommentField, Thread } from "../shell/Thread";
import { say } from "../shell/toast";
import { usePage, useTopic, workspace } from "../store/app";
import { keepFile, pickImage } from "../store/files";
import type { PageId } from "../store/types";
import { Cover, COVERS } from "./Cover";

const EmojiPicker = later(() => import("./EmojiPicker").then((part) => part.default));

function CoverPicker({ id, anchor, onClose }: { id: PageId; anchor: Anchor; onClose: () => void }) {
  const set = (cover: string | null) => {
    workspace.update(id, { cover, coverY: 50 });
    onClose();
  };
  return (
    <Popup anchor={anchor} label="Choose a cover" className="cover-picker" onClose={onClose}>
      <div className="emoji-top">
        <b>Gallery</b>
        <span className="space" />
        <button
          type="button"
          className="text-button"
          onClick={() =>
            pickImage((file) => void keepFile(file).then(set, (error: Error) => say(error.message)))
          }
        >
          Upload
        </button>
        <button type="button" className="text-button" onClick={() => set(null)}>
          Remove
        </button>
      </div>
      <div className="cover-grid">
        {Object.keys(COVERS).map((cover) => (
          <button
            key={cover}
            type="button"
            aria-label={cover.replace(":", " ")}
            onClick={() => set(cover)}
          >
            <Cover cover={cover} />
          </button>
        ))}
      </div>
    </Popup>
  );
}

export function PageCover({ id, canEdit }: { id: PageId; canEdit: boolean }) {
  const cover = usePage(id, (page) => page.cover);
  const saved = usePage(id, (page) => page.coverY) ?? 50;
  const [picker, setPicker] = useState<Element | null>(null);
  const [y, setY] = useState<number | null>(null);
  const drag = useRef<{ at: number; from: number } | null>(null);
  if (!cover) return null;
  const isMoving = y !== null;
  return (
    <div
      className="cover"
      data-moving={isMoving}
      onPointerDown={(event) => {
        if (!isMoving || (event.target as Element).closest("button")) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        drag.current = { at: event.clientY, from: y };
      }}
      onPointerMove={(event) => {
        if (!drag.current) return;
        const moved = ((event.clientY - drag.current.at) / event.currentTarget.offsetHeight) * 60;
        setY(Math.max(0, Math.min(100, drag.current.from - moved)));
      }}
      onPointerUp={() => {
        drag.current = null;
      }}
    >
      <Cover cover={cover} y={y ?? saved} />
      {canEdit && (
        <div className="cover-buttons">
          {isMoving ? (
            <>
              <button
                type="button"
                onClick={() => {
                  workspace.update(id, { coverY: y });
                  setY(null);
                }}
              >
                Save position
              </button>
              <button type="button" onClick={() => setY(null)}>
                Cancel
              </button>
            </>
          ) : (
            <>
              <button type="button" onClick={(event) => setPicker(event.currentTarget)}>
                Change cover
              </button>
              {cover.startsWith("file:") && (
                <button type="button" onClick={() => setY(saved)}>
                  Reposition
                </button>
              )}
            </>
          )}
        </div>
      )}
      {isMoving && <span className="cover-hint">Drag image to reposition</span>}
      {picker && <CoverPicker id={id} anchor={picker} onClose={() => setPicker(null)} />}
    </div>
  );
}

function Title({
  id,
  canEdit,
  autoFocus,
  onEnter,
}: {
  id: PageId;
  canEdit: boolean;
  autoFocus: boolean;
  /** Gets the words after the cursor, which move into the page. */
  onEnter?: (rest: string | null) => void;
}) {
  const title = usePage(id, (page) => page.title) ?? "";
  const field = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const element = field.current;
    if (!element || CSS.supports("field-sizing", "content")) return;
    element.style.height = "0";
    element.style.height = `${element.scrollHeight}px`;
  }, [title]);
  useEffect(() => {
    if (autoFocus) field.current?.focus({ preventScroll: true });
  }, [autoFocus]);
  return (
    <textarea
      ref={field}
      className="title"
      rows={1}
      readOnly={!canEdit}
      placeholder="New page"
      aria-label="Page title"
      spellCheck={false}
      value={title}
      onChange={(event) => workspace.update(id, { title: event.target.value.replace(/\n/g, " ") })}
      onKeyDown={(event) => {
        if (event.nativeEvent.isComposing || !onEnter) return;
        const { selectionStart: start, selectionEnd: end } = event.currentTarget;
        if (event.key === "Enter" && canEdit) {
          event.preventDefault();
          workspace.update(id, { title: title.slice(0, start) });
          onEnter(title.slice(end));
        } else if (event.key === "ArrowDown" && end === title.length) {
          event.preventDefault();
          onEnter(null);
        }
      }}
    />
  );
}

/** Discussions about the whole page, under its title. */
function PageComments({
  id,
  isAdding,
  onDone,
}: {
  id: PageId;
  isAdding: boolean;
  onDone: () => void;
}) {
  const key = useTopic(`comments:${id}`, () =>
    workspace
      .threads(id)
      .filter((thread) => {
        const first = workspace.comment(thread);
        return first && !first.blockId && !first.resolvedAt;
      })
      .join(" "),
  );
  const threads = key.split(" ").filter(Boolean);
  if (threads.length === 0 && !isAdding) return null;
  return (
    <div className="page-comments">
      {threads.map((thread) => (
        <Thread key={thread} id={thread} />
      ))}
      {isAdding && (
        <CommentField
          placeholder="Add a comment…"
          autoFocus
          onSend={(body) => {
            workspace.addComment({ pageId: id, body });
            onDone();
          }}
        />
      )}
    </div>
  );
}

export function PageHeader({
  id,
  canEdit,
  autoFocus,
  onEnter,
}: {
  id: PageId;
  canEdit: boolean;
  autoFocus: boolean;
  onEnter?: (rest: string | null) => void;
}) {
  const icon = usePage(id, (page) => page.icon);
  const cover = usePage(id, (page) => page.cover);
  const [picker, setPicker] = useState<Element | { x: number; y: number } | null>(null);
  const [isCommenting, setIsCommenting] = useState(false);
  return (
    <div className="page-head" data-cover={!!cover} data-icon={!!icon}>
      {icon && (
        <button
          type="button"
          className="big-icon"
          aria-label="Change icon"
          disabled={!canEdit}
          onClick={(event) => setPicker(event.currentTarget)}
        >
          <PageIcon id={id} size={78} />
        </button>
      )}
      {canEdit && (
        <div className="page-controls">
          {!icon && (
            <button
              type="button"
              onClick={(event) => {
                const { left, bottom } = event.currentTarget.getBoundingClientRect();
                setPicker({ x: left, y: bottom });
              }}
            >
              <SmileFill size={14} />
              Add icon
            </button>
          )}
          {!cover && (
            <button
              type="button"
              onClick={() => {
                const names = Object.keys(COVERS);
                const cover = names[Math.floor(Math.random() * names.length)] ?? null;
                workspace.update(id, { cover, coverY: 50 });
              }}
            >
              <PhotoFill size={14} />
              Add cover
            </button>
          )}
          <button type="button" onClick={() => setIsCommenting(true)}>
            <CommentFill size={14} />
            Add comment
          </button>
        </div>
      )}
      <Title id={id} canEdit={canEdit} autoFocus={autoFocus} onEnter={onEnter} />
      <PageComments id={id} isAdding={isCommenting} onDone={() => setIsCommenting(false)} />
      {picker && (
        <EmojiPicker
          anchor={picker}
          hasIcon={!!icon}
          onPick={(next) => workspace.update(id, { icon: next })}
          onClose={() => setPicker(null)}
        />
      )}
    </div>
  );
}
