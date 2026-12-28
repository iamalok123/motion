import { blockToNode } from "@blocknote/core";
import type { Node } from "prosemirror-model";
import { TextSelection, type Transaction } from "prosemirror-state";
import type { MotionBlock, MotionEditorInstance } from "./schema";

/*
 * Brings what another device wrote into an open editor. Only what differs is replaced, so the
 * caret, the selection and undo keep working in everything else.
 */

const syncing = new WeakSet<MotionEditorInstance>();

/** Whether the change that is being reported came from `syncEditor`, not from the person. */
export const isSyncing = (editor: MotionEditorInstance): boolean => syncing.has(editor);

/** Where someone is typing: a block, and the letters before the caret. */
export type Caret = { id: string; offset: number };

export function caretOf(editor: MotionEditorInstance): Caret | null {
  const { $head } = editor.prosemirrorState.selection;
  if (!$head.parent.isTextblock) return null;
  for (let depth = $head.depth; depth > 0; depth--) {
    const id: unknown = $head.node(depth).attrs.id;
    if (typeof id !== "string") continue;
    return { id, offset: $head.parentOffset };
  }
  return null;
}

const childrenOf = (node: Node): Node[] =>
  Array.from({ length: node.childCount }, (_, i) => node.child(i));

/** The longest run of numbers that already go up. Everything else has to move. */
function inOrder(numbers: number[]): Set<number> {
  const ends: number[] = [];
  const before = new Map<number, number | undefined>();
  for (const number of numbers) {
    if (number < 0) continue;
    let at = ends.findIndex((end) => end > number);
    if (at < 0) at = ends.length;
    before.set(number, ends[at - 1]);
    ends[at] = number;
  }
  const kept = new Set<number>();
  for (let at = ends.at(-1); at !== undefined; at = before.get(at)) kept.add(at);
  return kept;
}

/** Works from the end to the start, so that positions that are still to come stay right. */
function patchGroup(tr: Transaction, old: Node, next: Node, start: number) {
  const [has, wants] = [childrenOf(old), childrenOf(next)];
  const positions = [start];
  for (const child of has) positions.push((positions.at(-1) ?? 0) + child.nodeSize);
  const indexes = new Map(has.map((child, i) => [child.attrs.id as string, i]));
  const wanted = wants.map((child) => indexes.get(child.attrs.id as string) ?? -1);
  const kept = inOrder(wanted);

  let boundary = has.length;
  const at = (index: number) => positions[index] ?? start;
  for (let i = wants.length - 1; i >= 0; i--) {
    const [child, index] = [wants[i], wanted[i] ?? -1];
    if (!child) continue;
    if (!kept.has(index)) {
      tr.insert(at(boundary), child);
      continue;
    }
    if (index + 1 < boundary) tr.delete(at(index + 1), at(boundary));
    boundary = index;
    const before = has[index];
    if (before && !before.eq(child)) patchBlock(tr, before, child, at(index));
  }
  if (boundary > 0) tr.delete(at(0), at(boundary));
}

function patchBlock(tr: Transaction, old: Node, next: Node, pos: number) {
  const [text, wantedText] = [old.firstChild, next.firstChild];
  if (old.type !== next.type || old.childCount === 0 || !text || !wantedText || old.isTextblock) {
    tr.replaceWith(pos, pos + old.nodeSize, next);
    return;
  }
  const [group, wantedGroup] = [old.maybeChild(1), next.maybeChild(1)];
  const groupAt = pos + 1 + text.nodeSize;
  if (group && wantedGroup) patchGroup(tr, group, wantedGroup, groupAt + 1);
  else if (group) tr.delete(groupAt, groupAt + group.nodeSize);
  else if (wantedGroup) tr.insert(groupAt, wantedGroup);

  if (!text.eq(wantedText)) patchText(tr, text, wantedText, pos + 1);
  if (!old.hasMarkup(next.type, next.attrs, next.marks)) {
    tr.setNodeMarkup(pos, undefined, next.attrs, next.marks);
  }
}

function patchText(tr: Transaction, old: Node, next: Node, pos: number) {
  const from = old.content.findDiffStart(next.content);
  if (!old.inlineContent || !next.inlineContent || (from !== null && old.type !== next.type)) {
    tr.replaceWith(pos, pos + old.nodeSize, next);
    return;
  }
  const end = old.content.findDiffEnd(next.content);
  if (from !== null && end) {
    // With equal letters next to each other, the two ends can overlap.
    const overlap = Math.max(0, from - Math.min(end.a, end.b));
    tr.replace(pos + 1 + from, pos + 1 + end.a + overlap, next.slice(from, end.b + overlap));
  }
  if (!old.hasMarkup(next.type, next.attrs, next.marks)) {
    tr.setNodeMarkup(pos, next.type, next.attrs, next.marks);
  }
}

const isAt = ({ selection: { $head } }: Transaction, { id, offset }: Caret) =>
  $head.parentOffset === offset && $head.depth > 0 && $head.node($head.depth - 1).attrs.id === id;

function putCaret(tr: Transaction, { id, offset }: Caret) {
  tr.doc.descendants((node, pos) => {
    if (node.attrs.id !== id) return true;
    const text = node.firstChild;
    if (text?.isTextblock) {
      const at = Math.min(offset, text.content.size);
      tr.setSelection(TextSelection.create(tr.doc, pos + 2 + at));
    }
    return false;
  });
}

/**
 * Makes the editor show `blocks`. Returns false when that has to wait, because the person is in
 * the middle of a word that the keyboard still changes.
 * `caret` is where the caret belongs now. Without it, it stays as near as possible.
 */
export function syncEditor(
  editor: MotionEditorInstance,
  blocks: MotionBlock[],
  caret: Caret | null = caretOf(editor),
): boolean {
  if (editor.prosemirrorView.composing) return false;
  const { doc, schema } = editor.prosemirrorState;
  const old = doc.firstChild;
  if (!old || blocks.length === 0) return true;
  const next = old.type.create(
    old.attrs,
    blocks.map((block) => blockToNode(block, schema)),
  );
  if (old.eq(next)) return true;

  const { empty: isCaret } = editor.prosemirrorState.selection;
  syncing.add(editor);
  try {
    editor.transact((tr) => {
      patchGroup(tr, old, next, 1);
      if (!tr.doc.firstChild?.eq(next)) {
        tr.replaceWith(0, tr.doc.content.size, next);
      }
      if (caret && isCaret && !isAt(tr, caret)) putCaret(tr, caret);
      tr.setMeta("addToHistory", false);
    });
  } finally {
    syncing.delete(editor);
  }
  return true;
}
