import { toText, valueOf } from "../database/rows";
import type { PageId, PageRecord, Source } from "../store/types";
import type { Workspace } from "../store/workspace";

/** Which pages a question may look at. */
export type Look = "all" | "page" | "none";
export type SentPage = Source & { text: string };

const MOST_PAGES = 6;
const MOST_ROWS = 200;

const COMMON = new Set(
  "a about an and any are as at be but by can could did do does find for from give had has have how i if in into is it its list me my of on or our show so tell than that the their them then there these they this to us was we were what when where which who why will with would you your note notes page pages wrote written write".split(
    " ",
  ),
);

/** Without the usual endings, so that "tomatoes" also finds "tomato". */
const stem = (word: string) =>
  word.length > 4 ? word.replace(/(ing|ies|ed|es|s|e|y)$/, "") : word;

const split = (text: string) => text.toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) ?? [];

/** The words of a question that say what it is about. */
export function wordsIn(question: string): string[] {
  const words = split(question).filter((word) => !COMMON.has(word));
  return [...new Set(words.map(stem))].filter((word) => word.length > 1);
}

export const isHidden = (workspace: Workspace, id: PageId) =>
  workspace.path(id).some((step) => workspace.get(step)?.isHiddenFromAi);

const maySend = (workspace: Workspace, id: PageId) =>
  !!workspace.get(id) && !workspace.isTrashed(id) && !isHidden(workspace, id);

/** The pages that fit a question best. Rare words count more, and words in a title most. */
export function findPages(workspace: Workspace, question: string, limit = MOST_PAGES): PageId[] {
  const wanted = wordsIn(question);
  if (wanted.length === 0) return [];
  const pages = workspace
    .all()
    .filter(({ id }) => maySend(workspace, id))
    .map((page) => {
      const count = new Map<string, number>();
      const text = page.database || page.values ? contentOf(workspace, page.id) : page.text;
      for (const word of split(text ?? "")) {
        const root = stem(word);
        count.set(root, (count.get(root) ?? 0) + 1);
      }
      return { page, count, title: new Set(split(page.title).map(stem)) };
    });
  const weight = new Map(
    wanted.map((word) => {
      const having = pages.filter(({ count, title }) => count.has(word) || title.has(word)).length;
      return [word, Math.log(1 + pages.length / (having || 1))];
    }),
  );
  return pages
    .map(({ page, count, title }) => {
      let score = 0;
      for (const word of wanted) {
        const times = count.get(word) ?? 0;
        score += (weight.get(word) ?? 0) * (times / (times + 1.2) + (title.has(word) ? 2 : 0));
      }
      return { page, score };
    })
    .filter(({ score }) => score > 0)
    .sort((a, b) => b.score - a.score || b.page.updatedAt - a.page.updatedAt)
    .slice(0, limit)
    .map(({ page }) => page.id);
}

function valuesOf(workspace: Workspace, row: PageRecord): string[] {
  const database = row.parentId && workspace.get(row.parentId)?.database;
  if (!database) return [];
  return database.properties.flatMap((property) => {
    const text = toText(valueOf(row, property), property);
    return text ? [`${property.name}: ${text}`] : [];
  });
}

/** What a page says, in plain words: its text, its values, or its rows. */
export function contentOf(workspace: Workspace, id: PageId): string {
  const page = workspace.get(id);
  if (!page) return "";
  if (page.database) {
    return workspace
      .children(id)
      .filter((row) => maySend(workspace, row))
      .slice(0, MOST_ROWS)
      .map((row) => {
        const record = workspace.get(row);
        const values = record ? valuesOf(workspace, record).join("; ") : "";
        return `${record?.title || "New page"}${values && ` — ${values}`}`;
      })
      .join("\n");
  }
  return [...valuesOf(workspace, page), page.text ?? ""].filter(Boolean).join("\n");
}

/** The parts of a long text around the words of the question, in their own order. */
export function excerpt(text: string, question: string, room: number): string {
  if (text.length <= room) return text;
  const wanted = wordsIn(question);
  const lines = text.split("\n").flatMap((line) => line.match(/.{1,400}(?:\s|$)|.{1,400}/gu) ?? []);
  const scores = lines.map((line) => {
    const words = new Set(split(line).map(stem));
    return wanted.filter((word) => words.has(word)).length;
  });
  const best = lines.map((_, i) => i).sort((a, b) => (scores[b] ?? 0) - (scores[a] ?? 0) || a - b);
  const kept = new Set<number>();
  let size = 0;
  const keep = (i: number) => {
    const line = lines[i];
    // Two more for the line end, or for the dots where something was left out.
    if (line === undefined || kept.has(i) || size + line.length + 3 > room) return;
    kept.add(i);
    size += line.length + 3;
  };
  for (const i of best) {
    keep(i);
    if (scores[i]) for (const near of [i - 1, i + 1]) keep(near);
  }
  const order = [...kept].sort((a, b) => a - b);
  return order
    .map((i, at) => `${at > 0 && order[at - 1] !== i - 1 ? "…\n" : ""}${lines[i]?.trimEnd()}`)
    .join("\n")
    .slice(0, room);
}

/** The pages to send with a question, cut to the room there is. */
export function sourcesFor(
  workspace: Workspace,
  {
    question,
    pageId,
    look,
    room,
  }: { question: string; pageId: PageId | null; look: Look; room: number },
): SentPage[] {
  if (look === "none") return [];
  const open = pageId && maySend(workspace, pageId) ? [pageId] : [];
  let ids = open;
  if (look === "all") {
    const found = findPages(workspace, question).filter((id) => id !== pageId);
    ids = [...open, ...found];
    if (ids.length === 0) {
      ids = workspace
        .all()
        .filter(({ id }) => maySend(workspace, id))
        .sort((a, b) => b.updatedAt - a.updatedAt)
        .slice(0, MOST_PAGES)
        .map(({ id }) => id);
    }
  }
  let left = room;
  return ids.map((id, i) => {
    const share = Math.floor(left / (ids.length - i));
    const text = excerpt(contentOf(workspace, id), question, share);
    left -= text.length;
    return { id, title: workspace.get(id)?.title || "New page", text };
  });
}
