import { expect, test } from "vitest";
import { motionSchema } from "../src";
import { createTestEditor } from "./createTestEditor";

test("offers exactly these blocks", () => {
  expect(Object.keys(motionSchema.blockSchema).sort()).toEqual([
    "audio",
    "bulletListItem",
    "callout",
    "checkListItem",
    "codeBlock",
    "database",
    "divider",
    "file",
    "heading",
    "image",
    "numberedListItem",
    "page",
    "paragraph",
    "quote",
    "table",
    "toggleListItem",
    "video",
  ]);
});

test("headings have levels 1 to 3", () => {
  expect(motionSchema.blockSchema.heading.propSchema.level.values).toEqual([1, 2, 3]);
});

test("a callout keeps its icon and text", () => {
  const editor = createTestEditor([
    { type: "callout", props: { icon: "💡" }, content: "Remember" },
  ]);
  expect(editor.document[0]).toMatchObject({ type: "callout", props: { icon: "💡" } });
  expect(editor.document[0]?.content).toMatchObject([{ type: "text", text: "Remember" }]);
});
