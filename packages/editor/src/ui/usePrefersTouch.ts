import { useSyncExternalStore } from "react";

const query = () => window.matchMedia("(pointer: coarse)");

function subscribe(onChange: () => void) {
  const media = query();
  media.addEventListener("change", onChange);
  return () => media.removeEventListener("change", onChange);
}

/** True on phones and tablets, where a finger is the main pointer. */
export function usePrefersTouch(): boolean {
  return useSyncExternalStore(subscribe, () => query().matches);
}
