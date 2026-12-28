import { keyOf, toBase64, type Fields, type FromServer, type SharedRecord } from "@motion/core";
import { applyUpdate, Doc, encodeStateAsUpdate, readBlocks, writeBlocks } from "@motion/core/text";
import { fromBase64 } from "@motion/core";
import { beforeEach, describe, expect, it } from "vitest";
import { WorkspaceLog } from "../src/log";
import { memorySql } from "./sqlite";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const page = (n: number) => keyOf("page", id(n));
const set = (n: number, fields: Fields) => ({ key: page(n), patch: { set: fields, unset: [] } });

let log: WorkspaceLog;
let tx = 0;
beforeEach(() => {
  log = new WorkspaceLog(memorySql());
});
const change = (...changes: unknown[]) => log.change(`t${++tx}`, changes);
function fieldsOf(n: number) {
  const found = [...log.missed(0)]
    .flatMap((message): SharedRecord[] => (message.type === "records" ? message.records : []))
    .find((record) => record.key === page(n));
  return found && "fields" in found ? found.fields : found && null;
}

describe("changes", () => {
  it("are applied once, however often they are sent", () => {
    const changes = [set(1, { title: "One" })];
    const first = log.change("same", changes);
    expect(first.answer).toEqual({ type: "ack", tx: "same", seq: 1 });
    change(set(1, { title: "Two" }));
    // The device that sends it again may have missed what happened since.
    const now = { key: page(1), fields: { title: "Two" } };
    expect(log.change("same", changes)).toEqual({
      answer: { ...first.answer, records: [now] },
      tell: null,
    });
    expect(fieldsOf(1)?.title).toBe("Two");
    expect(log.seq()).toBe(2);
  });

  it("that are wrong are refused, and the others are kept", () => {
    const { answer } = change(
      set(1, { title: "Good" }),
      set(2, { title: 5 }),
      { key: "page:../x", isGone: true },
      set(3, { "a/__proto__/b": 1 }),
      set(4, { text: "x".repeat(200_000) }),
      null,
    );
    expect(answer.refused).toEqual([page(2), "page:../x", page(3), page(4)]);
    expect(fieldsOf(1)?.title).toBe("Good");
    expect(fieldsOf(2)).toBeUndefined();
  });

  it("cannot bring back a page that was deleted for good", () => {
    change(set(1, { title: "One" }));
    change({ key: page(1), isGone: true });
    expect(change(set(1, { title: "Again" })).answer.records).toEqual([
      { key: page(1), isGone: true },
    ]);
    expect(fieldsOf(1)).toBeNull();
  });

  it("move pages out of a page that is deleted elsewhere", () => {
    change(set(1, { parentId: null, position: "a" }), set(2, { parentId: id(1), position: "b" }));
    const { tell } = change({ key: page(1), isGone: true });
    expect(tell?.records).toContainEqual({
      key: page(2),
      fields: { parentId: null, position: "b" },
    });
    expect(change(set(3, { parentId: id(1) })).answer.records).toEqual([
      { key: page(3), fields: { parentId: null, position: "i" } },
    ]);
  });

  it("cannot put two pages inside each other", () => {
    change(set(1, { parentId: null }), set(2, { parentId: null }));
    change(set(1, { parentId: id(2) }));
    const { answer } = change(set(2, { parentId: id(1) }));
    expect(answer.records).toEqual([{ key: page(2), fields: { parentId: null, position: "i" } }]);
  });
});

describe("text", () => {
  const doc = new Doc();
  const pieceOf = (text: string) => {
    const before = encodeStateAsUpdate(doc);
    writeBlocks(doc, [{ id: "a", type: "paragraph", content: text }]);
    expect(before).toBeDefined();
    return toBase64(encodeStateAsUpdate(doc));
  };
  const readAll = (messages: Iterable<FromServer>) => {
    const copy = new Doc();
    for (const message of messages) {
      if (message.type === "text") applyUpdate(copy, fromBase64(message.data));
    }
    return JSON.stringify(readBlocks(copy));
  };

  it("needs a page, and must be readable", () => {
    expect(log.text(id(1), pieceOf("x"))).toEqual({ why: "missing" });
    change(set(1, {}));
    expect(log.text(id(1), "not base 64!")).toEqual({ why: "invalid" });
    expect(log.text(id(1), toBase64(new Uint8Array([9, 9, 9])))).toEqual({ why: "invalid" });
    expect(log.text(id(1), pieceOf("x"))).toEqual({ seq: 2 });
  });

  it("is given to a device from where it left off, also after pieces were joined", () => {
    change(set(1, {}));
    for (let i = 0; i < 130; i++) log.text(id(1), pieceOf(`version ${i}`));
    expect(readAll(log.missed(0))).toContain("version 129");
    expect(readAll(log.missed(60))).toContain("version 129");
    expect([...log.missed(log.seq())]).toEqual([{ type: "ready", seq: 131 }]);
  });

  it("larger than one row is kept whole", () => {
    change(set(1, {}));
    const long = "long text ".repeat(400_000);
    log.text(id(1), pieceOf(long));
    expect(readAll(log.missed(0))).toContain(long);
  });
});
