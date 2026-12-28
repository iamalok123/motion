import { useEffect } from "react";
import type { MotionEditorInstance } from "../schema";

const MARGIN = 12;

/** Scrolls only as far as needed. */
export function scrollToCursor(editor: MotionEditorInstance) {
  const container = editor.domElement?.closest(".bn-scroll-container");
  if (!container) return;
  const view = editor.prosemirrorView;
  const cursor = view.coordsAtPos(view.state.selection.head);
  const visible = container.getBoundingClientRect();
  if (cursor.bottom > visible.bottom - MARGIN) {
    container.scrollTop += cursor.bottom - visible.bottom + MARGIN;
  } else if (cursor.top < visible.top + MARGIN) {
    container.scrollTop += cursor.top - visible.top - MARGIN;
  }
}

/** Keeps the cursor on screen while the keyboard slides open and shrinks the page. */
export function useKeepCursorVisible(editor: MotionEditorInstance): void {
  useEffect(() => {
    const viewport = window.visualViewport;
    let frame = 0;
    const update = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        // Zooming also resizes the viewport, but must not move the page.
        if ((viewport?.scale ?? 1) === 1) scrollToCursor(editor);
      });
    };
    update();
    viewport?.addEventListener("resize", update);
    return () => {
      cancelAnimationFrame(frame);
      viewport?.removeEventListener("resize", update);
    };
  }, [editor]);
}
