import { describe, expect, it } from "vitest";
import * as tabs from "./tabs";

const start = tabs.first("a");
const page = (state: tabs.Tabs) => tabs.current(state);

describe("tabs", () => {
  it("goes back and forward inside a tab", () => {
    let state = tabs.open(tabs.open(start, "b"), "c");
    state = tabs.go(tabs.go(state, -1), -1);
    expect(page(state)).toBe("a");
    expect(tabs.canGo(state, -1)).toBe(false);
    state = tabs.open(tabs.go(state, 1), "d");
    expect(page(state)).toBe("d");
    expect(tabs.canGo(state, 1)).toBe(false);
  });

  it("does not add the same page twice in a row", () => {
    expect(tabs.open(start, "a")).toBe(start);
  });

  it("opens a new tab beside the current one", () => {
    let state = tabs.add(start, "b");
    state = tabs.add(tabs.activate(state, state.list[0]?.id ?? ""), "c");
    expect(state.list.map((tab) => tab.stack[tab.at])).toEqual(["a", "c", "b"]);
    expect(page(state)).toBe("c");
  });

  it("closing the current tab shows its neighbour, and one tab always stays", () => {
    let state = tabs.add(start, "b");
    state = tabs.close(state, state.active);
    expect(page(state)).toBe("a");
    state = tabs.close(state, state.active);
    expect(state.list).toHaveLength(1);
    expect(page(state)).toBe(tabs.HOME);
  });

  it("forgets pages that no longer exist", () => {
    let state = tabs.add(tabs.open(start, "gone"), "b");
    state = tabs.keepOnly(state, (id) => id !== "gone");
    expect(state.list.map((tab) => tab.stack)).toEqual([["a"], ["b"]]);
  });

  it("moves a tab", () => {
    const state = tabs.add(tabs.add(start, "b"), "c");
    const [a, , c] = state.list;
    const moved = tabs.move(state, c?.id ?? "", a?.id ?? "");
    expect(moved.list.map((tab) => tab.stack[0])).toEqual(["c", "a", "b"]);
  });
});
