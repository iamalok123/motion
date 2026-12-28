import { expect, test } from "vitest";
import type { MotionEditorInstance } from "../src";
import {
  activeColor,
  addBlock,
  applyColor,
  BLOCK_CHOICES,
  changeTable,
  choiceOf,
  clearFormatting,
  deleteBlock,
  duplicateBlock,
  leaveCode,
  moveBlock,
  moveBlockToIndex,
  startUndoStep,
  toggleList,
  turnInto,
} from "../src/commands";
import { createTestEditor } from "./createTestEditor";

function choice(label: string) {
  const found = BLOCK_CHOICES.find((item) => item.label === label);
  if (!found) throw new Error(`No choice called ${label}`);
  return found;
}

function text(block: { content?: unknown }): string {
  return Array.isArray(block.content)
    ? block.content.map((part: { text?: string }) => part.text ?? "").join("")
    : "";
}

const texts = (editor: MotionEditorInstance) => editor.document.map(text);
const types = (editor: MotionEditorInstance) => editor.document.map((block) => block.type);
const cursorBlock = (editor: MotionEditorInstance) => editor.getTextCursorPosition().block;

const abc = () =>
  createTestEditor([
    { id: "a", type: "paragraph", content: "A" },
    { id: "b", type: "paragraph", content: "B" },
    { id: "c", type: "paragraph", content: "C" },
  ]);

test("the choices are listed in order", () => {
  expect(BLOCK_CHOICES.map((item) => item.label)).toEqual([
    "Text",
    "Heading 1",
    "Heading 2",
    "Heading 3",
    "Bulleted list",
    "Numbered list",
    "To-do list",
    "Toggle list",
    "Callout",
    "Quote",
    "Table",
    "Divider",
    "Code",
  ]);
});

test.each(BLOCK_CHOICES.map((item) => item.label))("%s can be added and undone", (label) => {
  const editor = createTestEditor([{ id: "a", type: "paragraph", content: "A" }]);
  editor.setTextCursorPosition("a", "end");
  addBlock(editor, choice(label));
  expect(editor.document[1]?.type).toBe(choice(label).type);
  editor.undo();
  expect(texts(editor)[0]).toBe("A");
  expect(types(editor)).not.toContain(label === "Text" ? "divider" : choice(label).type);
});

test("adding to an empty text block changes that block", () => {
  const editor = createTestEditor([
    { id: "a", type: "paragraph" },
    { id: "b", type: "paragraph", content: "B" },
  ]);
  editor.setTextCursorPosition("a");
  addBlock(editor, choice("Heading 1"));
  expect(editor.document).toHaveLength(2);
  expect(editor.document[0]).toMatchObject({ type: "heading", props: { level: 1 } });
  expect(cursorBlock(editor).id).toBe(editor.document[0]?.id);
});

test("adding after text puts the cursor in the new block", () => {
  const editor = abc();
  editor.setTextCursorPosition("a", "end");
  addBlock(editor, choice("Quote"));
  expect(types(editor)).toEqual(["paragraph", "quote", "paragraph", "paragraph"]);
  expect(cursorBlock(editor).type).toBe("quote");
});

test.each(["Divider", "Table"])("%s at the end is followed by somewhere to type", (label) => {
  const editor = createTestEditor([{ id: "a", type: "paragraph", content: "A" }]);
  editor.setTextCursorPosition("a", "end");
  addBlock(editor, choice(label));
  expect(editor.document.at(-1)).toMatchObject({ type: "paragraph", content: [] });
});

test("after adding a divider the cursor is below it", () => {
  const editor = abc();
  editor.setTextCursorPosition("a", "end");
  addBlock(editor, choice("Divider"));
  expect(cursorBlock(editor).id).toBe("b");
});

test("turning into a heading keeps text and formatting", () => {
  const editor = createTestEditor([
    {
      id: "a",
      type: "paragraph",
      content: [
        { type: "text", text: "plain ", styles: {} },
        { type: "text", text: "bold", styles: { bold: true } },
      ],
    },
  ]);
  editor.setTextCursorPosition("a");
  turnInto(editor, choice("Heading 2"));
  expect(editor.document[0]).toMatchObject({
    type: "heading",
    props: { level: 2 },
    content: [
      { text: "plain ", styles: {} },
      { text: "bold", styles: { bold: true } },
    ],
  });
});

test("turning into changes every selected block", () => {
  const editor = abc();
  editor.setSelection("a", "c");
  turnInto(editor, choice("Bulleted list"));
  expect(types(editor).slice(0, 3)).toEqual(Array(3).fill("bulletListItem"));
  editor.undo();
  expect(types(editor).slice(0, 3)).toEqual(Array(3).fill("paragraph"));
});

test.each(["Divider", "Table"])("text cannot be turned into %s", (label) => {
  const editor = abc();
  editor.setTextCursorPosition("a");
  turnInto(editor, choice(label));
  expect(types(editor).slice(0, 3)).toEqual(Array(3).fill("paragraph"));
  expect(texts(editor).slice(0, 3)).toEqual(["A", "B", "C"]);
});

test("a table is left alone by turn into", () => {
  const editor = tableEditor();
  turnInto(editor, choice("Heading 1"));
  expect(editor.document[0]?.type).toBe("table");
});

test("pressing a list control twice returns to text", () => {
  const editor = abc();
  editor.setTextCursorPosition("a");
  toggleList(editor, "checkListItem");
  expect(editor.document[0]?.type).toBe("checkListItem");
  toggleList(editor, "checkListItem");
  expect(editor.document[0]?.type).toBe("paragraph");
});

test("duplicating copies children with new IDs", () => {
  const editor = createTestEditor([
    {
      id: "a",
      type: "paragraph",
      content: "A",
      children: [{ id: "a1", type: "paragraph", content: "A1" }],
    },
    { id: "b", type: "paragraph", content: "B" },
  ]);
  duplicateBlock(editor, "a");
  expect(texts(editor).slice(0, 3)).toEqual(["A", "A", "B"]);
  const copy = editor.document[1];
  expect(copy?.children.map(text)).toEqual(["A1"]);
  expect(copy?.id).not.toBe("a");
  expect(copy?.children[0]?.id).not.toBe("a1");
});

test("deleting the only block leaves an empty one with the cursor", () => {
  const editor = createTestEditor([{ id: "a", type: "heading", content: "A" }]);
  deleteBlock(editor, editor.document[0]?.id ?? "");
  for (const extra of editor.document.slice(1)) deleteBlock(editor, extra.id);
  expect(editor.document).toHaveLength(1);
  expect(editor.document[0]).toMatchObject({ type: "paragraph", content: [] });
  expect(cursorBlock(editor).id).toBe(editor.document[0]?.id);
});

test("deleting a parent removes its children, and one undo restores all", () => {
  const editor = createTestEditor([
    {
      id: "a",
      type: "paragraph",
      content: "A",
      children: [{ id: "a1", type: "paragraph", content: "A1" }],
    },
    { id: "b", type: "paragraph", content: "B" },
  ]);
  const before = structuredClone(editor.document);
  deleteBlock(editor, "a");
  expect(editor.getBlock("a1")).toBeUndefined();
  expect(texts(editor)[0]).toBe("B");
  editor.undo();
  expect(editor.document).toEqual(before);
});

test.each([
  ["a", 2, ["B", "C", "A"]],
  ["c", 0, ["C", "A", "B"]],
  ["b", 1, ["A", "B", "C"]],
  ["b", -1, ["B", "A", "C"]],
  ["a", 99, ["B", "C", "A"]],
] as const)("moving %s to %i", (id, index, expected) => {
  const editor = abc();
  moveBlockToIndex(editor, id, index);
  expect(texts(editor).slice(0, 3)).toEqual(expected);
  expect(editor.getBlock(id)).toBeDefined();
  if (expected.join("") !== "ABC") {
    editor.undo();
    expect(texts(editor).slice(0, 3)).toEqual(["A", "B", "C"]);
  }
});

test("a nested block moves among its own siblings", () => {
  const editor = createTestEditor([
    {
      id: "p",
      type: "paragraph",
      content: "P",
      children: [
        { id: "x", type: "paragraph", content: "X" },
        { id: "y", type: "paragraph", content: "Y" },
      ],
    },
  ]);
  moveBlockToIndex(editor, "x", 1);
  expect(editor.getBlock("p")?.children.map(text)).toEqual(["Y", "X"]);
});

test("moving the first block up does nothing", () => {
  const editor = abc();
  editor.setTextCursorPosition("a");
  editor.moveBlocksUp();
  expect(texts(editor).slice(0, 3)).toEqual(["A", "B", "C"]);
});

function tableEditor() {
  const editor = createTestEditor([
    {
      id: "t",
      type: "table",
      content: { type: "tableContent", rows: [{ cells: ["1", "2"] }, { cells: ["3", "4"] }] },
    },
    { id: "after", type: "paragraph", content: "after" },
  ]);
  editor.setTextCursorPosition("t", "start");
  return editor;
}

function cells(editor: MotionEditorInstance): string[][] {
  const table = editor.getBlock("t");
  if (table?.type !== "table") throw new Error("The table is gone");
  return table.content.rows.map((row) =>
    row.cells.map((cell) => text(Array.isArray(cell) ? { content: cell } : cell)),
  );
}

test.each([
  [
    "addRow",
    [
      ["1", "2"],
      ["", ""],
      ["3", "4"],
    ],
  ],
  [
    "addColumn",
    [
      ["1", "", "2"],
      ["3", "", "4"],
    ],
  ],
  ["deleteRow", [["3", "4"]]],
  ["deleteColumn", [["2"], ["4"]]],
] as const)("table: %s", (change, expected) => {
  const editor = tableEditor();
  expect(changeTable(editor, change)).toBe(true);
  expect(cells(editor)).toEqual(expected);
});

test("table changes need a table", () => {
  const editor = abc();
  editor.setTextCursorPosition("a");
  expect(changeTable(editor, "addRow")).toBe(false);
});

test("turning into reaches nested blocks, but not unselected parents", () => {
  const editor = createTestEditor([
    {
      id: "p",
      type: "paragraph",
      content: "P",
      children: [
        { id: "x", type: "paragraph", content: "X" },
        { id: "y", type: "paragraph", content: "Y" },
      ],
    },
  ]);
  editor.setTextCursorPosition("x");
  turnInto(editor, choice("Quote"));
  expect(editor.getBlock("p")?.type).toBe("paragraph");
  expect(editor.getBlock("x")?.type).toBe("quote");
  expect(editor.getBlock("y")?.type).toBe("paragraph");
  editor.setSelection("x", "y");
  turnInto(editor, choice("To-do list"));
  expect(editor.getBlock("p")?.type).toBe("paragraph");
  expect(editor.getBlock("y")?.type).toBe("checkListItem");
});

test("leaving code moves to a text block below", () => {
  const editor = createTestEditor([
    { id: "code", type: "codeBlock", content: "let a = 1;" },
    { id: "h", type: "heading", content: "H" },
  ]);
  editor.setTextCursorPosition("code", "end");
  leaveCode(editor);
  expect(types(editor).slice(0, 3)).toEqual(["codeBlock", "paragraph", "heading"]);
  expect(cursorBlock(editor).id).toBe(editor.document[1]?.id);
});

test("the cursor stays with a moved block", () => {
  const editor = abc();
  editor.setTextCursorPosition("a", "end");
  moveBlockToIndex(editor, "a", 2);
  expect(cursorBlock(editor).id).toBe("a");
  editor.setTextCursorPosition("b", "end");
  moveBlockToIndex(editor, "a", 0);
  expect(cursorBlock(editor).id).toBe("b");
});

const lines = (...content: string[]) =>
  content.map((text) => ({ id: text, type: "paragraph" as const, content: text }));
const type = (editor: MotionEditorInstance, letters: string) =>
  editor.transact((tr) => tr.insertText(letters));

test.each([
  ["up", ["Bxx", "A", "C"]],
  ["down", ["A", "C", "Bxx"]],
] as const)("typing continues in a block after it moves %s", (direction, expected) => {
  const editor = createTestEditor(lines("A", "B", "C"));
  editor.setTextCursorPosition("B", "end");
  moveBlock(editor, "B", direction);
  type(editor, "xx");
  expect(texts(editor).filter(Boolean)).toEqual(expected);
});

test("moving a block keeps the exact place of the cursor", () => {
  const editor = createTestEditor(lines("one", "hello"));
  editor.setTextCursorPosition("hello", "start");
  editor._tiptapEditor.commands.setTextSelection(editor.prosemirrorState.selection.from + 2);
  moveBlock(editor, "hello", "up");
  type(editor, "-");
  expect(texts(editor)[0]).toBe("he-llo");
});

test("moving another block leaves the cursor alone", () => {
  const editor = createTestEditor(lines("A", "B", "C"));
  editor.setTextCursorPosition("A", "end");
  moveBlock(editor, "C", "up");
  type(editor, "x");
  expect(texts(editor).filter(Boolean)).toEqual(["Ax", "C", "B"]);
});

const DIVIDER = { type: "divider" as const };

test.each([
  ["before a divider", [...lines("x"), DIVIDER], ["paragraph:new", "divider:"]],
  ["after a divider", [DIVIDER, ...lines("x")], ["divider:", "paragraph:new"]],
  [
    "between dividers",
    [DIVIDER, ...lines("x"), DIVIDER],
    ["divider:", "paragraph:new", "divider:"],
  ],
  ["below text", lines("A", "x"), ["paragraph:Anew"]],
  ["above text", lines("x", "B"), ["paragraph:newB"]],
])("typing works after deleting a block %s", (_name, blocks, expected) => {
  const editor = createTestEditor(blocks);
  editor.setTextCursorPosition("x", "end");
  deleteBlock(editor, "x");
  type(editor, "new");
  const found = editor.document.map((block) => `${block.type}:${text(block)}`);
  expect(found.slice(0, expected.length)).toEqual(expected);
});

test("typing works after deleting the only block inside another", () => {
  const editor = createTestEditor([
    { type: "paragraph", content: "parent", children: lines("x") },
    DIVIDER,
  ]);
  editor.setTextCursorPosition("x", "end");
  deleteBlock(editor, "x");
  type(editor, "!");
  expect(texts(editor)[0]).toBe("parent!");
});

test("undo after a command keeps the text typed just before it", () => {
  const editor = createTestEditor(lines("a"));
  editor.setTextCursorPosition("a", "end");
  type(editor, "bc");
  startUndoStep(editor);
  toggleList(editor, "checkListItem");
  editor.undo();
  expect(editor.document[0]).toMatchObject({ type: "paragraph" });
  expect(texts(editor)[0]).toBe("abc");
});

test("only web, email and phone links are kept in pasted text", () => {
  const editor = createTestEditor(lines("a"));
  const link = (href: string) => `<a href="${href}">x</a>`;
  const hrefs = [
    "https://a.example/",
    "mailto:a@b.example",
    "tel:123",
    "ftp://a.example/",
    "sms:1",
  ];
  const [block] = editor.tryParseHTMLToBlocks(`<p>${hrefs.map(link).join(" and ")}</p>`);
  const found = JSON.stringify(block);
  expect(hrefs.filter((href) => found.includes(href))).toEqual(hrefs.slice(0, 3));
});

test("choiceOf names the kind of a block, including its heading level", () => {
  const editor = createTestEditor([
    { type: "heading", props: { level: 2 }, content: "A" },
    { type: "checkListItem", content: "B" },
  ]);
  expect(editor.document.map((block) => choiceOf(block)?.id)).toEqual(["heading2", "todoList"]);
});

test("a colour can be given to one block and taken away", () => {
  const editor = abc();
  applyColor(editor, "backgroundColor", "blue", "b");
  expect(activeColor(editor, "backgroundColor", "b")).toBe("blue");
  expect(activeColor(editor, "backgroundColor", "a")).toBe("default");
  applyColor(editor, "backgroundColor", "default", "b");
  expect(activeColor(editor, "backgroundColor", "b")).toBe("default");
});

test("clearFormatting removes every style from the selected text", () => {
  const editor = createTestEditor([
    {
      id: "a",
      type: "paragraph",
      content: [
        { type: "text", text: "one", styles: { bold: true, textColor: "red" } },
        { type: "text", text: "two", styles: { code: true } },
      ],
    },
    { id: "b", type: "paragraph", content: "B" },
  ]);
  editor.setSelection("a", "b");
  clearFormatting(editor);
  expect(editor.getBlock("a")?.content).toEqual([{ type: "text", text: "onetwo", styles: {} }]);
});
