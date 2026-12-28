import { afterEach } from "vitest";
import { createMotionEditor, type MotionEditorInstance, type MotionPartialBlock } from "../src";

const cleanups: (() => void)[] = [];

afterEach(() => {
  for (const cleanup of cleanups.splice(0)) cleanup();
});

export function createTestEditor(blocks?: MotionPartialBlock[]): MotionEditorInstance {
  const editor = createMotionEditor(blocks);
  const element = document.createElement("div");
  document.body.append(element);
  editor.mount(element);
  cleanups.push(() => {
    editor.unmount();
    element.remove();
  });
  return editor;
}
