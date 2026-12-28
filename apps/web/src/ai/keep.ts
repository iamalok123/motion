import { markdownToBlocks } from "@motion/editor";
import { editorOf } from "../page/docs";
import { wordsOf } from "../page/words";
import { repo, workspace } from "../store/app";
import type { PageId } from "../store/types";
import { withoutSources } from "./prompts";

/** Whether an answer can be added to this page now. */
export function canAddTo(id: PageId): boolean {
  const page = workspace.get(id);
  return !!page && !page.database && !page.isLocked && !workspace.isTrashed(id);
}

/** Puts an answer at the end of an open page. It can be undone there. */
export function addToPage(id: PageId, answer: string): boolean {
  const editor = canAddTo(id) ? editorOf(id) : null;
  const last = editor?.document.at(-1);
  const blocks = markdownToBlocks(withoutSources(answer));
  const [first] = blocks;
  if (!editor || !last || !first) return false;
  const isEmpty =
    last.type === "paragraph" && last.content.length === 0 && last.children.length === 0;
  if (isEmpty) editor.replaceBlocks([last], blocks);
  else editor.insertBlocks(blocks, last, "after");
  requestAnimationFrame(() =>
    document
      .querySelector(`.page-view:not([hidden]) [data-id="${CSS.escape(first.id)}"]`)
      ?.scrollIntoView({ block: "center", behavior: "smooth" }),
  );
  return true;
}

/** Makes a page of its own from an answer. */
export async function saveAsPage(title: string, answer: string): Promise<PageId> {
  const blocks = markdownToBlocks(withoutSources(answer));
  const id = workspace.create({ title: title.slice(0, 120), text: wordsOf(blocks) });
  await repo.saveDoc(id, blocks);
  return id;
}
