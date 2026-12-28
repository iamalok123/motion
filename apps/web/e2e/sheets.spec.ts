import { expect, test, type Page } from "@playwright/test";
import {
  blockOf,
  button,
  closeKeyboard,
  editorOf,
  openKeyboard,
  openWith,
  savedBlocks,
  selectBack,
} from "./phone";

test.skip(({ isMobile }) => !isMobile);

const sheet = (page: Page, title: string) => page.getByRole("dialog", { name: title });
const row = (page: Page, name: string) =>
  page.getByRole("dialog").getByRole("button", { name, exact: true });

/** One block, "one two", with "two" selected. */
async function selectTwo(page: Page) {
  await openWith(page, [
    { type: "paragraph", content: "one two" },
    { type: "paragraph", content: "next" },
  ]);
  await openKeyboard(page, blockOf(page, "b0"));
  await page.keyboard.press("End");
  await selectBack(page, 3);
}

async function openBlockActions(page: Page, id = "b0") {
  await openKeyboard(page, blockOf(page, id));
  await button(page, "More").tap();
  await expect(sheet(page, "More")).toBeVisible();
}

const ABC = ["A", "B", "C"].map((content) => ({ type: "paragraph", content }));

test("Add block adds a heading and typing goes into it", async ({ page }) => {
  await openWith(page, [{ type: "paragraph", content: "one" }]);
  await openKeyboard(page);
  await button(page, "Add block").tap();
  await row(page, "Heading 1").tap();
  await expect(sheet(page, "Insert block")).toHaveCount(0);
  await page.keyboard.type("Title");
  expect((await savedBlocks(page))[1]).toMatchObject({
    type: "heading",
    props: { level: 1 },
    content: [{ text: "Title" }],
  });
});

test("Turn into keeps the text", async ({ page }) => {
  await selectTwo(page);
  await button(page, "Turn into").tap();
  await row(page, "Quote").tap();
  const [first, second] = await savedBlocks(page);
  expect(first).toMatchObject({ type: "quote", content: [{ text: "one two" }] });
  expect(second?.type).toBe("paragraph");
});

test("Turn into offers no table or divider", async ({ page }) => {
  await selectTwo(page);
  await button(page, "Turn into").tap();
  await expect(row(page, "Quote")).toBeVisible();
  await expect(row(page, "Table")).toHaveCount(0);
  await expect(row(page, "Divider")).toHaveCount(0);
});

test("text colour can be set and removed", async ({ page }) => {
  await selectTwo(page);
  await button(page, "Color").tap();
  await row(page, "Red text").tap();
  expect((await savedBlocks(page))[0]?.content[1]).toMatchObject({
    text: "two",
    styles: { textColor: "red" },
  });
  await button(page, "Color").tap();
  await expect(row(page, "Red text")).toHaveAttribute("aria-pressed", "true");
  await row(page, "Default text").tap();
  expect((await savedBlocks(page))[0]?.content).toHaveLength(1);
});

test("a whole block can be coloured", async ({ page }) => {
  await openWith(page, ABC);
  await openBlockActions(page);
  await row(page, "Color").tap();
  await row(page, "Blue background").tap();
  expect((await savedBlocks(page))[0]?.props.backgroundColor).toBe("blue");
});

test("Block actions lists every action", async ({ page }) => {
  await openWith(page, ABC);
  await openBlockActions(page);
  await expect(page.getByRole("dialog").getByRole("listitem")).toHaveText([
    "Turn into",
    "Color",
    "Comment",
    "Ask AI",
    "Move up",
    "Move down",
    "Duplicate",
    "Delete",
  ]);
});

test("a table offers only the actions that work on it", async ({ page }) => {
  await openWith(page, [
    { type: "table", content: { type: "tableContent", rows: [{ cells: ["1", "2"] }] } },
  ]);
  await openKeyboard(page, page.getByRole("cell", { name: "1" }));
  await button(page, "More").tap();
  await expect(row(page, "Delete")).toBeVisible();
  await expect(row(page, "Turn into")).toHaveCount(0);
});

test("Turn into from Block actions changes that block", async ({ page }) => {
  await openWith(page, ABC);
  await openBlockActions(page, "b1");
  await row(page, "Turn into").tap();
  await row(page, "Heading 3").tap();
  const blocks = await savedBlocks(page);
  expect(blocks.slice(0, 3).map((block) => block.type)).toEqual([
    "paragraph",
    "heading",
    "paragraph",
  ]);
});

test("a block can be moved several places in a row", async ({ page }) => {
  await openWith(page, ABC);
  await openBlockActions(page);
  await row(page, "Move down").tap();
  await row(page, "Move down").tap();
  expect((await savedBlocks(page)).slice(0, 3).map((block) => block.id)).toEqual([
    "b1",
    "b2",
    "b0",
  ]);
});

test("Delete can be undone", async ({ page }) => {
  await openWith(page, ABC);
  await openBlockActions(page);
  await row(page, "Delete").tap();
  await expect(blockOf(page, "b0")).toHaveCount(0);
  await button(page, "Undo").tap();
  await expect(blockOf(page, "b0")).toContainText("A");
});

test("a link is added to the selected text", async ({ page }) => {
  await selectTwo(page);
  await button(page, "Link").tap();
  await page.getByLabel("Link address").fill("example.com");
  await row(page, "Save").tap();
  await expect(editorOf(page).locator("a")).toHaveText("two");
  await expect(editorOf(page).locator("a")).toHaveAttribute("href", "https://example.com/");
  await expect(editorOf(page)).toBeFocused();
});

test("an unsafe link is refused", async ({ page }) => {
  await selectTwo(page);
  await button(page, "Link").tap();
  await page.getByLabel("Link address").fill("javascript:alert(1)");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("alert")).toHaveText("Enter a web, email or phone link.");
  await expect(editorOf(page).locator("a")).toHaveCount(0);
});

test("a sheet fits above the keyboard and scrolls inside", async ({ page }) => {
  await openWith(page, ABC);
  await openKeyboard(page);
  await button(page, "Add block").tap();
  const dialog = sheet(page, "Insert block");
  await expect
    .poll(async () => {
      const box = await dialog.boundingBox();
      return box && { top: box.y >= 0, bottom: Math.round(box.y + box.height) };
    })
    .toEqual({ top: true, bottom: 420 });
  await row(page, "Divider").scrollIntoViewIfNeeded();
  await expect(row(page, "Divider")).toBeInViewport({ ratio: 1 });
  expect((await row(page, "Divider").boundingBox())?.height).toBeGreaterThanOrEqual(44);
});

test("a sheet stays usable when the keyboard closes", async ({ page }) => {
  await openWith(page, ABC);
  await openBlockActions(page);
  await closeKeyboard(page);
  await row(page, "Duplicate").tap();
  expect((await savedBlocks(page))[1]?.content[0]?.text).toBe("A");
});

test("Back closes a sheet and nothing else", async ({ page }) => {
  await openWith(page, ABC);
  await openBlockActions(page);
  await row(page, "Turn into").tap();
  await expect(sheet(page, "Turn into")).toBeVisible();
  await page.goBack();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(editorOf(page)).toContainText("A");
});

test("tapping outside closes a sheet without changing the page", async ({ page }) => {
  await openWith(page, ABC);
  await openBlockActions(page);
  const before = await savedBlocks(page);
  await page.touchscreen.tap(200, 20);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(await savedBlocks(page)).toEqual(before);
});

test("used sheets do not pile up behind the Back button", async ({ page }) => {
  await page.goto("about:blank");
  await openWith(page, ABC);
  await openKeyboard(page);
  for (let i = 0; i < 3; i++) {
    await button(page, "Add block").tap();
    await row(page, "Cancel").tap();
    await expect(page.getByRole("dialog")).toHaveCount(0);
  }
  await expect.poll(() => page.evaluate(() => history.state?.motionSheet)).toBeUndefined();
  await page.goBack();
  expect(page.url()).toBe("about:blank");
});

test("a sheet reopened at once stays open", async ({ page }) => {
  await openWith(page, ABC);
  await openKeyboard(page);
  await button(page, "Add block").tap();
  await page.evaluate(() => {
    document.querySelector<HTMLElement>(".motion-sheet-backdrop")?.click();
    document.querySelector<HTMLElement>('[aria-label="Add block"]')?.click();
  });
  await page.waitForTimeout(300);
  await expect(sheet(page, "Insert block")).toBeVisible();
  await page.goBack();
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("typing goes on in a block after Move up", async ({ page }) => {
  await openWith(page, ABC);
  await openBlockActions(page, "b1");
  await row(page, "Move up").tap();
  await page.goBack();
  await expect(sheet(page, "More")).toHaveCount(0);
  await page.keyboard.type("x");
  const texts = (await savedBlocks(page)).map((block) => block.content[0]?.text);
  expect(texts.slice(0, 3)).toEqual(["Bx", "A", "C"]);
});

test("a new block near the keyboard is scrolled into view", async ({ page }) => {
  await openWith(
    page,
    Array.from({ length: 30 }, (_, i) => ({ type: "paragraph", content: `Line ${i}` })),
  );
  await openKeyboard(page, blockOf(page, "b9"));
  for (const name of ["Callout", "Table"]) {
    await button(page, "Add block").tap();
    await row(page, name).tap();
    await expect(sheet(page, "Insert block")).toHaveCount(0);
    await expect
      .poll(async () => {
        const toolbar = await page.getByRole("toolbar", { name: "Formatting" }).boundingBox();
        const cursor = await page.evaluate(() => {
          const node = getSelection()?.anchorNode;
          const element = node instanceof Element ? node : node?.parentElement;
          return element?.getBoundingClientRect().bottom ?? Infinity;
        });
        return cursor <= (toolbar?.y ?? 0);
      })
      .toBe(true);
  }
});
