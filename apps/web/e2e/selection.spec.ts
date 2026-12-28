import { expect, test, type Page } from "@playwright/test";
import { blockOf, editorOf, openWith, savedBlocks } from "./phone";

test.skip(({ isMobile }) => isMobile);

const LINES = ["One", "Two", "Three", "Four", "Five"].map((content) => ({
  type: "paragraph",
  content,
}));
const long = Array.from({ length: 150 }, (_, i) => ({ type: "paragraph", content: `Line ${i}` }));

const chosen = (page: Page) =>
  editorOf(page)
    .locator(".is-chosen")
    .evaluateAll((all) => all.map((each) => (each as HTMLElement).dataset.id));

async function boxOf(page: Page, id: string) {
  const box = await blockOf(page, id).locator(".bn-block-content").first().boundingBox();
  if (!box) throw new Error("Not on screen");
  return { ...box, right: box.x + box.width, middle: box.y + box.height / 2 };
}

/** From the empty space left of one block into another. Leaves the button pressed. */
async function sweep(page: Page, from: string, to: string) {
  const [first, last] = [await boxOf(page, from), await boxOf(page, to)];
  await page.mouse.move(first.x - 120, first.middle);
  await page.mouse.down();
  await page.mouse.move(last.x + 30, last.middle, { steps: 6 });
}
async function choose(page: Page, from: string, to: string) {
  await sweep(page, from, to);
  await page.mouse.up();
}
const texts = async (page: Page) =>
  (await savedBlocks(page)).map((block) => {
    const content = (block as { content?: unknown }).content;
    return Array.isArray(content)
      ? content.map((part) => (part as { text?: string }).text ?? "").join("")
      : typeof content === "string"
        ? content
        : block.type;
  });

test("a drag beside the text selects the blocks it touches, while it moves", async ({ page }) => {
  await openWith(page, LINES);
  await sweep(page, "b1", "b2");
  const box = page.locator(".motion-marquee");
  await expect(box).toBeVisible();
  expect(await chosen(page)).toEqual(["b1", "b2"]);
  const last = await boxOf(page, "b3");
  await page.mouse.move(last.x + 30, last.middle, { steps: 3 });
  expect(await chosen(page)).toEqual(["b1", "b2", "b3"]);
  const back = await boxOf(page, "b1");
  await page.mouse.move(back.x + 30, back.middle, { steps: 3 });
  expect(await chosen(page)).toEqual(["b1"]);
  await page.mouse.up();
  await expect(box).toBeHidden();
  expect(await chosen(page)).toEqual(["b1"]);
});

test("a drag can start right of the text, below it and at the title", async ({ page }) => {
  await openWith(page, LINES);
  const [two, five] = [await boxOf(page, "b1"), await boxOf(page, "b4")];
  const drag = async (x: number, y: number, toX: number, toY: number) => {
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(toX, toY, { steps: 5 });
    await page.mouse.up();
    return chosen(page);
  };
  expect(await drag(two.right + 60, two.middle, two.right - 30, two.middle + 30)).toEqual([
    "b1",
    "b2",
  ]);
  expect(await drag(five.x + 200, five.y + 150, five.x + 80, five.middle)).toEqual(["b4"]);
  const title = await page.locator(".page-view:not([hidden]) .title").boundingBox();
  if (!title) throw new Error("No title");
  expect(await drag(title.x - 90, title.y + 10, two.x + 20, two.middle)).toEqual(["b0", "b1"]);
  expect(await savedBlocks(page)).toHaveLength(5);
});

test("a drag inside text still selects words", async ({ page }) => {
  await openWith(page, LINES);
  const [two, three] = [await boxOf(page, "b1"), await boxOf(page, "b2")];
  await page.mouse.move(two.x + 6, two.middle);
  await page.mouse.down();
  await page.mouse.move(three.x + 60, three.middle, { steps: 6 });
  await page.mouse.up();
  expect(await chosen(page)).toEqual([]);
  expect(await page.evaluate(() => getSelection()?.toString())).toContain("Two");
});

test("a click beside the text puts the caret there, and ends the selection", async ({ page }) => {
  await openWith(page, LINES);
  await choose(page, "b0", "b1");
  const three = await boxOf(page, "b2");
  await page.mouse.click(three.x - 60, three.middle);
  expect(await chosen(page)).toEqual([]);
  await page.keyboard.type("Now ");
  expect(await texts(page)).toEqual(["One", "Two", "Now Three", "Four", "Five"]);
});

test("the page scrolls while the drag is held at its edge", async ({ page }) => {
  await openWith(page, long);
  const view = page.locator(".page-view:not([hidden])");
  const first = await boxOf(page, "b2");
  const frame = await view.boundingBox();
  if (!frame) throw new Error("No page");
  await page.mouse.move(first.x - 100, first.middle);
  await page.mouse.down();
  await page.mouse.move(first.x + 40, frame.y + frame.height - 6, { steps: 8 });
  // The mouse stays still, and the page goes on to its end.
  await expect
    .poll(() => view.evaluate((v) => v.scrollHeight - v.clientHeight - v.scrollTop), {
      timeout: 15_000,
    })
    .toBeLessThan(2);
  const all = await chosen(page);
  expect(all[0]).toBe("b2");
  expect(all.length).toBe(148);
  // And back up, which lets go of what is left behind.
  await page.mouse.move(first.x + 40, frame.y - 40, { steps: 5 });
  await expect.poll(() => view.evaluate((v) => v.scrollTop), { timeout: 15_000 }).toBe(0);
  expect((await chosen(page)).slice(-1)).toEqual(["b2"]);
  await page.mouse.up();
});

test("the wheel scrolls during a drag, and the start stays where it was", async ({ page }) => {
  await openWith(page, long);
  await sweep(page, "b2", "b4");
  await page.mouse.wheel(0, 600);
  await expect.poll(async () => (await chosen(page)).length).toBeGreaterThan(12);
  expect((await chosen(page))[0]).toBe("b2");
  await page.mouse.up();
});

test("a block brings the blocks inside it, and an inner one can be alone", async ({ page }) => {
  await openWith(page, [
    {
      type: "bulletListItem",
      content: "Outer",
      children: [
        { id: "in1", type: "bulletListItem", content: "Inner 1" },
        { id: "in2", type: "bulletListItem", content: "Inner 2" },
      ],
    },
    { type: "paragraph", content: "After" },
  ]);
  await choose(page, "in1", "in2");
  expect(await chosen(page)).toEqual(["in1", "in2"]);
  await choose(page, "b0", "in1");
  expect(await chosen(page)).toEqual(["b0"]);
});

test("Delete removes the blocks, and undo brings them back", async ({ page }) => {
  await openWith(page, LINES);
  await choose(page, "b1", "b3");
  await page.keyboard.press("Delete");
  expect(await texts(page)).toEqual(["One", "Five"]);
  await page.keyboard.type("!");
  expect(await texts(page)).toEqual(["One!", "Five"]);
  await page.keyboard.press("Control+z");
  await page.keyboard.press("Control+z");
  expect(await texts(page)).toEqual(["One", "Two", "Three", "Four", "Five"]);
});

test("everything can be deleted, and there is a line to go on", async ({ page }) => {
  await openWith(page, LINES);
  await choose(page, "b1", "b2");
  await page.keyboard.press("Control+a");
  expect(await chosen(page)).toHaveLength(5);
  await page.keyboard.press("Backspace");
  await page.keyboard.type("New");
  expect(await texts(page)).toEqual(["New"]);
});

test("typing letters does not replace the selected blocks", async ({ page }) => {
  await openWith(page, LINES);
  await choose(page, "b1", "b2");
  await page.keyboard.type("oops");
  expect(await texts(page)).toEqual(["One", "Two", "Three", "Four", "Five"]);
});

test("copy, cut and paste keep the kinds of blocks", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await openWith(page, [
    { type: "heading", props: { level: 2 }, content: "Plan" },
    { type: "checkListItem", props: { checked: true }, content: "Pack" },
    { type: "codeBlock", props: { language: "cpp" }, content: "int a;\nint b;" },
    { type: "paragraph", content: "End" },
  ]);
  await choose(page, "b0", "b2");
  await page.keyboard.press("Control+c");
  const plain = await page.evaluate(() => navigator.clipboard.readText());
  expect(plain).toContain("Plan");
  expect(plain).toContain("int a;\nint b;");
  await blockOf(page, "b3").click();
  await page.keyboard.press("End");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Control+v");
  const kinds = async () => (await savedBlocks(page)).map((block) => block.type);
  const three = ["heading", "checkListItem", "codeBlock"];
  expect((await kinds()).slice(0, 7)).toEqual([...three, "paragraph", ...three]);
  expect((await texts(page))[6]).toBe("int a;\nint b;");

  await choose(page, "b0", "b2");
  await page.keyboard.press("Control+x");
  expect((await kinds()).slice(0, 4)).toEqual(["paragraph", ...three]);
  await choose(page, "b3", "b3");
  await page.keyboard.press("Control+v");
  expect((await kinds()).slice(0, 7)).toEqual(["paragraph", ...three, ...three]);
});

test("the keyboard moves, extends, duplicates, indents and formats", async ({ page }) => {
  await openWith(page, LINES);
  await choose(page, "b1", "b1");
  await page.keyboard.press("Shift+ArrowDown");
  expect(await chosen(page)).toEqual(["b1", "b2"]);
  await page.keyboard.press("Control+Shift+ArrowDown");
  expect(await texts(page)).toEqual(["One", "Four", "Two", "Three", "Five"]);
  await page.keyboard.press("Control+Shift+ArrowUp");
  expect(await texts(page)).toEqual(["One", "Two", "Three", "Four", "Five"]);
  await page.keyboard.press("Control+b");
  const bold = async () =>
    (await savedBlocks(page)).map((block) => JSON.stringify(block).includes('"bold":true'));
  expect(await bold()).toEqual([false, true, true, false, false]);
  await page.keyboard.press("Tab");
  expect((await savedBlocks(page))[0]).toMatchObject({ children: [{ id: "b1" }, { id: "b2" }] });
  await page.keyboard.press("Shift+Tab");
  expect(await chosen(page)).toEqual(["b1", "b2"]);
  await page.keyboard.press("Control+d");
  expect(await texts(page)).toEqual(["One", "Two", "Three", "Two", "Three", "Four", "Five"]);
  await page.keyboard.press("Delete");
  expect(await texts(page)).toEqual(["One", "Two", "Three", "Four", "Five"]);
});

test("arrows go to the next block, Enter writes in it, Escape selects it", async ({ page }) => {
  await openWith(page, LINES);
  await blockOf(page, "b1").click();
  await page.keyboard.press("Escape");
  expect(await chosen(page)).toEqual(["b1"]);
  await page.keyboard.press("ArrowDown");
  expect(await chosen(page)).toEqual(["b2"]);
  await page.keyboard.press("Enter");
  await page.keyboard.type("!");
  expect((await texts(page))[2]).toBe("Three!");
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  expect(await chosen(page)).toEqual([]);
});

test("Shift and a click selects up to that block", async ({ page }) => {
  await openWith(page, LINES);
  await choose(page, "b0", "b0");
  await blockOf(page, "b3").click({ modifiers: ["Shift"] });
  expect(await chosen(page)).toEqual(["b0", "b1", "b2", "b3"]);
});

test("the menu and the handle work on all selected blocks", async ({ page }) => {
  await openWith(page, LINES);
  await choose(page, "b1", "b2");
  await blockOf(page, "b1").hover();
  await page.locator(".bn-side-menu [draggable=true]").click();
  const menu = page.locator(".bn-drag-handle-menu");
  await expect(menu).toContainText("2 blocks");
  await menu.getByRole("menuitem", { name: /^Turn into/ }).hover();
  await page.getByRole("menuitem", { name: "Heading 2" }).click();
  const kinds = async () => (await savedBlocks(page)).map((block) => block.type);
  expect(await kinds()).toEqual(["paragraph", "heading", "heading", "paragraph", "paragraph"]);
  await expect.poll(() => chosen(page)).toEqual(["b1", "b2"]);
  // The keys reach the selection again once the menu is gone.
  await expect(menu).toHaveCount(0);
  await page.waitForTimeout(100);
  await page.keyboard.press("Control+Shift+ArrowUp");
  expect(await texts(page)).toEqual(["Two", "Three", "One", "Four", "Five"]);
  await page.keyboard.press("Control+Shift+ArrowDown");

  await blockOf(page, "b1").hover();
  const handle = await page.locator(".bn-side-menu [draggable=true]").boundingBox();
  const five = await boxOf(page, "b4");
  if (!handle) throw new Error("No handle");
  await page.mouse.move(handle.x + 6, handle.y + 8);
  await page.mouse.down();
  await page.mouse.move(five.x + 40, five.y + five.height - 4, { steps: 8 });
  await page.mouse.up();
  expect(await texts(page)).toEqual(["One", "Four", "Five", "Two", "Three"]);
});

test("a locked page can be copied from but not changed", async ({ page }) => {
  await openWith(page, LINES);
  await page.getByRole("button", { name: "Actions" }).click();
  await page.getByText("Lock page").click();
  await page.keyboard.press("Escape");
  await choose(page, "b1", "b2");
  expect(await chosen(page)).toEqual(["b1", "b2"]);
  await page.keyboard.press("Delete");
  expect(await texts(page)).toEqual(["One", "Two", "Three", "Four", "Five"]);
});
