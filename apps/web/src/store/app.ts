import type { SyncStatus } from "@motion/core";
import { useCallback, useSyncExternalStore } from "react";
import { loadDraft } from "../draft";
import { wordsOf } from "../page/words";
import { setAccount } from "./account";
import { openRepo, type Repo } from "./repo";
import type { Account, PageId, PageRecord } from "./types";
import { currentPage, dropMissing, startNavigation, startOn } from "./ui";
import { Workspace, type Change } from "./workspace";

/** Set once, before anything is drawn. */
export let repo: Repo;
export let workspace: Workspace;

/** Tells other tabs of the browser what changed, so they refresh only that. */
export type Message = Change & {
  doc?: { id: PageId; version: number };
  account?: Account | null;
  status?: SyncStatus;
  /** Asks the tab that syncs for its status. */
  isAsking?: boolean;
  isSignedIn?: boolean;
  /** The notes are being removed from this device. */
  isClosing?: boolean;
};
const channel = "BroadcastChannel" in window ? new BroadcastChannel("motion") : null;
const docListeners = new Set<(id: PageId, version: number) => void>();
const messageListeners = new Set<(message: Message) => void>();

export const onMessage = (listener: (message: Message) => void) => messageListeners.add(listener);

/** What keeps this device and the server equal. Fetched once this device has an account. */
let live: typeof import("./live") | null = null;
export async function goLive(): Promise<void> {
  live = await import("./live");
  live.startLive();
}

export function announce(message: Message): void {
  channel?.postMessage(message);
  if (message.isQueued) live?.changed();
}

export function showDoc(id: PageId, version: number): void {
  for (const listener of docListeners) listener(id, version);
}

export const onDocChange = (listener: (id: PageId, version: number) => void) =>
  docListeners.add(listener);

const IMPORTED_KEY = "motion.draftImported.v1";

/** Copies the prototype's one page into the workspace. The original stays where it is. */
async function importDraft(): Promise<"damaged" | undefined> {
  // Not "are there pages?": a copy that was cut short leaves an empty page and must run again.
  if (localStorage.getItem(IMPORTED_KEY)) return;
  const draft = loadDraft(localStorage);
  if (draft.status === "damaged") {
    localStorage.setItem(IMPORTED_KEY, "damaged");
    return "damaged";
  }
  if (draft.status !== "loaded") return;
  const id = workspace.create({ title: "" });
  await repo.saveDoc(id, draft.blocks);
  workspace.setText(id, wordsOf(draft.blocks));
  await workspace.settled();
  localStorage.setItem(IMPORTED_KEY, "yes");
  if (currentPage() === "") startOn(id);
}

/** Says if there was an old draft that could not be read. */
export async function startApp(): Promise<{ hasDamagedDraft: boolean }> {
  repo = await openRepo();
  const [pages, comments] = await Promise.all([repo.allPages(), repo.allComments()]);
  workspace = new Workspace(repo, pages, comments);
  workspace.onStored = announce;
  startNavigation((id) => workspace.get(id)?.title);
  const hasDamagedDraft = (await importDraft()) === "damaged";
  // The browser may clear the storage of sites it was not asked to keep.
  void navigator.storage?.persist?.();

  channel?.addEventListener("message", ({ data }: MessageEvent<Message>) => {
    if (data.pages) void workspace.reload(data.pages);
    if (data.comments) void workspace.reloadComments(data.comments);
    if (data.gone) {
      workspace.dropped(data.gone);
      dropMissing((id) => workspace.get(id) !== undefined);
    }
    const { doc } = data;
    if (doc) showDoc(doc.id, doc.version);
    if (data.isClosing) return window.location.replace("/");
    if (data.account !== undefined) {
      setAccount({ account: data.account });
      if (data.account) void goLive();
      else void live?.stopLive();
    }
    for (const listener of messageListeners) listener(data);
  });
  const account = await repo.account();
  if (account) {
    setAccount({ account });
    void goLive();
  }
  return { hasDamagedDraft };
}

/** Redraws when the topic is told about, and only if `read` then returns something else. */
export function useTopic<T>(topic: string, read: () => T): T {
  const subscribe = useCallback(
    (listener: () => void) => workspace.subscribe(topic, listener),
    [topic],
  );
  return useSyncExternalStore(subscribe, read);
}

/** One part of a page's record. The part must not be made new each time. */
export const usePage = <T>(id: PageId, select: (page: PageRecord) => T): T | undefined =>
  useTopic(`page:${id}`, () => {
    const page = workspace.get(id);
    return page && select(page);
  });

export const useChildren = (id: PageId | null) =>
  useTopic(`children:${id ?? ""}`, () => workspace.children(id));

export const titleOf = (title: string | undefined) => title || "New page";
