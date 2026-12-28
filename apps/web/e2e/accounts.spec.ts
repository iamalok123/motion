import { createHmac, randomUUID } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { editorOf } from "./phone";

/*
 * These use the real server of `apps/server` on this computer, with its emails in a file.
 * Each test has its own account, and each device its own storage.
 */

const OUTPUT = new URL("../../server/.wrangler/test/output.txt", import.meta.url);

/** The link in the newest email to this address. */
async function linkFor(email: string, subject: string): Promise<string> {
  let link: string | undefined;
  await expect
    .poll(() => {
      const mails = (existsSync(OUTPUT) ? readFileSync(OUTPUT, "utf8") : "").split("--- Email to ");
      const mail = mails.findLast((each) => each.startsWith(email) && each.includes(subject));
      link = mail?.match(/http\S+/)?.[0];
      return link;
    })
    .toBeTruthy();
  return link ?? "";
}

const isPhone = () => test.info().project.name === "phone";
const newPerson = () => ({ email: `${randomUUID()}@example.test`, password: randomUUID() });
type Person = ReturnType<typeof newPerson>;

async function device(browser: Browser): Promise<Page> {
  const context = await browser.newContext({ ...test.info().project.use });
  const page = await context.newPage();
  await page.goto("/");
  return page;
}

async function openMenu(page: Page) {
  if (isPhone()) await page.getByRole("button", { name: "Open menu" }).click();
  await page.locator(".workspace-button").click();
}

async function openAccount(page: Page) {
  await openMenu(page);
  await page.getByRole("menuitem", { name: /^(Sign in to sync|Account)$/ }).click();
  return page.locator("dialog.account");
}

async function newPage(page: Page, title: string, text: string) {
  await page.locator(".card-new").click();
  await page.locator(".page-title:visible, [aria-label='Page title']:visible").first().click();
  await page.keyboard.type(title);
  await page.keyboard.press("Enter");
  await page.keyboard.type(text);
}

async function signUp(page: Page, { email, password }: Person) {
  const dialog = await openAccount(page);
  await dialog.getByRole("button", { name: "Create an account" }).click();
  await dialog.getByLabel("Email").fill(email);
  await dialog.getByLabel("Password").fill(password);
  await dialog.getByRole("button", { name: "Create account" }).click();
  await expect(dialog).toContainText(email);
  await page.goto(await linkFor(email, "Confirm"));
  await expect(page.getByText("You are signed in")).toBeVisible();
  expect(new URL(page.url()).search).toBe("");
}

async function fillSignIn(page: Page, { email, password }: Person) {
  const dialog = await openAccount(page);
  await dialog.getByLabel("Email").fill(email);
  await dialog.getByLabel("Password").fill(password);
  await dialog.getByRole("button", { name: "Sign in", exact: true }).click();
  return dialog;
}

async function signIn(page: Page, person: Person) {
  await fillSignIn(page, person);
  await expect(page.getByText("You are signed in")).toBeVisible();
}

const card = (page: Page, title: string) => page.locator(".sidebar .row", { hasText: title });

async function openNote(page: Page, title: string) {
  if (isPhone()) await page.getByRole("button", { name: "Open menu" }).click();
  await card(page, title).first().click();
}

/** The code an authenticator app shows for this key. */
function codeFor(key: string): string {
  const letters = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  const bits = [...key].map((each) => letters.indexOf(each).toString(2).padStart(5, "0")).join("");
  const bytes = (bits.match(/.{8}/g) ?? []).map((byte) => parseInt(byte, 2));
  const time = Buffer.alloc(8);
  time.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30_000)));
  const hash = createHmac("sha1", Buffer.from(bytes)).update(time).digest();
  const at = (hash.at(-1) ?? 0) & 15;
  return String((hash.readUInt32BE(at) & 0x7fffffff) % 1_000_000).padStart(6, "0");
}

test("notes follow an account to another device, also after both were offline", async ({
  page: first,
  browser,
}) => {
  test.setTimeout(60_000);
  const person = newPerson();
  await first.goto("/");
  await newPage(first, "Trip to Goa", "Pack the bags");
  await expect(editorOf(first)).toContainText("Pack the bags");
  await signUp(first, person);

  const second = await device(browser);
  await signIn(second, person);
  await openNote(second, "Trip to Goa");
  await expect(editorOf(second)).toContainText("Pack the bags");
  await openNote(first, "Trip to Goa");

  // Live, in the same line, while the caret of the other stays where it is.
  await editorOf(first).locator(".bn-inline-content").first().click();
  // Just after a click, the editor takes a jump to the very start for a mistake of the browser.
  await first.waitForTimeout(300);
  await first.keyboard.press("Home");
  await first.keyboard.type("One ");
  await expect(editorOf(second)).toContainText("One Pack the bags");
  await first.keyboard.type("Now: ");
  await expect(editorOf(second)).toContainText("One Now: Pack the bags");

  for (const each of [first, second]) await each.context().setOffline(true);
  await first.keyboard.type("really ");
  await editorOf(second).locator(".bn-inline-content").first().click();
  await second.keyboard.press("End");
  await second.keyboard.type(" today");
  await second.waitForTimeout(600);
  for (const each of [first, second]) await each.context().setOffline(false);
  const both = "One Now: really Pack the bags today";
  await expect(editorOf(first)).toContainText(both, { timeout: 20_000 });
  await expect(editorOf(second)).toContainText(both, { timeout: 20_000 });
  // The caret is still next to the same letter.
  await first.keyboard.type("!");
  await expect(editorOf(second)).toContainText("really !Pack");

  const dialog = await openAccount(second);
  await expect(dialog).toContainText("Synced");
  await dialog.getByRole("button", { name: "Sign out", exact: true }).click();
  await dialog.getByRole("button", { name: /remove notes/ }).click();
  await expect(second.locator(".home")).toBeVisible();
  await expect(card(second, "Trip to Goa")).toHaveCount(0);
  await expect(card(first, "Trip to Goa").first()).toBeAttached();
});

test("two-step sign-in asks for a code, and a backup code works too", async ({ page, browser }) => {
  test.setTimeout(60_000);
  const person = newPerson();
  await page.goto("/");
  await signUp(page, person);
  const dialog = await openAccount(page);
  await dialog.getByRole("button", { name: "Turn on" }).click();
  await dialog.getByLabel("Your password").fill(person.password);
  await dialog.getByRole("button", { name: "Continue" }).click();
  const key = (await dialog.locator(".account-key").textContent()) ?? "";
  await dialog.getByLabel("Code from the app").fill(codeFor(key));
  await dialog.getByRole("button", { name: "Turn on" }).click();
  const backup = (await dialog.locator(".account-codes li").first().textContent()) ?? "";

  const second = await device(browser);
  const asked = await fillSignIn(second, person);
  await asked.getByLabel("Code", { exact: true }).fill("000000");
  await asked.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(asked.getByRole("alert")).toContainText("not right");
  await asked.getByRole("button", { name: "Use a backup code" }).click();
  await asked.getByLabel("Backup code").fill(backup);
  await asked.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(second.getByText("You are signed in")).toBeVisible();
});

test("a forgotten password can be changed, which signs out other devices", async ({
  page,
  browser,
}) => {
  test.setTimeout(60_000);
  const person = newPerson();
  await page.goto("/");
  await signUp(page, person);

  const second = await device(browser);
  const dialog = await openAccount(second);
  await dialog.getByRole("button", { name: "Forgot password" }).click();
  await dialog.getByLabel("Email").fill(person.email);
  await dialog.getByRole("button", { name: "Send the link" }).click();
  await second.goto(await linkFor(person.email, "new Motion password"));
  const changed = { ...person, password: randomUUID() };
  await second.getByRole("textbox", { name: "New password" }).fill(changed.password);
  await second.getByRole("button", { name: "Save password" }).click();
  await second.locator("dialog.account").getByLabel("Email").fill(person.email);
  await second.locator("dialog.account").getByLabel("Password").fill(person.password);
  await second.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(second.getByRole("alert")).toContainText("do not match");
  await second.locator("dialog.account").getByLabel("Password").fill(changed.password);
  await second.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(second.getByText("You are signed in")).toBeVisible();
  await expect(page.getByRole("button", { name: "Signed out." })).toBeVisible();
});

test("notes of two accounts never mix on one device", async ({ page, browser }) => {
  test.setTimeout(60_000);
  const [person, other] = [newPerson(), newPerson()];
  await page.goto("/");
  await signUp(page, person);
  await signUp(await device(browser), other);

  const dialog = await openAccount(page);
  await dialog.getByRole("button", { name: "Sign out", exact: true }).click();
  await dialog.getByRole("button", { name: /keep notes/ }).click();
  await expect(page.getByRole("button", { name: "Signed out." })).toBeVisible();
  const again = await fillSignIn(page, other);
  await expect(again.getByRole("alert")).toContainText(person.email);
  await expect(again.getByRole("button", { name: "Remove notes" })).toBeVisible();
});

test("a deleted account is gone, and the notes on this device stay", async ({ page }) => {
  test.setTimeout(60_000);
  const person = newPerson();
  await page.goto("/");
  await newPage(page, "Diary", "Dear diary");
  await signUp(page, person);
  let dialog = await openAccount(page);
  await dialog.getByRole("button", { name: "Delete", exact: true }).click();
  await dialog.getByLabel("Your password").fill(person.password);
  await dialog.getByRole("button", { name: "Delete my account" }).click();
  await expect(page.getByText("Your account is deleted")).toBeVisible();
  await page.reload();
  await expect(editorOf(page)).toContainText("Dear diary");
  dialog = await fillSignIn(page, person);
  await expect(dialog.getByRole("alert")).toContainText("do not match");
});

test("without the server, Motion says so and works on", async ({ page }) => {
  await page.route("**/api/**", (route) => route.abort());
  await page.goto("/");
  const dialog = await openAccount(page);
  await expect(dialog.getByRole("alert")).toContainText("cannot be reached");
  await dialog.getByRole("button", { name: "Close" }).click();
  await expect(page.locator(".home")).toBeVisible();
});
