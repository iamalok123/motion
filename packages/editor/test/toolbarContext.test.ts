import { TextSelection } from "prosemirror-state";
import { expect, test } from "vitest";
import { getToolbarContext } from "../src/toolbarContext";
import { createTestEditor } from "./createTestEditor";

function setup() {
  return createTestEditor([
    { id: "p", type: "paragraph", content: "words" },
    { id: "code", type: "codeBlock", content: "let a = 1;" },
    {
      id: "t",
      type: "table",
      content: { type: "tableContent", rows: [{ cells: ["one", "two"] }] },
    },
  ]);
}

/** Selects two letters after the cursor. */
function selectTwoLetters(editor: ReturnType<typeof setup>) {
  editor.transact((tr) => {
    const { from } = tr.selection;
    tr.setSelection(TextSelection.create(tr.doc, from, from + 2));
  });
}

test.each([
  ["p", "text", "selection"],
  ["code", "code", "code"],
  ["t", "table", "table"],
])("in %s: %s with a cursor, %s with selected text", (id, withCursor, withSelection) => {
  const editor = setup();
  editor.setTextCursorPosition(id, "start");
  expect(getToolbarContext(editor)).toBe(withCursor);
  selectTwoLetters(editor);
  expect(getToolbarContext(editor)).toBe(withSelection);
});
