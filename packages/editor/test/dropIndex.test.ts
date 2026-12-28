import { expect, test } from "vitest";
import { dropIndex } from "../src/ui/dropIndex";

test.each([
  [10, 0],
  [150, 1],
  [250, 2],
  [999, 3],
])("a finger at %i drops at place %i", (y, expected) => {
  expect(dropIndex([100, 200, 300], y)).toBe(expected);
});
