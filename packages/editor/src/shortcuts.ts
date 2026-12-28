import { createExtension } from "@blocknote/core";
import { duplicateBlock, startUndoStep } from "./commands";
import type { MotionEditorInstance } from "./schema";

/** Shortcuts that BlockNote does not have, or uses for something else. */
export const motionShortcuts = createExtension({
  key: "motion-shortcuts",
  // BlockNote makes a quote from ">", as Markdown does.
  runsBefore: ["quote-block-shortcuts"],
  inputRules: [{ find: /^>\s$/, replace: () => ({ type: "toggleListItem", props: {} }) }],
  keyboardShortcuts: {
    "Mod-d": ({ editor }) => {
      // The schema is Motion's: this extension is only used by createMotionEditor.
      const motionEditor = editor as unknown as MotionEditorInstance;
      startUndoStep(motionEditor);
      duplicateBlock(motionEditor, motionEditor.getTextCursorPosition().block.id);
      return true;
    },
  },
});
