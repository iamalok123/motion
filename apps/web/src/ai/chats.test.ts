import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { startApp, repo, workspace } from "../store/app";
import { again, deleteChat, getChats, loadChats, send, stop } from "./chats";
import { removeKey, saveKey, setLook } from "./settings";

const sse = (text: string) =>
  new Response(`data: ${JSON.stringify({ choices: [{ delta: { content: text } }] })}\n\n`);

beforeEach(async () => {
  await startApp();
  await loadChats();
  setLook("all");
  saveKey("gemini", "k", ["gemini-helium"]);
});
afterEach(() => vi.unstubAllGlobals());

const chatOf = (id: string) => getChats().list.find((chat) => chat.id === id);

describe("a conversation", () => {
  it("stores the question before it is answered, then the answer with its pages", async () => {
    const page = workspace.create({ title: "Garden", text: "Tomatoes need water" });
    let stored: unknown;
    vi.stubGlobal("fetch", async () => {
      stored = (await repo.allChats()).at(-1)?.messages.map(({ text }) => text);
      return sse("On Monday [1].");
    });
    const { id, done } = send("When do tomatoes get water?", { pageId: null });
    await done;
    expect(stored).toEqual(["When do tomatoes get water?"]);
    expect(chatOf(id)?.messages[1]).toMatchObject({
      text: "On Monday [1].",
      sources: [{ id: page, title: "Garden" }],
    });
    expect((await repo.allChats()).find((chat) => chat.id === id)?.messages).toHaveLength(2);
  });

  it("explains a problem and answers when tried again", async () => {
    vi.stubGlobal("fetch", async () => new Response("{}", { status: 429 }));
    const { id, done } = send("Hello there", { pageId: null });
    await done;
    expect(chatOf(id)?.messages[1]?.problem).toContain("limit");
    vi.stubGlobal("fetch", async () => sse("Hi"));
    await again(id);
    expect(chatOf(id)?.messages.map(({ text }) => text)).toEqual(["Hello there", "Hi"]);
    expect(chatOf(id)?.messages[1]?.problem).toBeUndefined();
  });

  it("keeps the part that arrived before it was stopped", async () => {
    vi.stubGlobal("fetch", async (_: string, { signal }: RequestInit) => {
      const body = new ReadableStream({
        start(controller) {
          const text = JSON.stringify({ choices: [{ delta: { content: "Half" } }] });
          controller.enqueue(new TextEncoder().encode(`data: ${text}\n\n`));
          signal?.addEventListener("abort", () =>
            controller.error(new DOMException("", "AbortError")),
          );
        },
      });
      return new Response(body);
    });
    const { id, done } = send("Tell me", { pageId: null });
    await vi.waitFor(() => expect(getChats().answering[id]).toBe("Half"));
    stop(id);
    await done;
    expect(chatOf(id)?.messages[1]?.text).toBe("Half");
    expect(getChats().answering[id]).toBeUndefined();
  });

  it("says what is missing without a key, and forgets a deleted chat", async () => {
    removeKey("gemini");
    const { id, done } = send("Hello", { pageId: null });
    await done;
    expect(chatOf(id)?.messages[1]?.problem).toContain("key");
    deleteChat(id);
    expect(chatOf(id)).toBeUndefined();
    await vi.waitFor(async () =>
      expect((await repo.allChats()).some((chat) => chat.id === id)).toBe(false),
    );
  });
});
