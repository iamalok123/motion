import { useSyncExternalStore } from "react";
import { repo, workspace } from "../store/app";
import type { ChatMessage, ChatRecord, PageId } from "../store/types";
import { AiError } from "./client";
import { sourcesFor } from "./context";
import { chatPrompt } from "./prompts";
import { modelOf } from "./services";
import { ask, currentChoice, getAi, roomNow } from "./settings";

type Chats = {
  /** Newest first. */
  list: ChatRecord[];
  openId: string | null;
  /** The answers being written now, by chat. */
  answering: Record<string, string>;
};

let state: Chats = { list: [], openId: null, answering: {} };
const listeners = new Set<() => void>();
const stops = new Map<string, AbortController>();
/** A redraw for every few letters would only cost time. */
const REDRAW = 50;

function set(patch: Partial<Chats>) {
  state = { ...state, ...patch };
  for (const listener of listeners) listener();
}

export const getChats = () => state;
export const useChats = <T>(select: (chats: Chats) => T): T =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => select(state),
  );

export async function loadChats(): Promise<void> {
  const stored = await repo.allChats();
  // Chats that are being answered here are newer than their stored copy.
  const own = state.list.filter((chat) => chat.id in state.answering);
  const others = stored.filter((chat) => !own.some(({ id }) => id === chat.id));
  set({ list: [...own, ...others].sort((a, b) => b.updatedAt - a.updatedAt) });
}

export const openChat = (id: string | null) => set({ openId: id });

const find = (id: string) => state.list.find((chat) => chat.id === id);

async function put(chat: ChatRecord): Promise<void> {
  set({ list: [chat, ...state.list.filter(({ id }) => id !== chat.id)] });
  await repo.putChat(chat).catch((error: unknown) => {
    console.error("The chat was not stored", error);
  });
}

async function answer(id: string): Promise<void> {
  const chat = find(id);
  if (!chat || stops.has(id)) return;
  const stop = new AbortController();
  stops.set(id, stop);
  let text = "";
  let shownAt = 0;
  const show = () => set({ answering: { ...state.answering, [id]: text } });
  show();
  const reply: ChatMessage = { role: "assistant", text: "" };
  try {
    await put(chat);
    const choice = currentChoice();
    if (choice) reply.model = modelOf(choice).name;
    const question = chat.messages
      .filter(({ role }) => role === "user")
      .slice(-2)
      .map((message) => message.text)
      .join("\n");
    const look = chat.messages.at(-1)?.look ?? getAi().look;
    // Leaves room for what was said before and for the answer.
    const room = Math.floor(roomNow() * 0.7);
    const pages = choice
      ? sourcesFor(workspace, { question, pageId: chat.pageId, look, room })
      : [];
    if (pages.length > 0) reply.sources = pages.map(({ id, title }) => ({ id, title }));
    for await (const piece of ask(chatPrompt(chat.messages, pages, roomNow()), stop.signal)) {
      text += piece;
      if (Date.now() - shownAt < REDRAW) continue;
      shownAt = Date.now();
      show();
    }
  } catch (error) {
    if (!(error instanceof AiError)) console.error("The question was not answered", error);
    const isStopped = error instanceof AiError && error.kind === "stopped";
    if (!isStopped || !text) {
      reply.problem = error instanceof AiError ? error.message : "This did not work. Try again.";
    }
  }
  stops.delete(id);
  reply.text = text;
  const answering = Object.fromEntries(
    Object.entries(state.answering).filter(([chat]) => chat !== id),
  );
  state = { ...state, answering };
  const now = find(id);
  // It may have been deleted in the meantime.
  if (now) await put({ ...now, updatedAt: Date.now(), messages: [...now.messages, reply] });
  else set({});
}

/** Asks in a chat, or in a new one. */
export function send(
  text: string,
  { chatId, pageId, look }: { chatId?: string | null; pageId: PageId | null; look?: "all" },
): { id: string; done: Promise<void> } {
  const old = chatId ? find(chatId) : undefined;
  const chat: ChatRecord = {
    id: old?.id ?? crypto.randomUUID(),
    title: old?.title ?? text.slice(0, 80),
    updatedAt: Date.now(),
    pageId,
    messages: [...(old?.messages ?? []), { role: "user", text, ...(look && { look }) }],
  };
  set({ list: [chat, ...state.list.filter(({ id }) => id !== chat.id)] });
  return { id: chat.id, done: answer(chat.id) };
}

/** Answers the last question once more. */
export async function again(id: string): Promise<void> {
  const chat = find(id);
  if (!chat || stops.has(id)) return;
  const last = chat.messages.findLastIndex(({ role }) => role === "user");
  const messages = chat.messages.slice(0, last + 1);
  set({ list: state.list.map((each) => (each.id === id ? { ...chat, messages } : each)) });
  await answer(id);
}

export const stop = (id: string) => stops.get(id)?.abort();

export function deleteChat(id: string): void {
  stop(id);
  set({
    list: state.list.filter((chat) => chat.id !== id),
    openId: state.openId === id ? null : state.openId,
  });
  void repo.deleteChat(id);
}
