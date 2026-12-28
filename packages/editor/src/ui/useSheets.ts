import { useCallback, useEffect, useRef, useState } from "react";
import type { SheetName } from "./PhoneToolbar";

/** What a sheet acts on: the selected text, or one block chosen when it opened. */
export type OpenSheet = { name: SheetName; target: "selection" | "block"; blockId: string };

const isSheetEntry = () =>
  (history.state as { motionSheet?: boolean } | null)?.motionSheet === true;

/** One open sheet at a time, which the phone's Back button closes. */
export function useSheets() {
  const [sheet, setSheet] = useState<OpenSheet | null>(null);
  const isOpen = useRef(false);
  const isGoingBack = useRef(false);

  const open = useCallback((next: OpenSheet) => {
    isOpen.current = true;
    if (!isGoingBack.current && !isSheetEntry()) history.pushState({ motionSheet: true }, "");
    setSheet(next);
  }, []);

  const close = useCallback(() => {
    if (!isOpen.current) return;
    isOpen.current = false;
    setSheet(null);
    if (!isGoingBack.current && isSheetEntry()) {
      isGoingBack.current = true;
      history.back();
    }
  }, []);

  useEffect(() => {
    const onPopState = () => {
      if (!isGoingBack.current) {
        isOpen.current = false;
        setSheet(null);
        return;
      }
      isGoingBack.current = false;
      // A sheet opened again before the browser finished going back.
      if (isOpen.current) history.pushState({ motionSheet: true }, "");
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  return { sheet, open, close };
}
