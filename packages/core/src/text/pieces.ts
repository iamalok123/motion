import type * as Y from "yjs";
import type { Json } from "../fields";

/** Letters, or one thing that stands in the line, such as a mention. */
export type Piece = { insert: string | object; attributes?: Record<string, Json> };

type Inline = {
  type: string;
  text?: string;
  styles?: Record<string, Json>;
  href?: string;
  content?: unknown;
  props?: Record<string, Json>;
};

const LINK = "link";
const key = (value: unknown) => JSON.stringify(value);
/** The same looks in the same order, so that they can be compared. */
const sorted = (looks: Record<string, Json>) =>
  Object.fromEntries(Object.entries(looks).sort(([a], [b]) => (a < b ? -1 : 1)));

function join(pieces: Piece[]): Piece[] {
  const out: Piece[] = [];
  for (const { insert, attributes = {} } of pieces) {
    if (insert === "") continue;
    const looks = sorted(attributes);
    const last = out.at(-1);
    if (last && typeof insert === "string" && typeof last.insert === "string") {
      if (key(last.attributes) === key(looks)) {
        last.insert += insert;
        continue;
      }
    }
    out.push({ insert, attributes: looks });
  }
  return out;
}

/** A line as the editor describes it, as pieces that can be merged. */
export function toPieces(content: unknown): Piece[] {
  if (typeof content === "string") return join([{ insert: content }]);
  if (!Array.isArray(content)) return [];
  return join(
    (content as (Inline | string)[]).flatMap((node): Piece[] => {
      if (typeof node === "string") return [{ insert: node }];
      if (node.type === "link") {
        const href = node.href ?? "";
        return toPieces(node.content).map(({ insert, attributes }) => ({
          insert,
          attributes: { ...attributes, [LINK]: href },
        }));
      }
      if (node.type === "text") return [{ insert: node.text ?? "", attributes: node.styles }];
      const { styles, ...embed } = node;
      return [{ insert: embed, attributes: styles }];
    }),
  );
}

export function toContent(pieces: Piece[]): object[] {
  const out: object[] = [];
  let open: { type: "link"; href: string; content: object[] } | undefined;
  for (const { insert, attributes = {} } of join(pieces)) {
    const { [LINK]: href, ...styles } = attributes;
    const node = typeof insert === "string" ? { type: "text", text: insert, styles } : insert;
    if (typeof href !== "string") {
      open = undefined;
      out.push(node);
    } else if (open?.href === href) open.content.push(node);
    else {
      open = { type: "link", href, content: [node] };
      out.push(open);
    }
  }
  return out;
}

export const textLength = (pieces: Piece[]) =>
  pieces.reduce((sum, { insert }) => sum + (typeof insert === "string" ? insert.length : 1), 0);

/** One entry for each letter, so that lines with things in them can be compared like text. */
const spread = (pieces: Piece[]): string[] =>
  pieces.flatMap(({ insert }) => (typeof insert === "string" ? insert.split("") : [key(insert)]));

function cut(pieces: Piece[], from: number, to: number): Piece[] {
  const out: Piece[] = [];
  let at = 0;
  for (const { insert, attributes } of pieces) {
    const length = typeof insert === "string" ? insert.length : 1;
    const [start, end] = [Math.max(from, at), Math.min(to, at + length)];
    if (start < end) {
      const part = typeof insert === "string" ? insert.slice(start - at, end - at) : insert;
      out.push({ insert: part, attributes });
    }
    at += length;
  }
  return out;
}

const isSecondHalf = (letter: string | undefined) =>
  letter?.length === 1 && letter >= "\udc00" && letter <= "\udfff";

/**
 * Makes `target` say the same as `next` with the smallest change, so that what another device
 * types in the same line stays. `caret` tells which of several equal letters was typed.
 */
export function applyText(target: Y.Text, next: Piece[], caret?: number): void {
  const before = toPiecesOf(target);
  if (key(before) === key(next)) return;
  const [old, now] = [spread(before), spread(next)];
  const shortest = Math.min(old.length, now.length);
  const afterCaret = caret === undefined ? shortest : Math.max(0, now.length - caret);

  const sameEnd = (limit: number) => {
    let same = 0;
    while (same < limit && old.at(-1 - same) === now.at(-1 - same)) same++;
    return same;
  };
  let end = sameEnd(Math.min(shortest, afterCaret));
  let start = 0;
  while (start < shortest - end && old[start] === now[start]) start++;
  end = sameEnd(shortest - start);
  // An emoji can be two letters long and must not be cut in half.
  if (start > 0 && (isSecondHalf(old[start]) || isSecondHalf(now[start]))) start--;
  if (end > 0 && isSecondHalf(now[now.length - end])) end--;

  const removed = old.length - end - start;
  if (removed > 0) target.delete(start, removed);
  let at = start;
  for (const { insert, attributes = {} } of cut(next, start, now.length - end)) {
    if (typeof insert === "string") {
      target.insert(at, insert, attributes);
      at += insert.length;
    } else {
      target.insertEmbed(at, insert, attributes);
      at++;
    }
  }

  // The letters are right now. What is left is how they look.
  const looksOf = (pieces: Piece[]) =>
    pieces.flatMap(({ insert, attributes = {} }) =>
      Array.from({ length: typeof insert === "string" ? insert.length : 1 }, () => attributes),
    );
  const [has, wants] = [looksOf(toPiecesOf(target)), looksOf(next)];
  for (let i = 0; i < wants.length;) {
    const change: Record<string, Json> = {};
    for (const name of new Set([...Object.keys(has[i] ?? {}), ...Object.keys(wants[i] ?? {})])) {
      const wanted = wants[i]?.[name] ?? null;
      if (key(has[i]?.[name] ?? null) !== key(wanted)) change[name] = wanted;
    }
    let length = 1;
    while (
      i + length < wants.length &&
      has[i + length] === has[i] &&
      wants[i + length] === wants[i]
    )
      length++;
    if (Object.keys(change).length > 0) target.format(i, length, change);
    i += length;
  }
}

export const toPiecesOf = (text: Y.Text): Piece[] => join(text.toDelta() as Piece[]);
