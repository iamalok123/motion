import type { MotionPartialBlock } from "@motion/editor";

/** Where the prototype kept its one page. It is only read, and copied into the workspace. */
export const DRAFT_KEY = "motion.prototype.draft.v1";

export type DraftResult =
  { status: "empty" } | { status: "loaded"; blocks: MotionPartialBlock[] } | { status: "damaged" };

function isBlockList(value: unknown): value is MotionPartialBlock[] {
  return (
    Array.isArray(value) &&
    value.length > 0 &&
    value.every(
      (block: unknown) =>
        typeof block === "object" &&
        block !== null &&
        "type" in block &&
        typeof block.type === "string",
    )
  );
}

export function loadDraft(storage: Storage): DraftResult {
  const raw = storage.getItem(DRAFT_KEY);
  if (raw === null) return { status: "empty" };
  try {
    const blocks: unknown = JSON.parse(raw);
    return isBlockList(blocks) ? { status: "loaded", blocks } : { status: "damaged" };
  } catch {
    return { status: "damaged" };
  }
}
