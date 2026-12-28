// In a file of its own, because the languages that other tests load stay loaded.
import { afterEach, expect, it, vi } from "vitest";
import { findLanguage } from "../src/code/languages";
import { createTestEditor } from "./createTestEditor";

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

it("asks once for a language that cannot be downloaded, and again after a later change", async () => {
  const go = findLanguage("go");
  if (!go?.load) throw new Error("Go is missing from the languages");
  vi.useFakeTimers({ toFake: ["Date"] });
  const load = vi.spyOn(go as Required<typeof go>, "load").mockImplementation(async () => {
    await new Promise((resolve) => setTimeout(resolve, 1));
    throw new Error("offline");
  });
  const editor = createTestEditor([
    { type: "codeBlock", props: { language: "go" }, content: "func main() {}" },
  ]);
  const code = () => editor.domElement?.querySelector("code");

  await new Promise((resolve) => setTimeout(resolve, 200));
  expect(load).toHaveBeenCalledTimes(1);
  expect(code()?.textContent).toBe("func main() {}");
  expect(code()?.querySelector(".token")).toBeNull();

  load.mockRestore();
  vi.setSystemTime(Date.now() + 60_000);
  const view = editor.prosemirrorView;
  let end = 0;
  view.state.doc.descendants((node, pos) => {
    if (node.type.name === "codeBlock") end = pos + node.nodeSize - 1;
  });
  view.dispatch(view.state.tr.insertText(" ", end));
  await vi.waitFor(() => expect(code()?.querySelector(".token")?.textContent).toBe("func"));
});
