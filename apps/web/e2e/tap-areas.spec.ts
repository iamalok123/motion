import { expect, test } from "@playwright/test";
import { blockOf, openKeyboard, openWith, savedBlocks } from "./phone";

test.skip(({ isMobile }) => !isMobile);

for (const [type, control] of [
  ["checkListItem", "input[type=checkbox]"],
  ["toggleListItem", ".bn-toggle-button"],
] as const) {
  test(`a finger can easily hit the control of a ${type}`, async ({ page }) => {
    await openWith(page, [
      { type, content: "one" },
      { type, content: "two" },
      { type, content: "three" },
    ]);
    await openKeyboard(page, blockOf(page, "b1").locator(".bn-inline-content"));
    const box = await blockOf(page, "b1").locator(control).boundingBox();
    if (!box) throw new Error("No control");
    const x = box.x + box.width / 2;
    const y = box.y + box.height / 2;
    const reached = await page.evaluate(
      ([x, y, control]) =>
        [
          [-13, 0],
          [17, 0],
          [0, -19],
          [0, 19],
        ].map(([dx = 0, dy = 0]) => {
          const hit = document.elementFromPoint(x + dx, y + dy);
          return hit?.closest(control)?.closest("[data-id]")?.getAttribute("data-id") ?? null;
        }),
      [x, y, control] as const,
    );
    expect(reached).toEqual(["b1", "b1", "b1", "b1"]);

    // None of that space is taken from the text.
    const text = await blockOf(page, "b1").locator(".bn-inline-content").boundingBox();
    expect(text?.x).toBeGreaterThanOrEqual(x + 18);

    // Beside a block without the handle, the margin counts too.
    const free = await blockOf(page, "b2").locator(control).boundingBox();
    if (!free) throw new Error("No control");
    const inMargin = await page.evaluate(
      ([x, y, control]) =>
        document
          .elementFromPoint(x, y)
          ?.closest(control)
          ?.closest("[data-id]")
          ?.getAttribute("data-id"),
      [free.x + free.width / 2 - 26, free.y + free.height / 2, control] as const,
    );
    expect(inMargin).toBe("b2");
  });
}

test("tapping beside the checkbox ticks it", async ({ page }) => {
  await openWith(page, [{ type: "checkListItem", content: "one" }]);
  const box = await blockOf(page, "b0").locator("input").boundingBox();
  if (!box) throw new Error("No checkbox");
  await page.touchscreen.tap(box.x + box.width / 2 - 12, box.y + box.height / 2 + 12);
  expect((await savedBlocks(page))[0]?.props.checked).toBe(true);
});
