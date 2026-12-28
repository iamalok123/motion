import type { PageId } from "./types";

/** Only the id finds the page, so old links work after a rename. */
export function addressOf(id: PageId, title: string): string {
  const words = title
    .normalize("NFKD")
    .replace(/[^A-Za-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
  return `/p/${words && `${words}-`}${id.replaceAll("-", "")}`;
}

export function pageIn(path: string): PageId | null {
  const hex = /^\/p\/(?:.*-)?([0-9a-f]{32})$/.exec(path)?.[1];
  return hex ? hex.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, "$1-$2-$3-$4-$5") : null;
}
