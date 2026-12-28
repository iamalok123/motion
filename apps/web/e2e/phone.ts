import type { Locator, Page } from "@playwright/test";

const KEYBOARD_HEIGHT_LEFT = 420;

/** Opens the app with one page of these blocks. After a reload the page is as it was left. */
export async function openWith(page: Page, blocks: object[]): Promise<void> {
  await page.addInitScript(
    (raw) => {
      const key = "motion.prototype.draft.v1";
      if (!localStorage.getItem(key)) localStorage.setItem(key, raw);
    },
    JSON.stringify(blocks.map((block, i) => ({ id: `b${i}`, ...block }))),
  );
  await page.goto("/");
  await editorOf(page).waitFor();
}

export const openBlank = (page: Page) => openWith(page, [{ type: "paragraph" }]);

/** The text of the page that is shown; pages visited before stay ready behind it. */
export const editorOf = (page: Page): Locator =>
  page.locator(".page-view:not([hidden]) .bn-editor");

export const blockOf = (page: Page, id: string): Locator =>
  page.locator(`.bn-block-outer[data-id="${id}"]`);

export const toolbarOf = (page: Page): Locator => page.getByRole("toolbar", { name: "Formatting" });

export const button = (page: Page, name: string): Locator =>
  toolbarOf(page).getByRole("button", { name, exact: true });

/** Selects letters before the cursor. */
export async function selectBack(page: Page, letters: number): Promise<void> {
  for (let i = 0; i < letters; i++) await page.keyboard.press("Shift+ArrowLeft");
}

/** Taps a block (or the editor) and makes the visible area as short as it is above a keyboard. */
export async function openKeyboard(page: Page, target: Locator = editorOf(page)): Promise<void> {
  await target.tap();
  const width = page.viewportSize()?.width ?? 412;
  await page.setViewportSize({ width, height: KEYBOARD_HEIGHT_LEFT });
  await toolbarOf(page).waitFor();
}

export async function closeKeyboard(page: Page): Promise<void> {
  const width = page.viewportSize()?.width ?? 412;
  await page.setViewportSize({ width, height: 839 });
}

/** The saved blocks, once the latest change has been written. */
export async function savedBlocks(page: Page): Promise<SavedBlock[]> {
  await page.waitForTimeout(400);
  return page.evaluate(
    () =>
      new Promise<SavedBlock[]>((resolve, reject) => {
        const opening = indexedDB.open("motion");
        opening.onerror = () => reject(new Error("No storage"));
        opening.onsuccess = () => {
          const db = opening.result;
          const reading = db.transaction("docs").objectStore("docs").getAll();
          reading.onsuccess = () => {
            db.close();
            resolve((reading.result[0] as { blocks: SavedBlock[] } | undefined)?.blocks ?? []);
          };
        };
      }),
  );
}

export type SavedBlock = {
  id: string;
  type: string;
  props: Record<string, unknown>;
  content: { type: string; text: string; href?: string; styles: Record<string, unknown> }[];
  children: SavedBlock[];
};

/** Types a word the way Gboard does: an unfinished word that changes, then its final form. */
export async function compose(page: Page, steps: string[], final: string): Promise<void> {
  const client = await page.context().newCDPSession(page);
  for (const text of steps) {
    await client.send("Input.imeSetComposition", {
      text,
      selectionStart: text.length,
      selectionEnd: text.length,
    });
    await page.waitForTimeout(20);
  }
  if (final) await client.send("Input.insertText", { text: final });
  await client.detach();
}

/**
 * Picks up a finished word before the cursor again, as Gboard does, and replaces it.
 * Only for the first block: browsers count hidden line breaks between blocks.
 * `hidden` is how many positions the browser counts for things such as a checkbox.
 */
export async function recompose(
  page: Page,
  word: string,
  step: string,
  final: string,
  hidden = 0,
): Promise<void> {
  const end = await editorOf(page).evaluate((editor) => {
    const selection = getSelection();
    if (!selection?.focusNode) throw new Error("No cursor");
    const before = document.createRange();
    before.setStart(editor, 0);
    before.setEnd(selection.focusNode, selection.focusOffset);
    return before.toString().length;
  });
  const client = await page.context().newCDPSession(page);
  await client.send("Input.imeSetComposition", {
    text: step,
    selectionStart: step.length,
    selectionEnd: step.length,
    replacementStart: hidden + end - word.length,
    replacementEnd: hidden + end,
  });
  await client.send("Input.insertText", { text: final });
  await client.detach();
}
