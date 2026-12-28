import type { AiRequest } from "@motion/editor";
import { addRow, newView } from "../database/change";
import { titleOf, repo, workspace } from "../store/app";
import type { PageId } from "../store/types";
import { AiError, type Message } from "./client";
import { isHidden } from "./context";
import { databasePrompt, writingPrompt } from "./prompts";
import { ask, askAll, roomNow } from "./settings";
import { FILLABLE, readPlan } from "./tables";

/** Larger pictures cost more time and read no better. */
const LONGEST_SIDE = 1600;

async function pictureOf(link: string): Promise<string> {
  const blob = link.startsWith("file:")
    ? (await repo.getFile(link.slice(5)))?.blob
    : await fetch(link).then(
        (response) => (response.ok ? response.blob() : undefined),
        () => undefined,
      );
  const image = blob && (await createImageBitmap(blob).catch(() => null));
  if (!image) throw new AiError("other", "This image could not be read.");
  const scale = Math.min(1, LONGEST_SIDE / Math.max(image.width, image.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(image.width * scale);
  canvas.height = Math.round(image.height * scale);
  const pen = canvas.getContext("2d");
  if (!pen) throw new AiError("other", "This image could not be read.");
  // A see-through image would turn black.
  pen.fillStyle = "#ffffff";
  pen.fillRect(0, 0, canvas.width, canvas.height);
  pen.drawImage(image, 0, 0, canvas.width, canvas.height);
  image.close();
  return canvas.toDataURL("image/jpeg", 0.85);
}

export function mustBeVisible(id: PageId): void {
  if (isHidden(workspace, id)) {
    throw new AiError(
      "hidden",
      "This page is hidden from AI. You can change that in its ••• menu.",
    );
  }
}

export async function* write(id: PageId, request: AiRequest, signal: AbortSignal) {
  mustBeVisible(id);
  const messages = writingPrompt(request, titleOf(workspace.get(id)?.title), roomNow());
  const last = messages.at(-1);
  if (request.image && last && typeof last.content === "string") {
    const url = await pictureOf(request.image);
    const content: Message["content"] = [
      { type: "text", text: last.content },
      { type: "image_url", image_url: { url } },
    ];
    messages[messages.length - 1] = { ...last, content };
  }
  yield* ask(messages, signal, { isQuick: true });
}

/** Makes a database inside a page from a description. */
export async function createDatabase(
  parentId: PageId,
  description: string,
  signal: AbortSignal,
): Promise<PageId> {
  mustBeVisible(parentId);
  const plan = readPlan(await askAll(databasePrompt(description, FILLABLE), signal));
  if (!plan) throw new AiError("other", "The answer could not be used as a database. Try again.");
  const { title, icon, properties, rows } = plan;
  const database = { properties, views: [] };
  const views = [newView("table", database)];
  if (properties.some(({ type }) => type === "status" || type === "select")) {
    views.push(newView("board", database));
  }
  const id = workspace.create({ parentId, title, icon, database: { properties, views } });
  for (const row of rows) addRow(id, row);
  return id;
}
