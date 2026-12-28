import { closeHistory } from "prosemirror-history";
import { TextSelection } from "prosemirror-state";
import {
  addColumnAfter,
  addRowAfter,
  deleteColumn,
  deleteRow,
  isInTable,
} from "prosemirror-tables";
import {
  motionSchema,
  type MotionBlock,
  type MotionEditorInstance,
  type MotionPartialBlock,
} from "./schema";

type BlockChoiceId =
  | "text"
  | "heading1"
  | "heading2"
  | "heading3"
  | "bulletedList"
  | "numberedList"
  | "todoList"
  | "toggleList"
  | "callout"
  | "quote"
  | "table"
  | "divider"
  | "code";

export type BlockChoice = {
  id: BlockChoiceId;
  label: string;
  type: MotionBlock["type"];
  props?: Record<string, unknown>;
};

export const BLOCK_CHOICES: readonly BlockChoice[] = [
  { id: "text", label: "Text", type: "paragraph" },
  { id: "heading1", label: "Heading 1", type: "heading", props: { level: 1 } },
  { id: "heading2", label: "Heading 2", type: "heading", props: { level: 2 } },
  { id: "heading3", label: "Heading 3", type: "heading", props: { level: 3 } },
  { id: "bulletedList", label: "Bulleted list", type: "bulletListItem" },
  { id: "numberedList", label: "Numbered list", type: "numberedListItem" },
  { id: "todoList", label: "To-do list", type: "checkListItem" },
  { id: "toggleList", label: "Toggle list", type: "toggleListItem" },
  { id: "callout", label: "Callout", type: "callout" },
  { id: "quote", label: "Quote", type: "quote" },
  { id: "table", label: "Table", type: "table" },
  { id: "divider", label: "Divider", type: "divider" },
  { id: "code", label: "Code", type: "codeBlock" },
];

const OTHER_NAMES: Partial<Record<MotionBlock["type"], string>> = {
  image: "Image",
  video: "Video",
  audio: "Audio",
  file: "File",
  page: "Page",
  database: "Database",
};

/** What a block is called in the menus. */
export const nameOf = (block: MotionBlock) => choiceOf(block)?.label ?? OTHER_NAMES[block.type];

export function choiceOf(block: MotionBlock): BlockChoice | undefined {
  return BLOCK_CHOICES.find(
    ({ type, props }) =>
      type === block.type &&
      (!props || (block.type === "heading" && block.props.level === props.level)),
  );
}

export const COLORS = [
  "default",
  "gray",
  "brown",
  "orange",
  "yellow",
  "green",
  "blue",
  "purple",
  "pink",
  "red",
] as const;

export type Color = (typeof COLORS)[number];
export type ColorKind = "textColor" | "backgroundColor";

/** The colour of a block, or of the selected text when no block is given. */
export function activeColor(
  editor: MotionEditorInstance,
  kind: ColorKind,
  blockId?: string,
): string {
  const source: object =
    blockId === undefined ? editor.getActiveStyles() : (editor.getBlock(blockId)?.props ?? {});
  return (source as Partial<Record<ColorKind, string>>)[kind] ?? "default";
}

/** One block, or several. */
export type BlockIds = string | readonly string[];
const listOf = (ids: BlockIds): readonly string[] => (typeof ids === "string" ? [ids] : ids);

/** Colours blocks, or the selected text when no block is given. */
export function applyColor(
  editor: MotionEditorInstance,
  kind: ColorKind,
  color: Color,
  blockIds?: BlockIds,
): void {
  if (blockIds !== undefined) {
    editor.transact(() => {
      for (const id of listOf(blockIds)) {
        const block = editor.getBlock(id);
        if (!block || !hasColors(block)) continue;
        editor.updateBlock(id, { props: { [kind]: color } } as MotionPartialBlock);
      }
    });
  } else if (color === "default") {
    editor.removeStyles({ [kind]: color });
  } else {
    editor.addStyles({ [kind]: color });
  }
}

/** Whether a block as a whole can be coloured. */
export function hasColors(block: MotionBlock): boolean {
  return "textColor" in block.props && "backgroundColor" in block.props;
}

export function clearFormatting(editor: MotionEditorInstance): void {
  editor.removeStyles({
    bold: true,
    italic: true,
    underline: true,
    strike: true,
    code: true,
    textColor: "default",
    backgroundColor: "default",
  });
}

/** The words of one block, without their looks. */
export function plainText(block: MotionBlock): string {
  const read = (value: unknown): string => {
    if (typeof value === "string") return value;
    if (Array.isArray(value)) return value.map(read).join("");
    const part = value as { text?: string; content?: unknown } | null | undefined;
    return part ? (part.text ?? read(part.content ?? "")) : "";
  };
  return holdsText(block.type) ? read(block.content) : (nameOf(block) ?? "");
}

export type ListType = "bulletListItem" | "numberedListItem" | "checkListItem";

function toBlock(choice: BlockChoice): MotionPartialBlock {
  const block = { type: choice.type, props: choice.props };
  // Two columns fit a phone screen; more can be added.
  const rows = [{ cells: ["", ""] }, { cells: ["", ""] }];
  const content = choice.type === "table" ? { type: "tableContent", rows } : undefined;
  return (content ? { ...block, content } : block) as MotionPartialBlock;
}

/** Whether a block holds text directly, unlike a table, divider or image. */
export function holdsText(type: MotionBlock["type"]): boolean {
  const { content } = motionSchema.blockSchema[type];
  return content === "inline" || content === "plain";
}

/** The text blocks touched by the selection, at every level of nesting. */
export function selectedTextBlocks(editor: MotionEditorInstance): MotionBlock[] {
  const ids = editor.transact((tr) => {
    const found: string[] = [];
    const { from, to } = tr.selection;
    tr.doc.nodesBetween(from, to, (node, pos) => {
      const content = node.type.name === "blockContainer" ? node.firstChild : null;
      if (content) {
        const start = pos + 1;
        const touched = start < to && start + content.nodeSize > from;
        if (touched || from === to) found.push(node.attrs.id as string);
      }
      return true;
    });
    return found;
  });
  // A bare cursor sits inside every ancestor; only the innermost block counts.
  const wanted = editor.transact((tr) => tr.selection.empty) ? ids.slice(-1) : ids;
  return wanted
    .map((id) => editor.getBlock(id))
    .filter((block): block is MotionBlock => block !== undefined && holdsText(block.type));
}

export function addBlock(editor: MotionEditorInstance, choice: BlockChoice): void {
  insertBlock(editor, toBlock(choice));
}

/** Adds a block at the cursor, in place of an empty line. Returns its id. */
export function insertBlock(
  editor: MotionEditorInstance,
  block: MotionPartialBlock,
): string | undefined {
  return editor.transact(() => {
    const current = editor.getTextCursorPosition().block;
    const text = holdsText(block.type ?? "paragraph");
    const replace =
      current.type === "paragraph" &&
      current.content.length === 0 &&
      (text || current.children.length === 0);
    const added = replace
      ? editor.updateBlock(current, block)
      : editor.insertBlocks([block], current, "after")[0];
    if (!added) return undefined;
    if (text) {
      editor.setTextCursorPosition(added, "start");
      return added.id;
    }

    // Tables, dividers and images need somewhere to type below them.
    const next = editor.getNextBlock(added);
    if (!next || !(holdsText(next.type) || next.type === "table")) {
      editor.insertBlocks([{ type: "paragraph" }], added, "after");
    }
    const target = block.type === "table" ? added : (editor.getNextBlock(added) ?? added);
    editor.setTextCursorPosition(target, "start");
    return added.id;
  });
}

/** Changes the selected blocks, or only `blockIds` when they are given. */
export function turnInto(
  editor: MotionEditorInstance,
  choice: BlockChoice,
  blockIds?: BlockIds,
): void {
  if (!holdsText(choice.type)) return;
  editor.transact(() => {
    const blocks =
      blockIds === undefined
        ? selectedTextBlocks(editor)
        : listOf(blockIds).flatMap((id) => editor.getBlock(id) ?? []);
    for (const block of blocks) {
      if (holdsText(block.type)) editor.updateBlock(block.id, toBlock(choice));
    }
  });
}

export function toggleList(editor: MotionEditorInstance, type: ListType): void {
  editor.transact(() => {
    const blocks = selectedTextBlocks(editor);
    const next = blocks.every((block) => block.type === type) ? "paragraph" : type;
    for (const block of blocks) editor.updateBlock(block.id, { type: next });
  });
}

function withoutIds(block: MotionBlock): MotionPartialBlock {
  const { type, props, content, children } = block;
  return { type, props, content, children: children.map(withoutIds) } as MotionPartialBlock;
}

export function duplicateBlock(editor: MotionEditorInstance, id: string): void {
  const block = editor.getBlock(id);
  if (block) editor.insertBlocks([withoutIds(block)], id, "after");
}

/** Copies blocks to below the last one. Returns the ids of the copies. */
export function duplicateBlocks(editor: MotionEditorInstance, ids: readonly string[]): string[] {
  const blocks = ids.flatMap((id) => editor.getBlock(id) ?? []);
  const last = blocks.at(-1);
  if (!last) return [];
  return editor.insertBlocks(blocks.map(withoutIds), last, "after").map(({ id }) => id);
}

/** Deletes blocks, and puts the cursor where they were. */
export function deleteBlocks(editor: MotionEditorInstance, ids: readonly string[]): void {
  const [first, last] = [ids[0], ids.at(-1)];
  if (first === undefined || last === undefined) return;
  const canType = (block: MotionBlock | undefined) =>
    block && (holdsText(block.type) || block.type === "table") ? block : undefined;
  const before = canType(editor.getPrevBlock(first)) ?? canType(editor.getParentBlock(first));
  const after = canType(editor.getNextBlock(last));
  editor.transact(() => {
    const target =
      before ?? after ?? editor.insertBlocks([{ type: "paragraph" }], first, "before")[0];
    editor.removeBlocks([...ids]);
    if (target) editor.setTextCursorPosition(target.id, before ? "end" : "start");
  });
}

/** Deletes a block. If the cursor was in it, there is always somewhere to go on typing. */
export function deleteBlock(editor: MotionEditorInstance, id: string): void {
  const block = editor.getBlock(id);
  if (!block) return;
  const canType = (other: MotionBlock | undefined) =>
    other && (holdsText(other.type) || other.type === "table");
  const before = [editor.getPrevBlock(id), editor.getParentBlock(id)].find(canType);
  const after = editor.getNextBlock(id);
  editor.transact(() => {
    const isOnlyBlock = !before && !after;
    if (!isOnlyBlock && !contains(block, editor.getTextCursorPosition().block.id)) {
      editor.removeBlocks([id]);
    } else if (before) {
      editor.removeBlocks([id]);
      editor.setTextCursorPosition(before.id, "end");
    } else if (after && canType(after)) {
      editor.removeBlocks([id]);
      editor.setTextCursorPosition(after.id, "start");
    } else {
      const { insertedBlocks } = editor.replaceBlocks([id], [{ type: "paragraph" }]);
      if (insertedBlocks[0]) editor.setTextCursorPosition(insertedBlocks[0]);
    }
  });
}

/** Moves the cursor out of a code block, to a text block below it. */
export function leaveCode(editor: MotionEditorInstance): void {
  editor.transact(() => {
    const { block, nextBlock } = editor.getTextCursorPosition();
    if (block.type !== "codeBlock") return;
    if (nextBlock?.type !== "paragraph") {
      editor.insertBlocks([{ type: "paragraph" }], block, "after");
    }
    const next = editor.getNextBlock(block);
    if (next) editor.setTextCursorPosition(next, "start");
  });
}

function contains(block: MotionBlock, id: string): boolean {
  return block.id === id || block.children.some((child) => contains(child, id));
}

function startOf(editor: MotionEditorInstance, id: string): number | undefined {
  return editor.transact((tr) => {
    let start: number | undefined;
    tr.doc.descendants((node, pos) => {
      if (node.type.name === "blockContainer" && node.attrs.id === id) start = pos;
      return start === undefined;
    });
    return start;
  });
}

/** Runs a move. BlockNote reinserts a moved block, which would leave the cursor behind. */
function takingCursorAlong(editor: MotionEditorInstance, block: MotionBlock, move: () => void) {
  editor.transact((tr) => {
    const isInside = contains(block, editor.getTextCursorPosition().block.id);
    const { anchor, head } = tr.selection;
    const from = startOf(editor, block.id);
    move();
    const to = startOf(editor, block.id);
    if (!isInside || from === undefined || to === undefined) return;
    const place = (pos: number) =>
      tr.doc.resolve(Math.max(0, Math.min(pos - from + to, tr.doc.content.size)));
    tr.setSelection(TextSelection.between(place(anchor), place(head)));
  });
}

/** Moves a block one place, also into or out of the block around it. */
export function moveBlock(editor: MotionEditorInstance, id: string, to: "up" | "down"): void {
  const block = editor.getBlock(id);
  if (!block) return;
  takingCursorAlong(editor, block, () => {
    if (to === "up") editor.moveBlocksUp(id);
    else editor.moveBlocksDown(id);
  });
}

/** Moves blocks that stand next to each other one place, by taking their neighbour across. */
export function moveBlocks(
  editor: MotionEditorInstance,
  ids: readonly string[],
  to: "up" | "down",
): void {
  const [first, last] = [ids[0], ids.at(-1)];
  if (first === undefined || last === undefined) return;
  if (ids.length === 1) return moveBlock(editor, first, to);
  const parent = editor.getParentBlock(first)?.id;
  if (ids.some((id) => editor.getParentBlock(id)?.id !== parent)) return;
  const neighbour = to === "up" ? editor.getPrevBlock(first) : editor.getNextBlock(last);
  if (!neighbour) return;
  editor.transact(() => {
    editor.removeBlocks([neighbour]);
    if (to === "up") editor.insertBlocks([neighbour], last, "after");
    else editor.insertBlocks([neighbour], first, "before");
  });
}

/** Undo will stop here, so undoing a command keeps the text typed just before it. */
export function startUndoStep(editor: MotionEditorInstance): void {
  editor.prosemirrorView.dispatch(closeHistory(editor.prosemirrorState.tr));
}

/** The block and its siblings, in order. Null when the block does not exist. */
export function siblingsOf(editor: MotionEditorInstance, id: string): MotionBlock[] | null {
  if (!editor.getBlock(id)) return null;
  return editor.getParentBlock(id)?.children ?? editor.document;
}

/** Moves a block among its siblings. `index` counts places without the block itself. */
export function moveBlockToIndex(editor: MotionEditorInstance, id: string, index: number): void {
  const siblings = siblingsOf(editor, id);
  const from = siblings?.findIndex((sibling) => sibling.id === id) ?? -1;
  const block = siblings?.[from];
  if (!siblings || !block) return;
  const others = siblings.filter((sibling) => sibling.id !== id);
  const to = Math.max(0, Math.min(index, others.length));
  if (to === from) return;
  const next = others[to];
  const last = others.at(-1);
  takingCursorAlong(editor, block, () => {
    editor.removeBlocks([id]);
    if (next) editor.insertBlocks([block], next.id, "before");
    else if (last) editor.insertBlocks([block], last.id, "after");
  });
}

const TABLE_COMMANDS = {
  addRow: addRowAfter,
  addColumn: addColumnAfter,
  deleteRow,
  deleteColumn,
};

export type TableChange = keyof typeof TABLE_COMMANDS;

/** Returns false when nothing could be changed, such as outside a table. */
export function changeTable(editor: MotionEditorInstance, change: TableChange): boolean {
  const command = TABLE_COMMANDS[change];
  if (!isInTable(editor.prosemirrorState) || !editor.canExec(command)) return false;
  editor.exec(command);
  return true;
}
