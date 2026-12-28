import { useEditorState } from "@blocknote/react";
import { GripVertical } from "lucide-react";
import { useEffect, useRef, type PointerEvent } from "react";
import { moveBlockToIndex, siblingsOf, startUndoStep } from "../commands";
import type { MotionEditorInstance } from "../schema";
import { dropIndex } from "./dropIndex";
import { keepsKeyboard } from "./press";

const DRAG_DISTANCE = 8;
const EDGE = 48;
const SCROLL_SPEED = 12;

function elementOf(editor: MotionEditorInstance, id: string): Element | null {
  return editor.domElement?.querySelector(`.bn-block-outer[data-id="${CSS.escape(id)}"]`) ?? null;
}

/** Where the block would go, and the height of the line that shows it. */
function findDrop(editor: MotionEditorInstance, id: string, pointerY: number) {
  const others = (siblingsOf(editor, id) ?? [])
    .filter((sibling) => sibling.id !== id)
    .map((sibling) => elementOf(editor, sibling.id)?.getBoundingClientRect())
    .filter((box) => box !== undefined);
  const index = dropIndex(
    others.map((box) => box.top + box.height / 2),
    pointerY,
  );
  const lineY = others[index]?.top ?? others.at(-1)?.bottom;
  return lineY === undefined ? null : { index, lineY };
}

type Drag = {
  id: string;
  startY: number;
  pointerY: number;
  isMoving: boolean;
  frame: number;
};

/** Beside the block with the cursor: tap for actions, drag to move it. */
export function BlockHandle({
  editor,
  onOpenActions,
}: {
  editor: MotionEditorInstance;
  onOpenActions: (blockId: string) => void;
}) {
  const blockId = useEditorState({
    editor,
    selector: ({ editor }) => editor.getTextCursorPosition().block.id,
  });
  const layer = useRef<HTMLDivElement>(null);
  const handle = useRef<HTMLButtonElement>(null);
  const line = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag | null>(null);
  const wasDragged = useRef(false);

  useEffect(() => {
    let frame = 0;
    const place = () => {
      if (!blockId || !layer.current || !handle.current) return;
      const content = elementOf(editor, blockId)?.querySelector(".bn-block-content");
      handle.current.hidden = !content;
      if (!content) return;
      const box = content.getBoundingClientRect();
      const top = box.top - layer.current.getBoundingClientRect().top;
      // Beside the middle of a short block, or near the first line of a tall one.
      const middle = top + Math.min(box.height / 2, 28);
      handle.current.style.transform = `translateY(${middle - 22}px)`;
    };
    const placeSoon = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(place);
    };
    placeSoon();
    const stopListening = editor.onChange(placeSoon);
    const observer = new ResizeObserver(placeSoon);
    if (editor.domElement) observer.observe(editor.domElement);
    return () => {
      cancelAnimationFrame(frame);
      stopListening();
      observer.disconnect();
    };
  }, [editor, blockId]);

  const endDrag = () => {
    if (drag.current) cancelAnimationFrame(drag.current.frame);
    drag.current = null;
    if (line.current) line.current.hidden = true;
    handle.current?.classList.remove("is-dragging");
  };
  useEffect(
    () => () => {
      if (drag.current) cancelAnimationFrame(drag.current.frame);
    },
    [],
  );

  /** Runs every frame while dragging, so scrolling goes on when the finger is still. */
  const followFinger = () => {
    const current = drag.current;
    if (!current || !layer.current || !line.current) return;
    const container = layer.current.closest(".bn-scroll-container");
    if (container) {
      const visible = container.getBoundingClientRect();
      if (current.pointerY < visible.top + EDGE) container.scrollTop -= SCROLL_SPEED;
      else if (current.pointerY > visible.bottom - EDGE) container.scrollTop += SCROLL_SPEED;
    }
    const drop = findDrop(editor, current.id, current.pointerY);
    line.current.hidden = !drop;
    if (drop) {
      const top = drop.lineY - layer.current.getBoundingClientRect().top;
      line.current.style.transform = `translateY(${top}px)`;
    }
    current.frame = requestAnimationFrame(followFinger);
  };

  const onPointerDown = (event: PointerEvent<HTMLButtonElement>) => {
    event.preventDefault();
    wasDragged.current = false;
    if (!blockId || !event.isPrimary || drag.current) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = {
      id: blockId,
      startY: event.clientY,
      pointerY: event.clientY,
      isMoving: false,
      frame: 0,
    };
  };

  const onPointerMove = (event: PointerEvent<HTMLButtonElement>) => {
    const current = drag.current;
    if (!current || !event.isPrimary) return;
    current.pointerY = event.clientY;
    if (current.isMoving || Math.abs(event.clientY - current.startY) < DRAG_DISTANCE) return;
    current.isMoving = true;
    wasDragged.current = true;
    event.currentTarget.classList.add("is-dragging");
    followFinger();
  };

  const onPointerUp = (event: PointerEvent<HTMLButtonElement>) => {
    const current = drag.current;
    if (!current || !event.isPrimary) return;
    const drop = current.isMoving ? findDrop(editor, current.id, event.clientY) : null;
    endDrag();
    if (!drop) return;
    startUndoStep(editor);
    moveBlockToIndex(editor, current.id, drop.index);
  };

  return (
    <div className="motion-handle-layer" ref={layer}>
      <button
        ref={handle}
        type="button"
        className="motion-handle"
        aria-label="Block actions; drag to move"
        onMouseDown={keepsKeyboard.onMouseDown}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={endDrag}
        onLostPointerCapture={endDrag}
        onContextMenu={(event) => event.preventDefault()}
        onClick={() => {
          if (blockId && !wasDragged.current) onOpenActions(blockId);
        }}
      >
        <GripVertical aria-hidden="true" size={18} />
      </button>
      <div className="motion-drop-line" ref={line} hidden />
    </div>
  );
}
