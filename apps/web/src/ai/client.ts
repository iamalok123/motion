import { modelOf, SERVICES, splitChoice, type ServiceId } from "./services";

export type Part =
  { type: "text"; text: string } | { type: "image_url"; image_url: { url: string } };
export type Message = { role: "system" | "user" | "assistant"; content: string | Part[] };

export type Problem =
  | "noKey"
  | "key"
  | "limit"
  | "busy"
  | "offline"
  | "tooLong"
  | "withheld"
  | "empty"
  | "hidden"
  | "stopped"
  | "other";

/** A problem in words a person can act on. */
export class AiError extends Error {
  override name = "AiError";
  constructor(
    readonly kind: Problem,
    message: string,
  ) {
    super(message);
  }
  /** Whether opening the AI settings would help. */
  get needsSetUp() {
    return this.kind === "noKey" || this.kind === "key";
  }
}

/** Without a word for this long, the service is taken for lost. */
const PATIENCE = 60_000;
const RETRY_AFTER = 1200;

const waitText = (seconds: number) =>
  seconds < 90 ? `${Math.ceil(seconds)} seconds` : `${Math.ceil(seconds / 60)} minutes`;

function explain(service: ServiceId, status: number, body: string, retryAfter?: string | null) {
  const { name } = SERVICES[service];
  if (status === 401 || (status === 400 && /api[ _]key/i.test(body))) {
    return new AiError("key", `${name} did not accept the key. Check it in the AI settings.`);
  }
  if (status === 429) {
    const seconds = Number(retryAfter);
    const when = seconds > 0 ? `in ${waitText(seconds)}` : "in a minute, or tomorrow";
    return new AiError(
      "limit",
      `${name}’s limit is reached for now. Try again ${when}, or choose another model.`,
    );
  }
  if (status === 413 || /context.length|too (long|large)|token count/i.test(body)) {
    return new AiError("tooLong", "This is too much text for the model. Try a smaller part.");
  }
  if (status === 403) return new AiError("key", `This key may not use ${name}’s model.`);
  if (status === 404) {
    return new AiError("other", `${name} no longer offers this model. Choose another one.`);
  }
  if (status >= 500) return new AiError("busy", `${name} is busy. Try again in a moment.`);
  return new AiError("other", `${name} could not answer this. Try again, or choose another model.`);
}

const lost = (service: ServiceId) =>
  new AiError(
    "offline",
    `${SERVICES[service].name} could not be reached. AI needs the internet; everything else works without it.`,
  );

async function send(
  service: ServiceId,
  path: string,
  key: string,
  init: RequestInit,
): Promise<Response> {
  const headers = { authorization: `Bearer ${key}`, ...init.headers };
  const response = await fetch(SERVICES[service].url + path, { ...init, headers });
  if (response.ok) return response;
  const body = await response.text().catch(() => "");
  throw explain(service, response.status, body, response.headers.get("retry-after"));
}

type Chunk = {
  choices?: { delta?: { content?: string | null }; finish_reason?: string | null }[];
  error?: { message?: string; code?: unknown } | string;
};

/** The events of a stream, wherever the network cut it. */
async function* events(body: ReadableStream<Uint8Array>, onData: () => void) {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let rest = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      onData();
      rest += done ? `${decoder.decode()}\n` : decoder.decode(value, { stream: true });
      const lines = rest.split(/\r?\n/);
      rest = lines.pop() ?? "";
      for (const line of lines) if (line.startsWith("data:")) yield line.slice(5).trim();
      if (done) return;
    }
  } finally {
    void reader.cancel().catch(() => {});
  }
}

/** Asks a model, and gives its answer piece by piece. */
export async function* stream({
  choice,
  key,
  messages,
  signal,
  isQuick = false,
}: {
  choice: string;
  key: string;
  messages: Message[];
  signal: AbortSignal;
  /** For short writing tasks, where thinking first only costs time. */
  isQuick?: boolean;
}): AsyncGenerator<string> {
  const { service, model } = splitChoice(choice);
  const { effort } = modelOf(choice);
  const body = JSON.stringify({
    model,
    messages,
    stream: true,
    ...(effort && { reasoning_effort: isQuick ? effort : "low" }),
  });
  const stop = new AbortController();
  const onStop = () => stop.abort();
  if (signal.aborted) onStop();
  signal.addEventListener("abort", onStop);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const wait = () => {
    clearTimeout(timer);
    timer = setTimeout(onStop, PATIENCE);
  };
  const request = () =>
    send(service, "/chat/completions", key, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body,
      signal: stop.signal,
    });

  try {
    wait();
    const response = await request().catch(async (error: unknown) => {
      if (!(error instanceof AiError && error.kind === "busy")) throw error;
      await new Promise((resolve) => setTimeout(resolve, RETRY_AFTER));
      return request();
    });
    if (!response.body) throw lost(service);
    let hasText = false;
    for await (const data of events(response.body, wait)) {
      if (data === "[DONE]") break;
      let chunk: Chunk;
      try {
        chunk = JSON.parse(data) as Chunk;
      } catch {
        continue;
      }
      if (chunk.error) {
        const code = typeof chunk.error === "object" ? Number(chunk.error.code) : 0;
        throw explain(service, code || 500, JSON.stringify(chunk.error));
      }
      const [part] = chunk.choices ?? [];
      const text = part?.delta?.content;
      if (text) {
        hasText = true;
        yield text;
      }
      if (part?.finish_reason === "content_filter") {
        throw new AiError("withheld", `${SERVICES[service].name} chose not to answer this.`);
      }
    }
    if (!hasText) throw new AiError("empty", "The model gave no answer. Try again.");
  } catch (error) {
    if (signal.aborted) throw new AiError("stopped", "Stopped.");
    if (error instanceof AiError) throw error;
    throw lost(service);
  } finally {
    clearTimeout(timer);
    signal.removeEventListener("abort", onStop);
    stop.abort();
  }
}

const NOT_FOR_TEXT = /image|imagine|video|voice|audio|whisper|tts|speech|embed|guard|orpheus/i;

/** Checks a key, and gives the models it can use, best known first. */
export async function listModels(service: ServiceId, key: string): Promise<string[]> {
  let found: string[];
  try {
    const response = await send(service, "/models", key, { signal: AbortSignal.timeout(20_000) });
    const { data } = (await response.json()) as { data?: { id: string }[] };
    found = (data ?? []).map(({ id }) => id.replace(/^models\//, ""));
  } catch (error) {
    throw error instanceof AiError ? error : lost(service);
  }
  const { models, isOpen } = SERVICES[service];
  const known = models.map(({ id }) => id).filter((id) => found.includes(id));
  const others = found.filter((id) => !known.includes(id) && !NOT_FOR_TEXT.test(id));
  return isOpen ? [...known, ...others] : known;
}
