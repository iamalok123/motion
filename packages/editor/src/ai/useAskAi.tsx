import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import type { EditorHost } from "../host";
import type { MotionEditorInstance } from "../schema";
import { targetOf, type Target } from "./apply";
import type { Command } from "./commands";

type AskAiWindow = typeof import("./AskAi").AskAi;

type Start = { blockIds?: readonly string[]; first?: Command };
type Open = { target: Target; anchor: DOMRect; first?: Command };

const AskAiContext = createContext<((start?: Start) => void) | null>(null);

/** Opens the window for these blocks, or for what is selected. Null where there is no AI. */
export const useAskAi = () => useContext(AskAiContext);

/** Under the last line of what the request is about. */
function placeOf(editor: MotionEditorInstance, { ids, range }: Target): DOMRect {
  const id = CSS.escape(ids.at(-1) ?? "");
  const block = editor.domElement?.querySelector(`[data-id="${id}"] > .bn-block > *`);
  const box = block?.getBoundingClientRect() ?? new DOMRect();
  if (!range) return box;
  const end = editor.prosemirrorView.coordsAtPos(range.to);
  return new DOMRect(box.left, end.top, box.width, end.bottom - end.top);
}

export function AskAiProvider({
  editor,
  host,
  isEditable,
  children,
}: {
  editor: MotionEditorInstance;
  host: EditorHost | null;
  isEditable: boolean;
  children: ReactNode;
}) {
  const [open, setOpen] = useState<Open | null>(null);
  // Fetched when it is first needed.
  const [parts, setParts] = useState<{ AskAi: AskAiWindow } | null>(null);
  const ai = isEditable ? host?.ai : undefined;

  const start = useCallback(
    ({ blockIds, first }: Start = {}) => {
      const target = targetOf(editor, blockIds, host?.pageTitle);
      setOpen({ target, first, anchor: placeOf(editor, target) });
      import("./AskAi").then(setParts, () => {
        setOpen(null);
        host?.say("AI could not be loaded. Check your connection and try again.");
      });
    },
    [editor, host],
  );

  useEffect(() => {
    if (!ai) return;
    const onKeyDown = (event: KeyboardEvent) => {
      const { domElement } = editor;
      if (!(event.target instanceof Node) || !domElement?.contains(event.target)) return;
      if (event.isComposing || event.altKey || event.shiftKey) return;
      const isShortcut = (event.ctrlKey || event.metaKey) && event.code === "KeyJ";
      if (!isShortcut) {
        // A space at the start of an empty line has no other use. Without a key it stays a space.
        if (event.key !== " " || event.ctrlKey || event.metaKey || !ai.isReady()) return;
        const { block } = editor.getTextCursorPosition();
        if (block.type !== "paragraph" || block.content.length > 0 || editor.getSelection()) return;
      }
      event.preventDefault();
      event.stopPropagation();
      start();
    };
    document.addEventListener("keydown", onKeyDown, true);
    return () => document.removeEventListener("keydown", onKeyDown, true);
  }, [ai, editor, start]);

  return (
    <AskAiContext value={ai ? start : null}>
      {children}
      {open && parts && ai && host && (
        <parts.AskAi
          {...open}
          editor={editor}
          host={host}
          ai={ai}
          onClose={() => {
            setOpen(null);
            editor.focus();
          }}
        />
      )}
    </AskAiContext>
  );
}
