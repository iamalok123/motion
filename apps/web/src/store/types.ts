import type { PageId } from "@motion/core";

export { PROPERTY_TYPES } from "@motion/core";
export type {
  CommentRecord,
  Database,
  FilterRule,
  Option,
  PageFont,
  PageId,
  PageRecord,
  Property,
  PropertyType,
  SortRule,
  Value,
  View,
} from "@motion/core";

export type StoredDoc = {
  id: PageId;
  version: number;
  blocks: object[];
  /**
   * The text as it is merged with other devices, a Yjs state. `blocks` is what it says.
   * Missing in pages from before syncing until they are opened, changed or sent.
   */
  state?: Uint8Array;
  /** From before texts were merged: the browser tab that saved it. */
  by?: string;
};
/** The account this device keeps its notes equal with. */
export type Account = { id: string; email: string; name: string };
export type StoredFile = { id: string; blob: Blob; name: string };

export type Source = { id: PageId; title: string };
export type ChatMessage = {
  role: "user" | "assistant";
  text: string;
  /** Which pages this question may use, when that is not the person's usual choice. */
  look?: "all";
  /** The pages that were sent with the question, in the order of their numbers. */
  sources?: Source[];
  model?: string;
  /** Why the answer is missing or incomplete. */
  problem?: string;
};
export type ChatRecord = {
  id: string;
  title: string;
  updatedAt: number;
  /** The page that was open when the first question was asked. */
  pageId: PageId | null;
  messages: ChatMessage[];
};
