import { repo, titleOf, workspace } from "../store/app";
import type { PageId } from "../store/types";

export async function toMarkdown(id: PageId): Promise<string> {
  const doc = await repo.loadDoc(id);
  const { blocksToMarkdown } = await import("@motion/editor");
  const title = titleOf(workspace.get(id)?.title);
  return `# ${title}\n\n${doc ? blocksToMarkdown(doc.blocks) : ""}`;
}

export async function exportPage(id: PageId): Promise<void> {
  const text = await toMarkdown(id);
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([text], { type: "text/markdown" }));
  link.download = `${titleOf(workspace.get(id)?.title).replace(/[\\/:*?"<>|]/g, " ")}.md`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
}
