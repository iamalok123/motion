import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { editorOf, openWith, savedBlocks } from "./phone";

const PIXEL =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

async function choose(page: Page, name: string) {
  const menu = page.locator(".workspace-button");
  // On a phone the sidebar is a drawer, which may be open already.
  const isInView = await menu.evaluate((each) => {
    const { left, right } = each.getBoundingClientRect();
    return right > left && left >= 0;
  });
  if (!isInView) await page.getByRole("button", { name: "Open menu" }).click();
  await menu.click();
  await page.getByRole("menuitem", { name }).click();
}

async function importFile(page: Page, buffer: Buffer) {
  const picking = page.waitForEvent("filechooser");
  await choose(page, "Import an export");
  await (await picking).setFiles({ name: "notes.jsonl", mimeType: "", buffer });
}

test("notes and images move to another browser through a file", async ({ page, browser }) => {
  const photo = crypto.randomUUID();
  await openWith(page, [
    { type: "paragraph", content: "Pack the tent" },
    { type: "image", props: { url: `file:${photo}` } },
  ]);
  await savedBlocks(page);
  await page.evaluate(
    async ({ photo, data }) => {
      const blob = await (await fetch(`data:image/png;base64,${data}`)).blob();
      await new Promise<void>((resolve) => {
        const opening = indexedDB.open("motion");
        opening.onsuccess = () => {
          const tx = opening.result.transaction("files", "readwrite");
          tx.objectStore("files").put({ id: photo, blob, name: "tent.png" });
          tx.oncomplete = () => {
            opening.result.close();
            resolve();
          };
        };
      });
    },
    { photo, data: PIXEL },
  );
  const downloading = page.waitForEvent("download");
  await choose(page, "Export everything");
  const file = await readFile(await (await downloading).path());

  const { viewport, isMobile, hasTouch, userAgent } = test.info().project.use;
  const other = await browser.newContext({ viewport, isMobile, hasTouch, userAgent });
  const second = await other.newPage();
  await second.goto("/");
  await importFile(second, file);
  const said = second.getByRole("status");
  await expect(said.getByText("Added 1 page.")).toBeVisible();
  await second.getByRole("treeitem").first().getByRole("link").click();
  await expect(editorOf(second)).toContainText("Pack the tent");
  const image = editorOf(second).locator("img").first();
  await expect
    .poll(() => image.evaluate((each) => (each as HTMLImageElement).naturalWidth))
    .toBe(1);
  await second.reload();
  await expect(editorOf(second)).toContainText("Pack the tent");

  await importFile(second, file);
  await expect(said.getByText("Nothing new in this file.")).toBeVisible();
  await importFile(second, Buffer.from("Dear diary"));
  await expect(said.getByText("This is not a complete Motion export")).toBeVisible();
  await other.close();
});
