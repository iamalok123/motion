import { expect, test } from "@playwright/test";
import { editorOf, openBlank, openWith, savedBlocks } from "./phone";

const KEY = "motion.prototype.draft.v1";

test("text typed just before leaving is kept", async ({ page }) => {
  await openBlank(page);
  await editorOf(page).click();
  await page.keyboard.type("last words");
  await page.reload();
  await expect(editorOf(page)).toContainText("last words");
});

test("the prototype's page is copied once, and its text can be found", async ({ page }) => {
  await openWith(page, [{ type: "paragraph", content: "a rare heron" }]);
  await page.reload();
  await expect(editorOf(page)).toContainText("a rare heron");
  await page.keyboard.press("Control+k");
  await page.keyboard.type("heron");
  await expect(page.getByRole("dialog").getByRole("option")).toHaveCount(1);
  expect(await page.evaluate((key) => localStorage.getItem(key), KEY)).toContain("a rare heron");
});

test("a broken draft does not stop the app, and stays where it was", async ({ page }) => {
  await page.addInitScript((key) => localStorage.setItem(key, "{broken"), KEY);
  await page.goto("/");
  await expect(page.getByText("Your earlier draft could not be read")).toBeVisible();
  await page.locator(".card-new").click();
  await editorOf(page).click();
  await page.keyboard.type("fresh start");
  await page.reload();
  await expect(editorOf(page)).toContainText("fresh start");
  expect(await page.evaluate((key) => localStorage.getItem(key), KEY)).toBe("{broken");
});

test("a page with an unknown block is left alone, and the rest works", async ({ page }) => {
  await page.addInitScript(
    (key) => localStorage.setItem(key, '[{"id":"a","type":"hologram","content":"hi"}]'),
    KEY,
  );
  await page.goto("/");
  await expect(page.getByText("This page’s text could not be read.")).toBeVisible();
  expect((await savedBlocks(page))[0]?.type).toBe("hologram");
});

test("full storage is explained", async ({ page }) => {
  await openBlank(page);
  await page.evaluate(() => {
    IDBObjectStore.prototype.put = () => {
      throw new DOMException("full", "QuotaExceededError");
    };
  });
  await editorOf(page).click();
  await page.keyboard.type("hello");
  await expect(page.getByRole("alert")).toContainText("New changes are not being saved.");
});

test("text saved in one tab appears in the other, both ways", async ({ page, context }) => {
  await openBlank(page);
  await editorOf(page).click();
  await page.keyboard.type("first tab.");
  await savedBlocks(page);

  const second = await context.newPage();
  await second.goto(page.url());
  await editorOf(second).locator(".bn-inline-content").first().click();
  await second.keyboard.press("End");
  await second.keyboard.type(" second tab.");
  await expect(editorOf(page)).toContainText("first tab. second tab.");

  await page.bringToFront();
  await editorOf(page).locator(".bn-inline-content").first().click();
  await page.keyboard.press("End");
  await page.keyboard.type(" first again.");
  await expect(editorOf(second)).toContainText("first tab. second tab. first again.");
});

test("text typed in two tabs at once is all kept", async ({ page, context }) => {
  await openWith(page, [
    { type: "paragraph", content: "one" },
    { type: "paragraph", content: "two" },
  ]);
  await savedBlocks(page);
  const second = await context.newPage();
  await second.goto(page.url());
  const lineOf = (tab: typeof page, i: number) =>
    editorOf(tab).locator(".bn-inline-content").nth(i);
  await lineOf(second, 1).click();
  await second.keyboard.press("End");
  await lineOf(page, 0).click();
  await page.keyboard.press("End");
  await Promise.all([page.keyboard.type(" first tab"), second.keyboard.type(" second tab")]);
  for (const tab of [page, second]) {
    await expect(lineOf(tab, 0)).toHaveText("one first tab");
    await expect(lineOf(tab, 1)).toHaveText("two second tab");
  }
});

test("notes from the storage before AI chats are kept", async ({ page }) => {
  await openWith(page, [{ type: "paragraph", content: "an older note" }]);
  await savedBlocks(page);
  const address = page.url();
  // An empty page of the same site, so that nothing else has the storage open.
  await page.route("**/empty.html", (route) =>
    route.fulfill({ contentType: "text/html", body: "<p>empty</p>" }),
  );
  await page.goto("/empty.html");
  await page.evaluate(async () => {
    const done = <T>(request: IDBRequest<T>) =>
      new Promise<T>((resolve, reject) => {
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error ?? new Error("storage"));
      });
    const tables = ["pages", "docs", "files", "comments"];
    const now = await done(indexedDB.open("motion"));
    const rows = await Promise.all(
      tables.map((table) => done(now.transaction(table).objectStore(table).getAll())),
    );
    now.close();
    await done(indexedDB.deleteDatabase("motion"));
    const opening = indexedDB.open("motion", 1);
    opening.onupgradeneeded = () => {
      tables.forEach((table, i) => {
        const store = opening.result.createObjectStore(table, { keyPath: "id" });
        for (const row of rows[i] ?? []) store.put(row);
      });
    };
    (await done(opening)).close();
    // The text must come from the storage, not from the prototype's copy.
    localStorage.removeItem("motion.prototype.draft.v1");
  });
  await page.goto(address);
  await expect(editorOf(page)).toContainText("an older note");
  const tables = await page.evaluate(
    () =>
      new Promise<string[]>((resolve) => {
        const request = indexedDB.open("motion");
        request.onsuccess = () => resolve([...request.result.objectStoreNames]);
      }),
  );
  expect(tables).toContain("chats");
});
