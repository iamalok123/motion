import { BlockNoteEditor } from "@blocknote/core";
import { en } from "@blocknote/core/locales";
import { codeColours } from "./code/highlight";
import { isAllowedLink } from "./links";
import { motionSchema, type MotionEditorInstance, type MotionPartialBlock } from "./schema";
import { blockSelection } from "./selection/chosen";
import { motionShortcuts } from "./shortcuts";

const dictionary = {
  ...en,
  placeholders: {
    ...en.placeholders,
    default: "Write something, or press ‘/’ for commands…",
    checkListItem: "To-do",
  },
  suggestion_menu: { ...en.suggestion_menu, no_items_title: "No results" },
};

/** Where images and files are kept. */
export type FileStore = {
  /** Returns a link that a page can hold. */
  keep: (file: File) => Promise<string>;
  /** Turns such a link into an address the browser can show. */
  addressOf: (link: string) => Promise<string>;
};

/** Throws if `blocks` contains something the schema does not know. */
export function createMotionEditor(
  blocks?: MotionPartialBlock[],
  files?: FileStore,
): MotionEditorInstance {
  return BlockNoteEditor.create({
    schema: motionSchema,
    initialContent: blocks,
    links: { isValidLink: isAllowedLink },
    dictionary,
    extensions: [motionShortcuts, codeColours, blockSelection],
    uploadFile: files?.keep,
    resolveFileUrl: files?.addressOf,
  });
}

/** The page as Markdown. Some looks, such as colours, have no place in it. */
export function blocksToMarkdown(blocks: object[]): string {
  const editor = createMotionEditor(blocks as MotionPartialBlock[]);
  return editor.blocksToMarkdownLossy();
}
