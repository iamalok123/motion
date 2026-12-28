import { TextSelection } from "prosemirror-state";
import { describe, expect, it } from "vitest";
import {
  caretOf,
  isSyncing,
  syncEditor,
  type MotionBlock,
  type MotionEditorInstance,
} from "../src";
import { createTestEditor } from "./createTestEditor";

const start = () =>
  createTestEditor([
    { id: "a", type: "paragraph", content: "first" },
    { id: "b", type: "paragraph", content: "second", children: [{ id: "c", content: "inside" }] },
    { id: "d", type: "checkListItem", content: "task" },
  ]);

const copy = (editor: MotionEditorInstance) => structuredClone(editor.document) as MotionBlock[];
const line = (id: string, text: string) =>
  ({
    id,
    type: "paragraph",
    props: { backgroundColor: "default", textColor: "default", textAlignment: "left" },
    content: text ? [{ type: "text", text, styles: {} }] : [],
    children: [],
  }) as MotionBlock;

function putCaret(editor: MotionEditorInstance, id: string, offset: number) {
  editor.transact((tr) => {
    tr.doc.descendants((node, pos) => {
      if (node.attrs.id === id) tr.setSelection(TextSelection.create(tr.doc, pos + 2 + offset));
    });
  });
}

function change(editor: MotionEditorInstance, edit: (blocks: MotionBlock[]) => MotionBlock[]) {
  const wanted = edit(copy(editor));
  expect(syncEditor(editor, wanted)).toBe(true);
  expect(editor.document).toEqual(wanted);
}

describe("changes from another device", () => {
  it.each<[string, (blocks: MotionBlock[]) => MotionBlock[]]>([
    ["a new line", ([a, b, d]) => [a, line("n", "new"), b, d] as MotionBlock[]],
    ["a removed line", ([a, , d]) => [a, d] as MotionBlock[]],
    ["another order", ([a, b, d]) => [d, a, b] as MotionBlock[]],
    ["a line moved inside", ([a, b, d]) => [{ ...a, children: [d] }, b] as MotionBlock[]],
    [
      "a line moved out",
      ([a, b, d]) => [a, { ...b, children: [] }, ...(b?.children ?? []), d] as MotionBlock[],
    ],
    ["everything replaced", () => [line("x", "x"), line("y", "")]],
    [
      "a checked task",
      ([a, b, d]) => [a, b, { ...d, props: { ...d?.props, checked: true } }] as MotionBlock[],
    ],
  ])("show %s", (_, edit) => {
    change(start(), edit);
  });

  it("leave the caret at the same letter when they are above it or after it", () => {
    const editor = start();
    putCaret(editor, "b", 3);
    change(editor, ([a, b, d]) => {
      const more = { ...b, content: line("b", "second one").content };
      return [line("n", "above"), a, more, d] as MotionBlock[];
    });
    expect(caretOf(editor)).toEqual({ id: "b", offset: 3 });
  });

  it("put the caret where the caller knows it belongs", () => {
    const editor = start();
    putCaret(editor, "a", 3);
    const [, ...others] = copy(editor);
    syncEditor(editor, [line("a", "a first one"), ...others], { id: "a", offset: 5 });
    expect(caretOf(editor)).toEqual({ id: "a", offset: 5 });
  });

  it("keep the caret when its line becomes a heading, or moves", () => {
    const editor = start();
    putCaret(editor, "a", 2);
    change(editor, ([a, b, d]) => {
      const heading = {
        ...a,
        type: "heading",
        props: { ...a?.props, level: 1 },
      };
      return [heading, b, d] as unknown as MotionBlock[];
    });
    expect(caretOf(editor)).toEqual({ id: "a", offset: 2 });
    change(editor, ([a, b, d]) => [b, d, a] as MotionBlock[]);
    expect(caretOf(editor)).toEqual({ id: "a", offset: 2 });
  });

  it("are not taken back by undo, which still works for one's own", () => {
    const editor = start();
    editor.updateBlock("a", { content: "mine" });
    change(editor, ([a, b, d]) => [a, b, { ...d, ...line("d", "theirs") }] as MotionBlock[]);
    editor.undo();
    const text = JSON.stringify(editor.document);
    expect(text).toContain("first");
    expect(text).toContain("theirs");
  });

  it("can be told apart from typing, and do nothing when nothing differs", () => {
    const editor = start();
    const seen: boolean[] = [];
    editor.onChange(() => void seen.push(isSyncing(editor)));
    syncEditor(editor, copy(editor));
    expect(seen).toEqual([]);
    change(editor, (blocks) => blocks.slice(1));
    editor.updateBlock("b", { content: "typed" });
    expect(seen).toEqual([true, false]);
  });
});
