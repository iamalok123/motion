import { useSyncExternalStore } from "react";
import { AiError, stream, type Message } from "./client";
import type { Look } from "./context";
import {
  DEFAULT_CHOICE,
  modelOf,
  SERVICE_IDS,
  SERVICES,
  splitChoice,
  type Model,
  type ServiceId,
} from "./services";

/** Kept only in this browser. It holds keys, so it is never exported, synced or logged. */
const KEY = "motion.ai.v1";

type Settings = {
  keys: Partial<Record<ServiceId, string>>;
  /** What each key may use, as its service said when the key was added. */
  models: Partial<Record<ServiceId, string[]>>;
  choice: string;
  look: Look;
};

const DEFAULTS: Settings = { keys: {}, models: {}, choice: DEFAULT_CHOICE, look: "all" };

/** Leaves out what was saved for a service Motion no longer has. */
const known = <T extends object>(record: T | undefined) =>
  Object.fromEntries(Object.entries(record ?? {}).filter(([id]) => id in SERVICES)) as T;

function read(): Settings {
  try {
    const stored = JSON.parse(localStorage.getItem(KEY) ?? "{}") as Partial<Settings>;
    const [service = ""] = (stored.choice ?? DEFAULT_CHOICE).split("/");
    return {
      ...DEFAULTS,
      ...stored,
      keys: known(stored.keys),
      models: known(stored.models),
      choice: service in SERVICES ? (stored.choice ?? DEFAULT_CHOICE) : DEFAULT_CHOICE,
    };
  } catch {
    return DEFAULTS;
  }
}

let settings = read();
// So that a key which is no longer used does not stay in the browser.
if (localStorage.getItem(KEY)) localStorage.setItem(KEY, JSON.stringify(settings));
const listeners = new Set<() => void>();

export const getAi = () => settings;

function set(patch: Partial<Settings>): void {
  settings = { ...settings, ...patch };
  localStorage.setItem(KEY, JSON.stringify(settings));
  for (const listener of listeners) listener();
}

// A key added in another tab works here at once.
window.addEventListener("storage", (event) => {
  if (event.key !== KEY) return;
  settings = read();
  for (const listener of listeners) listener();
});

export const useAi = <T>(select: (settings: Settings) => T): T =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => select(settings),
  );

export const setLook = (look: Look) => set({ look });
export const choose = (choice: string) => set({ choice });

const choicesOf = (service: ServiceId) =>
  (settings.models[service] ?? []).map((model) => `${service}/${model}`);

export function saveKey(service: ServiceId, key: string, models: string[]): void {
  const hadNone = !currentChoice();
  set({
    keys: { ...settings.keys, [service]: key },
    models: { ...settings.models, [service]: models },
  });
  if (hadNone && models[0]) choose(`${service}/${models[0]}`);
}

export function removeKey(service: ServiceId): void {
  const others = <T extends object>(record: T) =>
    Object.fromEntries(Object.entries(record).filter(([id]) => id !== service)) as T;
  set({ keys: others(settings.keys), models: others(settings.models) });
}

export type Choice = Model & { choice: string; service: ServiceId };

/** Every model the person can use now. */
export const allChoices = (): Choice[] =>
  SERVICE_IDS.filter((service) => settings.keys[service]).flatMap((service) =>
    choicesOf(service).map((choice) => ({ ...modelOf(choice), choice, service })),
  );

/** The chosen model. Another one stands in when its key is gone. Null without any key. */
export function currentChoice(): string | null {
  const all = SERVICE_IDS.filter((service) => settings.keys[service]).flatMap(choicesOf);
  return all.includes(settings.choice) ? settings.choice : (all[0] ?? null);
}

export const useChoice = () => useAi(() => currentChoice());
export const isReady = () => currentChoice() !== null;

/** How many characters of notes fit in one question to the chosen model. */
export const roomNow = () => SERVICES[splitChoice(currentChoice() ?? "").service].room;

/** Asks the chosen model. */
export function ask(
  messages: Message[],
  signal: AbortSignal,
  options: { isQuick?: boolean } = {},
): AsyncGenerator<string> {
  const choice = currentChoice();
  if (!choice) throw new AiError("noKey", "Add a free key to use AI.");
  const { service } = splitChoice(choice);
  const hasImage = messages.some(({ content }) => typeof content !== "string");
  if (hasImage && !SERVICES[service].canSee) {
    throw new AiError("other", "Only Gemini can read images here. Choose a Gemini model.");
  }
  return stream({ choice, key: settings.keys[service] ?? "", messages, signal, ...options });
}

/** The whole answer at once. */
export async function askAll(messages: Message[], signal: AbortSignal): Promise<string> {
  let text = "";
  for await (const piece of ask(messages, signal, { isQuick: true })) text += piece;
  return text;
}
