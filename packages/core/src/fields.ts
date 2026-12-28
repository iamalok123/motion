import type { CommentRecord, PageId, PageRecord } from "./records";

export type Json = string | number | boolean | null | Json[] | { [key: string]: Json };
/**
 * A record as single values, each with its own address, such as "title" or "values/<property>".
 * Two devices that change different values of the same page then both keep their change.
 */
export type Fields = Record<string, Json>;
export type Patch = { set: Fields; unset: string[] };

/** Which values are taken apart. Everything else is one value, and its last change wins. */
type Shape = { parts?: Record<string, Shape>; list?: Shape };
const WHOLE: Shape = {};
const PAGE: Shape = {
  parts: {
    values: WHOLE,
    database: {
      parts: {
        properties: { list: { parts: { options: { list: WHOLE } } } },
        views: { list: { parts: { filters: { list: WHOLE }, widths: WHOLE } } },
      },
    },
  },
};

/** Says that an object is there, even with nothing in it. */
const EXISTS = ".";
/** The order of a list. */
const ORDER = "#";

type Item = { [key: string]: Json | undefined };

function takeApart(value: Item, shape: Shape, path: string, out: Fields): void {
  for (const [key, each] of Object.entries(value)) {
    if (each === undefined) continue;
    const part = shape.parts?.[key];
    const address = path + key;
    if (part?.list) {
      const items = each as Item[];
      out[`${address}/${ORDER}`] = items.map((item) => item.id as string);
      for (const item of items) {
        out[`${address}/${item.id}/${EXISTS}`] = true;
        takeApart(item, part.list, `${address}/${item.id}/`, out);
      }
    } else if (part) {
      out[`${address}/${EXISTS}`] = true;
      takeApart(each as Item, part, `${address}/`, out);
    } else out[address] = each;
  }
}

type Branch = Map<string, Branch | Json>;

function toTree(fields: Fields): Branch {
  const tree: Branch = new Map();
  for (const [address, value] of Object.entries(fields)) {
    const steps = address.split("/");
    const last = steps.pop() ?? "";
    let at = tree;
    for (const step of steps) {
      let next = at.get(step);
      if (!(next instanceof Map)) at.set(step, (next = new Map()));
      at = next;
    }
    at.set(last, value);
  }
  return tree;
}

function putTogether(tree: Branch, shape: Shape): Item {
  const out: Item = {};
  for (const [key, each] of tree) {
    if (key === EXISTS) continue;
    const part = shape.parts?.[key];
    if (!(each instanceof Map)) {
      if (!part) out[key] = each;
    } else if (part?.list) {
      const order = each.get(ORDER);
      if (!Array.isArray(order)) continue;
      const known = [...each.keys()].filter((id) => id !== ORDER).sort();
      // An item added on another device may be missing from the order that won.
      const ids = new Set([...order.filter((id) => typeof id === "string"), ...known]);
      const { list } = part;
      out[key] = [...ids].flatMap((id) => {
        const item = each.get(id);
        // Deleted on one device and changed on another: it stays deleted.
        return item instanceof Map && item.has(EXISTS) ? [putTogether(item, list) as Json] : [];
      });
    } else if (part && each.has(EXISTS)) out[key] = putTogether(each, part) as Json;
  }
  return out;
}

/** Kept on each device only: what was opened here, and words that come from the page's text. */
const OWN = ["id", "text", "visitedAt"];

export function pageFields(page: PageRecord): Fields {
  const out: Fields = {};
  const shared = Object.entries(page).filter(([key]) => !OWN.includes(key));
  takeApart(Object.fromEntries(shared) as Item, PAGE, "", out);
  return out;
}

export function pageFrom(id: PageId, fields: Fields, old?: PageRecord): PageRecord {
  return {
    parentId: null,
    position: "i",
    title: "",
    icon: null,
    cover: null,
    createdAt: 0,
    updatedAt: 0,
    favourite: null,
    trashedAt: null,
    ...putTogether(toTree(fields), PAGE),
    id,
    visitedAt: old?.visitedAt ?? null,
    ...(old?.text !== undefined && { text: old.text }),
  };
}

export function commentFields(comment: CommentRecord): Fields {
  const out: Fields = {};
  takeApart({ ...comment, id: undefined }, WHOLE, "", out);
  return out;
}

export const commentFrom = (id: string, fields: Fields): CommentRecord =>
  ({ pageId: "", body: "", createdAt: 0, ...fields, id }) as CommentRecord;

const isSame = (a: Json | undefined, b: Json | undefined) =>
  a === b || JSON.stringify(a) === JSON.stringify(b);

export function difference(before: Fields, after: Fields): Patch {
  const set: Fields = {};
  for (const [address, value] of Object.entries(after)) {
    if (!isSame(before[address], value)) set[address] = value;
  }
  return { set, unset: Object.keys(before).filter((address) => !(address in after)) };
}

export const isEmptyPatch = (patch: Patch) =>
  patch.unset.length === 0 && Object.keys(patch.set).length === 0;

export function applyPatch(fields: Fields, patch: Patch | undefined): Fields {
  if (!patch) return fields;
  const unset = new Set(patch.unset);
  const kept = Object.entries(fields).filter(([address]) => !unset.has(address));
  return { ...Object.fromEntries(kept), ...patch.set };
}

/** One patch that does what the two do after each other. */
export function joinPatches(first: Patch | undefined, second: Patch): Patch {
  if (!first) return second;
  const set = applyPatch(first.set, second);
  const unset = new Set([...first.unset, ...second.unset]);
  return { set, unset: [...unset].filter((address) => !(address in set)) };
}
