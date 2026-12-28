const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

/** Such as "just now", "5m ago", "2d ago" or "Jun 29". */
export function ago(time: number, now = Date.now()): string {
  const passed = now - time;
  if (passed < MINUTE) return "just now";
  if (passed < 60 * MINUTE) return `${Math.floor(passed / MINUTE)}m ago`;
  if (passed < DAY) return `${Math.floor(passed / (60 * MINUTE))}h ago`;
  if (passed < 7 * DAY) return `${Math.floor(passed / DAY)}d ago`;
  const sameYear = new Date(time).getFullYear() === new Date(now).getFullYear();
  return new Date(time).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    ...(!sameYear && { year: "numeric" }),
  });
}

/** The heading a page stands under in search and updates. */
export function dayGroup(time: number, now = Date.now()): string {
  const midnight = new Date(now).setHours(0, 0, 0, 0);
  if (time >= midnight) return "Today";
  if (time >= midnight - DAY) return "Yesterday";
  if (time >= midnight - 7 * DAY) return "Past week";
  if (time >= midnight - 30 * DAY) return "Past 30 days";
  return "Older";
}
