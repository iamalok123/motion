import { holdsText, selectedTextBlocks, startUndoStep } from "../commands";
import type { MotionBlock, MotionEditorInstance } from "../schema";
import { blocksForAi, markdownToBlocks } from "./markdown";

/** What a request is about, and where its answer goes. */
export type Target = {
  kind: "text" | "code" | "image" | "other";
  /** As Markdown. Empty at a bare cursor. */
  text: string;
  /** The blocks it covers. New text goes below the last one. */
  ids: string[];
  /** The selected words, when they are inside one block. */
  range?: { from: number; to: number };
  canReplace: boolean;
  image?: string;
};

const hasMention = (content: unknown): boolean =>
  Array.isArray(content)
    ? content.some(hasMention)
    : typeof content === "object" &&
      content !== null &&
      ((content as { type?: string }).type === "mention" ||
        Object.values(content).some(hasMention));

/** Whether nothing would be lost on the way through Markdown. */
const survives = (block: MotionBlock): boolean =>
  (holdsText(block.type) || block.type === "table" || block.type === "divider") &&
  !hasMention(block.content) &&
  block.children.every(survives);

const kindOf = (blocks: MotionBlock[]): Target["kind"] => {
  const [first] = blocks;
  if (!first || blocks.length > 1) return "text";
  if (first.type === "codeBlock") return "code";
  if (first.type === "image") return "image";
  return holdsText(first.type) || first.type === "table" ? "text" : "other";
};

/** The blocks with these ids, or what is selected, or the place of the cursor. */
export function targetOf(
  editor: MotionEditorInstance,
  blockIds?: readonly string[],
  titleOf: (id: string) => string = () => "Page",
): Target {
  const whole = (blocks: MotionBlock[]): Target => {
    const [first] = blocks;
    const kind = kindOf(blocks);
    return {
      kind,
      text: kind === "image" ? "" : blocksForAi(blocks, titleOf),
      ids: blocks.map(({ id }) => id),
      canReplace: blocks.every(survives),
      ...(first?.type === "image" && { image: first.props.url }),
    };
  };
  const named = blockIds?.flatMap((id) => editor.getBlock(id) ?? []);
  if (named?.length) return whole(named);

  const { from, to, empty } = editor.transact((tr) => tr.selection);
  const current = editor.getTextCursorPosition().block;
  if (empty) return { kind: "text", text: "", ids: [current.id], canReplace: false };
  const [only, ...others] = selectedTextBlocks(editor);
  if (only && others.length === 0 && only.type !== "codeBlock") {
    const cut = editor.getSelectionCutBlocks().blocks as MotionBlock[];
    return {
      kind: "text",
      text: blocksForAi(cut, titleOf),
      ids: [only.id],
      range: { from, to },
      canReplace: cut.every(survives),
    };
  }
  return whole((editor.getSelection()?.blocks as MotionBlock[] | undefined) ?? [current]);
}

/** Puts an answer into the page, as one step that can be undone. */
export function applyAnswer(
  editor: MotionEditorInstance,
  { ids, range }: Target,
  answer: string,
  how: "replace" | "below",
): void {
  const blocks = markdownToBlocks(answer);
  const last = editor.getBlock(ids.at(-1) ?? "");
  const [first] = blocks;
  if (!first || !last) return;
  startUndoStep(editor);
  editor.transact((tr) => {
    let end: string | undefined;
    if (how === "replace" && range && blocks.length === 1 && first.type === "paragraph") {
      editor._tiptapEditor.commands.setTextSelection(range);
      editor.insertInlineContent(first.content);
      return;
    }
    const isAllSelected =
      range && range.to - range.from >= tr.doc.resolve(range.from).parent.content.size;
    if (how === "replace" && range && !isAllSelected) {
      tr.delete(range.from, range.to);
      end = editor.insertBlocks(blocks, last, "after").at(-1)?.id;
    } else {
      const isEmptyLine =
        last.type === "paragraph" && last.content.length === 0 && last.children.length === 0;
      end =
        how === "replace"
          ? editor.replaceBlocks(ids, blocks).insertedBlocks.at(-1)?.id
          : isEmptyLine
            ? editor.replaceBlocks([last], blocks).insertedBlocks.at(-1)?.id
            : editor.insertBlocks(blocks, last, "after").at(-1)?.id;
    }
    const block = end === undefined ? undefined : editor.getBlock(end);
    if (block && holdsText(block.type)) editor.setTextCursorPosition(block, "end");
  });
  editor.focus();
}
