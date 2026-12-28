import { describe, expect, it, vi } from "vitest";
import { guessLanguage } from "../src/code/guess";
import { findLanguage, LANGUAGES } from "../src/code/languages";
import { createTestEditor } from "./createTestEditor";

describe("languages", () => {
  it("finds a language by its name, its id or a short form", () => {
    expect(findLanguage("C++")?.id).toBe("cpp");
    expect(findLanguage("py")?.id).toBe("python");
    expect(findLanguage(" TypeScript ")?.id).toBe("typescript");
    expect(findLanguage("nonsense")).toBeUndefined();
  });

  it("can load every language", async () => {
    const { refractor } = await import("refractor/core");
    for (const { id, prism, load } of LANGUAGES) {
      if (!load) continue;
      refractor.register((await load()).default);
      expect(refractor.registered(prism ?? id), id).toBe(true);
    }
  }, 60_000);
});

describe("guessing", () => {
  const cases: [string, string][] = [
    ["#include <iostream>\nusing namespace std;\nint main() { cout << 1; }", "cpp"],
    ['#include <stdio.h>\nint main(void) { printf("hi"); }', "c"],
    [
      "class Solution {\npublic:\n    int solve(vector<int>& a) {\n        return 1;\n    }\n};",
      "cpp",
    ],
    ["def solve(a):\n    return a + 1", "python"],
    ["public class Main {\n  public static void main(String[] args) {}\n}", "java"],
    ["const add = (a, b) => a + b;\nconsole.log(add(1, 2));", "javascript"],
    ["interface User {\n  name: string;\n}\nconst a: number = 1;", "typescript"],
    ["SELECT name FROM users WHERE id = 1;", "sql"],
    ['{\n  "name": "motion",\n  "private": true\n}', "json"],
    ["<!doctype html>\n<html><body></body></html>", "html"],
    [".row {\n  color: red;\n}", "css"],
    ["package main\n\nfunc main() {}", "go"],
    ['fn main() {\n    let mut x = 1;\n    println!("{}", x);\n}', "rust"],
    ["$ npm install\n$ npm test", "shell-session"],
    ["#!/bin/bash\necho hi", "bash"],
  ];
  it.each(cases)("knows %j", (code, language) => expect(guessLanguage(code)).toBe(language));
  it("says nothing about ordinary words", () => {
    expect(guessLanguage("Buy milk and select a present from the shop")).toBeNull();
    expect(guessLanguage("")).toBeNull();
  });
});

describe("a code block", () => {
  const tokens = (editor: ReturnType<typeof createTestEditor>) =>
    [...(editor.domElement?.querySelectorAll("code .token") ?? [])].map((token) => [
      token.className.replace("token code-", ""),
      token.textContent,
    ]);

  it("colours the words of its language", async () => {
    const editor = createTestEditor([
      { type: "codeBlock", props: { language: "cpp" }, content: "int a = 1; // one" },
    ]);
    await vi.waitFor(() =>
      expect(tokens(editor)).toEqual(
        expect.arrayContaining([
          ["keyword", "int"],
          ["number", "1"],
          ["comment", "// one"],
        ]),
      ),
    );
  });

  it("colours text whose language was not chosen, but not plain text", async () => {
    const content = "def solve(a):\n    return 1";
    const editor = createTestEditor([
      { type: "codeBlock", content },
      { type: "codeBlock", props: { language: "plain" }, content },
    ]);
    await vi.waitFor(() => expect(tokens(editor)).toContainEqual(["keyword", "def"]));
    const [first, second] = editor.domElement?.querySelectorAll("code") ?? [];
    expect(first?.querySelector(".token")).not.toBeNull();
    expect(second?.querySelector(".token")).toBeNull();
  });
});
