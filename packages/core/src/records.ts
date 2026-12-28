export type PageId = string;

export const PROPERTY_TYPES = [
  "text",
  "number",
  "select",
  "multiSelect",
  "status",
  "date",
  "checkbox",
  "url",
  "email",
  "phone",
  "created",
  "edited",
] as const;
export type PropertyType = (typeof PROPERTY_TYPES)[number];

export type Option = { id: string; name: string; color: string };
export type Property = { id: string; name: string; type: PropertyType; options?: Option[] };

/** Choices are stored by their id, dates as 2026-12-27. */
export type Value = string | number | boolean | string[] | null;

export type FilterRule = {
  id: string;
  /** A property's id, or "title". */
  by: string;
  test:
    "contains" | "is" | "isNot" | "isEmpty" | "isNotEmpty" | "before" | "after" | "more" | "less";
  value: Value;
};
export type SortRule = { by: string; descending: boolean };

export type View = {
  id: string;
  name: string;
  type: "table" | "board" | "list";
  filters: FilterRule[];
  sorts: SortRule[];
  groupBy?: string;
  hidden: string[];
  widths: Record<string, number>;
};

export type Database = { properties: Property[]; views: View[] };

export type PageFont = "default" | "serif" | "mono";

export type PageRecord = {
  id: PageId;
  /** The page or database around this one. Rows of a database are pages inside it. */
  parentId: PageId | null;
  position: string;
  title: string;
  icon: string | null;
  /** "color:blue" or "file:<id>". */
  cover: string | null;
  coverY?: number;
  createdAt: number;
  updatedAt: number;
  visitedAt: number | null;
  favourite: string | null;
  trashedAt: number | null;
  font?: PageFont;
  isWide?: boolean;
  isSmall?: boolean;
  isLocked?: boolean;
  /** Also for every page inside this one. */
  isHiddenFromAi?: boolean;
  /** Present when the page is a database. */
  database?: Database;
  /** Present when the page is a row. */
  values?: Record<string, Value>;
  /** The page's words, for search. */
  text?: string;
};

export type CommentRecord = {
  id: string;
  pageId: PageId;
  /** Absent for a comment about the whole page. */
  blockId?: string;
  /** What the block said when the comment was written. */
  about?: string;
  /** The first comment of the discussion this one answers. */
  threadId?: string;
  body: string;
  createdAt: number;
  editedAt?: number;
  resolvedAt?: number;
};
