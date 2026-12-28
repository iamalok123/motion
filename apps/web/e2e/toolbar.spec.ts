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
  toolbarOf,
} from "./phone";

async function countBlurs(page: Page): Promise<() => Promise<number>> {
  await editorOf(page).evaluate((element) => {
    element.dataset.blurs = "0";
    element.addEventListener("blur", () => {
      element.dataset.blurs = String(Number(element.dataset.blurs) + 1);
    });
  });
  return async () => Number(await editorOf(page).getAttribute("data-blurs"));
}

test.describe("on a phone", () => {
  test.skip(({ isMobile }) => !isMobile);

  test("shows only while the keyboard is open", async ({ page }) => {
    await openWith(page, [{ type: "paragraph", content: "one" }]);
    await editorOf(page).tap();
    await expect(toolbarOf(page)).toHaveCount(0);
    await openKeyboard(page);
    await expect(toolbarOf(page)).toBeVisible();
    await closeKeyboard(page);
    await expect(toolbarOf(page)).toHaveCount(0);
  });

  test("sits right above the keyboard", async ({ page }) => {
    await openWith(page, [{ type: "paragraph", content: "one" }]);
    await openKeyboard(page);
    await expect
      .poll(async () => {
        const box = await toolbarOf(page).boundingBox();
        return box && Math.round(box.y + box.height);
      })
      .toBe(420);
    expect((await toolbarOf(page).boundingBox())?.height).toBe(44);
  });

  test("every control is big enough to tap", async ({ page }) => {
    await openWith(page, [{ type: "paragraph", content: "one" }]);
    await openKeyboard(page);
    const buttons = await toolbarOf(page).getByRole("button").all();
    expect(buttons).toHaveLength(21);
    for (const item of buttons) {
      const box = await item.boundingBox();
      expect(Math.round(box?.width ?? 0)).toBeGreaterThanOrEqual(44);
      expect(Math.round(box?.height ?? 0)).toBeGreaterThanOrEqual(44);
    }
  });

  test("Bold applies to the next letters and keeps the keyboard", async ({ page }) => {
    await openWith(page, [{ type: "paragraph", content: "" }]);
    await openKeyboard(page);
    const blurs = await countBlurs(page);
    await button(page, "Bold").tap();
    await expect(button(page, "Bold")).toHaveAttribute("aria-pressed", "true");
    await page.keyboard.type("x");
    await expect(editorOf(page).locator("strong")).toHaveText("x");
    expect(await blurs()).toBe(0);
  });

  test("Italic keeps the selection", async ({ page }) => {
    await openWith(page, [{ type: "paragraph", content: "one two" }]);
    await openKeyboard(page, blockOf(page, "b0"));
    await page.keyboard.press("End");
    await selectBack(page, 3);
    await button(page, "Italic").tap();
    await expect(editorOf(page).locator("em")).toHaveText("two");
    expect(await page.evaluate(() => getSelection()?.toString())).toBe("two");
  });

  test("a control that cannot be used keeps the keyboard", async ({ page }) => {
    await openWith(page, [{ type: "paragraph", content: "one" }]);
    await openKeyboard(page);
    const blurs = await countBlurs(page);
    await expect(button(page, "Outdent")).toBeDisabled();
    await button(page, "Outdent").scrollIntoViewIfNeeded();
    await button(page, "Outdent").tap({ force: true });
    expect(await blurs()).toBe(0);
  });

  test("Indent, Outdent, Undo and list controls work", async ({ page }) => {
    await openWith(page, [
      { type: "paragraph", content: "one" },
      { type: "paragraph", content: "two" },
    ]);
    await openKeyboard(page, blockOf(page, "b1"));
    await button(page, "Indent").tap();
    expect((await savedBlocks(page))[0]?.children[0]?.id).toBe("b1");
    await button(page, "Outdent").tap();
    expect((await savedBlocks(page))[1]?.id).toBe("b1");
    await button(page, "To-do list").tap();
    expect((await savedBlocks(page))[1]?.type).toBe("checkListItem");
    await button(page, "Undo").tap();
    expect((await savedBlocks(page))[1]?.type).toBe("paragraph");
    await button(page, "Redo").tap();
    expect((await savedBlocks(page))[1]?.type).toBe("checkListItem");
  });

  test("the last line of a long page stays above the toolbar", async ({ page }) => {
    await openWith(
      page,
      Array.from({ length: 40 }, (_, i) => ({ type: "paragraph", content: `Line ${i}` })),
    );
    await blockOf(page, "b39").scrollIntoViewIfNeeded();
    await openKeyboard(page, blockOf(page, "b39"));
    await expect
      .poll(async () => {
        const line = await blockOf(page, "b39").boundingBox();
        const bar = await toolbarOf(page).boundingBox();
        return line !== null && bar !== null && line.y >= 0 && line.y + line.height <= bar.y + 1;
      })
      .toBe(true);
  });

  test("the toolbar scrolls sideways without moving the page", async ({ page }) => {
    await openWith(page, [{ type: "paragraph", content: "one" }]);
    await openKeyboard(page);
    await expect(button(page, "More")).not.toBeInViewport({ ratio: 1 });
    await page.locator(".motion-toolbar-scroll").evaluate((element) => element.scrollBy(2000, 0));
    await expect(button(page, "More")).toBeInViewport({ ratio: 0.99 });
    expect(await page.evaluate(() => document.scrollingElement?.scrollLeft)).toBe(0);
  });

  test("table controls change the table", async ({ page }) => {
    await openWith(page, [
      { type: "table", content: { type: "tableContent", rows: [{ cells: ["1", "2"] }] } },
    ]);
    await openKeyboard(page, page.getByRole("cell", { name: "1" }));
    await button(page, "Add row").tap();
    await expect(editorOf(page).locator("tr")).toHaveCount(2);
    await button(page, "Add column").tap();
    await expect(editorOf(page).locator("tr").first().locator("td, th")).toHaveCount(3);
  });

  test("Leave code continues below", async ({ page }) => {
    await openWith(page, [{ type: "codeBlock", content: "let a" }]);
    await openKeyboard(page, blockOf(page, "b0").locator("code"));
    await button(page, "Leave code").tap();
    await page.keyboard.type("after");
    const blocks = await savedBlocks(page);
    expect(blocks[1]).toMatchObject({ type: "paragraph", content: [{ text: "after" }] });
  });
});

test.describe("on a computer", () => {
  test.skip(({ isMobile }) => isMobile);

  test("shows the selection card instead of the phone toolbar", async ({ page }) => {
    await openWith(page, [{ type: "paragraph", content: "one two" }]);
    await blockOf(page, "b0").click();
    await page.keyboard.press("End");
    await selectBack(page, 3);
    await expect(page.locator(".bn-formatting-toolbar")).toBeVisible();
    await expect(toolbarOf(page)).toHaveCount(0);
  });
});
