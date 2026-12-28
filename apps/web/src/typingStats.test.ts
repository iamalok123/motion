import { expect, test } from "vitest";
import { typingP95 } from "./typingStats";

test("no typing yet", () => expect(typingP95(0, [])).toBeNull());

test("faster than the browser reports", () => expect(typingP95(100, [])).toBe(16));

test("fewer than 5% slow", () => expect(typingP95(100, [80, 90, 100])).toBe(16));

test("more than 5% slow", () => expect(typingP95(100, [24, 32, 40, 48, 56, 64, 72, 80])).toBe(40));

test("slow events in any order", () => expect(typingP95(4, [80, 24, 200, 40])).toBe(200));

test("more slow events than the browser has counted yet", () =>
  expect(typingP95(1, [40, 24])).toBe(40));
