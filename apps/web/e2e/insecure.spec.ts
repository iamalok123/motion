import { expect, test } from "@playwright/test";
import { editorOf, savedBlocks } from "./phone";

test("Motion works on an address without https, as on a phone in the same Wi-Fi", async ({
  page,
}) => {
  // What such an address leaves out. localhost itself counts as safe.
  await page.addInitScript(() => {
    delete (Crypto.prototype as { randomUUID?: unknown }).randomUUID;
    Object.defineProperty(navigator, "locks", { value: undefined, configurable: true });
    Object.defineProperty(navigator, "clipboard", { value: undefined, configurable: true });
    Object.defineProperty(navigator, "storage", { value: undefined, configurable: true });
  });
  await page.goto("/");
  await page.locator(".card-new").click();
  await editorOf(page).click();
  await page.keyboard.type("a new page");
  expect(JSON.stringify(await savedBlocks(page))).toContain("a new page");
  await page.reload();
  await expect(editorOf(page)).toContainText("a new page");
});
