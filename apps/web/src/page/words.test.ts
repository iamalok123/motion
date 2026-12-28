import { expect, it } from "vitest";
import { wordsOf } from "./words";

it("collects the words of every kind of block", () => {
  expect(
    wordsOf([
      {
        type: "paragraph",
        content: [
          { type: "text", text: "Hello " },
          { type: "link", content: [{ text: "there" }] },
        ],
      },
      { type: "bulletListItem", content: "One", children: [{ type: "paragraph", content: "Two" }] },
      {
        type: "table",
        content: {
          type: "tableContent",
          rows: [{ cells: ["a", [{ text: "b" }]] }, { cells: [{ content: [{ text: "c" }] }] }],
        },
      },
      { type: "divider" },
    ]),
  ).toBe("Hello there\nOne\nTwo\na b\nc");
});
