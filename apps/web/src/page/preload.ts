import type { PageId } from "../store/types";

const loadPages = () => import("./docs");

let timer: ReturnType<typeof setTimeout> | undefined;

/** Reads a page before it is asked for, once the pointer rests on its link. */
export function preloadPage(id: PageId): void {
  clearTimeout(timer);
  timer = setTimeout(() => void loadPages().then(({ preloadDoc }) => preloadDoc(id)), 65);
}
