import { afterEach, describe, expect, it, vi } from "vitest";
import { AiError, listModels, stream, type Message } from "./client";

const messages: Message[] = [{ role: "user", content: "Hello" }];
const signal = () => new AbortController().signal;

/** A reply that arrives in these pieces, wherever they are cut. */
function reply(pieces: string[], status = 200, headers: Record<string, string> = {}) {
  const encoder = new TextEncoder();
  const body = new ReadableStream({
    start(controller) {
      for (const piece of pieces) controller.enqueue(encoder.encode(piece));
      controller.close();
    },
  });
  return new Response(body, { status, headers });
}

const event = (content: string, finish: string | null = null) =>
  `data: ${JSON.stringify({ choices: [{ delta: { content }, finish_reason: finish }] })}\n\n`;

async function read(source: AsyncIterable<string>) {
  let text = "";
  for await (const piece of source) text += piece;
  return text;
}

const answer = (...replies: (Response | Error)[]) => {
  const fetch = vi.fn<typeof globalThis.fetch>();
  for (const each of replies) {
    if (each instanceof Error) fetch.mockRejectedValueOnce(each);
    else fetch.mockResolvedValueOnce(each);
  }
  vi.stubGlobal("fetch", fetch);
  return fetch;
};

const ask = (choice = "gemini/gemini-helium") =>
  stream({ choice, key: "k", messages, signal: signal() });

const problem = async (source: AsyncIterable<string>) => {
  try {
    await read(source);
  } catch (error) {
    if (error instanceof AiError) return error;
    throw error;
  }
  throw new Error("It worked, but should not have.");
};

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("asking a model", () => {
  it("joins an answer that is cut in the middle of an event", async () => {
    const whole = event("नमस्ते ") + event("world") + "data: [DONE]\n\n";
    const cut = Math.floor(whole.length / 2);
    answer(reply([whole.slice(0, 9), whole.slice(9, cut), whole.slice(cut)]));
    expect(await read(ask())).toBe("नमस्ते world");
  });

  it("accepts other line endings and a last event without an empty line", async () => {
    answer(reply([event("a").replaceAll("\n", "\r\n"), event("b").trimEnd()]));
    expect(await read(ask())).toBe("ab");
  });

  it("sends the key only in the header, to the chosen service", async () => {
    const fetch = answer(reply([event("x")]));
    await read(ask("groq/openai/gpt-oss-120b"));
    const [url, request] = fetch.mock.calls[0] ?? [];
    expect(String(url)).toBe("https://api.groq.com/openai/v1/chat/completions");
    expect(new Headers(request?.headers).get("authorization")).toBe("Bearer k");
    expect(String(request?.body)).toContain('"model":"openai/gpt-oss-120b"');
  });

  it("explains a refused key, whichever way the service says it", async () => {
    answer(
      reply(['{"error":{"message":"Please pass a valid API key"}}'], 400),
      reply(['{"error":{"code":"invalid_api_key"}}'], 401),
    );
    for (const choice of ["gemini/gemini-helium", "groq/openai/gpt-oss-20b"]) {
      expect((await problem(ask(choice))).kind).toBe("key");
    }
  });

  it("explains a reached limit and when to try again", async () => {
    answer(reply(["{}"], 429, { "retry-after": "42" }));
    const error = await problem(ask());
    expect(error.kind).toBe("limit");
    expect(error.message).toContain("42 seconds");
  });

  it("tries a busy service once more", async () => {
    vi.useFakeTimers();
    const fetch = answer(reply(["{}"], 503), reply([event("ok")]));
    const text = read(ask());
    await vi.runAllTimersAsync();
    expect(await text).toBe("ok");
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("explains being offline and too much text", async () => {
    answer(new TypeError("Failed to fetch"), reply(["{}"], 413));
    expect((await problem(ask())).kind).toBe("offline");
    expect((await problem(ask())).kind).toBe("tooLong");
  });

  it("does not take an empty or withheld answer for a good one", async () => {
    answer(reply(["data: [DONE]\n\n"]), reply([event("", "content_filter")]));
    expect((await problem(ask())).kind).toBe("empty");
    expect((await problem(ask())).kind).toBe("withheld");
  });

  it("reports an error that arrives after the answer began", async () => {
    answer(reply([event("a"), 'data: {"error":{"message":"overloaded","code":503}}\n\n']));
    expect((await problem(ask())).kind).toBe("busy");
  });

  it("stops when asked to", async () => {
    const stop = new AbortController();
    vi.stubGlobal(
      "fetch",
      (_: string, { signal }: RequestInit) =>
        new Promise((_resolve, reject) =>
          signal?.addEventListener("abort", () => reject(new DOMException("", "AbortError"))),
        ),
    );
    const text = problem(
      stream({ choice: "gemini/gemini-helium", key: "k", messages, signal: stop.signal }),
    );
    stop.abort();
    expect((await text).kind).toBe("stopped");
  });
});

describe("listing models", () => {
  const list = (...ids: string[]) => reply([JSON.stringify({ data: ids.map((id) => ({ id })) })]);

  it("keeps to the free ones for Gemini", async () => {
    answer(list("models/gemini-helium", "models/gemini-4-carbon", "models/gemini-3.5-flash-lite"));
    expect(await listModels("gemini", "k")).toEqual(["gemini-helium", "gemini-3.5-flash-lite"]);
  });

  it("leaves out what cannot write text", async () => {
    answer(list("whisper-large-v3", "openai/gpt-oss-20b"));
    expect(await listModels("groq", "k")).toEqual(["openai/gpt-oss-20b"]);
  });

  it("refuses a wrong key", async () => {
    answer(reply(['{"error":{"code":"invalid_api_key"}}'], 401));
    await expect(listModels("groq", "bad")).rejects.toMatchObject({ kind: "key" });
  });
});
