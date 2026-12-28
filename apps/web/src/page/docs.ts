import { fromBase64, toBase64 } from "@motion/core";
import {
  applyUpdate,
  Doc,
  encodeStateAsUpdate,
  followCaret,
  mergeUpdates,
  readBlocks,
  writeBlocks,
  type Block,
} from "@motion/core/text";
import {
  caretOf,
  createMotionEditor,
  isSyncing,
  syncEditor,
  type MotionBlock,
  type MotionEditorInstance,
  type MotionPartialBlock,
} from "@motion/editor";
import { useCallback, useSyncExternalStore } from "react";
import { say } from "../shell/toast";
import { announce, onDocChange, repo, titleOf, workspace } from "../store/app";
import { ELSEWHERE, fileUrl, isKeptFile, keepFile } from "../store/files";
import {
  clearJournal,
  createSaver,
  judgeJournal,
  readJournal,
  type Saver,
  type SaveStatus,
} from "../store/saver";
import type { PageId, StoredDoc } from "../store/types";
import { wordsOf } from "./words";

export type OpenDoc = {
  id: PageId;
  editor: MotionEditorInstance;
  saver: Saver;
  status: SaveStatus;
};
export type DocState = OpenDoc | "loading" | "damaged";

type Entry = {
  state: DocState;
  stop?: () => void;
  /** Shows what was stored by another tab or device. */
  refresh?: (version: number) => void;
  loading: Promise<void>;
};

/** The page's record (date, words for search) follows the text, but not at every save. */
const RECORD_AFTER = 1500;
const EDITED_EVERY = 60_000;

const FILES = {
  keep: keepFile,
  addressOf: async (link: string) =>
    isKeptFile(link) ? ((await fileUrl(link)) ?? ELSEWHERE) : link,
};

const entries = new Map<PageId, Entry>();
const listeners = new Set<() => void>();
const tell = () => {
  for (const listener of listeners) listener();
};

function storage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/** Text that was not stored when Motion was closed. Says whether there was any. */
async function recover(id: PageId, text: Doc, stored: StoredDoc | undefined): Promise<boolean> {
  const store = storage();
  const journal = store && readJournal(store, id);
  if (!journal) return false;
  if ("text" in journal) {
    if (!journal.text) return false;
    try {
      // Adding text that was stored after all changes nothing.
      applyUpdate(text, fromBase64(journal.text));
      return true;
    } catch (error) {
      console.error("Unsaved text could not be read", error);
      return false;
    }
  }
  const verdict = judgeJournal(journal, stored);
  if (verdict === "newer") {
    writeBlocks(text, journal.blocks as Block[]);
    return true;
  }
  if (verdict === "other") {
    const page = workspace.get(id);
    const copy = workspace.create({
      title: `${titleOf(page?.title)} (recovered)`,
      parentId: page?.parentId ?? null,
    });
    await repo.saveDoc(copy, journal.blocks);
    say("Text that was not saved is in a page marked “recovered”");
  }
  clearJournal(store, id);
  return false;
}

async function load(id: PageId, entry: Entry): Promise<void> {
  const stored = await repo.openDoc(id);
  /** The page as it is merged. The editor shows it, and typing is written into it. */
  const text = new Doc();
  if (stored?.state) applyUpdate(text, stored.state);
  /** Typed, but not stored yet. */
  let unsaved: Uint8Array[] = [];
  const isRecovered = await recover(id, text, stored);
  if (isRecovered) unsaved.push(encodeStateAsUpdate(text));
  text.on("update", (update: Uint8Array, origin: unknown) => {
    if (origin === "local") unsaved.push(update);
  });

  let editor: MotionEditorInstance;
  try {
    const blocks = readBlocks(text);
    editor = createMotionEditor(
      blocks.length ? (blocks as MotionPartialBlock[]) : undefined,
      FILES,
    );
  } catch (error) {
    console.error("The page could not be opened", error);
    entry.state = "damaged";
    return;
  }

  /** Writes what the editor shows into the text. */
  const collect = () => writeBlocks(text, editor.document as Block[], caretOf(editor));

  /**
   * Takes in newer text without disturbing what is being typed. Returns false when that has to
   * wait. Text and editor change together, or else the next save would undo what came in.
   */
  function take(state: Uint8Array): boolean {
    if (editor.prosemirrorView?.composing) return false;
    if (doc.saver.isChanged()) collect();
    const caretNow = followCaret(text, caretOf(editor));
    applyUpdate(text, state);
    return syncEditor(editor, readBlocks(text) as MotionBlock[], caretNow());
  }

  let version = stored?.version ?? 0;
  async function save() {
    collect();
    const typed = unsaved;
    if (typed.length === 0) return;
    const result = await repo.storeText(id, mergeUpdates(typed), version, {
      blocks: readBlocks(text),
      state: encodeStateAsUpdate(text),
    });
    unsaved = unsaved.slice(typed.length);
    // Until it is shown, saving goes on from the older version, which merges again.
    if (!result.merged || take(result.merged)) ({ version } = result);
    else afterWord();
    announce({ doc: { id, version: result.version }, isQueued: result.isQueued });
  }

  /** A phone's keyboard keeps changing a word until it is finished. */
  function afterWord() {
    editor.domElement?.addEventListener("compositionend", () => setTimeout(refresh), {
      once: true,
    });
  }

  let isLeft = false;
  function refresh() {
    void repo.loadDoc(id).then((newer) => {
      if (isLeft || !newer?.state || newer.version <= version) return;
      if (!take(newer.state)) afterWord();
      // With unsaved text, saving finds the newer version by itself.
      else if (!doc.saver.hasUnsavedChanges()) ({ version } = newer);
    });
  }
  entry.refresh = (newest) => {
    if (newest > version) refresh();
  };

  let recordTimer: ReturnType<typeof setTimeout> | undefined;
  const updateRecord = () => {
    clearTimeout(recordTimer);
    recordTimer = undefined;
    workspace.setText(id, wordsOf(editor.document));
    // Each new date is sent to the server, so not at every word.
    if (Date.now() - (workspace.get(id)?.updatedAt ?? 0) > EDITED_EVERY) workspace.update(id, {});
  };
  const doc: OpenDoc = {
    id,
    editor,
    status: "saved",
    saver: createSaver({
      id,
      save,
      unsaved: () => {
        collect();
        return unsaved.length ? toBase64(mergeUpdates(unsaved)) : "";
      },
      onStatus: (status) => {
        if (entry.state === "loading" || entry.state === "damaged") return;
        if (entry.state.status === status) return;
        // A new object, so that the page notices.
        entry.state = { ...entry.state, status };
        tell();
      },
      storage: storage(),
    }),
  };
  const stopListening = editor.onChange(() => {
    if (isSyncing(editor)) return;
    doc.saver.schedule();
    recordTimer ??= setTimeout(updateRecord, RECORD_AFTER);
  });
  const leave = () => {
    doc.saver.leave();
    if (recordTimer) updateRecord();
  };
  // Android can close a hidden page without warning, so save as soon as it is hidden.
  const onVisibility = () => {
    if (document.visibilityState === "hidden") leave();
  };
  document.addEventListener("visibilitychange", onVisibility);
  window.addEventListener("pagehide", leave);
  entry.stop = () => {
    isLeft = true;
    if (recordTimer) updateRecord();
    void doc.saver.flush();
    stopListening();
    document.removeEventListener("visibilitychange", onVisibility);
    window.removeEventListener("pagehide", leave);
  };
  entry.state = doc;
  if (isRecovered) doc.saver.schedule();
}

function start(id: PageId): Entry {
  const entry: Entry = { state: "loading", loading: Promise.resolve() };
  entries.set(id, entry);
  entry.loading = load(id, entry)
    .catch((error: unknown) => {
      console.error("The page could not be read", error);
      entry.state = "damaged";
    })
    .then(tell);
  return entry;
}

export function preloadDoc(id: PageId): void {
  const page = workspace.get(id);
  if (page && !page.database && !entries.has(id)) start(id);
}

/** Lets go of pages that are neither shown nor among the last ones, after saving them. */
export function keepDocs(ids: readonly PageId[]): void {
  for (const [id, entry] of entries) {
    if (ids.includes(id) || entry.state === "loading") continue;
    const isBusy = typeof entry.state === "object" && entry.state.saver.hasUnsavedChanges();
    if (isBusy) {
      void (entry.state as OpenDoc).saver.flush();
      continue;
    }
    entry.stop?.();
    entries.delete(id);
  }
}

/** The editor of a page that is open now. */
export function editorOf(id: PageId): MotionEditorInstance | null {
  const state = entries.get(id)?.state;
  return typeof state === "object" ? state.editor : null;
}

/** The text of a page, or "loading". Without an id, there is nothing to load. */
export function useDoc(id: PageId | null): DocState {
  const subscribe = useCallback(
    (listener: () => void) => {
      listeners.add(listener);
      if (id && !entries.has(id)) start(id);
      return () => listeners.delete(listener);
    },
    [id],
  );
  return useSyncExternalStore(subscribe, () => (id && entries.get(id)?.state) || "loading");
}

// Another tab or device changed this page.
onDocChange((id, version) => entries.get(id)?.refresh?.(version));
