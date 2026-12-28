import { expect, test, type Page } from "@playwright/test";
import { editorOf, openBlank, openWith, savedBlocks } from "./phone";

const shown = (page: Page) => page.locator(".page-view:not([hidden])");
const sidebar = (page: Page) => page.locator(".sidebar");

/** Makes a page from the sidebar and names it. */
async function addPage(page: Page, title: string) {
  await sidebar(page).getByRole("button", { name: "New page", exact: true }).click();
  await expect(shown(page).locator(".title")).toHaveValue("");
  await shown(page).locator(".title").click();
  await page.keyboard.type(title);
}

test.describe("on a computer", () => {
  test.skip(({ isMobile }) => !!isMobile);

  test("a new page takes its title at once, and shows it everywhere", async ({ page }) => {
    await openBlank(page);
    await sidebar(page).getByRole("button", { name: "New page", exact: true }).click();
    await expect(shown(page).locator(".title")).toBeFocused();
    await page.keyboard.type("Garden");
    await expect(page.locator(".tab[data-active=true]")).toContainText("Garden");
    await expect(page.locator(".path")).toContainText("Garden");
    await expect(
      sidebar(page)
        .getByRole("treeitem", { name: /Garden/ })
        .first(),
    ).toBeVisible();
    await expect(page).toHaveTitle("Garden");
    await expect(page).toHaveURL(/\/Garden-[0-9a-f]{32}$/);
    await page.keyboard.press("Enter");
    await page.keyboard.type("Sow peas");
    await expect(editorOf(page)).toHaveText(/Sow peas/);
  });

  test("Back and Forward move between pages, and a page keeps its place", async ({ page }) => {
    await openWith(
      page,
      Array.from({ length: 60 }, (_, i) => ({ type: "paragraph", content: `line ${i}` })),
    );
    await shown(page).evaluate((view) => (view.scrollTop = 700));
    await page.waitForTimeout(100);
    await addPage(page, "Other");
    await page.goBack();
    await expect(editorOf(page)).toContainText("line 0");
    expect(await shown(page).evaluate((view) => view.scrollTop)).toBe(700);
    await page.goForward();
    await expect(shown(page).locator(".title")).toHaveValue("Other");
  });

  test("tabs keep their own pages, and survive a reload", async ({ page }) => {
    await openBlank(page);
    await addPage(page, "One");
    await page.getByRole("button", { name: "New tab" }).click();
    await expect(page.locator(".home")).toBeVisible();
    await addPage(page, "Two");
    await page.locator(".tab").first().locator(".tab-name").click();
    await expect(shown(page).locator(".title")).toHaveValue("One");
    await page.reload();
    await expect(page.locator(".tab")).toHaveCount(2);
    await expect(shown(page).locator(".title")).toHaveValue("One");
    await page.keyboard.press("Alt+w");
    await expect(page.locator(".tab")).toHaveCount(1);
    await expect(shown(page).locator(".title")).toHaveValue("Two");
  });

  test("a page can be put inside another by dragging", async ({ page }) => {
    await openBlank(page);
    await addPage(page, "Parent");
    await addPage(page, "Child");
    const tree = sidebar(page).getByRole("tree", { name: "Private" });
    await tree
      .getByRole("treeitem", { name: /Child/ })
      .dragTo(tree.getByRole("treeitem", { name: /Parent/ }));
    await expect(page.locator(".path")).toHaveText(/Parent.*Child/);
  });

  test("Trash gives a page back", async ({ page }) => {
    await openBlank(page);
    await addPage(page, "Precious");
    await page.getByRole("button", { name: "Actions", exact: true }).click();
    await page.getByRole("menuitem", { name: "Move to Trash" }).click();
    await expect(sidebar(page).getByRole("treeitem", { name: /Precious/ })).toHaveCount(0);
    await sidebar(page).getByRole("button", { name: "Trash" }).click();
    await page.getByRole("button", { name: "Restore", exact: true }).click();
    await expect(
      sidebar(page)
        .getByRole("treeitem", { name: /Precious/ })
        .first(),
    ).toBeVisible();
  });

  test("the sidebar closes and stays closed", async ({ page }) => {
    await openBlank(page);
    await page.keyboard.press("Control+\\");
    await expect.poll(async () => (await sidebar(page).boundingBox())?.width).toBe(0);
    await page.reload();
    await editorOf(page).waitFor();
    expect((await sidebar(page).boundingBox())?.width).toBe(0);
  });

  test("the shell keeps its measurements", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await openBlank(page);
    const box = (selector: string) => page.locator(selector).first().boundingBox();
    expect(await box(".sidebar")).toMatchObject({ x: 0, y: 0, width: 270, height: 900 });
    expect(await box(".search-box")).toMatchObject({ x: 12, y: 44, width: 246, height: 32 });
    expect((await box(".row"))?.height).toBe(30);
    expect(await box(".tab-strip")).toMatchObject({ x: 270, y: 0, height: 36 });
    expect(await box(".top-bar")).toMatchObject({ x: 270, y: 36, height: 44 });
    const title = await box(".title");
    expect(title?.height).toBe(48);
    expect(title?.y).toBe(192);
  });

  test("a menu can be used with the keyboard as soon as it opens", async ({ page }) => {
    await openWith(page, [
      { type: "codeBlock", props: { language: "text" }, content: "x = 1" },
      { type: "paragraph" },
    ]);
    await page.locator("[data-content-type=codeBlock]").hover();
    await page.locator('[data-code="language"]').click();
    await page.keyboard.type("pyth");
    await page.keyboard.press("Enter");
    await expect.poll(async () => (await savedBlocks(page))[0]?.props.language).toBe("python");
  });
});

test("code is coloured by kind, and the language is found", async ({ page }) => {
  await openWith(page, [
    {
      type: "codeBlock",
      props: { language: "text" },
      content:
        '#include <iostream>\nint main() {\n  // hi\n  std::cout << "a" << 1;\n  return 0;\n}',
    },
    { type: "paragraph" },
  ]);
  const code = page.locator("[data-content-type=codeBlock] code");
  const colour = (text: string) =>
    code
      .locator(".token")
      .filter({ hasText: new RegExp(`^${text}$`) })
      .first()
      .evaluate((token) => getComputedStyle(token).color);
  await expect(code.locator(".token").first()).toBeVisible();
  const colours = await Promise.all(["int", "main", "// hi", '"a"', "1"].map(colour));
  expect(new Set(colours).size).toBe(5);
  const name = await page
    .locator('[data-code="language"]')
    .evaluate((button) => getComputedStyle(button, "::before").content);
  expect(name).toBe('"C++"');
});

test("an icon, a cover and a comment stay after a reload", async ({ page }) => {
  await openBlank(page);
  const head = shown(page).locator(".page-head");
  await head.hover();
  await head.getByRole("button", { name: "Add icon" }).click();
  await page.getByLabel("Filter emoji").fill("rocket");
  await page.locator(".emoji-grid button").first().click();
  await head.hover();
  await head.getByRole("button", { name: "Add cover" }).click();
  await head.hover();
  await head.getByRole("button", { name: "Add comment" }).click();
  await page.keyboard.type("Looks good");
  await page.locator(".page-comments").getByRole("button", { name: /send/i }).click();
  await page.waitForTimeout(400);
  await page.reload();
  await expect(shown(page).locator(".big-icon")).toContainText("🚀");
  await expect(shown(page).locator(".cover")).toBeVisible();
  await expect(shown(page).locator(".page-comments")).toContainText("Looks good");
});

test("a table view can be added, filled and opened as a page", async ({ page, isMobile }) => {
  await openBlank(page);
  await editorOf(page).click();
  await page.keyboard.type("/table view");
  await page.getByRole("option", { name: "Table view" }).click();
  const table = shown(page).locator(".database");
  await expect(table.locator(".table-row:not(.table-head)")).toHaveCount(3);
  await table.locator(".title-cell .value").first().click();
  if (!isMobile) {
    await page.keyboard.type("Read a book");
    await page.keyboard.press("Enter");
    await expect(table.locator(".title-cell").first()).toContainText("Read a book");
    await table.locator(".table-row").nth(1).hover();
    await table.locator(".open-row").first().click();
    await expect(shown(page).locator(".title")).toHaveValue("Read a book");
    await expect(shown(page).locator(".row-properties")).toContainText("Tags");
  } else {
    await expect(shown(page).locator(".row-properties")).toContainText("Tags");
  }
});

test("an image is kept exactly as it was, also after a reload", async ({ page }) => {
  const png = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
    "base64",
  );
  await openBlank(page);
  await editorOf(page).click();
  await page.keyboard.type("/image");
  const choosing = page.waitForEvent("filechooser");
  await page.getByRole("option", { name: "Image" }).click();
  await (await choosing).setFiles({ name: "dot.png", mimeType: "image/png", buffer: png });
  const image = editorOf(page).locator("img");
  await expect(image).toBeVisible();
  await page.waitForTimeout(500);
  await page.reload();
  await expect(image).toBeVisible();
  const bytes = await image.evaluate(async (img: HTMLImageElement) =>
    Array.from(new Uint8Array(await (await fetch(img.src)).arrayBuffer())),
  );
  expect(Buffer.from(bytes).equals(png)).toBe(true);
});

test("typing @ links to a page", async ({ page }) => {
  await openBlank(page);
  await editorOf(page).click();
  await page.keyboard.type("see @today");
  await page.getByRole("option", { name: /today/i }).first().click();
  await expect(editorOf(page).locator(".motion-mention-date")).toHaveText(/today/i);
});

test.describe("on a phone", () => {
  test.skip(({ isMobile }) => !isMobile);

  test("the menu slides in, and closes when a page is chosen", async ({ page }) => {
    await openBlank(page);
    await page.getByRole("button", { name: "Open menu" }).tap();
    await expect(sidebar(page)).toHaveAttribute("data-drawer", "true");
    await sidebar(page).getByRole("treeitem").first().getByRole("link").tap();
    await expect(sidebar(page)).not.toHaveAttribute("data-drawer", "true");
  });

  test("every button of the top bar and the menu can be hit easily", async ({ page }) => {
    await openBlank(page);
    await page.getByRole("button", { name: "Open menu" }).tap();
    const small = await page
      .locator(".top-bar button:visible, .sidebar button:visible, .sidebar .row a:visible")
      .evaluateAll((all) =>
        all
          .filter((button) => !button.classList.contains("row-toggle"))
          .map((button) => ({
            name: button.getAttribute("aria-label") ?? button.textContent,
            ...button.getBoundingClientRect().toJSON(),
          }))
          // A box that is still sliding in can be a hair off a whole pixel.
          .filter(({ width, height }) => Math.round(width) < 36 || Math.round(height) < 40)
          .map(({ name, width, height }) => `${name} ${width}×${height}`),
      );
    expect(small).toEqual([]);
  });
});
