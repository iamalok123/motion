/**
 * The place a dragged block would take among its siblings.
 * `siblingCentres` lists the other siblings' middles, top to bottom.
 */
export function dropIndex(siblingCentres: number[], pointerY: number): number {
  return siblingCentres.filter((centre) => centre < pointerY).length;
}
