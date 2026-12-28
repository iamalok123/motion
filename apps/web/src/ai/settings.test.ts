import { afterEach, describe, expect, it, vi } from "vitest";

const KEY = "motion.ai.v1";
const load = () => import("./settings");

afterEach(() => {
  localStorage.clear();
  vi.resetModules();
});

describe("saved keys", () => {
  it("forgets the key of a service Motion no longer has", async () => {
    localStorage.setItem(
      KEY,
      JSON.stringify({
        keys: { xai: "secret-paid-key", gemini: "g" },
        models: { xai: ["grok-4.3"], gemini: ["gemini-helium"] },
        choice: "xai/grok-4.3",
      }),
    );
    const { allChoices, currentChoice } = await load();
    expect(currentChoice()).toBe("gemini/gemini-helium");
    expect(allChoices().map(({ service }) => service)).toEqual(["gemini"]);
    expect(localStorage.getItem(KEY)).not.toMatch(/xai|grok|secret-paid-key/);
  });
});
