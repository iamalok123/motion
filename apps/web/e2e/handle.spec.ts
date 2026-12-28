import { expect, test, type CDPSession, type Page } from "@playwright/test";
import { blockOf, editorOf, openWith, savedBlocks } from "./phone";

test.skip(({ isMobile }) => !isMobile);

const handle = (page: Page) => page.getByRole("button", { name: "Block actions; drag to move" });
const ABC = ["A", "B", "C"].map((content) => ({ type: "paragraph", content }));

/** One finger, using real touch events. */
async function finger(page: Page) {
  const client: CDPSession = await page.context().newCDPSession(page);
  const send = (type: "touchStart" | "touchMove" | "touchEnd" | "touchCancel", points: object[]) =>
    client.send("Input.dispatchTouchEvent", { type, touchPoints: points as never });
  let x = 0;
  let y = 0;
  return {
    async down(toX: number, toY: number) {
      [x, y] = [toX, toY];
      await send("touchStart", [{ x, y }]);
    },
    async move(toX: number, toY: number) {
      const [fromX, fromY] = [x, y];
      for (let step = 1; step <= 8; step++) {
        x = fromX + ((toX - fromX) * step) / 8;
        y = fromY + ((toY - fromY) * step) / 8;
        await send("touchMove", [{ x, y }]);
        await page.waitForTimeout(16);
      }
    },
    up: () => send("touchEnd", []),
    cancel: () => send("touchCancel", []),
  };
}

async function boxOf(locator: ReturnType<typeof handle>) {
  const box = await locator.boundingBox();
  if (!box) throw new Error("Not on screen");
  return { ...box, midX: box.x + box.width / 2, midY: box.y + box.height / 2 };
}

const ids = async (page: Page) => (await savedBlocks(page)).slice(0, 3).map((block) => block.id);

test("one handle sits beside the tapped block", async ({ page }) => {
  await openWith(page, ABC);
  await blockOf(page, "b1").tap();
  await expect(handle(page)).toHaveCount(1);
  const block = await boxOf(blockOf(page, "b1"));
  await expect
    .poll(async () => Math.abs((await boxOf(handle(page))).midY - block.midY))
    .toBeLessThan(6);
  const box = await boxOf(handle(page));
  // As wide as the margin allows. The toolbar's More button opens the same actions.
  expect(box.width).toBeGreaterThanOrEqual(24);
  expect(box.height).toBeGreaterThanOrEqual(44);
  expect(box.x).toBeGreaterThanOrEqual(0);
  const text = await boxOf(blockOf(page, "b1").locator(".bn-inline-content"));
  expect(box.x + box.width).toBeLessThanOrEqual(text.x);
});

test("the handle follows its block when the page above it grows", async ({ page }) => {
  await openWith(page, ABC);
  await blockOf(page, "b2").tap();
  await page.keyboard.press("Home");
  // The editor reads a moved cursor a moment later, sooner than anyone can press Enter.
  await page.waitForTimeout(100);
  await page.keyboard.press("Enter");
  await page.keyboard.press("Enter");
  const block = await boxOf(blockOf(page, "b2"));
  await expect
    .poll(async () => Math.abs((await boxOf(handle(page))).midY - block.midY))
    .toBeLessThan(6);
});

test("tapping the handle opens actions for that block", async ({ page }) => {
  await openWith(page, ABC);
  await blockOf(page, "b1").tap();
  await handle(page).tap();
  await page.getByRole("dialog").getByRole("button", { name: "Delete" }).tap();
  await expect(blockOf(page, "b1")).toHaveCount(0);
  await expect(blockOf(page, "b0")).toBeVisible();
});

test("dragging the handle moves the block", async ({ page }) => {
  await openWith(page, ABC);
  await blockOf(page, "b0").tap();
  const start = await boxOf(handle(page));
  const last = await boxOf(blockOf(page, "b2"));
  const touch = await finger(page);
  await touch.down(start.midX, start.midY);
  await touch.move(start.midX, last.y + last.height - 2);
  await expect(page.locator(".motion-drop-line")).toBeVisible();
  await touch.up();
  expect(await ids(page)).toEqual(["b1", "b2", "b0"]);
  await expect(page.locator(".motion-drop-line")).toBeHidden();
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("children move with their block", async ({ page }) => {
  await openWith(page, [
    {
      type: "paragraph",
      content: "A",
      children: [{ id: "child", type: "paragraph", content: "A1" }],
    },
    { type: "paragraph", content: "B" },
  ]);
  await blockOf(page, "b0").locator(".bn-inline-content").first().tap();
  const start = await boxOf(handle(page));
  const last = await boxOf(blockOf(page, "b1"));
  const touch = await finger(page);
  await touch.down(start.midX, start.midY);
  await touch.move(start.midX, last.y + last.height - 2);
  await touch.up();
  const blocks = await savedBlocks(page);
  expect(blocks.slice(0, 2).map((block) => block.id)).toEqual(["b1", "b0"]);
  expect(blocks[1]?.children[0]?.id).toBe("child");
});

test("dragging near the bottom scrolls the page", async ({ page }) => {
  await openWith(
    page,
    Array.from({ length: 60 }, (_, i) => ({ type: "paragraph", content: `Line ${i}` })),
  );
  await blockOf(page, "b0").tap();
  const start = await boxOf(handle(page));
  const touch = await finger(page);
  await touch.down(start.midX, start.midY);
  await touch.move(start.midX, 830);
  const scrolled = () => page.locator(".bn-scroll-container").evaluate((el) => el.scrollTop);
  await expect.poll(scrolled).toBeGreaterThan(200);
  await touch.up();
  const order = (await savedBlocks(page)).map((block) => block.id);
  expect(order.indexOf("b0")).toBeGreaterThan(20);
});

test("a cancelled drag changes nothing", async ({ page }) => {
  await openWith(page, ABC);
  await blockOf(page, "b0").tap();
  const before = await editorOf(page).innerText();
  const start = await boxOf(handle(page));
  const touch = await finger(page);
  await touch.down(start.midX, start.midY);
  await touch.move(start.midX, start.midY + 90);
  await touch.cancel();
  await expect(page.locator(".motion-drop-line")).toBeHidden();
  expect(await editorOf(page).innerText()).toBe(before);
});

test("swiping on text scrolls and moves nothing", async ({ page }) => {
  await openWith(
    page,
    Array.from({ length: 60 }, (_, i) => ({ type: "paragraph", content: `Line ${i}` })),
  );
  await blockOf(page, "b3").tap();
  const touch = await finger(page);
  await touch.down(200, 600);
  await touch.move(200, 200);
  await touch.up();
  await expect
    .poll(() => page.locator(".bn-scroll-container").evaluate((el) => el.scrollTop))
    .toBeGreaterThan(100);
  expect((await editorOf(page).innerText()).startsWith("Line 0")).toBe(true);
});
