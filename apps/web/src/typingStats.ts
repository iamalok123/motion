/** Browsers do not report events faster than this. */
const REPORTED_FROM_MS = 16;

/**
 * The time within which 95% of key presses appeared on screen, or null before any typing.
 * `slowDurations` holds only events of 16 ms or longer. The others count as 16 ms.
 */
export function typingP95(totalEvents: number, slowDurations: number[]): number | null {
  const total = Math.max(totalEvents, slowDurations.length);
  if (total === 0) return null;
  const position = Math.ceil(0.95 * total) - (total - slowDurations.length);
  if (position <= 0) return REPORTED_FROM_MS;
  return [...slowDurations].sort((a, b) => a - b)[position - 1] ?? REPORTED_FROM_MS;
}

export type TypingFigure = { keys: number; p95: number | null };

/** Measures typing until the returned function is called. */
export function watchTyping(onFigure: (figure: TypingFigure) => void): () => void {
  const slow: number[] = [];
  const observer = new PerformanceObserver((list) => {
    for (const entry of list.getEntries()) {
      if (entry.name === "beforeinput") slow.push(entry.duration);
    }
  });
  // TypeScript does not know durationThreshold yet.
  const options: PerformanceObserverInit & { durationThreshold: number } = {
    type: "event",
    durationThreshold: REPORTED_FROM_MS,
  };
  observer.observe(options);

  const countKeys = () => performance.eventCounts.get("beforeinput") ?? 0;
  const keysBefore = countKeys();
  // Fast key presses are only counted, not announced, so the figure is read regularly.
  const timer = setInterval(() => {
    const keys = countKeys() - keysBefore;
    onFigure({ keys, p95: typingP95(keys, slow) });
  }, 500);

  return () => {
    clearInterval(timer);
    observer.disconnect();
  };
}
