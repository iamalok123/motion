import { ArrowUp, Check, Ellipsis, RotateCcw } from "lucide-react";
import { useState } from "react";
import { useTopic, workspace } from "../store/app";
import type { CommentRecord } from "../store/types";
import { useUi } from "../store/ui";
import { Menu } from "./Popup";
import { ago } from "./time";

const Avatar = () => {
  const name = useUi((ui) => ui.workspaceName);
  return <span className="avatar is-round">{name.charAt(0).toUpperCase()}</span>;
};

export function CommentField({
  placeholder,
  initial = "",
  autoFocus,
  onSend,
}: {
  placeholder: string;
  initial?: string;
  autoFocus?: boolean;
  onSend: (body: string) => void;
}) {
  const [body, setBody] = useState(initial);
  const send = () => {
    if (!body.trim()) return;
    onSend(body.trim());
    setBody("");
  };
  return (
    <form
      className="comment-field"
      onSubmit={(event) => {
        event.preventDefault();
        send();
      }}
    >
      <Avatar />
      <textarea
        rows={1}
        autoFocus={autoFocus}
        placeholder={placeholder}
        aria-label={placeholder}
        value={body}
        onChange={(event) => setBody(event.target.value)}
        onKeyDown={(event) => {
          // On a phone, Enter makes a new line.
          const isTouch = matchMedia("(pointer: coarse)").matches;
          if (event.key !== "Enter" || event.shiftKey || isTouch || event.nativeEvent.isComposing)
            return;
          event.preventDefault();
          send();
        }}
      />
      <button type="submit" aria-label="Send" disabled={!body.trim()}>
        <ArrowUp aria-hidden="true" size={16} />
      </button>
    </form>
  );
}

function Comment({ comment, isFirst }: { comment: CommentRecord; isFirst: boolean }) {
  const [menu, setMenu] = useState<Element | null>(null);
  const [isEditing, setIsEditing] = useState(false);
  const { id, body, createdAt, editedAt, resolvedAt } = comment;
  const name = useUi((ui) => ui.workspaceName);
  return (
    <div className="comment">
      <Avatar />
      <div className="comment-head">
        <b>{name}</b>
        <time title={new Date(createdAt).toLocaleString()}>
          {ago(createdAt)}
          {editedAt && " (edited)"}
        </time>
        <span className="comment-buttons">
          {isFirst && (
            <button
              type="button"
              aria-label={resolvedAt ? "Open again" : "Resolve"}
              title={resolvedAt ? "Open again" : "Resolve"}
              onClick={() =>
                workspace.updateComment(id, { resolvedAt: resolvedAt ? undefined : Date.now() })
              }
            >
              {resolvedAt ? <RotateCcw size={15} /> : <Check size={16} />}
            </button>
          )}
          <button
            type="button"
            aria-label="Comment actions"
            onClick={(event) => setMenu(event.currentTarget)}
          >
            <Ellipsis aria-hidden="true" size={16} />
          </button>
        </span>
      </div>
      {isEditing ? (
        <CommentField
          placeholder="Edit comment"
          initial={body}
          autoFocus
          onSend={(next) => {
            workspace.updateComment(id, { body: next, editedAt: Date.now() });
            setIsEditing(false);
          }}
        />
      ) : (
        <p>{body}</p>
      )}
      {menu && (
        <Menu
          anchor={menu}
          label="Comment actions"
          onClose={() => setMenu(null)}
          entries={[
            { label: "Edit comment", run: () => setIsEditing(true) },
            { label: "Delete comment", isDanger: true, run: () => workspace.deleteComment(id) },
          ]}
        />
      )}
    </div>
  );
}

/** One discussion: the first comment and its answers. */
export function Thread({ id }: { id: string }) {
  const pageId = workspace.comment(id)?.pageId ?? "";
  // Any change in the page's discussions gives a new text here only if it is about this one.
  useTopic(`comments:${pageId}`, () =>
    JSON.stringify([workspace.comment(id), workspace.replies(id)]),
  );
  const first = workspace.comment(id);
  if (!first) return null;
  return (
    <div className="thread" data-resolved={first.resolvedAt !== undefined}>
      {first.about && <blockquote>{first.about}</blockquote>}
      <Comment comment={first} isFirst />
      {workspace.replies(id).map((reply) => (
        <Comment key={reply.id} comment={reply} isFirst={false} />
      ))}
      {!first.resolvedAt && (
        <CommentField
          placeholder="Reply…"
          onSend={(body) => workspace.addComment({ pageId, threadId: id, body })}
        />
      )}
    </div>
  );
}
