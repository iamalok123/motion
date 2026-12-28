import { useEffect, useId, useLayoutEffect, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import type { MotionEditorInstance } from "../schema";
import { keepsKeyboard } from "./press";

const LEAVE_MS = 200;

/** Lets a picture of the closed sheet slide away; the sheet itself is already gone. */
function slideAway(sheet: HTMLElement) {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const picture = sheet.cloneNode(true) as HTMLElement;
  picture.inert = true;
  picture.ariaHidden = "true";
  picture.classList.add("is-closing");
  const scrolled = sheet.querySelector(".motion-sheet-body")?.scrollTop ?? 0;
  // After React has drawn what comes next: another sheet simply takes this one's place.
  queueMicrotask(() => {
    if (document.querySelector(".motion-sheet-layer:not(.is-closing)")) return;
    document.body.append(picture);
    picture.querySelector(".motion-sheet-body")?.scrollTo(0, scrolled);
    setTimeout(() => picture.remove(), LEAVE_MS);
  });
}

export function BottomSheet({
  editor,
  title,
  isTall,
  onClose,
  children,
}: {
  editor: MotionEditorInstance;
  title: string;
  isTall: boolean;
  onClose: () => void;
  children: ReactNode;
}) {
  const titleId = useId();
  const layer = useRef<HTMLDivElement>(null);
  const dialog = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const element = layer.current;
    if (!element) return;
    // Using the sheet counts as using the editor, so the toolbar stays.
    editor.registerPortalElement(element);
    return () => editor.unregisterPortalElement(element);
  }, [editor]);

  useLayoutEffect(() => {
    const element = layer.current;
    return () => {
      if (element) slideAway(element);
    };
  }, []);

  useEffect(() => {
    // With the keyboard open, focus stays in the text; otherwise screen readers move here.
    if (!editor.isFocused()) dialog.current?.focus();
  }, [editor]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  return createPortal(
    <div className="motion-sheet-layer" ref={layer}>
      <div className="motion-sheet-backdrop" {...keepsKeyboard} onClick={onClose} />
      <div
        className={isTall ? "motion-sheet is-tall" : "motion-sheet"}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        ref={dialog}
      >
        <header className="motion-sheet-header">
          <h2 id={titleId}>{title}</h2>
          <button type="button" {...keepsKeyboard} onClick={onClose}>
            Cancel
          </button>
        </header>
        <div className="motion-sheet-body">{children}</div>
      </div>
    </div>,
    document.body,
  );
}
