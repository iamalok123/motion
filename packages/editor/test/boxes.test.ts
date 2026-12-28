import { describe, expect, it } from "vitest";
import { boxBetween, scrollSpeed, touched, type BlockBox } from "../src/selection/boxes";

const rows: BlockBox[] = ["a", "b", "c"].map((id, i) => ({
  id,
  left: 100,
  right: 500,
  top: i * 40,
  bottom: i * 40 + 40,
}));

describe("a rectangle", () => {
  it("is the same in whichever direction it is drawn", () => {
    const [a, b] = [
      { x: 9, y: 8 },
      { x: 1, y: 20 },
    ];
    expect(boxBetween(a, b)).toEqual(boxBetween(b, a));
    expect(boxBetween(a, b)).toEqual({ left: 1, top: 8, right: 9, bottom: 20 });
  });
  it("touches blocks it overlaps, not ones it only borders on", () => {
    expect(touched(rows, { left: 0, right: 101, top: 10, bottom: 50 })).toEqual(["a", "b"]);
    expect(touched(rows, { left: 0, right: 101, top: 10, bottom: 40 })).toEqual(["a"]);
    expect(touched(rows, { left: 0, right: 100, top: 0, bottom: 120 })).toEqual([]);
  });
});

describe("scrolling at the edge", () => {
  const speed = (pointer: number, start = 400) => scrollSpeed(pointer, start, 0, 800);
  it("rests in the middle", () => expect(speed(500)).toBe(0));
  it("gets faster further out, up to a limit", () => {
    expect(speed(750)).toBeGreaterThan(0);
    expect(speed(799)).toBeGreaterThan(speed(750));
    expect(speed(2000)).toBe(speed(5000));
  });
  it("is at its fastest at the edge, as a full window leaves no room beyond it", () => {
    expect(speed(799)).toBeGreaterThan(speed(2000) * 0.9);
  });
  it("goes up at the top", () => expect(speed(10)).toBeLessThan(0));
  it("does not run off when the drag only began near the edge", () => {
    expect(speed(780, 790)).toBe(0);
    expect(speed(30, 20)).toBe(0);
  });
});
