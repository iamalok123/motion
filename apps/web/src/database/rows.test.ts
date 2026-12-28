import { describe, expect, it } from "vitest";
import type { Database, PageRecord, Value, View } from "../store/types";
import { convertValue, groupRows, matches, sortRows, toText } from "./rows";

const database: Database = {
  properties: [
    { id: "n", name: "Price", type: "number" },
    { id: "d", name: "Due", type: "date" },
    { id: "done", name: "Done", type: "checkbox" },
    {
      id: "s",
      name: "Status",
      type: "status",
      options: [
        { id: "todo", name: "Not started", color: "gray" },
        { id: "end", name: "Done", color: "green" },
      ],
    },
    {
      id: "t",
      name: "Tags",
      type: "multiSelect",
      options: [{ id: "a", name: "Home", color: "blue" }],
    },
  ],
  views: [],
};
const row = (title: string, values: Record<string, Value> = {}) =>
  ({ id: title, title, values, createdAt: 1, updatedAt: 2 }) as unknown as PageRecord;
const rule = (by: string, test: View["filters"][number]["test"], value: Value = null) => ({
  id: "r",
  by,
  test,
  value,
});

describe("filters", () => {
  it.each([
    [rule("title", "contains", "MIL"), true],
    [rule("title", "isEmpty"), false],
    [rule("n", "more", 2), true],
    [rule("n", "less", 2), false],
    [rule("d", "before", "2027-01-01"), true],
    [rule("d", "after", "2027-01-01"), false],
    [rule("s", "is", "todo"), true],
    [rule("s", "isNot", "todo"), false],
    [rule("t", "contains", "a"), true],
    [rule("done", "is", false), true],
    // A filter that is not finished yet hides nothing.
    [rule("n", "more"), true],
    [rule("gone", "is", "x"), true],
  ])("%j is %s", (each, expected) => {
    const page = row("Milk", { n: 3, d: "2026-12-27", s: "todo", t: ["a"] });
    expect(matches(page, each, database)).toBe(expected);
  });
});

describe("sorting", () => {
  const names = (pages: PageRecord[]) => pages.map((page) => page.title);
  it("puts empty values last, both ways", () => {
    const pages = [row("a", { n: 10 }), row("b"), row("c", { n: 9 })];
    expect(names(sortRows(pages, [{ by: "n", descending: false }], database))).toEqual([
      "c",
      "a",
      "b",
    ]);
    expect(names(sortRows(pages, [{ by: "n", descending: true }], database))).toEqual([
      "a",
      "c",
      "b",
    ]);
  });
  it("follows the order of the choices, then the next rule", () => {
    const pages = [row("b", { s: "end" }), row("c", { s: "todo" }), row("a", { s: "end" })];
    const sorts = [
      { by: "s", descending: false },
      { by: "title", descending: false },
    ];
    expect(names(sortRows(pages, sorts, database))).toEqual(["c", "a", "b"]);
  });
});

it("groups rows by a choice, with a place for those without one", () => {
  const pages = [row("a", { s: "end" }), row("b"), row("c", { s: "deleted" })];
  const groups = groupRows(pages, database.properties[3]);
  expect(
    groups.map(({ option, rows }) => [option?.name ?? null, rows.map((page) => page.id)]),
  ).toEqual([
    [null, ["b", "c"]],
    ["Not started", []],
    ["Done", ["a"]],
  ]);
});

describe("changing the type of a property", () => {
  it("keeps what can be kept", () => {
    const [number, date, , status] = database.properties;
    if (!number || !date || !status) throw new Error();
    expect(toText("end", status)).toBe("Done");
    expect(convertValue("12.5", { ...number, type: "text" }, number)).toBe(12.5);
    expect(convertValue("twelve", { ...number, type: "text" }, number)).toBeNull();
    expect(convertValue("end", status, { ...status, type: "text" })).toBe("Done");
    const target = { ...status, type: "select" as const, options: [] };
    const id = convertValue("Paris", { ...number, type: "text" }, target);
    expect(target.options).toMatchObject([{ id, name: "Paris" }]);
  });
});
