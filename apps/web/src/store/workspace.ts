import { between, byPosition } from "@motion/core";
import type { Repo } from "./repo";
import type { CommentRecord, PageId, PageRecord } from "./types";

type Listener = () => void;

const rowsTopic = (page: PageRecord) => (page.values ? [`rows:${page.parentId}`] : []);
const childrenTopic = (parentId: PageId | null) => `children:${parentId ?? ""}`;
const NO_IDS: readonly string[] = [];
const RECENTS = 10;

export type Change = {
  pages?: PageId[];
  gone?: PageId[];
  comments?: string[];
  /** Whether the server has to be told. */
  isQueued?: boolean;
};

/**
 * Every page's record, in memory. Each part of the screen listens to one topic, such as
 * `page:<id>` or `children:<id>`, so a change redraws only what shows it.
 * Lists are remembered until something in them changes.
 */
export class Workspace {
  private pages = new Map<PageId, PageRecord>();
  private comments = new Map<string, CommentRecord>();
  private listeners = new Map<string, Set<Listener>>();
  private lists = new Map<string, readonly string[]>();
  private writing: Promise<unknown> = Promise.resolve();

  /** Called after a change is stored, so other tabs can be told. */
  onStored: (change: Change) => void = () => {};
  onProblem: (error: unknown) => void = (error) => console.error(error);

  constructor(
    private repo: Repo,
    pages: PageRecord[],
    comments: CommentRecord[],
  ) {
    for (const page of pages) this.pages.set(page.id, page);
    for (const comment of comments) this.comments.set(comment.id, comment);
  }

  // --- Listening ---

  subscribe(topic: string, listener: Listener): () => void {
    const listeners = this.listeners.get(topic) ?? new Set();
    this.listeners.set(topic, listeners.add(listener));
    return () => {
      listeners.delete(listener);
      if (listeners.size === 0 && this.listeners.get(topic) === listeners) {
        this.listeners.delete(topic);
      }
    };
  }

  private tell(topics: Iterable<string>) {
    const found = new Set<Listener>();
    for (const topic of topics) {
      this.lists.delete(topic);
      for (const listener of this.listeners.get(topic) ?? []) found.add(listener);
    }
    for (const listener of found) listener();
  }

  private list(topic: string, make: () => string[]): readonly string[] {
    const known = this.lists.get(topic);
    if (known) return known;
    const made = make();
    const list = made.length === 0 ? NO_IDS : made;
    this.lists.set(topic, list);
    return list;
  }

  // --- Reading ---

  get(id: PageId): PageRecord | undefined {
    return this.pages.get(id);
  }

  all(): PageRecord[] {
    return [...this.pages.values()];
  }

  children(parentId: PageId | null): readonly PageId[] {
    return this.list(childrenTopic(parentId), () =>
      this.all()
        .filter((page) => page.parentId === parentId && page.trashedAt === null)
        .sort(byPosition)
        .map((page) => page.id),
    );
  }

  /** The pages of a database. A new list each time one of them changes. */
  rows(databaseId: PageId): readonly PageId[] {
    return this.list(`rows:${databaseId}`, () => [...this.children(databaseId)]);
  }

  /** From the outermost page to this one. */
  path(id: PageId): PageId[] {
    const path: PageId[] = [];
    for (let page = this.get(id); page && !path.includes(page.id);) {
      path.unshift(page.id);
      page = page.parentId === null ? undefined : this.get(page.parentId);
    }
    return path;
  }

  /** Whether this page, or a page around it, is in the trash. */
  isTrashed(id: PageId): boolean {
    return this.path(id).some((step) => this.get(step)?.trashedAt !== null);
  }

  isInside(id: PageId, outer: PageId): boolean {
    return this.path(id).includes(outer);
  }

  recents(): readonly PageId[] {
    return this.list("recents", () =>
      this.all()
        .filter((page) => page.visitedAt !== null && !this.isTrashed(page.id))
        .sort((a, b) => (b.visitedAt ?? 0) - (a.visitedAt ?? 0))
        .slice(0, RECENTS)
        .map((page) => page.id),
    );
  }

  favourites(): readonly PageId[] {
    return this.list("favourites", () =>
      this.all()
        .filter((page) => page.favourite !== null && !this.isTrashed(page.id))
        .sort((a, b) => ((a.favourite ?? "") < (b.favourite ?? "") ? -1 : 1))
        .map((page) => page.id),
    );
  }

  trashed(): readonly PageId[] {
    return this.list("trash", () =>
      this.all()
        .filter((page) => page.trashedAt !== null)
        .sort((a, b) => (b.trashedAt ?? 0) - (a.trashedAt ?? 0))
        .map((page) => page.id),
    );
  }

  /** Every word must be in the title or the text. Titles count more than text. */
  search(query: string, limit = 50): PageId[] {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    const found: { id: PageId; score: number }[] = [];
    for (const page of this.pages.values()) {
      const title = (page.title || "New page").toLowerCase();
      const text = page.text?.toLowerCase() ?? "";
      let score = 0;
      for (const word of words) {
        if (title.startsWith(word)) score += 4;
        else if (title.includes(word)) score += 3;
        else if (text.includes(word)) score += 1;
        else score = Number.NEGATIVE_INFINITY;
      }
      if (score >= 0 && !this.isTrashed(page.id)) found.push({ id: page.id, score });
    }
    const visited = (id: PageId) => this.get(id)?.visitedAt ?? 0;
    return found
      .sort((a, b) => b.score - a.score || visited(b.id) - visited(a.id))
      .slice(0, limit)
      .map(({ id }) => id);
  }

  // --- Changing ---

  private put(changed: PageRecord[], topics: Iterable<string>) {
    const changes = changed.map((after) => ({ before: this.pages.get(after.id), after }));
    for (const page of changed) this.pages.set(page.id, page);
    this.tell([...topics, ...changed.flatMap(rowsTopic)]);
    this.store({ pages: changed.map((page) => page.id) }, () => this.repo.putPages(changes));
  }

  private store(change: Change, write: () => Promise<boolean>) {
    this.writing = this.writing.then(write).then(
      (isQueued) => this.onStored({ ...change, isQueued }),
      (error: unknown) => this.onProblem(error),
    );
  }

  /** Resolves when every change so far is on the device. */
  async settled(): Promise<void> {
    await this.writing;
  }

  private placeIn(parentId: PageId | null, before?: PageId, moving?: PageId): string {
    const others = this.children(parentId).filter((id) => id !== moving);
    const at = before === undefined ? -1 : others.indexOf(before);
    const index = at === -1 ? others.length : at;
    const place = (i: number) => this.get(others[i] ?? "")?.position ?? null;
    return between(place(index - 1), place(index));
  }

  create(fields: Partial<PageRecord> = {}, before?: PageId): PageId {
    const now = Date.now();
    const parentId = fields.parentId ?? null;
    const page: PageRecord = {
      id: crypto.randomUUID(),
      parentId,
      position: this.placeIn(parentId, before),
      title: "",
      icon: null,
      cover: null,
      createdAt: now,
      updatedAt: now,
      visitedAt: null,
      favourite: null,
      trashedAt: null,
      ...fields,
    };
    this.put([page], [`page:${page.id}`, childrenTopic(parentId), "tree"]);
    return page.id;
  }

  /** Changes a page's own fields. Its place in the tree changes through `move`. */
  update(id: PageId, patch: Partial<Omit<PageRecord, "id" | "parentId" | "position">>): void {
    const page = this.get(id);
    if (!page) return;
    this.put([{ ...page, updatedAt: Date.now(), ...patch }], [`page:${id}`]);
  }

  /** Remembers the page's words for search, without counting as a change of the page. */
  setText(id: PageId, text: string): void {
    const page = this.get(id);
    if (page && page.text !== text) this.put([{ ...page, text }], []);
  }

  visit(id: PageId): void {
    const page = this.get(id);
    if (!page) return;
    const visited = { ...page, visitedAt: Date.now() };
    const before = this.recents();
    this.pages.set(id, visited);
    this.lists.delete("recents");
    const after = this.recents();
    // Opening the newest page again should not redraw the list.
    const isSame = after.length === before.length && after.every((other, i) => other === before[i]);
    if (isSame) this.lists.set("recents", before);
    this.put([visited], isSame ? [] : ["recents"]);
  }

  move(id: PageId, parentId: PageId | null, before?: PageId): void {
    const page = this.get(id);
    if (!page || before === id) return;
    if (parentId !== null && this.isInside(parentId, id)) return;
    const position = this.placeIn(parentId, before, id);
    this.put(
      [{ ...page, parentId, position }],
      [
        `page:${id}`,
        childrenTopic(page.parentId),
        childrenTopic(parentId),
        ...rowsTopic(page),
        "tree",
      ],
    );
  }

  setFavourite(id: PageId, isFavourite: boolean): void {
    const page = this.get(id);
    if (!page) return;
    const last = this.get(this.favourites().at(-1) ?? "")?.favourite ?? null;
    const favourite = isFavourite ? between(last, null) : null;
    this.put([{ ...page, favourite }], [`page:${id}`, "favourites"]);
  }

  private treeTopics(page: PageRecord): string[] {
    const own = [`page:${page.id}`, childrenTopic(page.parentId)];
    return [...own, "recents", "favourites", "trash", "tree"];
  }

  trash(id: PageId): void {
    const page = this.get(id);
    if (page) this.put([{ ...page, trashedAt: Date.now() }], this.treeTopics(page));
  }

  restore(id: PageId): void {
    const page = this.get(id);
    if (!page) return;
    const outer = page.parentId;
    const isLost = outer !== null && (!this.get(outer) || this.isTrashed(outer));
    const restored = {
      ...page,
      trashedAt: null,
      ...(isLost && { parentId: null, position: this.placeIn(null) }),
    };
    this.put([restored], [...this.treeTopics(page), ...this.treeTopics(restored)]);
  }

  private withInside(id: PageId): PageRecord[] {
    return this.all().filter((page) => this.isInside(page.id, id));
  }

  /** Removes a page, everything inside it, and their text, images and comments. */
  async deleteForever(id: PageId): Promise<void> {
    const gone = this.withInside(id);
    const page = this.get(id);
    if (!page) return;
    const ids = gone.map((each) => each.id);
    this.writing = this.writing.then(async () => {
      const docs = await Promise.all(ids.map((each) => this.repo.loadDoc(each)));
      const own = JSON.stringify([gone, docs]).match(FILE_LINK) ?? [];
      // A copied page shows the same images, so those stay.
      const kept = new Set(await this.filesInUse(ids));
      const files = own.map((link) => link.slice(5)).filter((file) => !kept.has(file));
      const isQueued = await this.repo.deletePages(ids, files);
      this.onStored({ gone: ids, isQueued });
    });
    this.forget(ids);
    await this.writing.catch((error: unknown) => this.onProblem(error));
    this.writing = Promise.resolve();
  }

  private async filesInUse(except: PageId[]): Promise<string[]> {
    const others = this.all().filter((page) => !except.includes(page.id));
    const docs = await Promise.all(others.map((page) => this.repo.loadDoc(page.id)));
    return (JSON.stringify([others, docs]).match(FILE_LINK) ?? []).map((link) => link.slice(5));
  }

  private forget(ids: PageId[]) {
    const topics = new Set(["recents", "favourites", "trash", "tree", "comments"]);
    for (const id of ids) {
      topics.add(`page:${id}`);
      const page = this.get(id);
      topics.add(childrenTopic(page?.parentId ?? null));
      if (page) for (const topic of rowsTopic(page)) topics.add(topic);
      this.pages.delete(id);
    }
    for (const comment of this.comments.values()) {
      if (ids.includes(comment.pageId)) this.comments.delete(comment.id);
    }
    this.tell(topics);
  }

  /** Copies a page, its text and the pages inside it. The copy stands right after it. */
  async duplicate(id: PageId): Promise<PageId> {
    const page = this.get(id);
    if (!page) throw new Error("There is no such page.");
    const siblings = this.children(page.parentId);
    const next = siblings[siblings.indexOf(id) + 1];
    const names = new Set(siblings.map((each) => this.get(each)?.title));
    let number = 1;
    while (names.has(`${page.title} (${number})`)) number++;
    return this.copy(page, page.parentId, `${page.title} (${number})`, next);
  }

  private async copy(
    page: PageRecord,
    parentId: PageId | null,
    title: string,
    before?: PageId,
  ): Promise<PageId> {
    const { id, children } = { id: page.id, children: this.children(page.id) };
    const doc = await this.repo.loadDoc(id);
    const own = { ...page, id: crypto.randomUUID(), parentId, title };
    const position = this.placeIn(parentId, before);
    const copy = this.create({ ...own, position, visitedAt: null, favourite: null }, before);
    if (doc) await this.repo.saveDoc(copy, doc.blocks);
    for (const child of children) {
      const record = this.get(child);
      if (record) await this.copy(record, copy, record.title);
    }
    return copy;
  }

  /** Reads what is stored now, once no change of this tab is still on its way there. */
  private async read<T>(get: () => Promise<T>): Promise<T> {
    for (;;) {
      const { writing } = this;
      await writing;
      const found = await get();
      if (writing === this.writing) return found;
    }
  }

  /** Takes in what another tab or device changed. */
  async reload(ids: PageId[]): Promise<void> {
    const fresh = await this.read(() => Promise.all(ids.map((id) => this.repo.getPage(id))));
    const topics = new Set<string>();
    for (const page of fresh) {
      if (!page) continue;
      const old = this.get(page.id);
      const isElsewhere = old?.parentId !== page.parentId || old.position !== page.position;
      this.pages.set(page.id, page);
      topics.add(`page:${page.id}`);
      for (const topic of [page, ...(old ? [old] : [])].flatMap(rowsTopic)) topics.add(topic);
      if (!old || isElsewhere || old.trashedAt !== page.trashedAt) {
        if (old) topics.add(childrenTopic(old.parentId));
        for (const topic of this.treeTopics(page)) topics.add(topic);
      }
      if (old?.favourite !== page.favourite) topics.add("favourites");
      if (old?.visitedAt !== page.visitedAt) topics.add("recents");
    }
    this.tell(topics);
  }

  /** Forgets pages that another tab deleted for good. */
  dropped(ids: PageId[]): void {
    this.forget(ids);
  }

  // --- Comments ---

  comment(id: string): CommentRecord | undefined {
    return this.comments.get(id);
  }

  /** The discussions of one page, or of every page, oldest first within a page. */
  threads(pageId?: PageId): readonly string[] {
    return this.list(pageId === undefined ? "comments" : `comments:${pageId}`, () =>
      [...this.comments.values()]
        .filter((each) => !each.threadId && (pageId === undefined || each.pageId === pageId))
        .sort((a, b) =>
          pageId === undefined ? b.createdAt - a.createdAt : a.createdAt - b.createdAt,
        )
        .map((each) => each.id),
    );
  }

  replies(threadId: string): CommentRecord[] {
    return [...this.comments.values()]
      .filter((each) => each.threadId === threadId)
      .sort((a, b) => a.createdAt - b.createdAt);
  }

  private commentTopics = (pageId: PageId) => ["comments", `comments:${pageId}`];

  addComment(fields: Pick<CommentRecord, "pageId" | "body"> & Partial<CommentRecord>): string {
    const comment = { ...fields, id: crypto.randomUUID(), createdAt: Date.now() };
    this.putComment(comment);
    return comment.id;
  }

  updateComment(
    id: string,
    patch: Partial<Pick<CommentRecord, "body" | "editedAt" | "resolvedAt">>,
  ) {
    const comment = this.comments.get(id);
    if (comment) this.putComment({ ...comment, ...patch });
  }

  private putComment(comment: CommentRecord) {
    const before = this.comments.get(comment.id);
    this.comments.set(comment.id, comment);
    this.tell(this.commentTopics(comment.pageId));
    this.store({ comments: [comment.id] }, () => this.repo.putComment(comment, before));
  }

  deleteComment(id: string): void {
    const comment = this.comments.get(id);
    if (!comment) return;
    const gone = [comment, ...this.replies(id)];
    for (const each of gone) this.comments.delete(each.id);
    this.tell(this.commentTopics(comment.pageId));
    const ids = gone.map((each) => each.id);
    this.store({ comments: ids }, () => this.repo.deleteComments(ids));
  }

  async reloadComments(ids: string[]): Promise<void> {
    const topics = new Set<string>();
    const stored = await this.read(() => Promise.all(ids.map((id) => this.repo.getComment(id))));
    for (const [i, id] of ids.entries()) {
      const old = this.comments.get(id);
      const fresh = stored[i];
      if (fresh) this.comments.set(id, fresh);
      else this.comments.delete(id);
      const pageId = (fresh ?? old)?.pageId;
      if (pageId) for (const topic of this.commentTopics(pageId)) topics.add(topic);
    }
    this.tell(topics);
  }
}

export const FILE_LINK = /file:[0-9a-f-]{36}/g;
