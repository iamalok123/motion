export type Box = { left: number; top: number; right: number; bottom: number };
export type BlockBox = Box & { id: string };
export type Point = { x: number; y: number };

export const boxBetween = (a: Point, b: Point): Box => ({
  left: Math.min(a.x, b.x),
  top: Math.min(a.y, b.y),
  right: Math.max(a.x, b.x),
  bottom: Math.max(a.y, b.y),
});

/** The blocks a rectangle touches, in the order they came. */
export const touched = (blocks: readonly BlockBox[], { left, top, right, bottom }: Box): string[] =>
  blocks
    .filter((box) => box.left < right && box.right > left && box.top < bottom && box.bottom > top)
    .map((box) => box.id);

/** This far inside the edge, the page starts to move. */
const EDGE = 80;
const SLOWEST = 120;
const FASTEST = 3000;

/**
 * How fast the page moves while the pointer is held near or beyond its edge, in pixels a second.
 * Slow at first, so that single blocks can still be aimed at.
 */
export function scrollSpeed(pointer: number, start: number, top: number, bottom: number): number {
  // Only the way the pointer went, so that a drag that begins near an edge does not run off.
  const above = pointer < start ? top + EDGE - pointer : 0;
  const below = pointer > start ? pointer - (bottom - EDGE) : 0;
  const depth = Math.min(1, Math.max(above, below, 0) / EDGE);
  if (depth === 0) return 0;
  return (above > below ? -1 : 1) * (SLOWEST + (FASTEST - SLOWEST) * depth ** 2);
}
