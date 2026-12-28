import { expect, test } from "@playwright/test";
import { editorOf, openBlank } from "./phone";

test("typing appears in the page", async ({ page }) => {
  await openBlank(page);
  await editorOf(page).click({ timeout: 5000 });
  await page.keyboard.type("Hello Motion");
  await expect(editorOf(page)).toContainText("Hello Motion");
});

test("the page never scrolls sideways", async ({ page }) => {
  await openBlank(page);
  await expect(editorOf(page)).toBeVisible();
  const extra = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(extra).toBe(0);
});
