import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createSaver, judgeJournal, readJournal } from "./saver";

const blocks = [{ type: "paragraph", content: "Hello" }];

beforeEach(() => {
  localStorage.clear();
  vi.useFakeTimers();
});
afterEach(() => vi.useRealTimers());

function setUp(save = vi.fn(async () => {})) {
  const onStatus = vi.fn();
  const saver = createSaver({
    id: "p",
    save,
    unsaved: () => "typed",
    onStatus,
    storage: localStorage,
  });
  return { saver, save, onStatus };
}

describe("saving a page's text", () => {
  it("saves during typing that never stops", async () => {
    const { saver, save } = setUp();
    for (let i = 0; i < 10; i++) {
      saver.schedule();
      await vi.advanceTimersByTimeAsync(100);
    }
    expect(save.mock.calls.length).toBeGreaterThanOrEqual(2);
  });

  it("saves again when something changed during a save", async () => {
    let finish = () => {};
    const save = vi.fn(() => new Promise<void>((resolve) => (finish = resolve)));
    const { saver } = setUp(save);
    saver.schedule();
    await vi.advanceTimersByTimeAsync(300);
    saver.schedule();
    finish();
    await vi.advanceTimersByTimeAsync(300);
    expect(save).toHaveBeenCalledTimes(2);
  });

  it("keeps an emergency copy at once, and removes it after saving", async () => {
    const { saver } = setUp();
    saver.schedule();
    saver.leave();
    expect(readJournal(localStorage, "p")).toEqual({ text: "typed" });
    await vi.advanceTimersByTimeAsync(0);
    expect(readJournal(localStorage, "p")).toBe(null);
  });

  it("tries again after a failure", async () => {
    const save = vi.fn().mockRejectedValueOnce(new Error("full")).mockResolvedValue(undefined);
    const { saver, onStatus } = setUp(save);
    saver.schedule();
    await vi.advanceTimersByTimeAsync(300);
    expect(onStatus).toHaveBeenLastCalledWith("failed");
    await vi.advanceTimersByTimeAsync(3000);
    expect(onStatus).toHaveBeenLastCalledWith("saved");
  });
});

describe("the emergency copy of an older Motion", () => {
  const copy = { version: 3, blocks, by: "me" };
  const stored = (version: number, by: string, text = "Hel") => ({
    version,
    by,
    blocks: [{ type: "paragraph", content: text }],
  });
  it("is used when it is newer than what was stored", () => {
    expect(judgeJournal(copy, stored(3, "you"))).toBe("newer");
    expect(judgeJournal(copy, stored(4, "me"))).toBe("newer");
    expect(judgeJournal({ version: 0, blocks }, undefined)).toBe("newer");
  });
  it("is dropped when the same tab saved more after it", () => {
    expect(judgeJournal(copy, stored(5, "me"))).toBe("old");
  });
  it("is kept beside the page when another tab saved in between", () => {
    expect(judgeJournal(copy, stored(4, "you"))).toBe("other");
    expect(judgeJournal(copy, stored(4, "you", "Hello"))).toBe("old");
  });
});
