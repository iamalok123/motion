import { expect, test } from "vitest";
import { DRAFT_KEY, loadDraft } from "./draft";

const holding = (raw: string | null) =>
  ({ getItem: (key: string) => (key === DRAFT_KEY ? raw : null) }) as Storage;
const blocks = [{ id: "a", type: "paragraph", props: {}, content: [], children: [] }];

test("there is nothing to copy on a first visit", () => {
  expect(loadDraft(holding(null))).toEqual({ status: "empty" });
});

test("the prototype's page is read unchanged", () => {
  expect(loadDraft(holding(JSON.stringify(blocks)))).toEqual({ status: "loaded", blocks });
});

test.each(["{broken", "[]", '{"a":1}', "null", '["text"]'])("%s is damaged", (raw) => {
  expect(loadDraft(holding(raw))).toEqual({ status: "damaged" });
});
