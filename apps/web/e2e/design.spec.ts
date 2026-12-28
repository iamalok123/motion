import { expect, test, type Locator, type Page } from "@playwright/test";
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

// The sizes and colours the design asks for.

const EVERY_BLOCK = [
  { id: "text", type: "paragraph", content: "Text" },
  { id: "h1", type: "heading", props: { level: 1 }, content: "One" },
  { id: "h2", type: "heading", props: { level: 2 }, content: "Two" },
  { id: "h3", type: "heading", props: { level: 3 }, content: "Three" },
  { id: "bullet", type: "bulletListItem", content: "Bullet" },
  { id: "number", type: "numberedListItem", content: "Number" },
  { id: "todo", type: "checkListItem", content: "To-do" },
  { id: "toggle", type: "toggleListItem", content: "Toggle" },
  { id: "quote", type: "quote", content: "Quote" },
  { id: "callout", type: "callout", content: "Callout" },
  { id: "code", type: "codeBlock", content: "let a" },
  { id: "divider", type: "divider" },
  {
    id: "parent",
    type: "bulletListItem",
    content: "Parent",
    children: [{ id: "child", type: "bulletListItem", content: "Child" }],
  },
  { id: "red", type: "paragraph", props: { textColor: "red" }, content: "Red" },
  { id: "blue", type: "paragraph", props: { backgroundColor: "blue" }, content: "Blue" },
  { id: "done", type: "checkListItem", props: { checked: true }, content: "Done" },
  { id: "last", type: "paragraph", content: "Last" },
];

const css = (locator: Locator, name: string) =>
  locator.evaluate((element, name) => getComputedStyle(element).getPropertyValue(name), name);

/** Height of a block, and how far its text starts to the right of plain text. */
async function layout(page: Page) {
  return page.evaluate(() => {
    const textX = (id: string) => {
      const block = document.querySelector(`.bn-block-outer[data-id="${id}"]`);
      const text = block?.querySelector(".bn-inline-content");
      if (!text) return null;
      const range = document.createRange();
      range.selectNodeContents(text);
      return range.getBoundingClientRect().x;
    };
    const plain = textX("text") ?? 0;
    const round = (n: number) => Math.round(n * 10) / 10;
    return Object.fromEntries(
      [...document.querySelectorAll<HTMLElement>(".bn-block-outer")].map((block) => {
        const id = block.dataset.id ?? "";
        const x = textX(id);
        return [id, [round(block.getBoundingClientRect().height), x && round(x - plain)]];
      }),
    );
  });
}

test("every block has its height and indent", async ({ page, isMobile }) => {
  await openWith(page, EVERY_BLOCK);
  const sizes = await layout(page);
  expect(sizes).toMatchObject({
    text: [isMobile ? 38 : 40, 0],
    h1: [isMobile ? 71.2 : 79, 0],
    h2: [isMobile ? 62 : 67.2, 0],
    h3: [isMobile ? 56.3 : 58, 0],
    bullet: [35, 30],
    number: [35, 30],
    todo: [40, 30],
    toggle: [40, 30],
    quote: [isMobile ? 38 : 40, 25],
    callout: [isMobile ? 80 : 82, 45],
    divider: [13, null],
    child: [35, 62],
  });
});

test("headings have their letter size", async ({ page, isMobile }) => {
  await openWith(page, EVERY_BLOCK);
  const fonts = [];
  for (const id of ["h1", "h2", "h3"]) {
    const text = blockOf(page, id).locator(".bn-inline-content");
    fonts.push([await css(text, "font-size"), await css(text, "font-weight")]);
  }
  expect(fonts).toEqual(
    (isMobile ? ["24px", "20px", "18.72px"] : ["30px", "24px", "20px"]).map((size) => [
      size,
      "600",
    ]),
  );
});

test("a table lines up with the text and keeps its row height", async ({ page }) => {
  await openWith(page, [
    { type: "paragraph", content: "Text" },
    {
      type: "table",
      content: {
        type: "tableContent",
        headerRows: 1,
        rows: [{ cells: ["1", "2"] }, { cells: ["3", "4"] }],
      },
    },
  ]);
  const text = await blockOf(page, "b0").locator(".bn-inline-content").boundingBox();
  const table = await blockOf(page, "b1").locator("table").boundingBox();
  expect(Math.abs((table?.x ?? 0) - (text?.x ?? 0))).toBeLessThanOrEqual(1);
  const row = await blockOf(page, "b1").locator("tr").nth(1).boundingBox();
  expect(Math.round(row?.height ?? 0)).toBe(35);
  expect(await css(page.locator("th p").first(), "font-weight")).toBe("500");
});

test("text starts at the same place in every block", async ({ page, isMobile }) => {
  await openWith(page, EVERY_BLOCK);
  const x = await blockOf(page, "text")
    .locator(".bn-inline-content")
    .evaluate((element) => {
      const range = document.createRange();
      range.selectNodeContents(element);
      return range.getBoundingClientRect().x;
    });
  const width = (page.viewportSize()?.width ?? 0) - 270;
  // A 720px column in the middle of the space beside the sidebar, 8px of it before the text.
  expect(Math.round(x)).toBe(isMobile ? 26 : Math.round(270 + (width - 720) / 2 + 8));
});

for (const [scheme, colors] of [
  [
    "light",
    {
      page: "rgb(255, 255, 255)",
      text: "rgb(44, 44, 43)",
      red: "rgb(207, 81, 72)",
      blue: "rgb(229, 242, 252)",
      callout: "rgb(249, 248, 247)",
    },
  ],
  [
    "dark",
    {
      page: "rgb(25, 25, 25)",
      text: "rgb(240, 239, 237)",
      red: "rgb(208, 152, 141)",
      blue: "rgb(35, 56, 80)",
      callout: "rgb(32, 32, 32)",
    },
  ],
] as const) {
  test(`colours match the ${scheme} theme`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await openWith(page, EVERY_BLOCK);
    expect({
      page: await css(page.locator("body"), "background-color"),
      text: await css(blockOf(page, "text").locator(".bn-inline-content"), "color"),
      red: await css(blockOf(page, "red").locator(".bn-inline-content"), "color"),
      blue: await css(blockOf(page, "blue").locator(".bn-block-content"), "background-color"),
      callout: await css(blockOf(page, "callout").locator(".motion-callout"), "background-color"),
    }).toEqual(colors);
  });
}

test("a coloured callout is one colour", async ({ page }) => {
  await openWith(page, [{ type: "callout", props: { backgroundColor: "red" }, content: "Hot" }]);
  expect(await css(page.locator(".motion-callout"), "background-color")).toBe("rgb(252, 233, 231)");
  expect(await css(blockOf(page, "b0").locator("> .bn-block"), "background-color")).toBe(
    "rgba(0, 0, 0, 0)",
  );
});

test("a ticked to-do is blue, faded and crossed out", async ({ page }) => {
  await openWith(page, EVERY_BLOCK);
  const box = blockOf(page, "done").locator("input");
  expect(await css(box, "background-color")).toBe("rgb(39, 131, 222)");
  expect(await css(box, "width")).toBe("16px");
  const text = blockOf(page, "done").locator(".bn-inline-content");
  expect(await css(text, "opacity")).toBe("0.7");
  expect(await css(text, "text-decoration-line")).toBe("line-through");
});

for (const [typed, type] of [
  ["> ", "toggleListItem"],
  ['" ', "quote"],
  ["[] ", "checkListItem"],
  ["- ", "bulletListItem"],
] as const) {
  test(`typing ${typed.trim()} and a space makes a ${type}`, async ({ page }) => {
    await openWith(page, [{ type: "paragraph", content: "" }]);
    await editorOf(page).click();
    await page.keyboard.type(`${typed}x`);
    await expect
      .poll(async () => (await savedBlocks(page))[0])
      .toMatchObject({ type, content: [{ text: "x" }] });
  });
}

test.describe("on a phone", () => {
  test.skip(({ isMobile }) => !isMobile);

  test("a sheet slides up in 0.2 s and leaves the same way", async ({ page }) => {
    await openWith(page, EVERY_BLOCK);
    await openKeyboard(page, blockOf(page, "text"));
    await button(page, "Add block").tap();
    const sheet = page.locator(".motion-sheet");
    expect(await css(sheet, "animation-duration")).toBe("0.2s");
    await page.getByRole("button", { name: "Cancel" }).tap();
    await expect(page.locator(".motion-sheet-layer.is-closing")).toHaveCount(1);
    // Only its picture is leaving: nothing can be pressed or read out any more.
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page.locator(".motion-sheet-layer")).toHaveCount(0);
  });

  test("with reduced motion a sheet leaves at once", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await openWith(page, EVERY_BLOCK);
    await openKeyboard(page, blockOf(page, "text"));
    await button(page, "Add block").tap();
    await page.getByRole("button", { name: "Cancel" }).tap();
    expect(await page.locator(".motion-sheet-layer").count()).toBe(0);
  });

  test("sheet rows are 45px with the text at 54px", async ({ page }) => {
    await openWith(page, EVERY_BLOCK);
    await openKeyboard(page, blockOf(page, "text"));
    await button(page, "Add block").tap();
    const row = page.getByRole("dialog").getByRole("button", { name: "Heading 1", exact: true });
    await expect.poll(async () => (await row.boundingBox())?.height).toBe(45);
    expect((await row.getByText("Heading 1").boundingBox())?.x).toBe(54);
  });

  test("Hide keyboard stays in reach and leaves the text", async ({ page }) => {
    await openWith(page, EVERY_BLOCK);
    await openKeyboard(page, blockOf(page, "text"));
    await expect(button(page, "Hide keyboard")).toBeInViewport({ ratio: 1 });
    await button(page, "Hide keyboard").tap();
    await expect(editorOf(page)).not.toBeFocused();
    await closeKeyboard(page);
  });

  test("Delete removes the block with the cursor", async ({ page }) => {
    await openWith(page, EVERY_BLOCK);
    await openKeyboard(page, blockOf(page, "h2"));
    await button(page, "Delete").tap();
    await expect(blockOf(page, "h2")).toHaveCount(0);
    await expect(blockOf(page, "h3")).toHaveCount(1);
  });

  test("Color without a selection colours the block", async ({ page }) => {
    await openWith(page, EVERY_BLOCK);
    await openKeyboard(page, blockOf(page, "text"));
    await button(page, "Color").tap();
    await page.getByRole("dialog").getByRole("button", { name: "Green background" }).tap();
    await expect
      .poll(async () => (await savedBlocks(page))[0])
      .toMatchObject({ props: { backgroundColor: "green" } });
  });
});

test.describe("on a computer", () => {
  test.skip(({ isMobile }) => isMobile);

  const item = (page: Page, name: string) => page.getByRole("menuitem", { name });

  async function openBlockMenu(page: Page, id: string) {
    await blockOf(page, id).locator(".bn-inline-content").first().hover();
    await page.getByRole("button", { name: "Open block menu" }).click();
    await expect(page.getByPlaceholder("Search actions…")).toBeFocused();
  }

  /**
   * Moves the real pointer to a menu item, turning the wheel when it is further down the list.
   * Playwright's own hover may scroll the page instead, which hides the menu.
   */
  async function pointAt(page: Page, name: string) {
    const target = item(page, name);
    await expect(target).toBeVisible();
    const list = page.getByRole("menu").filter({ has: target }).last();
    const boxes = async () => {
      const [row, menu] = [await target.boundingBox(), await list.boundingBox()];
      if (!row || !menu) throw new Error(`"${name}" is not on the screen`);
      return { row, menu };
    };
    let { row, menu } = await boxes();
    if (row.y + row.height > menu.y + menu.height) {
      await page.mouse.move(menu.x + 30, menu.y + 60, { steps: 5 });
      await page.mouse.wheel(0, row.y + row.height - (menu.y + menu.height) + 8);
      await expect
        .poll(async () => {
          ({ row, menu } = await boxes());
          return row.y + row.height <= menu.y + menu.height;
        })
        .toBe(true);
    }
    await page.mouse.move(row.x + 30, row.y + row.height / 2, { steps: 5 });
  }

  async function choose(page: Page, name: string) {
    await pointAt(page, name);
    await page.mouse.down();
    await page.mouse.up();
  }

  test("the handle lines up with the first line of every block", async ({ page }) => {
    await openWith(page, EVERY_BLOCK);
    for (const id of ["text", "h1", "h3", "bullet", "todo", "callout"]) {
      const text = blockOf(page, id).locator(".bn-inline-content").first();
      await text.hover();
      await expect
        .poll(async () => {
          const line = await text.boundingBox();
          const handle = await page.getByRole("button", { name: "Open block menu" }).boundingBox();
          if (!line || !handle) return null;
          return Math.abs(line.y + line.height / 2 - (handle.y + handle.height / 2)) <= 1;
        }, `handle of ${id}`)
        .toBe(true);
    }
  });

  test("the block menu keeps its size and rows", async ({ page }) => {
    await openWith(page, EVERY_BLOCK);
    await openBlockMenu(page, "text");
    const menu = page.locator(".bn-drag-handle-menu");
    await expect.poll(async () => (await menu.boundingBox())?.width).toBe(265);
    expect(await css(menu, "border-radius")).toBe("10px");
    expect((await item(page, "Duplicate").boundingBox())?.height).toBe(28);
    await expect(menu.getByRole("menuitem")).toHaveText([
      "Turn into",
      "Color",
      /^Ask AI/,
      "Comment",
      /^Duplicate/,
      /^Move up/,
      /^Move down/,
      /^Delete/,
    ]);
  });

  test("opening the block menu does not move the page", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 500 });
    await openWith(page, EVERY_BLOCK);
    const top = () => page.locator(".bn-scroll-container").evaluate((element) => element.scrollTop);
    await openBlockMenu(page, "text");
    await page.waitForTimeout(300);
    expect(await top()).toBe(0);
    expect(await css(item(page, "Duplicate"), "font-family")).toContain("ui-sans-serif");
  });

  test("Turn into opens beside the menu and marks the current type", async ({ page }) => {
    await openWith(page, EVERY_BLOCK);
    await openBlockMenu(page, "text");
    await pointAt(page, "Turn into");
    await expect(item(page, "Text").locator(".motion-menu-check")).toHaveCount(1);
    await choose(page, "Heading 2");
    await expect
      .poll(async () => (await savedBlocks(page))[0])
      .toMatchObject({ type: "heading", props: { level: 2 } });
  });

  for (const steps of [5, 12, 30]) {
    test(`Color stays open on a slanted way into its list, in ${steps} steps`, async ({ page }) => {
      await openWith(page, EVERY_BLOCK);
      await openBlockMenu(page, "text");
      await pointAt(page, "Color");
      await expect(item(page, "Default text")).toBeVisible();
      await page.waitForTimeout(300);
      const row = await item(page, "Default text").boundingBox();
      // This way crosses "Turn into", which has a list of its own.
      await page.mouse.move((row?.x ?? 0) + 30, (row?.y ?? 0) + 16, { steps });
      await page.waitForTimeout(500);
      await expect(item(page, "Default text")).toBeVisible();
      await expect(item(page, "Heading 2")).toHaveCount(0);
    });
  }

  test("Color colours the block", async ({ page }) => {
    await openWith(page, EVERY_BLOCK);
    await openBlockMenu(page, "text");
    await pointAt(page, "Color");
    await choose(page, "Purple background");
    await expect
      .poll(async () => (await savedBlocks(page))[0])
      .toMatchObject({ props: { backgroundColor: "purple" } });
  });

  test("searching the block menu finds an action, and Enter runs it", async ({ page }) => {
    await openWith(page, EVERY_BLOCK);
    await openBlockMenu(page, "text");
    await page.keyboard.type("quo");
    await expect(page.getByRole("menuitem")).toHaveText(["Quote"]);
    await page.keyboard.press("Enter");
    expect((await savedBlocks(page))[0]?.type).toBe("quote");
    await expect(page.locator(".bn-drag-handle-menu")).toHaveCount(0);
  });

  test("the Delete key works in the block menu", async ({ page }) => {
    await openWith(page, EVERY_BLOCK);
    await openBlockMenu(page, "h1");
    await page.keyboard.press("Delete");
    await expect(blockOf(page, "h1")).toHaveCount(0);
    await expect(blockOf(page, "h2")).toHaveCount(1);
  });

  test("Ctrl+D duplicates the block being typed in", async ({ page }) => {
    await openWith(page, EVERY_BLOCK);
    await blockOf(page, "text").click();
    await page.keyboard.press("ControlOrMeta+d");
    expect((await savedBlocks(page)).slice(0, 2).map((b) => b.content[0]?.text)).toEqual([
      "Text",
      "Text",
    ]);
  });

  async function selectLast(page: Page) {
    await openWith(page, [{ type: "paragraph", content: "one two" }]);
    await blockOf(page, "b0").click();
    await page.keyboard.press("End");
    await selectBack(page, 3);
    await expect(page.locator(".motion-format-card")).toBeVisible();
  }
  const card = (page: Page, name: string) =>
    page.locator(".motion-format-card").getByRole("button", { name, exact: true });

  test("the selection card keeps its size", async ({ page }) => {
    await selectLast(page);
    await expect
      .poll(async () => (await page.locator(".motion-format-card").boundingBox())?.width)
      .toBe(192);
    expect(await css(page.locator(".motion-format-card"), "border-radius")).toBe("14px");
    const bold = await card(page, "Bold").boundingBox();
    expect([bold?.width, bold?.height]).toEqual([32, 28]);
  });

  test("the selection card formats, and clears formatting", async ({ page }) => {
    await selectLast(page);
    await card(page, "Bold").click();
    await card(page, "Italic").click();
    await expect(card(page, "Bold")).toHaveAttribute("aria-pressed", "true");
    expect((await savedBlocks(page))[0]?.content[1]?.styles).toEqual({ bold: true, italic: true });
    await card(page, "Clear formatting").click();
    expect((await savedBlocks(page))[0]?.content).toHaveLength(1);
  });

  test("the selection card colours text and changes the block", async ({ page }) => {
    await selectLast(page);
    await card(page, "Color").click();
    await choose(page, "Orange text");
    expect((await savedBlocks(page))[0]?.content[1]).toMatchObject({
      text: "two",
      styles: { textColor: "orange" },
    });
    await card(page, "Turn into").click();
    await choose(page, "Heading 3");
    expect((await savedBlocks(page))[0]?.type).toBe("heading");
  });

  test("the / menu keeps its rows and shows typing shortcuts", async ({ page }) => {
    await openWith(page, [{ type: "paragraph", content: "" }]);
    await editorOf(page).click();
    await page.keyboard.type("/");
    const option = page.getByRole("option", { name: "Heading 1" });
    await expect.poll(async () => (await option.boundingBox())?.height).toBe(28);
    await expect(option).toContainText("#");
    await page.keyboard.type("div");
    await page.keyboard.press("Enter");
    const blocks = await savedBlocks(page);
    expect(blocks.map((block) => block.type)).toEqual(["divider", "paragraph"]);
  });
});
