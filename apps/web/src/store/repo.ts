import {
  applyPatch,
  commentFields,
  commentFrom,
  difference,
  fromBase64,
  idOf,
  isEmptyPatch,
  isPageKey,
  joinPatches,
  keyOf,
  LIMITS,
  pageFields,
  pageFrom,
  toBase64,
  type Change,
  type Fields,
  type Key,
  type Patch,
  type SyncStore,
} from "@motion/core";
import type { Block } from "@motion/core/text";
import { openDB, type DBSchema, type IDBPTransaction } from "idb";
import type {
  Account,
  ChatRecord,
  CommentRecord,
  PageId,
  PageRecord,
  StoredDoc,
  StoredFile,
} from "./types";

type Meta = { id: "account"; account: Account } | { id: "since"; seq: number };

interface Tables extends DBSchema {
  pages: { key: string; value: PageRecord };
  docs: { key: string; value: StoredDoc };
  files: { key: string; value: StoredFile };
  comments: { key: string; value: CommentRecord };
  chats: { key: string; value: ChatRecord };
  /** What the server does not have yet: one change for each record, however often it changed. */
  pending: { key: string; value: Change };
  /** The changes that are being sent. They keep their name until the server confirms them. */
  sending: { key: string; value: { tx: string; changes: Change[] } };
  /** Text the server does not have yet, in order. Without data: the whole page. */
  texts: { key: number; value: { page: PageId; data: Uint8Array | null } };
  meta: { key: string; value: Meta };
}
type Table = keyof {
  [K in keyof Tables as string extends K ? never : number extends K ? never : K]: 1;
};
type Write = IDBPTransaction<Tables, Table[], "readwrite">;

const TABLES = {
  pages: { keyPath: "id" },
  docs: { keyPath: "id" },
  files: { keyPath: "id" },
  comments: { keyPath: "id" },
  chats: { keyPath: "id" },
  pending: { keyPath: "key" },
  sending: { keyPath: "tx" },
  texts: { autoIncrement: true },
  meta: { keyPath: "id" },
} satisfies Record<Table, IDBObjectStoreParameters>;
const ALL = Object.keys(TABLES) as Table[];

/** What came from other devices, to be shown. */
export type Arrived = {
  pages: PageId[];
  gone: PageId[];
  comments: string[];
  docs: { id: PageId; version: number; blocks: object[] }[];
};

/** Everything Motion keeps on the device. The only file that knows how it is stored. */
export type Repo = Awaited<ReturnType<typeof openRepo>>;

/** Fetched when text is first stored or merged, so that the app itself starts sooner. */
const textTools = () => import("@motion/core/text");
type TextTools = Awaited<ReturnType<typeof textTools>>;

/** Blocks are merged by their id, and text that was imported can come without. */
function withIds(blocks: object[]): Block[] {
  return (blocks as Partial<Block>[]).map((block) => ({
    ...block,
    id: block.id ?? crypto.randomUUID(),
    type: block.type ?? "paragraph",
    children: withIds(block.children ?? []),
  }));
}

export async function openRepo(name = "motion") {
  const db = await openDB<Tables>(name, 3, {
    upgrade(db) {
      for (const table of ALL) {
        if (!db.objectStoreNames.contains(table)) db.createObjectStore(table, TABLES[table]);
      }
    },
    // A newer version of the app in another tab needs this connection to close.
    blocking: (_from, _to, event) => (event.target as IDBDatabase).close(),
  });

  /*
   * A transaction ends by itself as soon as nothing is asked of it. Inside one, wait only for
   * the transaction's own answers.
   */
  const writing = () => db.transaction(ALL, "readwrite") as unknown as Write;

  async function isLinked(tx: Write): Promise<boolean> {
    return (await tx.objectStore("meta").get("account")) !== undefined;
  }

  /** Adds to what waits for the server. */
  async function queue(tx: Write, key: Key, patch: Patch) {
    const waiting = await tx.objectStore("pending").get(key);
    if (waiting && "isGone" in waiting) return;
    void tx.objectStore("pending").put({ key, patch: joinPatches(waiting?.patch, patch) });
  }

  async function removePages(tx: Write, ids: PageId[]) {
    for (const id of ids) {
      void tx.objectStore("pages").delete(id);
      void tx.objectStore("docs").delete(id);
    }
    const comments: string[] = [];
    for (const comment of await tx.objectStore("comments").getAll()) {
      if (!ids.includes(comment.pageId)) continue;
      comments.push(comment.id);
      void tx.objectStore("comments").delete(comment.id);
    }
    for (let at = await tx.objectStore("texts").openCursor(); at; at = await at.continue()) {
      if (ids.includes(at.value.page)) void at.delete();
    }
    return comments;
  }

  /** The stored text in the form that can be merged. Older pages do not have it yet. */
  function mergeable(tools: TextTools, doc: StoredDoc): StoredDoc & { state: Uint8Array } {
    const { state } = doc;
    if (state) return { ...doc, state };
    const made = new tools.Doc();
    const blocks = withIds(doc.blocks);
    tools.writeBlocks(made, blocks);
    return { ...doc, blocks, state: tools.encodeStateAsUpdate(made) };
  }

  /** Adds text to what is stored, whatever that is. */
  async function mergeInto(
    tx: Write,
    tools: TextTools,
    id: PageId,
    update: Uint8Array,
  ): Promise<StoredDoc & { state: Uint8Array }> {
    const stored = await tx.objectStore("docs").get(id);
    const doc = new tools.Doc();
    if (stored) tools.applyUpdate(doc, mergeable(tools, stored).state);
    tools.applyUpdate(doc, update);
    const merged = {
      id,
      version: (stored?.version ?? 0) + 1,
      blocks: tools.readBlocks(doc),
      state: tools.encodeStateAsUpdate(doc),
    };
    void tx.objectStore("docs").put(merged);
    return merged;
  }

  return {
    allPages: () => db.getAll("pages"),
    allComments: () => db.getAll("comments"),
    getPage: (id: PageId) => db.get("pages", id),
    getComment: (id: string) => db.get("comments", id),

    /**
     * Stores what changed between `before` and `after`, and leaves what another tab changed in
     * the meantime. Says whether the server has to be told.
     */
    async putPages(changes: { before?: PageRecord; after: PageRecord }[]): Promise<boolean> {
      const tx = writing();
      const isShared = await isLinked(tx);
      let isQueued = false;
      for (const { before, after } of changes) {
        const patch = difference(before ? pageFields(before) : {}, pageFields(after));
        const stored = await tx.objectStore("pages").get(after.id);
        // Deleted for good in another tab, or on another device.
        if (before && !stored) continue;
        const fields = applyPatch(stored ? pageFields(stored) : {}, patch);
        void tx.objectStore("pages").put(pageFrom(after.id, fields, after));
        if (!isShared || isEmptyPatch(patch)) continue;
        await queue(tx, keyOf("page", after.id), patch);
        isQueued = true;
      }
      await tx.done;
      return isQueued;
    },

    async putComment(comment: CommentRecord, before?: CommentRecord): Promise<boolean> {
      const tx = writing();
      const isShared = await isLinked(tx);
      const patch = difference(before ? commentFields(before) : {}, commentFields(comment));
      void tx.objectStore("comments").put(comment);
      if (isShared) await queue(tx, keyOf("comment", comment.id), patch);
      await tx.done;
      return isShared;
    },

    async deleteComments(ids: string[]): Promise<boolean> {
      const tx = writing();
      const isShared = await isLinked(tx);
      for (const id of ids) {
        void tx.objectStore("comments").delete(id);
        if (isShared) {
          void tx.objectStore("pending").put({ key: keyOf("comment", id), isGone: true });
        }
      }
      await tx.done;
      return isShared;
    },

    loadDoc: (id: PageId) => db.get("docs", id),

    /** Like `loadDoc`, with the text in the form that can be merged. */
    async openDoc(id: PageId): Promise<StoredDoc | undefined> {
      const tools = await textTools();
      const tx = db.transaction("docs", "readwrite");
      let doc = await tx.store.get(id);
      if (doc && !doc.state) {
        // Made once and stored, because two tabs would each make a different one.
        doc = mergeable(tools, doc);
        void tx.store.put(doc);
      }
      await tx.done;
      return doc;
    },

    /** The first text of a new page. */
    async saveDoc(id: PageId, blocks: object[]): Promise<void> {
      const tools = await textTools();
      const tx = writing();
      void tx.objectStore("docs").put(mergeable(tools, { id, version: 1, blocks }));
      if (await isLinked(tx)) void tx.objectStore("texts").add({ page: id, data: null });
      await tx.done;
    },

    /** Adds pages with their text and comments, all of them or none. */
    async addNotes(notes: {
      pages: PageRecord[];
      docs: { id: PageId; blocks: object[] }[];
      comments: CommentRecord[];
    }): Promise<boolean> {
      const tools = await textTools();
      const docs: StoredDoc[] = [];
      for (const doc of notes.docs) {
        docs.push(mergeable(tools, { ...doc, version: 1 }));
        // Many pages take a while, and the app has to stay usable.
        if (docs.length % 20 === 0) await new Promise((resolve) => setTimeout(resolve));
      }
      const tx = writing();
      const isShared = await isLinked(tx);
      for (const page of notes.pages) {
        void tx.objectStore("pages").put(page);
        if (!isShared) continue;
        await queue(tx, keyOf("page", page.id), { set: pageFields(page), unset: [] });
      }
      for (const comment of notes.comments) {
        void tx.objectStore("comments").put(comment);
        if (!isShared) continue;
        await queue(tx, keyOf("comment", comment.id), { set: commentFields(comment), unset: [] });
      }
      for (const doc of docs) {
        void tx.objectStore("docs").put(doc);
        if (isShared) void tx.objectStore("texts").add({ page: doc.id, data: null });
      }
      await tx.done;
      return isShared;
    },

    /**
     * Stores what was typed. `next` is used as it is when nothing else was stored since
     * `basedOn`. Otherwise both are merged, and the result has to be shown.
     */
    async storeText(
      id: PageId,
      update: Uint8Array,
      basedOn: number,
      next: { blocks: object[]; state: Uint8Array },
    ): Promise<{ version: number; merged?: Uint8Array; isQueued: boolean }> {
      const tools = await textTools();
      const tx = writing();
      const stored = await tx.objectStore("docs").get(id);
      if (!stored && basedOn > 0) {
        // The page was deleted for good in the meantime.
        await tx.done;
        return { version: basedOn, isQueued: false };
      }
      let version = basedOn + 1;
      let merged: Uint8Array | undefined;
      if ((stored?.version ?? 0) === basedOn) {
        void tx.objectStore("docs").put({ id, version, ...next });
      } else ({ version, state: merged } = await mergeInto(tx, tools, id, update));
      const isQueued = await isLinked(tx);
      if (isQueued) void tx.objectStore("texts").add({ page: id, data: update });
      await tx.done;
      return { version, merged, isQueued };
    },

    async deletePages(ids: PageId[], fileIds: string[]): Promise<boolean> {
      const tx = writing();
      const isShared = await isLinked(tx);
      const comments = await removePages(tx, ids);
      for (const id of fileIds) void tx.objectStore("files").delete(id);
      if (isShared) {
        const keys = [
          ...ids.map((id) => keyOf("page", id)),
          ...comments.map((id) => keyOf("comment", id)),
        ];
        for (const key of keys) void tx.objectStore("pending").put({ key, isGone: true });
      }
      await tx.done;
      return isShared;
    },

    putFile: (file: StoredFile) => db.put("files", file),
    getFile: (id: string) => db.get("files", id),
    async deleteFiles(ids: string[]): Promise<void> {
      const tx = db.transaction("files", "readwrite");
      for (const id of ids) void tx.store.delete(id);
      await tx.done;
    },
    countFiles: () => db.count("files"),

    allChats: () => db.getAll("chats"),
    putChat: (chat: ChatRecord) => db.put("chats", chat),
    deleteChat: (id: string) => db.delete("chats", id),

    // --- The account ---

    async account(): Promise<Account | null> {
      const found = await db.get("meta", "account");
      return found?.id === "account" ? found.account : null;
    },

    /** From now on, everything on this device belongs to the account, also what is here already. */
    async link(account: Account): Promise<void> {
      const tx = writing();
      const known = await tx.objectStore("meta").get("account");
      void tx.objectStore("meta").put({ id: "account", account });
      if (!known) {
        for (const page of await tx.objectStore("pages").getAll()) {
          await queue(tx, keyOf("page", page.id), { set: pageFields(page), unset: [] });
        }
        for (const comment of await tx.objectStore("comments").getAll()) {
          await queue(tx, keyOf("comment", comment.id), { set: commentFields(comment), unset: [] });
        }
        for (const page of await tx.objectStore("docs").getAllKeys()) {
          void tx.objectStore("texts").add({ page, data: null });
        }
      }
      await tx.done;
    },

    /** The notes stay on this device and belong to nobody. */
    async unlink(): Promise<void> {
      const tx = writing();
      for (const table of ["pending", "sending", "texts", "meta"] as const) {
        void tx.objectStore(table).clear();
      }
      await tx.done;
    },

    /** Removes everything from this device. */
    async clear(): Promise<void> {
      const tx = writing();
      for (const table of ALL) void tx.objectStore(table).clear();
      await tx.done;
    },

    // --- Syncing ---

    /** For the sync engine. `onArrived` hears what other devices changed, after it is stored. */
    async syncStore(onArrived: (arrived: Partial<Arrived>) => void): Promise<SyncStore> {
      const tools = await textTools();

      async function sinceIn(tx: Write): Promise<number> {
        const found = await tx.objectStore("meta").get("since");
        return found?.id === "since" ? found.seq : 0;
      }
      async function reachedIn(tx: Write, seq: number | undefined) {
        if (seq !== undefined && seq > (await sinceIn(tx))) {
          void tx.objectStore("meta").put({ id: "since", seq });
        }
      }

      return {
        async since() {
          const found = await db.get("meta", "since");
          return found?.id === "since" ? found.seq : 0;
        },

        async nextBatch() {
          const tx = writing();
          const [unconfirmed] = await tx.objectStore("sending").getAll(null, 1);
          if (unconfirmed) return unconfirmed;
          const waiting = await tx.objectStore("pending").getAll(null, LIMITS.changes);
          let size = 0;
          const changes = waiting.filter((change, i) => {
            size += JSON.stringify(change).length;
            return i === 0 || size <= LIMITS.batch;
          });
          if (changes.length === 0) return null;
          const batch = { tx: crypto.randomUUID(), changes };
          for (const { key } of changes) void tx.objectStore("pending").delete(key);
          void tx.objectStore("sending").put(batch);
          await tx.done;
          return batch;
        },

        async confirmBatch(name) {
          await db.delete("sending", name);
        },

        async nextTexts(limit, except) {
          const tx = writing();
          const waiting = new Map<PageId, { upTo: number; data: (Uint8Array | null)[] }>();
          for (let at = await tx.objectStore("texts").openCursor(); at; at = await at.continue()) {
            const { page, data } = at.value;
            if (except.has(page)) continue;
            const known = waiting.get(page);
            if (!known && waiting.size >= limit) continue;
            waiting.set(page, { upTo: at.key, data: [...(known?.data ?? []), data] });
          }
          const pieces = [];
          for (const [page, { upTo, data }] of waiting) {
            // The page itself is stored in a moment, and has to be sent first.
            if (!(await tx.objectStore("pages").getKey(page))) continue;
            let parts = data.filter((part) => part !== null);
            const stored = data.includes(null) && (await tx.objectStore("docs").get(page));
            if (stored) {
              const doc = mergeable(tools, stored);
              if (!stored.state) void tx.objectStore("docs").put(doc);
              parts = [doc.state];
            }
            pieces.push({ page, upTo, data: toBase64(tools.mergeUpdates(parts)) });
          }
          await tx.done;
          return pieces;
        },

        async confirmText({ page, upTo }) {
          const tx = db.transaction("texts", "readwrite");
          const done = IDBKeyRange.upperBound(upTo);
          for (let at = await tx.store.openCursor(done); at; at = await at.continue()) {
            if (at.value.page === page) void at.delete();
          }
          await tx.done;
        },

        async takeRecords(records, seq) {
          const tx = writing();
          const own: Change[] = [
            ...(await tx.objectStore("sending").getAll()).flatMap(({ changes }) => changes),
            ...(await tx.objectStore("pending").getAll()),
          ];
          const arrived = { pages: [] as string[], gone: [] as string[], comments: [] as string[] };
          for (const record of records) {
            const { key } = record;
            const id = idOf(key);
            const mine = own.filter((change) => change.key === key);
            if ("isGone" in record) {
              void tx.objectStore("pending").delete(key);
              if (isPageKey(key)) arrived.gone.push(id);
              else {
                arrived.comments.push(id);
                void tx.objectStore("comments").delete(id);
              }
              continue;
            }
            if (mine.some((change) => "isGone" in change)) continue;
            // What this device changed and the server does not know yet stays on top.
            const fields = mine.reduce<Fields>(
              (all, change) => ("patch" in change ? applyPatch(all, change.patch) : all),
              record.fields,
            );
            if (isPageKey(key)) {
              const old = await tx.objectStore("pages").get(id);
              void tx.objectStore("pages").put(pageFrom(id, fields, old));
              arrived.pages.push(id);
            } else {
              void tx.objectStore("comments").put(commentFrom(id, fields));
              arrived.comments.push(id);
            }
          }
          if (arrived.gone.length) arrived.comments.push(...(await removePages(tx, arrived.gone)));
          await reachedIn(tx, seq);
          await tx.done;
          onArrived(arrived);
        },

        async takeText(page, data, seq) {
          const tx = writing();
          const isHere = (await tx.objectStore("pages").getKey(page)) !== undefined;
          const doc = isHere ? await mergeInto(tx, tools, page, fromBase64(data)) : null;
          await reachedIn(tx, seq);
          await tx.done;
          if (doc) onArrived({ docs: [{ id: page, version: doc.version, blocks: doc.blocks }] });
        },

        async reached(seq) {
          const tx = writing();
          await reachedIn(tx, seq);
          await tx.done;
        },

        async hasWaiting() {
          const counts = [db.count("pending"), db.count("sending"), db.count("texts")];
          return (await Promise.all(counts)).some((count) => count > 0);
        },
      };
    },
  };
}
