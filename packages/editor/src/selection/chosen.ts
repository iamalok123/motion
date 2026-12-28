import { createExtension } from "@blocknote/core";
import { Fragment, Slice, type Node } from "prosemirror-model";
import { Plugin, PluginKey, TextSelection, type EditorState } from "prosemirror-state";
import { Decoration, DecorationSet } from "prosemirror-view";
import type { MotionBlock, MotionEditorInstance } from "../schema";

/*
 * Whole blocks can be selected, apart from words. Which ones is part of the editor's state, so
 * blocks that another device deletes leave the selection by themselves.
 */

type Chosen = { ids: readonly string[]; marks: DecorationSet };
const NONE: Chosen = { ids: [], marks: DecorationSet.empty };
const key = new PluginKey<Chosen>("motion-chosen-blocks");

const isBlock = (node: Node) => node.type.name === "blockContainer";

/** In the order of the page. A block stands for the ones inside it. */
function find(doc: Node, wanted: ReadonlySet<string>): Chosen {
  if (wanted.size === 0) return NONE;
  const ids: string[] = [];
  const marks: Decoration[] = [];
  doc.descendants((node, pos) => {
    if (!isBlock(node)) return !node.isTextblock;
    const id = node.attrs.id as string;
    if (!wanted.has(id)) return true;
    ids.push(id);
    marks.push(Decoration.node(pos, pos + node.nodeSize, { class: "is-chosen" }));
    return false;
  });
  return ids.length ? { ids, marks: DecorationSet.create(doc, marks) } : NONE;
}

export const chosenIn = (state: EditorState): readonly string[] =>
  key.getState(state)?.ids ?? NONE.ids;

const isSame = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every((id, i) => id === b[i]);

/** Selects exactly these blocks. */
export function choose(editor: MotionEditorInstance, ids: readonly string[]): void {
  const view = editor.prosemirrorView;
  const next = find(view.state.doc, new Set(ids));
  if (isSame(next.ids, chosenIn(view.state))) return;
  view.dispatch(view.state.tr.setMeta(key, next).setMeta("addToHistory", false));
}

export const blockSelection = createExtension({
  key: "motion-block-selection",
  prosemirrorPlugins: [
    new Plugin<Chosen>({
      key,
      state: {
        init: () => NONE,
        apply(tr, old) {
          const next = (tr.getMeta(key) as Chosen | undefined) ?? old;
          return tr.docChanged && next.ids.length ? find(tr.doc, new Set(next.ids)) : next;
        },
      },
      props: {
        decorations: (state) => key.getState(state)?.marks,
        handleDOMEvents: {
          // Beside the text a press belongs to the selection of blocks, which has taken it.
          mousedown: (_view, event) => event.defaultPrevented,
          // Writing goes on, so whole blocks are no longer meant.
          focus(view) {
            if (chosenIn(view.state).length) view.dispatch(view.state.tr.setMeta(key, NONE));
            return false;
          },
        },
      },
    }),
  ],
  keyboardShortcuts: {
    Escape: ({ editor }) => {
      const motionEditor = editor as unknown as MotionEditorInstance;
      choose(motionEditor, [motionEditor.getTextCursorPosition().block.id]);
      return true;
    },
  },
});

export const blocksOf = (editor: MotionEditorInstance, ids: readonly string[]): MotionBlock[] =>
  ids.flatMap((id) => editor.getBlock(id) ?? []);

/** Selects all words of these blocks. The library's own drag then takes all of them along. */
export function spanWords(editor: MotionEditorInstance, ids: readonly string[]): void {
  const { state } = editor.prosemirrorView;
  let from = -1;
  let to = -1;
  state.doc.descendants((node, pos) => {
    if (!isBlock(node)) return !node.isTextblock;
    if (!ids.includes(node.attrs.id as string)) return true;
    if (from < 0) from = pos;
    to = pos + node.nodeSize;
    return false;
  });
  if (from < 0) return;
  const span = TextSelection.between(state.doc.resolve(from + 1), state.doc.resolve(to - 1), 1);
  editor.prosemirrorView.dispatch(state.tr.setSelection(span));
}

/** Runs a command that works on selected words, for all words of these blocks. */
export function withWords(
  editor: MotionEditorInstance,
  ids: readonly string[],
  run: () => void,
): void {
  spanWords(editor, ids);
  run();
  const view = editor.prosemirrorView;
  view.dispatch(view.state.tr.setSelection(TextSelection.near(view.state.selection.$to, -1)));
}

/** What a copy of these blocks is, for Motion and for other apps. */
export function toClipboard(editor: MotionEditorInstance, ids: readonly string[]) {
  const nodes: Node[] = [];
  editor.prosemirrorState.doc.descendants((node) => {
    if (!isBlock(node)) return !node.isTextblock;
    if (!ids.includes(node.attrs.id as string)) return true;
    nodes.push(node);
    return false;
  });
  const slice = new Slice(Fragment.from(nodes), 0, 0);
  const blocks = blocksOf(editor, ids);
  const [only] = blocks;
  const code = blocks.length === 1 && only?.type === "codeBlock" ? nodes[0]?.textContent : null;
  return {
    "blocknote/html": editor.prosemirrorView.serializeForClipboard(slice).dom.innerHTML,
    "text/html": editor.blocksToHTMLLossy(blocks),
    "text/plain": code ?? editor.blocksToMarkdownLossy(blocks),
  };
}
