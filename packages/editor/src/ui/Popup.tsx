import { Check, ChevronRight } from "lucide-react";
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import "./popup.css";

export type Anchor = Element | DOMRect | { x: number; y: number };

const GAP = 6;
const EDGE = 8;

function boxOf(anchor: Anchor): DOMRect {
  if (anchor instanceof Element) return anchor.getBoundingClientRect();
  return anchor instanceof DOMRect ? anchor : new DOMRect(anchor.x, anchor.y, 0, 0);
}

/**
 * Tells the styles how much of the screen the phone's keyboard covers, as --keyboard, so that
 * what stands at the bottom can stay above it.
 */
export function useKeyboardSpace(): void {
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;
    const tell = () => {
      const covered = Math.max(0, innerHeight - viewport.height - viewport.offsetTop);
      document.documentElement.style.setProperty("--keyboard", `${Math.round(covered)}px`);
    };
    tell();
    viewport.addEventListener("resize", tell);
    viewport.addEventListener("scroll", tell);
    return () => {
      viewport.removeEventListener("resize", tell);
      viewport.removeEventListener("scroll", tell);
    };
  }, []);
}

/** A small window beside what was pressed. On a phone it comes up from the bottom instead. */
export function Popup({
  anchor,
  side = "below",
  align = "start",
  label,
  className = "",
  onClose,
  children,
}: {
  anchor: Anchor;
  side?: "below" | "right" | "above";
  /** Which edge of the pressed thing the popup keeps to. */
  align?: "start" | "end";
  label: string;
  className?: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const popup = useRef<HTMLDivElement>(null);
  const layer = useRef<HTMLDivElement>(null);
  // While a window is open, only what is inside it can be used.
  const dialog = anchor instanceof Element ? anchor.closest("dialog") : null;
  useKeyboardSpace();
  useLayoutEffect(() => {
    // Lifts it above the window, which may cut off or move what is inside.
    if (dialog) layer.current?.showPopover();
  }, [dialog]);
  const [place, setPlace] = useState<CSSProperties>({ left: 0, top: 0 });

  useLayoutEffect(() => {
    const element = popup.current;
    if (!element) return;
    const put = () => {
      const box = boxOf(anchor);
      const { offsetWidth: width, offsetHeight: height } = element;
      let x = side === "right" ? box.right + GAP : align === "end" ? box.right - width : box.left;
      let y =
        side === "right" ? box.top : side === "above" ? box.top - height - GAP : box.bottom + GAP;
      if (side === "right" && x + width > innerWidth - EDGE) x = box.left - width - GAP;
      if (side === "below" && y + height > innerHeight - EDGE && box.top - height - GAP > EDGE) {
        y = box.top - height - GAP;
      }
      x = Math.max(EDGE, Math.min(x, innerWidth - width - EDGE));
      y = Math.max(EDGE, Math.min(y, innerHeight - height - EDGE));
      setPlace({ left: x, top: y });
    };
    put();
    const observer = new ResizeObserver(put);
    observer.observe(element);
    window.addEventListener("resize", put);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", put);
    };
  }, [anchor, side, align]);

  useEffect(() => {
    const before = document.activeElement;
    const element = popup.current;
    if (element && !element.contains(before)) {
      (element.querySelector<HTMLElement>("[data-autofocus]") ?? element).focus({
        preventScroll: true,
      });
    }
    return () => {
      // Give the focus back, unless something else has taken it.
      const isLost =
        document.activeElement === document.body || element?.contains(document.activeElement);
      if (isLost && before instanceof HTMLElement) before.focus({ preventScroll: true });
    };
  }, []);

  return createPortal(
    <div
      ref={layer}
      popover={dialog ? "manual" : undefined}
      className="popup-layer"
      // Clicks here belong to the popup, also for the parts of the page around it in React's tree.
      onClick={(event) => event.stopPropagation()}
      onPointerDown={(event) => {
        event.stopPropagation();
        if (event.target === event.currentTarget) onClose();
      }}
      onKeyDown={(event) => {
        event.stopPropagation();
        if (event.key === "Escape") onClose();
      }}
    >
      <div
        ref={popup}
        role="dialog"
        aria-label={label}
        tabIndex={-1}
        className={`popup ${className}`}
        style={place}
      >
        {children}
      </div>
    </div>,
    dialog ?? document.body,
  );
}

export type MenuEntry =
  | {
      label: string;
      icon?: ReactNode;
      keys?: string;
      detail?: string;
      isOn?: boolean;
      /** Shows a switch and keeps the menu open. */
      isSwitch?: boolean;
      isDanger?: boolean;
      opens?: boolean;
      run: (row: Element) => void;
    }
  | { title: string }
  | "line";

/** Moves between rows with the arrow keys. */
export function moveFocus(event: KeyboardEvent<HTMLElement>, rows = "[data-row]") {
  if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
  const all = [...event.currentTarget.querySelectorAll<HTMLElement>(rows)];
  if (all.length === 0) return;
  event.preventDefault();
  const at = all.indexOf(document.activeElement as HTMLElement);
  const next = event.key === "ArrowDown" ? at + 1 : at === -1 ? -1 : at - 1 + all.length;
  all.at(next % all.length)?.focus();
}

export function MenuList({ entries, onClose }: { entries: MenuEntry[]; onClose: () => void }) {
  return (
    <div className="menu" role="menu" onKeyDown={moveFocus}>
      {entries.map((entry, i) => {
        if (entry === "line") return <hr key={i} />;
        if ("title" in entry) {
          return (
            <p key={entry.title} className="menu-title">
              {entry.title}
            </p>
          );
        }
        const { label, icon, keys, detail, isOn, isSwitch, isDanger, opens, run } = entry;
        return (
          <button
            key={label}
            type="button"
            role={isOn === undefined ? "menuitem" : "menuitemcheckbox"}
            aria-checked={isOn}
            data-row
            data-danger={isDanger}
            className="menu-row"
            onPointerEnter={(event) => {
              if (event.pointerType === "mouse") event.currentTarget.focus({ preventScroll: true });
            }}
            onClick={(event) => {
              run(event.currentTarget);
              if (!isSwitch && !opens) onClose();
            }}
          >
            {icon}
            <span className="menu-label">{label}</span>
            {detail && <span className="menu-detail">{detail}</span>}
            {keys && <kbd>{keys}</kbd>}
            {isSwitch && <span className="switch" data-on={isOn} />}
            {isOn && !isSwitch && <Check aria-hidden="true" size={16} />}
            {opens && <ChevronRight aria-hidden="true" size={16} className="menu-more" />}
          </button>
        );
      })}
    </div>
  );
}

export function Menu({
  entries,
  ...popup
}: Omit<Parameters<typeof Popup>[0], "children"> & { entries: MenuEntry[] }) {
  return (
    <Popup {...popup}>
      <MenuList entries={entries} onClose={popup.onClose} />
    </Popup>
  );
}
