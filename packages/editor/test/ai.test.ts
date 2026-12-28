import { describe, expect, it, vi } from "vitest";
import { applyAnswer, targetOf } from "../src/ai/apply";
import { markdownToBlocks } from "../src/ai/markdown";
import { createTestEditor } from "./createTestEditor";

// jsdom draws nothing, and the editor asks where the cursor is.
Range.prototype.getClientRects = () => [] as unknown as DOMRectList;
Range.prototype.getBoundingClientRect = () => new DOMRect();
Element.prototype.getClientRects = () => [new DOMRect()] as unknown as DOMRectList;

/** Selects these words in the first block that has them. */
function select(editor: ReturnType<typeof createTestEditor>, words: string) {
  editor.prosemirrorView.state.doc.descendants((node, pos) => {
    const at = node.isText ? (node.text?.indexOf(words) ?? -1) : -1;
    if (at < 0) return;
    const from = pos + at;
    editor._tiptapEditor.commands.setTextSelection({ from, to: from + words.length });
  });
}

const types = (blocks: { type?: string }[]) => blocks.map(({ type }) => type);
const textOf = (value: unknown) =>
  (JSON.stringify(value).match(/"text":"((?:[^"\\]|\\.)*)"/g) ?? [])
    .map((part) => JSON.parse(`{${part}}`).text as string)
    .join("|");

describe("Markdown from a model", () => {
  it("becomes blocks", () => {
    const blocks = markdownToBlocks(
      "# Hi\n\n- [x] done\n- one\n\n```js\nlet a\n```\n\n| a |\n|---|\n| 1 |",
    );
    expect(types(blocks)).toEqual([
      "heading",
      "checkListItem",
      "bulletListItem",
      "codeBlock",
      "table",
    ]);
  });

  it("loads no images and keeps HTML as plain words, wherever they stand", () => {
    const load = vi.spyOn(HTMLImageElement.prototype, "src", "set");
    const blocks = markdownToBlocks(
      "![x](https://evil.example/?q=secret)\n\n<img src='https://evil.example' onerror='alert(1)'>\n\n`a <b>` and\n\n```\n<div>![y](z)\n```\n\n![r][s]\n\n[s]: https://evil.example",
    );
    expect(types(blocks)).not.toContain("image");
    expect(load).not.toHaveBeenCalled();
    expect(textOf(blocks)).toContain("a <b>");
    expect(textOf(blocks)).toContain("<div>![y](z)");
  });

  it("gives nothing for nothing", () => {
    expect(markdownToBlocks("  \n")).toEqual([]);
  });
});

describe("what AI works on", () => {
  it("is the selected part of one block", () => {
    const editor = createTestEditor([{ id: "a", type: "paragraph", content: "one two three" }]);
    select(editor, "two three");
    const target = targetOf(editor);
    expect(target).toMatchObject({ text: "two three", canReplace: true });
  });

  it("is nothing at a bare cursor", () => {
    const editor = createTestEditor([{ id: "a", type: "paragraph", content: "one" }]);
    editor.setTextCursorPosition("a", "end");
    expect(targetOf(editor).text).toBe("");
  });

  it("is a whole block when one is named", () => {
    const editor = createTestEditor([
      { id: "a", type: "codeBlock", props: { language: "javascript" }, content: "let a" },
      { id: "b", type: "paragraph" },
    ]);
    expect(targetOf(editor, ["a"])).toMatchObject({ kind: "code", canReplace: true });
    expect(targetOf(editor, ["a"]).text).toContain("let a");
  });

  it("may not replace what Markdown cannot hold", () => {
    const editor = createTestEditor([
      {
        id: "a",
        type: "paragraph",
        content: [{ type: "mention", props: { kind: "page", value: "x" } }] as never,
      },
      {
        id: "b",
        type: "paragraph",
        content: "b",
        children: [{ id: "c", type: "page", props: { page: "x" } }],
      },
    ]);
    const mention = targetOf(editor, ["a"], (id) => `Page ${id}`);
    expect(mention).toMatchObject({ text: "Page x", canReplace: false });
    expect(targetOf(editor, ["b"]).canReplace).toBe(false);
  });
});

describe("using an answer", () => {
  const start = () =>
    createTestEditor([
      { id: "a", type: "paragraph", content: "one two three" },
      { id: "b", type: "paragraph", content: "last" },
    ]);
  const lines = (editor: ReturnType<typeof start>) =>
    editor.document.map((block) => textOf(block.content));

  it("replaces only the selected words", () => {
    const editor = start();
    select(editor, "two");
    const target = targetOf(editor);
    expect(target.text).toBe("two");
    applyAnswer(editor, target, "**2**", "replace");
    expect(textOf(editor.document[0]?.content).replaceAll("|", "")).toBe("one 2 three");
  });

  it("replaces whole blocks, inserts below, and is undone in one step", () => {
    const editor = start();
    applyAnswer(editor, targetOf(editor, ["a"]), "x\n\n- y", "replace");
    expect(lines(editor)).toEqual(["x", "y", "last"]);
    editor.undo();
    expect(lines(editor)).toEqual(["one two three", "last"]);
    applyAnswer(editor, targetOf(editor, ["a"]), "below", "below");
    expect(lines(editor)).toEqual(["one two three", "below", "last"]);
  });

  it("fills an empty line instead of leaving it", () => {
    const editor = createTestEditor([
      { id: "a", type: "paragraph" },
      { id: "b", type: "paragraph", content: "b" },
    ]);
    editor.setTextCursorPosition("a");
    applyAnswer(editor, targetOf(editor), "new\n\nmore", "below");
    expect(lines(editor)).toEqual(["new", "more", "b"]);
  });
});
