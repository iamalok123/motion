export type SaveStatus = "saved" | "failed";

const SAVE_AFTER = 300;
const RETRY_AFTER = 2000;
const journalKey = (id: string) => `motion.unsaved.${id}`;

/** `text` is what was not stored yet, as an update in Base64. The rest is from before that. */
export type Journal = { text: string } | OldJournal;
export type OldJournal = { version: number; blocks: object[]; by?: string };

/** Text that was not stored yet when the app was closed. */
export function readJournal(storage: Storage, id: string): Journal | null {
  try {
    const journal = JSON.parse(storage.getItem(journalKey(id)) ?? "null") as Journal | null;
    if (!journal) return null;
    return "text" in journal || Array.isArray(journal.blocks) ? journal : null;
  } catch {
    return null;
  }
}

/**
 * Compares an emergency copy from an older Motion with what was stored. "newer" is text that
 * never got stored, "other" means someone else saved in between, so both must be kept.
 */
export function judgeJournal(
  journal: OldJournal,
  stored: { version: number; blocks: object[]; by?: string } | undefined,
): "newer" | "old" | "other" {
  const version = stored?.version ?? 0;
  if (journal.version === version) return "newer";
  if (stored?.by !== undefined && stored.by === journal.by) {
    // One save may still have been on its way when the copy was made.
    return version === journal.version + 1 ? "newer" : "old";
  }
  return JSON.stringify(stored?.blocks) === JSON.stringify(journal.blocks) ? "old" : "other";
}

export const clearJournal = (storage: Storage, id: string) => storage.removeItem(journalKey(id));

export type Saver = ReturnType<typeof createSaver>;

/** Saves one page's text shortly after it changes, one save at a time. */
export function createSaver({
  id,
  save,
  unsaved,
  onStatus,
  storage,
}: {
  id: string;
  save: () => Promise<void>;
  /** Everything typed that `save` has not stored yet, in Base64. */
  unsaved: () => string;
  onStatus: (status: SaveStatus) => void;
  storage: Storage | null;
}) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let isChanged = false;
  let isSaving = false;

  function wait(ms: number) {
    timer ??= setTimeout(() => void flush(), ms);
  }

  async function flush(): Promise<void> {
    clearTimeout(timer);
    timer = undefined;
    if (!isChanged || isSaving) return;
    isSaving = true;
    isChanged = false;
    let hasFailed = false;
    try {
      await save();
      if (!isChanged && storage) clearJournal(storage, id);
      onStatus("saved");
    } catch (error) {
      console.error("The page could not be saved", error);
      hasFailed = true;
      isChanged = true;
      onStatus("failed");
    }
    isSaving = false;
    if (isChanged) wait(hasFailed ? RETRY_AFTER : SAVE_AFTER);
  }

  return {
    // The timer is not restarted by later changes, so non-stop typing is still saved.
    schedule() {
      isChanged = true;
      if (!isSaving) wait(SAVE_AFTER);
    },
    flush,
    /**
     * For when the app may be closed at any moment: the normal save may not finish in time,
     * so a copy is written first, in storage that answers at once.
     */
    leave() {
      if (!isChanged && !isSaving) return;
      try {
        storage?.setItem(journalKey(id), JSON.stringify({ text: unsaved() }));
      } catch {
        // Too large for this storage. The normal save below still runs.
      }
      void flush();
    },
    hasUnsavedChanges: () => isChanged || isSaving,
    /** Whether something was typed that the running save does not hold. */
    isChanged: () => isChanged,
  };
}
