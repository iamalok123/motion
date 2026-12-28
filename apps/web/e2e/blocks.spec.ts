import { expect, test } from "@playwright/test";
import { editorOf, openBlank } from "./phone";

test("a callout can be added from the / menu", async ({ page }) => {
  await openBlank(page);
  await editorOf(page).click();
  await page.keyboard.type("/callout");
  await page.getByRole("option", { name: "Callout" }).click();
  await page.keyboard.type("Remember this");
  await expect(page.locator(".motion-callout")).toContainText("Remember this");
});
