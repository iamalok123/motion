import { isInTable } from "prosemirror-tables";
import type { MotionEditorInstance } from "./schema";

export type ToolbarContext = "text" | "selection" | "table" | "code";

export function getToolbarContext(editor: MotionEditorInstance): ToolbarContext {
  const state = editor.prosemirrorState;
  if (isInTable(state)) return "table";
  if (editor.getTextCursorPosition().block.type === "codeBlock") return "code";
  return state.selection.empty ? "text" : "selection";
}
