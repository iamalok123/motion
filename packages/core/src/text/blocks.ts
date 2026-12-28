import * as Y from "yjs";
import type { Json } from "../fields";
import { between } from "../order";
import { applyText, toContent, toPieces, toPiecesOf } from "./pieces";

/** A block as the editor describes it. */
export type Block = {
  id: string;
  type: string;
  props?: Record<string, Json | undefined>;
  content?: unknown;
  children?: Block[];
};

/*
 * A page is a map from each block's id to its own entry:
 *   type           "paragraph", "heading" …
 *   prop:<name>    one entry for each property
 *   place          { parent, position }, always changed together
 *   text           the line, which merges letter by letter
 *   value          a table, as one value
 *   gone           set when deleted: what the block said then
 * Changing or moving a block never replaces its entry, so nothing typed elsewhere is lost.
 */
type Entry = Y.Map<unknown>;
type Place = { parent: string | null; position: string };

const entriesOf = (doc: Y.Doc) => doc.getMap<Entry>("blocks");
const PROP = "prop:";

const placeOf = (entry: Entry) => entry.get("place") as Place;
const textOf = (entry: Entry) => entry.get("text") as Y.Text;

/** Changes when the text does. */
function saying(entry: Entry): string {
  const text = JSON.stringify([toPiecesOf(textOf(entry)), entry.get("value") ?? null]);
  let hash = 5381;
  for (let i = 0; i < text.length; i++) hash = ((hash * 33) ^ text.charCodeAt(i)) >>> 0;
  return `${text.length}:${hash.toString(36)}`;
}

/**
 * A block that was deleted on one device while another typed in it is not gone: the text that was
 * deleted is not the text that is there. It shows again, on every device.
 */
function isGone(entry: Entry): boolean {
  const gone = entry.get("gone");
  return typeof gone === "string" && gone === saying(entry);
}

type Row = { id: string; parent: string | null };

/** What is shown, in order, with the parent it is shown under. The same on every device. */
function shown(doc: Y.Doc): Row[] {
  const entries = entriesOf(doc);
  const ids = [...entries.keys()].filter((id) => entries.get(id)?.get("place")).sort();
  const parents = new Map<string, string | null>();
  for (const id of ids) {
    const parent = placeOf(entries.get(id) as Entry).parent;
    parents.set(id, parent !== null && entries.get(parent)?.get("place") ? parent : null);
  }
  // Two devices can put two blocks inside each other. The one with the smallest id then comes out.
  const checked = new Set<string>();
  for (const id of ids) {
    const path: string[] = [];
    let at: string | null = id;
    while (at !== null && !checked.has(at) && !path.includes(at)) {
      path.push(at);
      at = parents.get(at) ?? null;
    }
    if (at !== null && path.includes(at)) {
      const smallest = path.slice(path.indexOf(at)).sort()[0];
      if (smallest !== undefined) parents.set(smallest, null);
    }
    for (const each of path) checked.add(each);
  }

  const inside = new Map<string | null, { id: string; position: string }[]>();
  for (const id of ids) {
    const parent = parents.get(id) ?? null;
    const list = inside.get(parent) ?? [];
    list.push({ id, position: placeOf(entries.get(id) as Entry).position });
    inside.set(parent, list);
  }
  const rows: Row[] = [];
  const visit = (stored: string | null, parent: string | null) => {
    const list = inside.get(stored) ?? [];
    // `ids` are sorted and sorting keeps that order, so equal positions are ordered by id.
    list.sort((a, b) => (a.position < b.position ? -1 : a.position > b.position ? 1 : 0));
    for (const { id } of list) {
      const isDeleted = isGone(entries.get(id) as Entry);
      if (!isDeleted) rows.push({ id, parent });
      // What another device put into a deleted block takes its place.
      visit(id, isDeleted ? parent : id);
    }
  };
  visit(null, null);
  return rows;
}

export function readBlocks(doc: Y.Doc): Block[] {
  const entries = entriesOf(doc);
  const top: Block[] = [];
  const made = new Map<string, Block>();
  for (const { id, parent } of shown(doc)) {
    const entry = entries.get(id) as Entry;
    const props: Record<string, Json> = {};
    for (const [name, value] of entry.entries()) {
      if (name.startsWith(PROP)) props[name.slice(PROP.length)] = value as Json;
    }
    const kind = entry.get("holds");
    const block: Block = {
      id,
      type: entry.get("type") as string,
      props,
      ...(kind === "line" && { content: toContent(toPiecesOf(textOf(entry))) }),
      ...(kind === "value" && { content: entry.get("value") }),
      children: [],
    };
    made.set(id, block);
    (parent === null ? top : (made.get(parent)?.children ?? top)).push(block);
  }
  return top;
}

/** The longest run of rows that are already in the right order; only the others have to move. */
function inOrder(positions: (string | null)[]): Set<number> {
  const ends: number[] = [];
  const before: number[] = [];
  positions.forEach((position, i) => {
    if (position === null) return;
    let [low, high] = [0, ends.length];
    while (low < high) {
      const middle = (low + high) >> 1;
      if ((positions[ends[middle] ?? 0] ?? "") < position) low = middle + 1;
      else high = middle;
    }
    before[i] = ends[low - 1] ?? -1;
    ends[low] = i;
  });
  const kept = new Set<number>();
  for (let i = ends.at(-1) ?? -1; i >= 0; i = before[i] ?? -1) kept.add(i);
  return kept;
}

const COUNTER = 4;

/**
 * Lines written one after another share a mark, which is random for each opened page. Two devices
 * that both write at the end of a page while offline then get two whole texts below each other,
 * not alternating lines.
 */
function placer(doc: Y.Doc) {
  const mark = doc.clientID.toString(36).padStart(5, "0").slice(-5);
  return (before: string | null, after: string | null): string => {
    const head = before?.slice(0, -COUNTER);
    if (before && head?.endsWith(mark)) {
      const next = (parseInt(before.slice(-COUNTER), 36) + 1).toString(36).padStart(COUNTER, "0");
      const place = head + next;
      if (next.length === COUNTER && (after === null || place < after)) return place;
    }
    // Two devices can choose equal places. The next one then goes after both.
    const end = after !== null && before !== null && after <= before ? null : after;
    return `${between(before, end)}${mark}i001`;
  };
}

const isSame = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b);

export type Caret = { id: string; offset: number };

/** Remembers which letter the caret is next to. Call the result after others' changes came in. */
export function followCaret(doc: Y.Doc, caret: Caret | null): () => Caret | null {
  if (!caret) return () => null;
  const text = entriesOf(doc).get(caret.id)?.get("text");
  if (!(text instanceof Y.Text)) return () => null;
  const { id, offset } = caret;
  const place = Y.createRelativePositionFromTypeIndex(text, Math.min(offset, text.length), -1);
  return () => {
    const now = Y.createAbsolutePositionFromRelativePosition(place, doc);
    return now && { id, offset: now.index };
  };
}

/**
 * Makes the stored page say what the editor says, changing only what differs.
 * `caret` is where the person is typing, as a block and the letters before it.
 */
export function writeBlocks(doc: Y.Doc, blocks: Block[], caret?: Caret | null): void {
  const entries = entriesOf(doc);
  doc.transact(() => {
    const had = new Map(shown(doc).map((row) => [row.id, row]));
    const place = placer(doc);
    const seen = new Set<string>();

    const visit = (list: Block[], parent: string | null) => {
      const stored = list.map(({ id }) => {
        const entry = entries.get(id);
        const at = entry && had.get(id);
        return at && at.parent === parent && placeOf(entry).parent === parent
          ? placeOf(entry).position
          : null;
      });
      const kept = inOrder(stored);
      let before: string | null = null;
      list.forEach((block, i) => {
        seen.add(block.id);
        let position: string;
        if (kept.has(i)) position = stored[i] ?? "";
        else {
          let after: string | null = null;
          for (let j = i + 1; j < list.length && after === null; j++) {
            if (kept.has(j)) after = stored[j] ?? null;
          }
          position = place(before, after);
        }
        before = position;
        writeBlock(block, kept.has(i) ? null : { parent, position });
        visit(block.children ?? [], block.id);
      });
    };

    const writeBlock = (block: Block, moved: Place | null) => {
      let entry = entries.get(block.id);
      if (!entry) {
        entry = new Y.Map();
        entries.set(block.id, entry);
        entry.set("text", new Y.Text());
      }
      const put = (name: string, value: unknown) => {
        if (!isSame(entry.get(name), value)) entry.set(name, value);
      };
      if (entry.has("gone")) entry.delete("gone");
      if (moved) put("place", moved);
      put("type", block.type);
      for (const [name, value] of Object.entries(block.props ?? {})) {
        if (value !== undefined) put(PROP + name, value);
      }
      const { content } = block;
      const isLine = typeof content === "string" || Array.isArray(content);
      put("holds", isLine ? "line" : content ? "value" : "nothing");
      if (isLine) {
        applyText(
          textOf(entry),
          toPieces(content),
          caret?.id === block.id ? caret.offset : undefined,
        );
      } else if (content) put("value", content);
    };

    visit(blocks, null);
    for (const id of had.keys()) {
      const entry = entries.get(id);
      if (entry && !seen.has(id)) entry.set("gone", saying(entry));
    }
  }, "local");
}
