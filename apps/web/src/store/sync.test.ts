// @vitest-environment node
import "fake-indexeddb/auto";
import { createSync, type Connect, type FromDevice, type FromServer } from "@motion/core";
import { applyUpdate, Doc, encodeStateAsUpdate, readBlocks, writeBlocks } from "@motion/core/text";
import { beforeEach, describe, expect, it } from "vitest";
import { WorkspaceLog } from "../../../server/src/log";
import { memorySql } from "../../../server/test/sqlite";
import { openRepo, type Repo } from "./repo";
import type { PageId } from "./types";
import { Workspace } from "./workspace";

const ACCOUNT = { id: "u", email: "a@example.test", name: "A" };
const QUICK = { wait: { alone: 0, together: 0 }, retry: { first: 1, last: 5 } };
const later = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms));

/** The server, and a network that can lose what is on its way. */
class Network {
  log = new WorkspaceLog(memorySql());
  isDown = false;
  /** How often a message or its answer is lost, together with the connection. */
  loss = 0;
  random = numbers(5);
  private open = new Map<object, (message: FromServer) => void>();

  connect: Connect = ({ onOpen, onMessage, onClose }) => {
    const self = {};
    let isOpen = true;
    const drop = () => {
      if (!isOpen) return;
      isOpen = false;
      this.open.delete(self);
      setTimeout(onClose);
    };
    const give = (message: FromServer) => {
      if (this.isLost()) return drop();
      const copy = JSON.stringify(message);
      setTimeout(() => isOpen && onMessage(JSON.parse(copy) as FromServer));
    };
    if (this.isDown) drop();
    else setTimeout(onOpen);
    const answer = (message: FromDevice) => {
      const tell = (news: FromServer | null) => {
        if (news) for (const [other, give] of [...this.open]) if (other !== self) give(news);
      };
      if (message.type === "hello") {
        for (const each of this.log.missed(message.since)) give(each);
        this.open.set(self, give);
      } else if (message.type === "change") {
        const { answer, tell: news } = this.log.change(message.tx, message.changes);
        give(answer);
        tell(news);
      } else {
        const { tx, page, data } = message;
        const result = this.log.text(page, data);
        if ("why" in result) return give({ type: "refused", tx, why: result.why });
        give({ type: "ack", tx, seq: result.seq });
        tell({ type: "text", seq: result.seq, page, data });
      }
    };
    return {
      send: (message) => {
        if (this.isDown || this.isLost()) return drop();
        const copy = JSON.stringify(message);
        setTimeout(() => isOpen && answer(JSON.parse(copy) as FromDevice));
      },
      close: drop,
    };
  };

  private isLost = () => this.random(1000) < this.loss * 1000;
}

/** The same random numbers every time. */
function numbers(seed: number) {
  return (below: number) => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return Math.floor((seed / 2 ** 32) * below);
  };
}

let count = 0;
class Device {
  private constructor(
    public repo: Repo,
    public workspace: Workspace,
    public sync: ReturnType<typeof createSync>,
    private hasAll: () => Promise<boolean>,
  ) {}

  static async make(network: Network, isLinked = true): Promise<Device> {
    const repo = await openRepo(`sync-${count++}`);
    if (isLinked) await repo.link(ACCOUNT);
    const workspace = new Workspace(repo, [], []);
    const store = await repo.syncStore((arrived) => {
      if (arrived.gone?.length) workspace.dropped(arrived.gone);
      void workspace.reload(arrived.pages ?? []);
      void workspace.reloadComments(arrived.comments ?? []);
    });
    const sync = createSync({ store, connect: network.connect, ...QUICK });
    workspace.onStored = ({ isQueued }) => void (isQueued && sync.changed());
    const hasAll = async () => (await store.since()) >= network.log.seq();
    return new Device(repo, workspace, sync, hasAll);
  }

  /** Types into a page, as the editor would. */
  async type(id: PageId, letters: string, at = 0) {
    const stored = await this.repo.openDoc(id);
    const doc = new Doc();
    if (stored?.state) applyUpdate(doc, stored.state);
    let update = new Uint8Array();
    doc.on("update", (typed: Uint8Array) => (update = new Uint8Array(typed)));
    const blocks = readBlocks(doc);
    const [first] = blocks;
    const text = first ? textOf(first) : "";
    const place = Math.min(at, text.length);
    // Every new line has its own id, as in the editor.
    const blockId = first?.id ?? crypto.randomUUID();
    const line = text.slice(0, place) + letters + text.slice(place);
    if (first) first.content = line;
    else blocks.push({ id: blockId, type: "paragraph", content: line });
    writeBlocks(doc, blocks, { id: blockId, offset: place + letters.length });
    await this.repo.storeText(id, update, stored?.version ?? 0, {
      blocks: readBlocks(doc),
      state: encodeStateAsUpdate(doc),
    });
    this.sync.changed();
  }

  async text(id: PageId): Promise<string> {
    const doc = await this.repo.loadDoc(id);
    return (doc?.blocks as Parameters<typeof textOf>[0][] | undefined)?.map(textOf).join("") ?? "";
  }

  isDone = async () => {
    // What arrived last may still be on its way into storage.
    const hasAll = await this.hasAll();
    await this.workspace.settled();
    return hasAll && this.sync.status().link === "live" && !this.sync.status().isWaiting;
  };

  async everything() {
    const pages = await this.repo.allPages();
    const texts = await Promise.all(pages.map(async ({ id }) => [id, await this.text(id)]));
    const strip = (page: (typeof pages)[number]) => ({ ...page, visitedAt: 0, text: "" });
    return { pages: pages.map(strip), comments: await this.repo.allComments(), texts };
  }
}

const textOf = (block: { content?: unknown }) =>
  Array.isArray(block.content)
    ? (block.content as { text?: string }[]).map((part) => part.text ?? "").join("")
    : String(block.content ?? "");

async function settle(...devices: Device[]) {
  for (let quiet = 0, tries = 0; quiet < 3; tries++) {
    if (tries > 1500) throw new Error("The devices did not come to rest");
    await later(3);
    const done = await Promise.all(devices.map((device) => device.isDone()));
    quiet = done.every(Boolean) ? quiet + 1 : 0;
  }
}

let network: Network;
beforeEach(() => {
  network = new Network();
});

describe("two devices", () => {
  it("get everything that was on the first one before it had an account", async () => {
    const a = await Device.make(network, false);
    const page = a.workspace.create({ title: "Old notes", icon: "🌴" });
    const inside = a.workspace.create({ title: "Inside", parentId: page });
    await a.repo.saveDoc(inside, [{ type: "paragraph", content: "kept" }]);
    a.workspace.addComment({ pageId: page, body: "A thought" });
    await a.workspace.settled();
    await a.repo.link(ACCOUNT);
    const b = await Device.make(network);
    a.sync.start();
    b.sync.start();
    await settle(a, b);
    expect(b.workspace.get(page)).toMatchObject({ title: "Old notes", icon: "🌴" });
    expect(await b.text(inside)).toBe("kept");
    expect(await b.everything()).toEqual(await a.everything());
  });

  it("send much in several parts", async () => {
    const a = await Device.make(network);
    for (let i = 0; i < 25; i++) a.workspace.create({ title: `${i} `.padEnd(90_000, "x") });
    await a.workspace.settled();
    const b = await Device.make(network);
    a.sync.start();
    b.sync.start();
    await settle(a, b);
    expect(network.log.seq()).toBeGreaterThan(2);
    expect(b.workspace.all()).toHaveLength(25);
  });

  it("keep both changes made while offline", async () => {
    const [a, b] = [await Device.make(network), await Device.make(network)];
    a.sync.start();
    b.sync.start();
    const page = a.workspace.create({ title: "Trip" });
    await a.type(page, "hello");
    await settle(a, b);
    network.isDown = true;
    a.sync.stop();
    b.sync.stop();
    a.workspace.update(page, { title: "Trip to Goa" });
    b.workspace.update(page, { icon: "🌴" });
    await a.type(page, "Oh, ");
    await b.type(page, " world", 5);
    network.isDown = false;
    a.sync.start();
    b.sync.start();
    await settle(a, b);
    expect(b.workspace.get(page)).toMatchObject({ title: "Trip to Goa", icon: "🌴" });
    expect(await a.text(page)).toBe("Oh, hello world");
    expect(await b.everything()).toEqual(await a.everything());
  });

  it("agree when one deletes for good what the other changes", async () => {
    const [a, b] = [await Device.make(network), await Device.make(network)];
    a.sync.start();
    b.sync.start();
    const page = a.workspace.create({ title: "Old" });
    await settle(a, b);
    b.sync.stop();
    await a.workspace.deleteForever(page);
    b.workspace.update(page, { title: "New" });
    const inside = b.workspace.create({ title: "Inside", parentId: page });
    await b.type(inside, "not lost");
    await settle(a);
    b.sync.start();
    await settle(a, b);
    expect(a.workspace.get(page)).toBeUndefined();
    expect(b.workspace.get(page)).toBeUndefined();
    // A page put inside in the meantime comes out, instead of disappearing with it.
    expect(a.workspace.get(inside)?.parentId).toBeNull();
    expect(await a.text(inside)).toBe("not lost");
    expect(await b.everything()).toEqual(await a.everything());
  });
});

it("nothing is lost on three devices with a bad connection", { timeout: 60_000 }, async () => {
  const pick = numbers(11);
  for (let round = 0; round < 12; round++) {
    network = new Network();
    network.loss = 0.04;
    const devices = [
      await Device.make(network),
      await Device.make(network),
      await Device.make(network),
    ] as const;
    for (const device of devices) device.sync.start();
    const typed = new Map<PageId, string[]>();
    const titles = new Set<string>();
    for (let step = 0; step < 70; step++) {
      const device = devices[pick(3)] ?? devices[0];
      const pages = device.workspace.all();
      const page = pages[pick(pages.length)]?.id;
      const kind = pick(12);
      if (!page || kind === 0) {
        const title = `Page ${step}`;
        titles.add(title);
        device.workspace.create({ title, parentId: page ?? null });
        await device.workspace.settled();
      } else if (kind < 7) {
        const letter = String.fromCharCode(0xe000 + step);
        typed.set(page, [...(typed.get(page) ?? []), letter]);
        await device.type(page, letter, pick(9));
      } else if (kind === 7) device.workspace.update(page, { icon: `${step}` });
      else if (kind === 8) device.workspace.move(page, pages[pick(pages.length)]?.id ?? null);
      else if (kind === 9) device.workspace.addComment({ pageId: page, body: `${step}` });
      else if (kind === 10) device.sync.stop();
      else for (const each of devices) each.sync.start();
      if (pick(3) === 0) await later(pick(6));
    }
    for (const device of devices) device.sync.start();
    await settle(...devices);
    const [a, b, c] = await Promise.all(devices.map((device) => device.everything()));
    expect(b).toEqual(a);
    expect(c).toEqual(a);
    expect(new Set(a?.pages.map(({ title }) => title))).toEqual(titles);
    const texts = new Map(a?.texts as [string, string][]);
    for (const [page, letters] of typed) {
      for (const letter of letters) expect(texts.get(page)).toContain(letter);
      expect(texts.get(page)).toHaveLength(letters.length);
    }
  }
});

it("notes from before syncing open unchanged", async () => {
  const { openDB } = await import("idb");
  const old = await openDB("before", 2, {
    upgrade(db) {
      for (const table of ["pages", "docs", "files", "comments", "chats"])
        db.createObjectStore(table, { keyPath: "id" });
    },
  });
  const blocks = [{ id: "x", type: "paragraph", props: {}, content: [], children: [] }];
  await old.put("docs", { id: "p", version: 7, blocks, by: "tab" });
  old.close();
  const repo = await openRepo("before");
  expect((await repo.openDoc("p"))?.version).toBe(7);
  const first = (await repo.loadDoc("p"))?.state;
  expect(first).toBeDefined();
  expect((await repo.openDoc("p"))?.state).toEqual(first);
  expect((await repo.loadDoc("p"))?.blocks).toEqual(blocks);
});
