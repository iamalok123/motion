import { describe, expect, it } from "vitest";
import { applyPatch, difference, joinPatches, pageFields, pageFrom, type PageRecord } from "../src";

const page = (more: Partial<PageRecord> = {}): PageRecord => ({
  id: "p",
  parentId: null,
  position: "i",
  title: "Books",
  icon: null,
  cover: null,
  createdAt: 1,
  updatedAt: 2,
  visitedAt: null,
  favourite: null,
  trashedAt: null,
  ...more,
});
const option = (id: string, name: string) => ({ id, name, color: "gray" });
const database = (): NonNullable<PageRecord["database"]> => ({
  properties: [
    {
      id: "s",
      name: "Status",
      type: "select",
      options: [option("1", "Open"), option("2", "Done")],
    },
    { id: "n", name: "Note", type: "text" },
  ],
  views: [
    {
      id: "v",
      name: "Table",
      type: "table",
      filters: [],
      sorts: [],
      hidden: [],
      widths: { n: 90 },
    },
  ],
});

/** Both devices start from `before`. The server takes A's change first, then B's. */
function meet(before: PageRecord, a: (page: PageRecord) => void, b: (page: PageRecord) => void) {
  const start = pageFields(before);
  const change = (edit: (page: PageRecord) => void) => {
    const mine = structuredClone(before);
    edit(mine);
    return difference(start, pageFields(mine));
  };
  return pageFrom("p", applyPatch(applyPatch(start, change(a)), change(b)));
}

describe("records as single values", () => {
  it("come back the same", () => {
    for (const each of [
      page(),
      page({ values: {} }),
      page({ values: { s: "1", n: null }, isWide: true }),
      page({ database: database() }),
      page({ database: { properties: [], views: [] } }),
    ]) {
      expect(pageFrom("p", pageFields(each))).toEqual(each);
    }
  });

  it("keep what belongs to this device only", () => {
    const mine = page({ text: "words", visitedAt: 9 });
    expect(Object.keys(pageFields(mine))).not.toContain("text");
    expect(pageFrom("p", pageFields(page({ title: "New" })), mine)).toEqual(
      page({ title: "New", text: "words", visitedAt: 9 }),
    );
  });

  it("join patches into one that does the same", () => {
    const first = { set: { a: 1, b: 2 }, unset: ["c"] };
    const second = { set: { c: 3 }, unset: ["a"] };
    const start = { a: 0, c: 0, d: 0 };
    expect(applyPatch(start, joinPatches(first, second))).toEqual(
      applyPatch(applyPatch(start, first), second),
    );
  });
});

describe("two devices changing one record", () => {
  it("keep two cells of one row", () => {
    const merged = meet(
      page({ values: { s: "1", n: "x" } }),
      (row) => void ((row.values ??= {}).s = "2"),
      (row) => void ((row.values ??= {}).n = "y"),
    );
    expect(merged.values).toEqual({ s: "2", n: "y" });
  });

  it("keep two new columns and two new choices", () => {
    const merged = meet(
      page({ database: database() }),
      ({ database }) => {
        database?.properties.push({ id: "x", name: "X", type: "text" });
        database?.properties[0]?.options?.push(option("3", "Later"));
      },
      ({ database }) => {
        database?.properties.push({ id: "y", name: "Y", type: "text" });
        database?.properties[0]?.options?.push(option("4", "Never"));
      },
    );
    const properties = merged.database?.properties ?? [];
    expect(properties.map((each) => each.id).sort()).toEqual(["n", "s", "x", "y"]);
    expect(properties[0]?.options?.map((each) => each.id).sort()).toEqual(["1", "2", "3", "4"]);
  });

  it("do not bring back half of a deleted column", () => {
    const merged = meet(
      page({ database: database() }),
      ({ database }) => void database?.properties.pop(),
      ({ database }) => void Object.assign(database?.properties[1] ?? {}, { name: "Renamed" }),
    );
    expect(merged.database?.properties.map((each) => each.id)).toEqual(["s"]);
  });
});
