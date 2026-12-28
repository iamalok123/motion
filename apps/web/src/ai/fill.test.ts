import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { addRow } from "../database/change";
import { startApp, workspace } from "../store/app";
import type { Property } from "../store/types";
import { fillColumn } from "./fill";
import { saveKey } from "./settings";
import { suggestTitle } from "./ideas";

const sse = (value: unknown) =>
  new Response(
    `data: ${JSON.stringify({ choices: [{ delta: { content: JSON.stringify(value) } }] })}\n\n`,
  );
const signal = () => new AbortController().signal;
const property: Property = { id: "p", name: "Kind", type: "select", options: [] };
const valueIn = (row: string) => {
  const parent = workspace.get(row)?.parentId ?? "";
  const options = workspace.get(parent)?.database?.properties[0]?.options;
  return options?.find(({ id }) => id === workspace.get(row)?.values?.p)?.name;
};

beforeEach(async () => {
  await startApp();
  saveKey("gemini", "k", ["gemini-helium"]);
});
afterEach(() => vi.unstubAllGlobals());

const table = () =>
  workspace.create({ database: { properties: [structuredClone(property)], views: [] } });

describe("filling a column", () => {
  it("fills empty cells, adds choices once, and can be undone", async () => {
    const id = table();
    const rows = ["Apple", "Carrot", "Pear"].map((title) => addRow(id, { title }));
    vi.stubGlobal("fetch", async () =>
      sse({
        values: [
          { row: 0, value: "Fruit" },
          { row: 1, value: "Vegetable" },
          { row: 2, value: "Fruit" },
        ],
      }),
    );
    const { changed, undo } = await fillColumn({
      databaseId: id,
      propertyId: "p",
      wish: "Kind",
      isOnlyEmpty: true,
      signal: signal(),
    });
    expect(changed).toBe(3);
    expect(rows.map(valueIn)).toEqual(["Fruit", "Vegetable", "Fruit"]);
    expect(workspace.get(id)?.database?.properties[0]?.options).toHaveLength(2);
    undo();
    expect(rows.map(valueIn)).toEqual([undefined, undefined, undefined]);
  });

  it("does not overwrite what the person changed meanwhile, nor a hidden row", async () => {
    const id = table();
    const mine = addRow(id, { title: "Apple" });
    const hidden = addRow(id, { title: "Secret" });
    workspace.update(hidden, { isHiddenFromAi: true });
    let sent = "";
    vi.stubGlobal("fetch", async (_: string, { body }: RequestInit) => {
      sent = String(body);
      workspace.update(mine, { values: { p: "own" } });
      return sse({
        values: [
          { row: 0, value: "Fruit" },
          { row: 1, value: "Fruit" },
          { row: 9, value: "x" },
        ],
      });
    });
    const { changed } = await fillColumn({
      databaseId: id,
      propertyId: "p",
      wish: "Kind",
      isOnlyEmpty: true,
      signal: signal(),
    });
    expect(changed).toBe(0);
    expect(workspace.get(mine)?.values?.p).toBe("own");
    expect(sent).not.toContain("Secret");
  });

  it("keeps finished rows when a later part fails", async () => {
    const id = table();
    for (let i = 0; i < 20; i++) addRow(id, { title: `Row ${i}` });
    let calls = 0;
    vi.stubGlobal("fetch", async () =>
      ++calls === 1
        ? sse({ values: [{ row: 0, value: "A" }] })
        : new Response("{}", { status: 429 }),
    );
    const result = await fillColumn({
      databaseId: id,
      propertyId: "p",
      wish: "Kind",
      isOnlyEmpty: true,
      signal: signal(),
    });
    expect(result.changed).toBe(1);
    expect(result.problem).toContain("limit");
  });
});

describe("suggesting a title", () => {
  it("sets title and icon, and can be undone", async () => {
    const id = workspace.create({ title: "x", text: "How to grow tomatoes" });
    vi.stubGlobal("fetch", async () => sse({ title: "Growing tomatoes", icon: "🍅" }));
    const undo = await suggestTitle(id, signal());
    expect(workspace.get(id)).toMatchObject({ title: "Growing tomatoes", icon: "🍅" });
    undo();
    expect(workspace.get(id)).toMatchObject({ title: "x", icon: null });
  });
});
