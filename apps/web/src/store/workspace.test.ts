import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { between } from "@motion/core";
import { openRepo, type Repo } from "./repo";
import { Workspace } from "./workspace";

let repo: Repo;
let workspace: Workspace;
let count = 0;

beforeEach(async () => {
  repo = await openRepo(`test-${++count}`);
  workspace = new Workspace(repo, await repo.allPages(), await repo.allComments());
});

const titles = (ids: readonly string[]) => ids.map((id) => workspace.get(id)?.title);

describe("order", () => {
  it("always finds a place between two others", () => {
    const places = [between(null, null)];
    for (let i = 0; i < 300; i++) {
      const at = (i * 7) % (places.length + 1);
      places.splice(at, 0, between(places[at - 1] ?? null, places[at] ?? null));
    }
    expect(places).toEqual([...places].sort());
    expect(new Set(places).size).toBe(places.length);
  });
});

describe("the page tree", () => {
  it("keeps pages in order and moves them", () => {
    const a = workspace.create({ title: "A" });
    const b = workspace.create({ title: "B" });
    const c = workspace.create({ title: "C" });
    workspace.move(c, null, a);
    expect(titles(workspace.children(null))).toEqual(["C", "A", "B"]);
    workspace.move(b, a);
    expect(titles(workspace.children(null))).toEqual(["C", "A"]);
    expect(titles(workspace.children(a))).toEqual(["B"]);
    expect(titles(workspace.path(b))).toEqual(["A", "B"]);
  });

  it("refuses to put a page inside itself", () => {
    const a = workspace.create({ title: "A" });
    const b = workspace.create({ title: "B", parentId: a });
    workspace.move(a, b);
    expect(workspace.get(a)?.parentId).toBe(null);
  });

  it("hides a page and everything inside it in the trash, and brings it back", () => {
    const a = workspace.create({ title: "A" });
    const b = workspace.create({ title: "B", parentId: a });
    workspace.visit(b);
    workspace.trash(a);
    expect(workspace.children(null)).toEqual([]);
    expect(workspace.recents()).toEqual([]);
    expect(workspace.isTrashed(b)).toBe(true);
    expect(titles(workspace.trashed())).toEqual(["A"]);
    workspace.restore(a);
    expect(titles(workspace.children(null))).toEqual(["A"]);
    expect(titles(workspace.recents())).toEqual(["B"]);
  });

  it("restores to the top when the page around it is still in the trash", () => {
    const a = workspace.create({ title: "A" });
    const b = workspace.create({ title: "B", parentId: a });
    workspace.trash(b);
    workspace.trash(a);
    workspace.restore(b);
    expect(titles(workspace.children(null))).toEqual(["B"]);
  });

  it("deletes a page for good with everything inside it", async () => {
    const a = workspace.create({ title: "A" });
    const b = workspace.create({ title: "B", parentId: a });
    await workspace.settled();
    await repo.saveDoc(b, [{ type: "paragraph" }]);
    workspace.trash(a);
    await workspace.deleteForever(a);
    expect(await repo.allPages()).toEqual([]);
    expect(await repo.loadDoc(b)).toBeUndefined();
  });

  it("copies a page with its text and the pages inside it", async () => {
    const a = workspace.create({ title: "A" });
    workspace.create({ title: "B", parentId: a });
    await repo.saveDoc(a, [{ type: "paragraph", content: "Hello" }]);
    const copy = await workspace.duplicate(a);
    expect(titles(workspace.children(null))).toEqual(["A", "A (1)"]);
    expect(titles(workspace.children(copy))).toEqual(["B"]);
    expect((await repo.loadDoc(copy))?.blocks).toMatchObject([{ content: "Hello" }]);
  });

  it("is still there after opening the app again", async () => {
    const a = workspace.create({ title: "A", icon: "🌴" });
    workspace.setFavourite(a, true);
    await workspace.settled();
    const again = new Workspace(repo, await repo.allPages(), []);
    expect(again.get(a)).toMatchObject({ title: "A", icon: "🌴" });
    expect(again.favourites()).toEqual([a]);
  });

  it("finds pages by title, and by text, with the best first", () => {
    workspace.create({ title: "Train times" });
    const text = workspace.create({ title: "Trip" });
    workspace.setText(text, "Book the train to Goa");
    workspace.create({ title: "Food" });
    expect(titles(workspace.search("train"))).toEqual(["Train times", "Trip"]);
    expect(titles(workspace.search("goa trip"))).toEqual(["Trip"]);
  });
});

describe("what is told about a change", () => {
  function watch(...topics: string[]) {
    return topics.map((topic) => {
      const listener = vi.fn();
      workspace.subscribe(topic, listener);
      return listener;
    });
  }

  it("a title change reaches only that page", () => {
    const a = workspace.create({ title: "A" });
    const b = workspace.create({ title: "B" });
    const [own, other, list] = watch(`page:${a}`, `page:${b}`, "children:");
    workspace.update(a, { title: "A2" });
    expect(own).toHaveBeenCalledTimes(1);
    expect(other).not.toHaveBeenCalled();
    expect(list).not.toHaveBeenCalled();
  });

  it("a move reaches the list it left and the list it joined", () => {
    const a = workspace.create({ title: "A" });
    const b = workspace.create({ title: "B" });
    const c = workspace.create({ title: "C" });
    const [top, inA, inC] = watch("children:", `children:${a}`, `children:${c}`);
    workspace.move(b, a);
    expect(top).toHaveBeenCalledTimes(1);
    expect(inA).toHaveBeenCalledTimes(1);
    expect(inC).not.toHaveBeenCalled();
  });

  it("gives the same list again when nothing in it changed", () => {
    const a = workspace.create({ title: "A" });
    const before = workspace.children(null);
    workspace.update(a, { title: "A2" });
    workspace.visit(a);
    expect(workspace.children(null)).toBe(before);
  });

  it("brings in what another tab saved", async () => {
    const a = workspace.create({ title: "A" });
    await workspace.settled();
    const other = new Workspace(repo, await repo.allPages(), []);
    other.update(a, { title: "From the other tab" });
    await other.settled();
    const [own] = watch(`page:${a}`);
    await workspace.reload([a]);
    expect(workspace.get(a)?.title).toBe("From the other tab");
    expect(own).toHaveBeenCalledTimes(1);
  });
});
