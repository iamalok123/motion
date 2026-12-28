import { expect, test, type Page } from "@playwright/test";
import { blockOf, button, compose, openKeyboard, openWith, recompose, savedBlocks } from "./phone";

test.skip(({ isMobile }) => !isMobile);

const NAMASTE = ["न", "नम", "नमस", "नमस्", "नमस्त"];

const textOf = async (page: Page, index = 0) =>
  (await savedBlocks(page))[index]?.content.map((part) => part.text).join("");

async function start(page: Page, block: object = { type: "paragraph", content: "" }) {
  await openWith(page, [block]);
  await openKeyboard(page, blockOf(page, "b0").locator(".bn-inline-content"));
  await page.keyboard.press("End");
}

test("a composed word is kept exactly", async ({ page }) => {
  await start(page);
  await compose(page, ["h", "he", "hel"], "hello");
  expect(await textOf(page)).toBe("hello");
});

test("autocorrect replaces the word", async ({ page }) => {
  await start(page);
  await compose(page, ["t", "te", "teh"], "the");
  await compose(page, [], " ");
  await compose(page, ["e", "en"], "end");
  expect(await textOf(page)).toBe("the end");
});

for (const type of [
  "paragraph",
  "heading",
  "checkListItem",
  "bulletListItem",
  "numberedListItem",
  "toggleListItem",
  "quote",
  "callout",
  "codeBlock",
]) {
  test(`Hindi is kept exactly in ${type}`, async ({ page }) => {
    await start(page, { type, content: "" });
    await compose(page, NAMASTE, "नमस्ते");
    await compose(page, [], " ");
    await compose(page, NAMASTE, "नमस्ते");
    const [first] = await savedBlocks(page);
    expect(first?.type).toBe(type);
    expect(await textOf(page)).toBe("नमस्ते नमस्ते");
  });
}

test("Hindi is kept exactly in a table cell", async ({ page }) => {
  await openWith(page, [
    { type: "table", content: { type: "tableContent", rows: [{ cells: ["1", "2"] }] } },
  ]);
  const cell = page.getByRole("cell").first();
  await openKeyboard(page, cell);
  await page.keyboard.press("End");
  await compose(page, NAMASTE, "नमस्ते");
  await expect(cell).toHaveText("1नमस्ते");
});

test("pressing Bold in the middle of a word loses nothing", async ({ page }) => {
  await start(page);
  await compose(page, ["h", "he", "hel"], "");
  await button(page, "Bold").tap();
  await compose(page, [], "lo");
  expect(await textOf(page)).toBe("hello");
});

// The browser finishes the word when a control is pressed. Gboard may then pick the
// same word up again, replacing it. Real phones are checked by hand as well.
for (const [name, hidden] of [
  ["Bold", 0],
  ["Bulleted list", 0],
  ["To-do list", 2],
] as const) {
  test(`a word picked up again after ${name} is not doubled`, async ({ page }) => {
    await start(page);
    await compose(page, ["h", "he", "hel"], "");
    await button(page, name).tap();
    await recompose(page, "hel", "hell", "hello", hidden);
    expect(await textOf(page)).toBe("hello");
  });
}

test("pressing To-do list in the middle of a word loses nothing", async ({ page }) => {
  await start(page);
  await compose(page, ["h", "he", "hel"], "");
  await button(page, "To-do list").tap();
  await compose(page, [], "lo");
  const [first] = await savedBlocks(page);
  expect(first?.type).toBe("checkListItem");
  expect(await textOf(page)).toBe("hello");
});

test("Backspace after an emoji leaves no broken characters", async ({ page }) => {
  await start(page, { type: "paragraph", content: "hi " });
  await compose(page, [], "👨‍👩‍👧");
  expect(await textOf(page)).toBe("hi 👨‍👩‍👧");
  await page.keyboard.press("Backspace");
  const text = (await textOf(page)) ?? "";
  expect(text.isWellFormed()).toBe(true);
  expect(text.startsWith("hi")).toBe(true);
  expect(text).not.toContain("�");
});

test("Backspace at the start of a to-do makes it text", async ({ page }) => {
  await start(page, { type: "checkListItem", content: "milk" });
  await page.keyboard.press("Home");
  await page.keyboard.press("Backspace");
  expect((await savedBlocks(page))[0]).toMatchObject({
    type: "paragraph",
    content: [{ text: "milk" }],
  });
});

test("Enter in an empty bullet makes it text", async ({ page }) => {
  await start(page, { type: "bulletListItem", content: "" });
  await page.keyboard.press("Enter");
  expect((await savedBlocks(page))[0]?.type).toBe("paragraph");
});

test("undo removes a composed word and keeps earlier text", async ({ page }) => {
  await start(page, { type: "paragraph", content: "before " });
  await page.waitForTimeout(600);
  await compose(page, ["h", "he", "hel"], "hello");
  await button(page, "Undo").tap();
  expect((await textOf(page))?.trimEnd()).toBe("before");
});
