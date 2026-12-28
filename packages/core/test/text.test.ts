import { describe, expect, it } from "vitest";
import {
  applyText,
  applyUpdate,
  Doc,
  encodeStateAsUpdate,
  encodeStateVector,
  followCaret,
  readBlocks,
  toPieces,
  writeBlocks,
  type Block,
  type Piece,
} from "../src/text";

const line = (id: string, content: unknown = "", more: Partial<Block> = {}): Block => ({
  id,
  type: "paragraph",
  props: {},
  content,
  children: [],
  ...more,
});

/** One device: a stored page, and the page as its editor shows it. */
class Device {
  doc = new Doc();
  constructor(blocks: Block[] = []) {
    if (blocks.length) writeBlocks(this.doc, blocks);
  }
  read = () => readBlocks(this.doc);
  edit(change: (blocks: Block[]) => Block[] | undefined, caret?: { id: string; offset: number }) {
    const blocks = structuredClone(this.read());
    writeBlocks(this.doc, change(blocks) ?? blocks, caret);
  }
  type(id: string, at: number, letters: string) {
    this.edit(
      (blocks) => {
        const block = find(blocks, id);
        const text = textOf(block);
        block.content = text.slice(0, at) + letters + text.slice(at);
        return undefined;
      },
      { id, offset: at + letters.length },
    );
  }
}

const textOf = (block: Block) =>
  toPieces(block.content)
    .map(({ insert }) => (typeof insert === "string" ? insert : "@"))
    .join("");
function all(blocks: Block[]): Block[] {
  return blocks.flatMap((block) => [block, ...all(block.children ?? [])]);
}
function find(blocks: Block[], id: string): Block {
  const block = all(blocks).find((each) => each.id === id);
  if (!block) throw new Error(`No block ${id}`);
  return block;
}
const show = (blocks: Block[], level = 0): string[] =>
  blocks.flatMap((block) => [
    `${">".repeat(level)}${textOf(block)}`,
    ...show(block.children ?? [], level + 1),
  ]);

function sync(...devices: Device[]) {
  for (let round = 0; round < 2; round++) {
    for (const from of devices) {
      for (const to of devices) {
        if (from === to) continue;
        applyUpdate(to.doc, encodeStateAsUpdate(from.doc, encodeStateVector(to.doc)));
      }
    }
  }
}

function two(blocks: Block[]) {
  const [a, b] = [new Device(blocks), new Device()];
  sync(a, b);
  return [a, b] as const;
}

function expectSame(a: Device, b: Device) {
  expect(b.read()).toEqual(a.read());
}

describe("two devices that were apart", () => {
  const start = [line("f", "first"), line("h", "hello world"), line("t", "task")];
  const cases: [string, (blocks: Block[]) => Block[] | undefined, string[]][] = [
    [
      "turns the line into a heading",
      (blocks) => void (find(blocks, "h").type = "heading"),
      ["first", "hello world BBB", "task"],
    ],
    [
      "indents the line",
      ([f, h, t]) => [{ ...f, children: [h] }, t] as Block[],
      ["first", ">hello world BBB", "task"],
    ],
    [
      "moves the line up",
      ([f, h, t]) => [h, f, t] as Block[],
      ["hello world BBB", "first", "task"],
    ],
    [
      "types at the start",
      (blocks) => void (find(blocks, "h").content = "AAA hello world"),
      ["first", "AAA hello world BBB", "task"],
    ],
    ["deletes the line", ([f, , t]) => [f, t] as Block[], ["first", "hello world BBB", "task"]],
  ];
  it.each(cases)("one %s while the other types in it", (_, change, expected) => {
    const [a, b] = two(start);
    a.edit(change);
    b.type("h", 11, " BBB");
    sync(a, b);
    expect(show(a.read())).toEqual(expected);
    expectSame(a, b);
  });

  it("one splits the line while the other types at its end", () => {
    const [a, b] = two(start);
    a.edit(([f, h, t]) => [f, { ...h, content: "hello " }, line("n", "world"), t] as Block[], {
      id: "n",
      offset: 0,
    });
    b.type("h", 11, " BBB");
    sync(a, b);
    expect(show(a.read()).join("|").split(" BBB")).toHaveLength(2);
    expectSame(a, b);
  });

  it("both move the same line", () => {
    const [a, b] = two(start);
    a.edit(([f, h, t]) => [h, f, t] as Block[]);
    b.edit(([f, h, t]) => [f, t, h] as Block[]);
    sync(a, b);
    expect(show(a.read()).sort()).toEqual(["first", "hello world", "task"]);
    expectSame(a, b);
  });

  it("each puts a block inside the other's", () => {
    const [a, b] = two(start);
    a.edit(([f, h, t]) => [{ ...h, children: [f] }, t] as Block[]);
    b.edit(([f, h, t]) => [{ ...f, children: [h] }, t] as Block[]);
    sync(a, b);
    expect(all(a.read())).toHaveLength(3);
    expectSame(a, b);
  });

  it("one deletes a list while the other puts a line into it", () => {
    const [a, b] = two([line("f", "list", { children: [line("c", "in it")] }), line("t", "end")]);
    a.edit(([, t]) => [t] as Block[]);
    b.edit(
      ([f, t]) => [{ ...f, children: [...(f?.children ?? []), line("n", "new")] }, t] as Block[],
    );
    sync(a, b);
    expect(show(a.read())).toEqual(["new", "end"]);
    expectSame(a, b);
  });

  it("both write several lines at the end, and the two texts do not mix", () => {
    const [a, b] = two(start);
    for (let i = 1; i <= 3; i++) {
      a.edit((blocks) => [...blocks, line(`a${i}`, `A${i}`)]);
      b.edit((blocks) => [...blocks, line(`b${i}`, `B${i}`)]);
    }
    a.edit((blocks) => [...blocks, line("a4", "A4"), line("a5", "A5")]);
    sync(a, b);
    const added = show(a.read()).slice(3).join("");
    expect(["A1A2A3A4A5B1B2B3", "B1B2B3A1A2A3A4A5"]).toContain(added);
    expectSame(a, b);
  });

  it("each changes another property", () => {
    const [a, b] = two([line("c", "x", { props: { checked: false, color: "red" } })]);
    a.edit((blocks) => void (find(blocks, "c").props = { checked: true, color: "red" }));
    b.edit((blocks) => void (find(blocks, "c").props = { checked: false, color: "blue" }));
    sync(a, b);
    expect(a.read()[0]?.props).toEqual({ checked: true, color: "blue" });
    expectSame(a, b);
  });
});

it("keeps looks, links, things in a line, tables and blocks without text", () => {
  const blocks = [
    line("a", [
      { type: "text", text: "bold ", styles: { bold: true } },
      {
        type: "link",
        href: "https://a.example",
        content: [{ type: "text", text: "link", styles: {} }],
      },
      { type: "mention", props: { page: "p" } },
      { type: "text", text: " end", styles: { bold: true, textColor: "red" } },
    ]),
    line("b", { type: "tableContent", rows: [{ cells: ["1", "2"] }] }, { type: "table" }),
    { id: "c", type: "image", props: { url: "file:1" }, children: [] },
  ];
  expect(new Device(blocks).read()).toEqual(blocks);
});

it("keeps the caret next to its letter while others type around it", () => {
  const [a, b] = two([line("x", "second")]);
  const caretNow = followCaret(a.doc, { id: "x", offset: 3 });
  b.type("x", 6, " one");
  b.type("x", 0, "a ");
  sync(a, b);
  expect(caretNow()).toEqual({ id: "x", offset: 5 });
  expect(followCaret(a.doc, { id: "none", offset: 0 })()).toBeNull();
});

it("changes nothing when nothing changed", () => {
  const device = new Device([line("a", "one"), line("b", "two", { children: [line("c", "x")] })]);
  const before = encodeStateAsUpdate(device.doc);
  device.edit((blocks) => blocks);
  expect(encodeStateAsUpdate(device.doc)).toEqual(before);
});

it("brings back a deleted block with the same id, as undo does", () => {
  const device = new Device([line("a", "one"), line("b", "two")]);
  device.edit(([a]) => [a] as Block[]);
  expect(show(device.read())).toEqual(["one"]);
  device.edit(([a]) => [a, line("b", "two")] as Block[]);
  expect(show(device.read())).toEqual(["one", "two"]);
});

describe("the smallest change of a line", () => {
  const opsFor = (before: Piece[], after: Piece[], caret?: number) => {
    const text = new Doc().getText("t");
    text.applyDelta(before);
    let delta: unknown = [];
    text.observe((event) => (delta = event.delta));
    text.doc?.transact(() => applyText(text, after, caret));
    return delta;
  };
  const plain = (insert: string) => toPieces(insert);

  it("is one letter for one letter", () => {
    expect(opsFor(plain("helo"), plain("hello"), 4)).toEqual([{ retain: 3 }, { insert: "l" }]);
  });
  it("is at the caret when letters repeat", () => {
    expect(opsFor(plain("aaa"), plain("aaaa"), 1)).toEqual([{ insert: "a" }]);
  });
  it("keeps the letters when only the look changes", () => {
    const bold = toPieces([{ type: "text", text: "hello", styles: { bold: true } }]);
    expect(opsFor(plain("hello"), bold)).toEqual([{ retain: 5, attributes: { bold: true } }]);
    expect(opsFor(bold, plain("hello"))).toEqual([{ retain: 5, attributes: { bold: null } }]);
  });
  it("never cuts an emoji in half", () => {
    // These two share their first half.
    expect(opsFor(plain("a😀b"), plain("a😁b"))).toEqual([
      { retain: 1 },
      { delete: 2 },
      { insert: "😁" },
    ]);
  });
});

/** The same random numbers every time. */
function numbers(seed: number) {
  return (below: number) => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return Math.floor((seed / 2 ** 32) * below);
  };
}

it("loses no letter in 250 random rounds on three devices", { timeout: 60_000 }, () => {
  const pick = numbers(7);
  let lost = 0;
  for (let round = 0; round < 250; round++) {
    const devices = [
      new Device(Array.from({ length: 5 }, (_, i) => line(`s${i}`, "some text"))),
      new Device(),
      new Device(),
    ];
    sync(...devices);
    const typed: string[] = [];
    for (let step = 0; step < 40; step++) {
      const device = devices[pick(3)] as Device;
      const ids = all(device.read()).map((block) => block.id);
      const id = ids[pick(ids.length)];
      if (id === undefined) continue;
      const kind = pick(10);
      if (kind < 5) {
        const letter = String.fromCharCode(0xe000 + typed.length);
        typed.push(letter);
        device.type(id, pick(textOf(find(device.read(), id)).length + 1), letter);
      } else if (kind === 5) {
        // Enter in the middle of a line.
        device.edit((blocks) => {
          const [block, text] = [find(blocks, id), textOf(find(blocks, id))];
          const at = pick(text.length + 1);
          block.content = text.slice(0, at);
          block.children = [line(`n${round}-${step}`, text.slice(at)), ...(block.children ?? [])];
          return undefined;
        });
      } else if (kind === 6) {
        // Moves a block to the end or into another block.
        device.edit((blocks) => {
          const block = find(blocks, id);
          const without = (list: Block[]): Block[] =>
            list
              .filter((each) => each !== block)
              .map((each) => Object.assign(each, { children: without(each.children ?? []) }));
          const rest = without(blocks);
          const others = all(rest);
          const target = others[pick(others.length + 1)];
          if (target) target.children?.push(block);
          else rest.push(block);
          return rest;
        });
      } else if (kind === 7) {
        const type = ["paragraph", "heading", "checkListItem"][pick(3)] ?? "";
        device.edit((blocks) => void (find(blocks, id).type = type));
      } else sync(device, devices[pick(3)] as Device);
    }
    sync(...devices);
    const [a, b, c] = devices as [Device, Device, Device];
    expectSame(a, b);
    expectSame(a, c);
    const text = all(a.read()).map(textOf).join("");
    lost += typed.filter((letter) => !text.includes(letter)).length;
  }
  expect(lost).toBe(0);
});
