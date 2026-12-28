// @vitest-environment node
import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import { addressOf } from "./address";
import { openRepo, type Repo } from "./repo";
import { exportNotes, importNotes, ImportProblem } from "./transfer";
import type { StoredDoc } from "./types";
import { Workspace } from "./workspace";

type Place = { repo: Repo; workspace: Workspace };

async function newPlace(): Promise<Place> {
  const repo = await openRepo(`transfer-${crypto.randomUUID()}`);
  return { repo, workspace: new Workspace(repo, [], []) };
}
const bring = (file: Blob, { workspace, repo }: Place) => importNotes(file, workspace, repo);
const send = ({ workspace, repo }: Place) => exportNotes(workspace, repo);
const titled = ({ workspace }: Place, title: string) => {
  const found = workspace.all().filter((page) => page.title === title);
  const [page] = found;
  if (!page || found.length > 1) throw new Error(`${found.length} pages are called ${title}`);
  return page;
};
const textOf = async ({ repo }: Place, id: string) =>
  JSON.stringify((await repo.loadDoc(id))?.blocks);

let old: Place;
let fresh: Place;
const PHOTO = new Uint8Array([137, 80, 78, 71, 0, 255, 10, 13]);
let ids: { trip: string; hotel: string; photo: string };

beforeEach(async () => {
  [old, fresh] = await Promise.all([newPlace(), newPlace()]);
  const photo = crypto.randomUUID();
  await old.repo.putFile({
    id: photo,
    blob: new Blob([PHOTO], { type: "image/png" }),
    name: "sea.png",
  });
  const trip = old.workspace.create({ title: "Trip", cover: `file:${photo}`, createdAt: 1 });
  const hotel = old.workspace.create({ title: "Hotel", parentId: trip, createdAt: 2 });
  await old.repo.saveDoc(trip, [
    { id: "a", type: "paragraph", content: `See ${addressOf(hotel, "Hotel")}`, children: [] },
    { id: "b", type: "page", props: { page: hotel }, children: [] },
    { id: "c", type: "image", props: { url: `file:${photo}` }, children: [] },
  ]);
  await old.repo.saveDoc(hotel, [{ id: "a", type: "paragraph", content: "Room 12", children: [] }]);
  old.workspace.addComment({ pageId: hotel, body: "Late arrival", blockId: "a" });
  await old.workspace.settled();
  ids = { trip, hotel, photo };
});

describe("an export", () => {
  it("holds the text once, without the form that is only for merging", async () => {
    const [first = ""] = (await (await send(old)).text()).split("\n");
    const { docs } = JSON.parse(first) as { docs: StoredDoc[] };
    expect(docs).toHaveLength(2);
    expect(docs.every((doc) => !("state" in doc))).toBe(true);
  });
});

describe("an import", () => {
  it("brings pages, text, comments and unchanged images to another place", async () => {
    const result = await bring(await send(old), fresh);
    expect(result).toEqual({ added: 2, alreadyHere: 0, hasMissingImages: false });
    const trip = titled(fresh, "Trip");
    const hotel = titled(fresh, "Hotel");
    expect(hotel.parentId).toBe(trip.id);
    expect(await textOf(fresh, hotel.id)).toContain("Room 12");
    expect(fresh.workspace.search("room")).toEqual([hotel.id]);
    const [thread = ""] = fresh.workspace.threads(hotel.id);
    expect(fresh.workspace.comment(thread)).toMatchObject({ body: "Late arrival", blockId: "a" });

    const file = await fresh.repo.getFile(trip.cover?.slice(5) ?? "");
    expect(file).toMatchObject({ name: "sea.png" });
    expect(file?.blob.type).toBe("image/png");
    expect(new Uint8Array((await file?.blob.arrayBuffer()) ?? [])).toEqual(PHOTO);
    expect(await textOf(fresh, trip.id)).toContain(trip.cover);
  });

  it("gives new names to pages and lets every link follow", async () => {
    await bring(await send(old), fresh);
    const trip = titled(fresh, "Trip");
    const hotel = titled(fresh, "Hotel");
    const text = await textOf(fresh, trip.id);
    expect(trip.id).not.toBe(ids.trip);
    expect(text).toContain(`"page":"${hotel.id}"`);
    expect(text).toContain(addressOf(hotel.id, "Hotel"));
    for (const id of Object.values(ids)) {
      expect(text).not.toContain(id);
      expect(text).not.toContain(id.replaceAll("-", ""));
    }
  });

  it("adds nothing the second time", async () => {
    const file = await send(old);
    await bring(file, fresh);
    expect(await bring(file, fresh)).toMatchObject({ added: 0, alreadyHere: 2 });
    expect(fresh.workspace.all()).toHaveLength(2);
    expect(await fresh.repo.countFiles()).toBe(1);
  });

  it("leaves pages that are here as they are, and puts new ones inside them", async () => {
    const file = await send(old);
    old.workspace.update(ids.trip, { title: "Trip, changed" });
    await old.workspace.deleteForever(ids.hotel);
    expect(await bring(file, old)).toMatchObject({ added: 1, alreadyHere: 1 });
    expect(old.workspace.get(ids.trip)?.title).toBe("Trip, changed");
    const hotel = titled(old, "Hotel");
    expect(hotel.parentId).toBe(ids.trip);
    // A synced account remembers what was deleted, and would delete the old name again.
    expect(hotel.id).not.toBe(ids.hotel);
  });

  it("does not take two untitled pages made at once for the same page", async () => {
    for (let i = 0; i < 3; i++) old.workspace.create({ createdAt: 7 });
    await old.workspace.settled();
    expect(await bring(await send(old), fresh)).toMatchObject({ added: 5 });
  });

  it("stands after the pages that are here, in its own order", async () => {
    old.workspace.create({ title: "Zoo" });
    await old.workspace.settled();
    for (const title of ["One", "Two"]) fresh.workspace.create({ title });
    await bring(await send(old), fresh);
    const order = fresh.workspace.children(null).map((id) => fresh.workspace.get(id)?.title);
    expect(order).toEqual(["One", "Two", "Trip", "Zoo"]);
  });

  it("keeps databases and their rows", async () => {
    const database = {
      properties: [{ id: "p1", name: "Done", type: "checkbox" as const }],
      views: [
        {
          id: "v1",
          name: "Table",
          type: "table" as const,
          filters: [],
          sorts: [],
          hidden: [],
          widths: { p1: 90 },
        },
      ],
    };
    const tasks = old.workspace.create({ title: "Tasks", database });
    old.workspace.create({ title: "Pack", parentId: tasks, values: { p1: true } });
    await old.workspace.settled();
    await bring(await send(old), fresh);
    expect(titled(fresh, "Tasks").database).toEqual(database);
    expect(titled(fresh, "Pack")).toMatchObject({
      parentId: titled(fresh, "Tasks").id,
      values: { p1: true },
    });
  });

  it("reads exports from before images were in them, and says what is missing", async () => {
    const pages = old.workspace.all();
    const docs = await Promise.all(pages.map((page) => old.repo.loadDoc(page.id)));
    const file = new Blob([
      JSON.stringify({ format: "motion-export", version: 1, pages, docs, comments: [] }),
    ]);
    expect(await bring(file, fresh)).toEqual({ added: 2, alreadyHere: 0, hasMissingImages: true });
    expect(await textOf(fresh, titled(fresh, "Hotel").id)).toContain("Room 12");
  });

  it("is sent to the account of this device", async () => {
    await fresh.repo.link({ id: "u", email: "a@example.test", name: "A" });
    const told: unknown[] = [];
    fresh.workspace.onStored = (change) => told.push(change);
    await bring(await send(old), fresh);
    expect(told).toMatchObject([{ isQueued: true }]);
    const store = await fresh.repo.syncStore(() => {});
    expect((await store.nextBatch())?.changes).toHaveLength(3);
    expect(await store.nextTexts(9, new Set())).toHaveLength(2);
  });

  it.each([
    ["another file", () => new Blob(["Dear diary"])],
    ["other JSON", () => new Blob(['{"pages":[]}'])],
    ["an empty file", () => new Blob([])],
    [
      "a page with a wrong value",
      () =>
        new Blob([
          JSON.stringify({
            format: "motion-export",
            version: 2,
            pages: [{ id: crypto.randomUUID(), title: { not: "text" } }],
            docs: [],
            comments: [],
          }),
        ]),
    ],
    ["a file that was cut short", async () => (await send(old)).slice(0, -6)],
  ])("adds nothing from %s", async (_name, make) => {
    await expect(bring(await make(), fresh)).rejects.toThrow(ImportProblem);
    expect(fresh.workspace.all()).toEqual([]);
    expect(await fresh.repo.allPages()).toEqual([]);
    expect(await fresh.repo.countFiles()).toBe(0);
  });
});
