import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { blockOf, button, editorOf, openKeyboard, openWith, savedBlocks } from "./phone";

type Asked = { model: string; messages: { content: unknown }[] };

/** Stands in for the AI services. Returns every question that was asked. */
async function pretend(page: Page, answer: (asked: string) => string | number): Promise<Asked[]> {
  const asked: Asked[] = [];
  const headers = {
    "access-control-allow-origin": "*",
    "access-control-allow-headers": "*",
  };
  await page.route(/googleapis\.com|api\.groq\.com|api\.x\.ai/, async (route) => {
    const request = route.request();
    if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers });
    if (request.url().endsWith("/models")) {
      const isRight = request.headers().authorization === "Bearer right";
      const ids = request.url().includes("google")
        ? ["models/gemini-helium", "models/gemini-3.8-flash"]
        : ["openai/gpt-oss-20b"];
      return isRight
        ? route.fulfill({ headers, json: { data: ids.map((id) => ({ id })) } })
        : route.fulfill({
            status: 400,
            headers,
            json: { error: { message: "Please pass a valid API key" } },
          });
    }
    const body = request.postDataJSON() as Asked;
    asked.push(body);
    const text = answer(JSON.stringify(body.messages));
    if (typeof text === "number") return route.fulfill({ status: text, headers, body: "{}" });
    const pieces = text.match(/[\s\S]{1,7}/g) ?? [];
    return route.fulfill({
      headers: { ...headers, "content-type": "text/event-stream" },
      body: pieces
        .map((content) => `data: ${JSON.stringify({ choices: [{ delta: { content } }] })}\n\n`)
        .join(""),
    });
  });
  return asked;
}

const withKey = (page: Page) =>
  page.addInitScript(() => {
    const models = { gemini: ["gemini-helium", "gemini-3.8-flash"] };
    if (!localStorage.getItem("motion.ai.v1"))
      localStorage.setItem("motion.ai.v1", JSON.stringify({ keys: { gemini: "right" }, models }));
  });

const isPhone = (page: Page) => (page.viewportSize()?.width ?? 0) < 768;
const showSidebar = async (page: Page) => {
  if (isPhone(page)) await page.getByRole("button", { name: "Open menu" }).click();
};
const openChat = async (page: Page) => {
  await showSidebar(page);
  await page.getByRole("button", { name: "AI chat" }).click();
};
const askAi = (page: Page) => page.getByRole("dialog", { name: "Ask AI" });

const NOTES = [
  { type: "paragraph", content: "The gate code is on the door" },
  { type: "paragraph", content: "second line" },
  { type: "paragraph" },
];

/** Opens Ask AI for a block, the way each device does it. */
async function askAbout(page: Page, id: string) {
  const text = blockOf(page, id).locator(".bn-inline-content").first();
  if (isPhone(page)) {
    await openKeyboard(page, text);
    await button(page, "More").tap();
    await page.getByRole("dialog").getByRole("button", { name: "Ask AI" }).tap();
  } else {
    await text.click({ clickCount: 3 });
    await page.keyboard.press("Control+j");
  }
  await askAi(page).waitFor();
}

test("a key is checked, stays in one place, and can be removed", async ({ page }) => {
  await pretend(page, () => "Hello");
  await openWith(page, NOTES);
  await openChat(page);
  await page.getByRole("button", { name: "Set up AI" }).click();
  const service = page.getByRole("region", { name: "Gemini" });
  await service.getByLabel("Gemini key").fill("wrong");
  await service.getByRole("button", { name: "Add" }).click();
  await expect(service.getByRole("alert")).toContainText("did not accept the key");
  await service.getByLabel("Gemini key").fill("right");
  await service.getByRole("button", { name: "Add" }).click();
  await expect(service).toContainText("Ready · 2 models");
  const kept = await page.evaluate(() =>
    Object.keys(localStorage).filter((key) => localStorage.getItem(key)?.includes("right")),
  );
  expect(kept).toEqual(["motion.ai.v1"]);
  await service.getByRole("button", { name: "Remove key" }).click();
  await expect(service.getByLabel("Gemini key")).toBeVisible();
});

test("improves text only after it is accepted, and undoes it", async ({ page }) => {
  await withKey(page);
  const asked = await pretend(page, () => "The **gate code** is on the front door.");
  await openWith(page, NOTES);
  await askAbout(page, "b0");
  await askAi(page).getByRole("menuitem", { name: "Improve writing" }).click();
  await askAi(page).getByRole("menuitem", { name: "Replace" }).waitFor();
  await expect(blockOf(page, "b0")).toContainText("The gate code is on the door");
  expect(JSON.stringify(asked[0])).not.toContain("second line");
  await askAi(page).getByRole("menuitem", { name: "Replace" }).click();
  await expect(editorOf(page)).toContainText("on the front door");
  await expect(editorOf(page).locator("strong")).toHaveText("gate code");
  expect((await savedBlocks(page)).length).toBeGreaterThanOrEqual(3);
  await editorOf(page).press("Control+z");
  await expect(editorOf(page)).not.toContainText("front door");
});

test("a reached limit is explained and nothing changes", async ({ page }) => {
  await withKey(page);
  await pretend(page, () => 429);
  await openWith(page, NOTES);
  await askAbout(page, "b0");
  await askAi(page).getByRole("menuitem", { name: "Make shorter" }).click();
  await expect(askAi(page).getByRole("alert")).toContainText("limit is reached");
  await expect(blockOf(page, "b0")).toContainText("The gate code is on the door");
});

test("images in an answer are never loaded", async ({ page }) => {
  await withKey(page);
  let isLoaded = false;
  await page.route(/evil\.example/, (route) => {
    isLoaded = true;
    return route.abort();
  });
  await pretend(
    page,
    () => "Look ![x](https://evil.example/a.png) <img src='https://evil.example/b'>",
  );
  await openWith(page, NOTES);
  await askAbout(page, "b0");
  await askAi(page).getByRole("menuitem", { name: "Explain this" }).click();
  await askAi(page).getByRole("menuitem", { name: "Insert below" }).click();
  await expect(editorOf(page)).toContainText("Look");
  await page.waitForTimeout(300);
  expect(isLoaded).toBe(false);
});

test("the chat answers from pages, shows them, and is there after a reload", async ({ page }) => {
  await withKey(page);
  const asked = await pretend(page, () => "It is on the door [1].");
  await openWith(page, NOTES);
  await openChat(page);
  const field = page.getByRole("textbox", { name: "Ask AI" });
  await field.fill("Where is the gate code?");
  await page.getByRole("button", { name: "Send" }).click();
  await expect(page.locator(".chat-answer")).toContainText("It is on the door");
  await expect(page.getByRole("button", { name: /^Source 1/ })).toBeVisible();
  expect(JSON.stringify(asked[0])).toContain("The gate code is on the door");
  await page.getByRole("button", { name: "Add to this page" }).click();
  await expect(editorOf(page)).toContainText("It is on the door.");
  await expect(editorOf(page)).not.toContainText("[1]");
  await savedBlocks(page);
  await page.reload();
  await editorOf(page).waitFor();
  await openChat(page);
  await page.getByRole("button", { name: "Past chats" }).click();
  await page
    .getByRole("button", { name: /Where is the gate code\?.*(now|ago|m)/i })
    .first()
    .click();
  await expect(page.locator(".chat-answer")).toContainText("It is on the door");
});

test("a page hidden from AI is not sent", async ({ page }) => {
  await withKey(page);
  const asked = await pretend(page, () => "I do not know.");
  await openWith(page, NOTES);
  await page.getByRole("button", { name: "Actions", exact: true }).click();
  await page.getByRole("menuitemcheckbox", { name: "Hide from AI" }).click();
  await page.keyboard.press("Escape");
  await openChat(page);
  await page.getByRole("textbox", { name: "Ask AI" }).fill("Where is the gate code?");
  await page.getByRole("button", { name: "Send" }).click();
  await expect(page.locator(".chat-answer")).toContainText("I do not know");
  expect(JSON.stringify(asked)).not.toContain("on the door");
});

test("search asks the chosen model", async ({ page }) => {
  await withKey(page);
  const asked = await pretend(page, () => "On the door [1].");
  await openWith(page, NOTES);
  await showSidebar(page);
  await page.locator(".search-box").click();
  await page.getByRole("combobox").fill("gate code");
  await page.getByRole("button", { name: /^Ask AI/ }).click();
  await expect(page.locator(".search-answer")).toContainText("On the door");
  await page.getByRole("button", { name: /^Model/ }).click();
  await page.getByRole("menuitemcheckbox", { name: /3\.8 Flash/ }).click();
  await expect
    .poll(() => asked.map(({ model }) => model))
    .toEqual(["gemini-helium", "gemini-3.8-flash"]);
  await page.getByRole("button", { name: "Continue in chat" }).click();
  await expect(page.locator(".chat-question")).toHaveText("gate code");
});

test("builds a database and fills a column", async ({ page }) => {
  await withKey(page);
  await pretend(page, (asked) =>
    asked.includes("<rows>")
      ? '{"values":[{"row":0,"value":"About focus"}]}'
      : '```json\n{"title":"Books","properties":[{"name":"Topic","type":"text"}],"rows":[{"Name":"Deep Work"}]}\n```',
  );
  await openWith(page, NOTES);
  const line = blockOf(page, "b2").locator(".bn-inline-content");
  if (isPhone(page)) await openKeyboard(page, line);
  else await line.click();
  await page.keyboard.type("/build");
  await page.getByRole("option", { name: /Build a database/ }).click();
  await askAi(page).getByRole("textbox").fill("books");
  await askAi(page).getByRole("button", { name: "Send" }).click();
  await expect(page.getByText("Deep Work")).toBeVisible();
  await page.getByRole("columnheader").getByRole("button", { name: "Topic" }).click();
  await page.getByRole("menuitem", { name: "Fill with AI" }).click();
  await page.getByLabel(/What should/).fill("The subject");
  await page.getByRole("button", { name: "Fill 1 cell" }).click();
  await expect(page.getByText("About focus")).toBeVisible();
  await page.getByRole("button", { name: "Undo", exact: true }).last().click();
  await expect(page.getByText("About focus")).toBeHidden();
});

test("Space on an empty line asks AI, but only when AI is set up", async ({ page }) => {
  test.skip(isPhone(page), "Phone keyboards do not report which key was pressed.");
  await pretend(page, () => "Done");
  await openWith(page, NOTES);
  const line = blockOf(page, "b2").locator(".bn-inline-content");
  await line.click();
  await page.keyboard.press("Space");
  await expect(askAi(page)).toBeHidden();
  await page.keyboard.press("Backspace");
  await page.evaluate(() =>
    localStorage.setItem(
      "motion.ai.v1",
      JSON.stringify({ keys: { gemini: "right" }, models: { gemini: ["gemini-helium"] } }),
    ),
  );
  await savedBlocks(page);
  await page.reload();
  await line.click();
  await page.keyboard.press("Space");
  await askAi(page).getByRole("textbox").fill("write something");
  await page.keyboard.press("Enter");
  await askAi(page).getByRole("menuitem", { name: "Insert" }).waitFor();
  // Leaving with an answer asks first.
  await page.keyboard.press("Escape");
  await expect(askAi(page)).toContainText("Discard the answer?");
  await askAi(page).getByRole("button", { name: "Keep" }).click();
  await page.keyboard.press("Enter");
  await expect(editorOf(page)).toContainText("Done");
});

test("an export holds the notes but not the key", async ({ page }) => {
  await page.addInitScript(() =>
    localStorage.setItem("motion.ai.v1", JSON.stringify({ keys: { gemini: "never-export-me" } })),
  );
  await openWith(page, NOTES);
  await savedBlocks(page);
  await showSidebar(page);
  await page.getByRole("button", { name: /My Motion/ }).click();
  const download = page.waitForEvent("download");
  await page.getByRole("menuitem", { name: "Export everything" }).click();
  const text = await readFile(await (await download).path(), "utf8");
  expect(text).toContain("The gate code is on the door");
  expect(text).not.toContain("never-export-me");
});
