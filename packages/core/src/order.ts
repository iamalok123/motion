const DIGITS = "0123456789abcdefghijklmnopqrstuvwxyz";

/** A place between two others, so moving one page changes only that page. */
export function between(before: string | null, after: string | null): string {
  let place = "";
  let limit = after;
  for (let i = 0; ; i++) {
    const low = DIGITS.indexOf(before?.[i] ?? "0");
    const high = limit === null ? DIGITS.length : DIGITS.indexOf(limit[i] ?? "0");
    const middle = (low + high) >> 1;
    if (low !== high && middle > low) return place + DIGITS[middle];
    place += DIGITS[low];
    if (low !== high) limit = null;
  }
}

export const byPosition = (
  a: { position: string; id: string },
  b: { position: string; id: string },
) => (a.position < b.position ? -1 : a.position > b.position ? 1 : a.id < b.id ? -1 : 1);
