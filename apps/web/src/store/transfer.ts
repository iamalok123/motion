import {
  between,
  byPosition,
  commentFields,
  commentFrom,
  fromBase64,
  isGoodChange,
  isId,
  keyOf,
  pageFields,
  pageFrom,
  toBase64,
} from "@motion/core";
import { wordsOf } from "../page/words";
import type { Repo } from "./repo";
import type { CommentRecord, PageId, PageRecord } from "./types";
import { FILE_LINK, type Workspace } from "./workspace";

/*
 * An export is text. Its first line holds every page, its text and its comments. Each line after
 * that is one image, so that they never all have to be in memory. Version 1 had only the first line.
 */
const VERSION = 2;

type Notes = {
  pages: PageRecord[];
  docs: { id: PageId; blocks: object[] }[];
  comments: CommentRecord[];
};
type Head = Notes & { format: string; version: number; files?: number };
type FileLine = { id: string; name: string; type: string; data: string };

const filesIn = (text: string) =>
  new Set((text.match(FILE_LINK) ?? []).map((link) => link.slice(5)));

export async function exportNotes(workspace: Workspace, repo: Repo): Promise<Blob> {
  await workspace.settled();
  const pages = workspace.all();
  const stored = await Promise.all(pages.map((page) => repo.loadDoc(page.id)));
  const docs = stored.flatMap((doc) => (doc ? [{ id: doc.id, blocks: doc.blocks }] : []));
  const comments = await repo.allComments();
  const lines: Blob[] = [];
  for (const id of filesIn(JSON.stringify([pages, docs]))) {
    const file = await repo.getFile(id);
    // Added on another device.
    if (!file) continue;
    const data = toBase64(new Uint8Array(await file.blob.arrayBuffer()));
    const line: FileLine = { id, name: file.name, type: file.blob.type, data };
    lines.push(new Blob(["\n", JSON.stringify(line)]));
  }
  const head: Head = {
    format: "motion-export",
    version: VERSION,
    files: lines.length,
    pages,
    docs,
    comments,
  };
  return new Blob([JSON.stringify(head), ...lines]);
}

/** Its message can be shown. */
export class ImportProblem extends Error {}

async function* linesOf(file: Blob): AsyncGenerator<string> {
  const reader = file.stream().getReader();
  const decoder = new TextDecoder();
  let parts: string[] = [];
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    const [first = "", ...rest] = decoder.decode(value, { stream: true }).split("\n");
    parts.push(first);
    for (const next of rest) {
      yield parts.join("");
      parts = [next];
    }
  }
  yield parts.join("");
}

function readHead(line: string): Head {
  let head: Partial<Head> | null = null;
  try {
    head = JSON.parse(line) as Partial<Head> | null;
  } catch {
    // Some other file, or one that was cut short.
  }
  if (head?.format !== "motion-export") {
    throw new ImportProblem("This is not a complete Motion export");
  }
  if (Number(head.version) > VERSION) {
    throw new ImportProblem("This export is from a newer Motion. Update this one first");
  }
  return head as Head;
}

/** Fills in what is missing, and refuses what this app or the server could not work with. */
function check({ pages, docs, comments }: Notes): Notes {
  const isGood = (kind: "page" | "comment", id: string, set: ReturnType<typeof pageFields>) =>
    isGoodChange({ key: keyOf(kind, id), patch: { set, unset: [] } });
  const words = new Map(docs.flatMap((doc) => (doc ? [[doc.id, wordsOf(doc.blocks)]] : [])));
  const good: Notes = {
    pages: pages.map((page) => {
      const fields = pageFields(page);
      if (!isGood("page", page.id, fields)) throw new Error("A page is damaged");
      return { ...pageFrom(page.id, fields), text: words.get(page.id) ?? "" };
    }),
    // Early exports have an empty place for a page without text.
    docs: docs.flatMap((doc) => (doc ? [{ id: doc.id, blocks: doc.blocks }] : [])),
    comments: comments.map((comment) => {
      const fields = commentFields(comment);
      if (!isGood("comment", comment.id, fields)) throw new Error("A comment is damaged");
      return commentFrom(comment.id, fields);
    }),
  };
  if (!good.docs.every((doc) => isId(doc.id) && Array.isArray(doc.blocks))) {
    throw new Error("A text is damaged");
  }
  if (new Set(good.pages.map((page) => page.id)).size !== pages.length) {
    throw new Error("A page is there twice");
  }
  return good;
}

/**
 * For each page of the file that is here already, the page that is here. It has the same name, or,
 * when it came from an import, the same title and the same moment it was made.
 */
function findHere(pages: PageRecord[], workspace: Workspace): Map<PageId, PageId> {
  const here = new Map<PageId, PageId>();
  const rest = new Map(workspace.all().map((page) => [page.id, page]));
  for (const { id } of pages) if (rest.delete(id)) here.set(id, id);
  const mark = (page: PageRecord) => `${page.createdAt} ${page.title}`;
  const marked = new Map<string, PageId[]>();
  for (const page of rest.values()) {
    marked.set(mark(page), [...(marked.get(mark(page)) ?? []), page.id]);
  }
  for (const page of pages) {
    const found = here.has(page.id) ? undefined : marked.get(mark(page))?.shift();
    if (found) here.set(page.id, found);
  }
  return here;
}

const ANY_ID = /[0-9a-f]{8}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{12}/g;

/** Replaces names everywhere, also in links, which have them without dashes. */
function rename<T>(value: T, names: ReadonlyMap<string, string>): T {
  const all = new Map(names);
  for (const [from, to] of names) all.set(from.replaceAll("-", ""), to.replaceAll("-", ""));
  return JSON.parse(JSON.stringify(value).replace(ANY_ID, (id) => all.get(id) ?? id)) as T;
}

export type ImportResult = { added: number; alreadyHere: number; hasMissingImages: boolean };

/** Adds the notes of an export. What is here already stays as it is. */
export async function importNotes(
  file: Blob,
  workspace: Workspace,
  repo: Repo,
): Promise<ImportResult> {
  const lines = linesOf(file);
  const head = readHead((await lines.next()).value ?? "");
  const newFiles = new Map<string, string>();
  try {
    const all = check(head);
    await workspace.settled();
    const here = findHere(all.pages, workspace);
    const isNew = (id: PageId) => !here.has(id);
    const notes: Notes = {
      pages: all.pages.filter((page) => isNew(page.id)),
      docs: all.docs.filter((doc) => isNew(doc.id)),
      comments: all.comments.filter((comment) => isNew(comment.pageId)),
    };
    const own = new Set(notes.pages.map((page) => page.id));
    notes.docs = notes.docs.filter((doc) => own.has(doc.id));
    notes.comments = notes.comments.filter((comment) => own.has(comment.pageId));

    const wanted = filesIn(JSON.stringify(notes));
    let count = 0;
    for await (const line of lines) {
      const { id, name, type, data } = JSON.parse(line) as FileLine;
      count++;
      if (!wanted.has(id)) continue;
      const fresh = crypto.randomUUID();
      newFiles.set(id, fresh);
      const blob = new Blob([fromBase64(data) as Uint8Array<ArrayBuffer>], { type });
      await repo.putFile({ id: fresh, blob, name });
    }
    if (count !== (head.files ?? 0)) throw new Error("Images are missing");
    let hasMissingImages = false;
    for (const id of wanted) {
      if (!newFiles.has(id) && !(await repo.getFile(id))) hasMissingImages = true;
    }

    // Names are new, because a synced account would delete again what once was deleted in it.
    const names = new Map([...here, ...newFiles]);
    for (const { id } of [...notes.pages, ...notes.comments]) names.set(id, crypto.randomUUID());
    const last = workspace.children(null).at(-1);
    const after = between(workspace.get(last ?? "")?.position ?? null, null);
    notes.pages = notes.pages.sort(byPosition).map((page) => {
      if (page.parentId !== null && names.has(page.parentId)) return page;
      return { ...page, parentId: null, position: after + page.position };
    });
    const renamed = rename(notes, names);

    const isQueued = await repo.addNotes(renamed);
    const pages = renamed.pages.map((page) => page.id);
    const comments = renamed.comments.map((comment) => comment.id);
    await workspace.reload(pages);
    await workspace.reloadComments(comments);
    if (pages.length) workspace.onStored({ pages, comments, isQueued });
    return { added: pages.length, alreadyHere: here.size, hasMissingImages };
  } catch (error) {
    await repo.deleteFiles([...newFiles.values()]);
    if ((error as Error).name === "QuotaExceededError") {
      throw new ImportProblem("There is not enough space on this device", { cause: error });
    }
    throw new ImportProblem("This export is damaged. Nothing was added", { cause: error });
  }
}
