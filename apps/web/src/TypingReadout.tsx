import { useEffect, useState } from "react";
import { watchTyping, type TypingFigure } from "./typingStats";

/** Shown with ?debug in the address, for trials on a real phone. */
export function TypingReadout() {
  const [{ keys, p95 }, setFigure] = useState<TypingFigure>({ keys: 0, p95: null });
  useEffect(() => watchTyping(setFigure), []);

  return (
    <p className="typing-readout">
      {p95 === null ? "Typing: waiting for keys" : `Typing: 95% within ${p95} ms (${keys} keys)`}
    </p>
  );
}
