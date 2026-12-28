import { changeProperty, databaseOf, setValue } from "../database/change";
import { valueOf } from "../database/rows";
import { workspace } from "../store/app";
import type { PageId, Value } from "../store/types";
import { AiError } from "./client";
import { contentOf, isHidden } from "./context";
import { fillPrompt } from "./prompts";
import { askAll, roomNow } from "./settings";
import { readJson, toValue } from "./tables";

/** Several rows in each question, because free plans count questions. */
const TOGETHER = 15;

const isEmpty = (value: Value) =>
  value === null || value === "" || value === false || (Array.isArray(value) && value.length === 0);

/** The rows that would be filled. */
export function rowsToFill(databaseId: PageId, propertyId: string, isOnlyEmpty: boolean): PageId[] {
  const property = databaseOf(databaseId).properties.find(({ id }) => id === propertyId);
  if (!property || isHidden(workspace, databaseId)) return [];
  return workspace.children(databaseId).filter((id) => {
    const row = workspace.get(id);
    if (!row || isHidden(workspace, id)) return false;
    return !isOnlyEmpty || isEmpty(valueOf(row, property));
  });
}

/** Fills one property from what each row says. What is done stays when a later part fails. */
export async function fillColumn({
  databaseId,
  propertyId,
  wish,
  isOnlyEmpty,
  signal,
  onProgress,
}: {
  databaseId: PageId;
  propertyId: string;
  wish: string;
  isOnlyEmpty: boolean;
  signal: AbortSignal;
  onProgress?: (done: number, all: number) => void;
}): Promise<{ changed: number; problem?: string; undo: () => void }> {
  const rows = rowsToFill(databaseId, propertyId, isOnlyEmpty);
  const done: { id: PageId; before: Value; after: Value }[] = [];
  const now = (id: PageId): Value => workspace.get(id)?.values?.[propertyId] ?? null;
  const isSame = (a: Value, b: Value) => JSON.stringify(a) === JSON.stringify(b);
  let problem: string | undefined;

  for (let at = 0; at < rows.length; at += TOGETHER) {
    onProgress?.(at, rows.length);
    const part = rows.slice(at, at + TOGETHER).map((id) => ({ id, before: now(id) }));
    const property = databaseOf(databaseId).properties.find(({ id }) => id === propertyId);
    if (!property) break;
    const room = Math.floor((roomNow() * 0.7) / part.length);
    const prompt = fillPrompt(
      property,
      wish || property.name,
      part.map(({ id }, row) => ({
        row,
        name: workspace.get(id)?.title ?? "",
        content: contentOf(workspace, id).slice(0, room),
      })),
    );
    try {
      const answer = readJson(await askAll(prompt, signal)) as { values?: unknown } | null;
      if (!Array.isArray(answer?.values)) {
        throw new AiError("other", "The answer could not be used. Try again.");
      }
      // A copy, because new choices are added to it first and stored once.
      const next = structuredClone(property);
      const values = (answer.values as { row?: unknown; value?: unknown }[]).flatMap((each) => {
        const row = part[Number(each?.row)];
        const after = toValue(each?.value, next);
        // Something the person wrote in the meantime stays.
        if (!row || after === null || !isSame(now(row.id), row.before)) return [];
        return [{ ...row, after }];
      });
      if (next.options && next.options.length !== property.options?.length) {
        changeProperty(databaseId, propertyId, { options: next.options });
      }
      for (const each of values) {
        if (isSame(each.before, each.after)) continue;
        setValue(each.id, propertyId, each.after);
        done.push(each);
      }
    } catch (error) {
      if (!(error instanceof AiError)) throw error;
      problem = error.message;
      break;
    }
  }
  return {
    changed: done.length,
    problem,
    undo: () => {
      for (const { id, before, after } of done) {
        if (isSame(now(id), after)) setValue(id, propertyId, before);
      }
    },
  };
}
