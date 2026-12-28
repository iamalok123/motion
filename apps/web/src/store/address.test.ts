import { expect, it } from "vitest";
import { addressOf, pageIn } from "./address";

const id = "4291cdc0-f310-80fc-942f-d48e1d9b6c3d";

it("puts a readable title in the address, and finds the page by its id alone", () => {
  expect(addressOf(id, "String: Hard!")).toBe("/p/String-Hard-4291cdc0f31080fc942fd48e1d9b6c3d");
  expect(addressOf(id, "हिन्दी 🌴")).toBe("/p/4291cdc0f31080fc942fd48e1d9b6c3d");
  expect(addressOf(id, "")).toBe("/p/4291cdc0f31080fc942fd48e1d9b6c3d");
  expect(pageIn("/p/Old-title-4291cdc0f31080fc942fd48e1d9b6c3d")).toBe(id);
  expect(pageIn("/p/4291cdc0f31080fc942fd48e1d9b6c3d")).toBe(id);
  expect(pageIn("/")).toBe(null);
  expect(pageIn("/p/nothing")).toBe(null);
});
