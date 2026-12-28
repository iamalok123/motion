import { X } from "lucide-react";
import { useEffect, useRef, type ReactNode } from "react";
import { setUi } from "../store/ui";
import { useKeyboardSpace } from "./Popup";

export const closePanel = () => setUi({ panel: null, newComment: null });

/** A list beside the page. On a phone it covers the page. */
export function Panel({
  title,
  buttons,
  foot,
  children,
}: {
  title: string;
  /** Before the one that closes it. */
  buttons?: ReactNode;
  /** Stays below the list. */
  foot?: ReactNode;
  children: ReactNode;
}) {
  const panel = useRef<HTMLElement>(null);
  useKeyboardSpace();
  useEffect(() => panel.current?.focus({ preventScroll: true }), []);
  return (
    <aside
      ref={panel}
      className="panel"
      aria-label={title}
      tabIndex={-1}
      onKeyDown={(event) => event.key === "Escape" && closePanel()}
    >
      <header>
        <h2>{title}</h2>
        {buttons}
        <button type="button" className="icon-button" aria-label="Close" onClick={closePanel}>
          <X aria-hidden="true" size={18} />
        </button>
      </header>
      <div className="panel-body">{children}</div>
      {foot}
    </aside>
  );
}

/** A window in the middle of the screen. */
export function Dialog({
  label,
  className = "",
  onClose = closePanel,
  children,
}: {
  label: string;
  className?: string;
  onClose?: () => void;
  children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);
  return (
    <dialog
      ref={dialog}
      aria-label={label}
      className={`dialog ${className}`}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onPointerDown={(event) => {
        // The darker area around the window counts as the dialog itself.
        if (event.target === event.currentTarget) onClose();
      }}
    >
      {children}
    </dialog>
  );
}
