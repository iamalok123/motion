import { expect, test } from "vitest";
import { safeLink } from "../src/links";

test.each([
  ["https://example.com/a?b=1", "https://example.com/a?b=1"],
  ["example.com", "https://example.com/"],
  ["  example.com/page  ", "https://example.com/page"],
  ["localhost:3000", "https://localhost:3000/"],
  ["example.com:8080/x", "https://example.com:8080/x"],
  ["mailto:a@example.com", "mailto:a@example.com"],
  ["tel:+911234567890", "tel:+911234567890"],
  ["asha@example.com", "mailto:asha@example.com"],
  ["+91 98765 43210", "tel:+919876543210"],
  ["(022) 2345-6789", "tel:02223456789"],
  ["192.168.29.40", "https://192.168.29.40/"],
])("accepts %s", (input, expected) => {
  expect(safeLink(input)).toBe(expected);
});

test.each([
  "javascript:alert(1)",
  " JaVaScRiPt:alert(1)",
  "java\nscript:alert(1)",
  "data:text/html,x",
  "file:///c:/a",
  "",
  "two words",
  "https://",
])("refuses %j", (input) => {
  expect(safeLink(input)).toBeNull();
});
