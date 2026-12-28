import {
  BlockNoteSchema,
  createHeadingBlockSpec,
  defaultBlockSpecs,
  defaultInlineContentSpecs,
} from "@blocknote/core";
import { createCalloutBlockSpec } from "./blocks/Callout";
import { codeBlockSpec } from "./blocks/Code";
import { createDatabaseBlockSpec } from "./blocks/Database";
import { mentionSpec } from "./blocks/Mention";
import { createPageBlockSpec } from "./blocks/Page";

const {
  paragraph,
  bulletListItem,
  numberedListItem,
  checkListItem,
  toggleListItem,
  quote,
  table,
  divider,
  image,
  video,
  audio,
  file,
} = defaultBlockSpecs;

/** Every block a Motion page can contain. */
export const motionSchema = BlockNoteSchema.create({
  blockSpecs: {
    paragraph,
    heading: createHeadingBlockSpec({ levels: [1, 2, 3], allowToggleHeadings: false }),
    bulletListItem,
    numberedListItem,
    checkListItem,
    toggleListItem,
    quote,
    callout: createCalloutBlockSpec(),
    codeBlock: codeBlockSpec,
    table,
    divider,
    image,
    video,
    audio,
    file,
    page: createPageBlockSpec(),
    database: createDatabaseBlockSpec(),
  },
  inlineContentSpecs: { ...defaultInlineContentSpecs, mention: mentionSpec },
});

export type MotionEditorInstance = typeof motionSchema.BlockNoteEditor;
export type MotionBlock = typeof motionSchema.Block;
export type MotionPartialBlock = typeof motionSchema.PartialBlock;
