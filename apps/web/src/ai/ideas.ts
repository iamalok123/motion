import { workspace } from "../store/app";
import type { PageId } from "../store/types";
import { AiError } from "./client";
import { contentOf } from "./context";
import { mustBeVisible } from "./editorAi";
import { ideasPrompt } from "./prompts";
import { askAll, roomNow } from "./settings";
import { readIcon, readJson } from "./tables";

/** Names a page by what it says. Returns the way back. */
export async function suggestTitle(id: PageId, signal: AbortSignal): Promise<() => void> {
  mustBeVisible(id);
  const text = contentOf(workspace, id);
  if (!text.trim()) throw new AiError("other", "Write something first, so that AI can name it.");
  const answer = readJson(await askAll(ideasPrompt(text, Math.min(roomNow(), 8000)), signal)) as {
    title?: unknown;
    icon?: unknown;
  } | null;
  const title = typeof answer?.title === "string" ? answer.title.trim().slice(0, 120) : "";
  const page = workspace.get(id);
  if (!title || !page) throw new AiError("other", "No title came back. Try again.");
  const { title: before, icon } = page;
  workspace.update(id, { title, icon: readIcon(answer?.icon) ?? icon });
  return () => workspace.update(id, { title: before, icon });
}
