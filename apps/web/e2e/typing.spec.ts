import { expect, test } from "@playwright/test";
import { editorOf, openBlank } from "./phone";

test("?debug shows how quickly typing appears", async ({ page }) => {
  await openBlank(page);
  await page.goto("/?debug");
  await expect(page.getByText("Typing: waiting for keys")).toBeVisible();
  await editorOf(page).click();
  await page.keyboard.type("hello there", { delay: 30 });
  await expect(page.getByText(/^Typing: 95% within \d+ ms \(11 keys\)$/)).toBeVisible();
});

test("the figure is hidden without ?debug", async ({ page }) => {
  await openBlank(page);
  await editorOf(page).waitFor();
  await expect(page.getByText(/^Typing:/)).toHaveCount(0);
});
