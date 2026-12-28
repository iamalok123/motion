import { useEffect, useRef, useSyncExternalStore } from "react";

type Toast = { text: string; action?: { label: string; run: () => void } };

let toast: Toast | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();

function set(next: Toast | null) {
  toast = next;
  for (const listener of listeners) listener();
}

/** A short message at the bottom, such as "Moved to Trash", with a way back. */
export function say(text: string, action?: Toast["action"], time = action ? 7000 : 3000): void {
  clearTimeout(timer);
  set({ text, action });
  timer = setTimeout(() => set(null), time);
}

export function Toasts() {
  const now = useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => toast,
  );
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const element = box.current;
    if (!element?.showPopover) return;
    // Shown again, so that it is above a window that opened after it.
    if (now && document.querySelector("dialog[open]")) element.hidePopover();
    if (!element.matches(":popover-open")) element.showPopover();
  }, [now]);
  return (
    <div ref={box} role="status" popover="manual" className="toasts">
      {now && (
        <div className="toast" key={now.text}>
          {now.text}
          {now.action && (
            <button
              type="button"
              onClick={() => {
                now.action?.run();
                set(null);
              }}
            >
              {now.action.label}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
