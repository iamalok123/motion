import { createMotionEditor } from "../createMotionEditor";
import type { MotionBlock, MotionEditorInstance, MotionPartialBlock } from "../schema";

let reader: MotionEditorInstance | undefined;

// Two characters that no text uses.
const TAG = "\uE000";
const PICTURE = "\uE001";
const hide = (text: string) => text.replaceAll("<", TAG).replaceAll("![", PICTURE);
const show = (text: string) => text.replaceAll(TAG, "<").replaceAll(PICTURE, "![");

const showAll = <T>(value: T): T => {
  if (typeof value === "string") return show(value) as T;
  if (Array.isArray(value)) return value.map(showAll) as T;
  if (typeof value !== "object" || value === null) return value;
  return Object.fromEntries(Object.entries(value).map(([key, part]) => [key, showAll(part)])) as T;
};

/**
 * What a model wrote, as blocks. HTML stays plain words and images are never made: loading one
 * could carry what a page says to a stranger, so they must not even reach the reader.
 */
export function markdownToBlocks(markdown: string): MotionBlock[] {
  if (!markdown.trim()) return [];
  reader ??= createMotionEditor();
  return showAll(reader.tryParseMarkdownToBlocks(hide(markdown.trim())) as MotionBlock[]);
}

type Part = { type?: string; props?: Record<string, unknown>; content?: unknown };

/** Names instead of links to pages, which Markdown cannot hold. */
function named(content: unknown, titleOf: (id: string) => string): unknown {
  if (Array.isArray(content)) return content.map((part) => named(part, titleOf));
  if (typeof content !== "object" || content === null) return content;
  const part = content as Part;
  if (part.type === "mention") {
    const value = String(part.props?.value);
    const text = part.props?.kind === "date" ? value : titleOf(value);
    return { type: "text", text, styles: {} };
  }
  return Object.fromEntries(
    Object.entries(part).map(([key, value]) => [key, named(value, titleOf)]),
  );
}

const MEDIA: readonly string[] = ["image", "video", "audio", "file"];

function readable(blocks: MotionBlock[], titleOf: (id: string) => string): MotionPartialBlock[] {
  return blocks.flatMap((block) => {
    const children = readable(block.children, titleOf);
    if (MEDIA.includes(block.type)) return children;
    if (block.type === "page" || block.type === "database") {
      const id = block.type === "page" ? block.props.page : block.props.database;
      return [{ type: "paragraph", content: titleOf(id) }, ...children];
    }
    return [{ ...block, content: named(block.content, titleOf), children } as MotionPartialBlock];
  });
}

/** Blocks as Markdown for a model, with the titles of pages and without files. */
export function blocksForAi(blocks: MotionBlock[], titleOf: (id: string) => string): string {
  reader ??= createMotionEditor();
  return reader.blocksToMarkdownLossy(readable(blocks, titleOf)).trim();
}
