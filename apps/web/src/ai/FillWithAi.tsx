import { useEffect, useRef, useState } from "react";
import { say } from "../shell/toast";
import type { PageId, Property } from "../store/types";
import { setUi } from "../store/ui";
import { fillColumn, rowsToFill } from "./fill";
import { useChoice } from "./settings";
import "./ai.css";

const IDEAS: Partial<Record<Property["type"], string[]>> = {
  text: ["Summary in one line", "Key points", "Translate the name to Hindi"],
  select: ["The category that fits best", "Priority: Low, Medium or High"],
  multiSelect: ["Up to three topics", "Keywords"],
  number: ["Reading time in minutes", "Importance from 1 to 5"],
  checkbox: ["Whether this still needs work"],
  date: ["The due date named in the text"],
};

const cells = (count: number) => `${count} ${count === 1 ? "cell" : "cells"}`;

/** Asks what a column should hold, and fills it from what each row says. */
export function FillWithAi({
  databaseId,
  property,
  onClose,
}: {
  databaseId: PageId;
  property: Property;
  onClose: () => void;
}) {
  const isReady = useChoice() !== null;
  const [wish, setWish] = useState("");
  const [isOnlyEmpty, setIsOnlyEmpty] = useState(true);
  const [progress, setProgress] = useState<string | null>(null);
  const stop = useRef<AbortController | null>(null);
  useEffect(() => () => stop.current?.abort(), []);
  const count = rowsToFill(databaseId, property.id, isOnlyEmpty).length;

  const fill = async () => {
    const own = new AbortController();
    stop.current = own;
    setProgress("Reading the rows…");
    const { changed, problem, undo } = await fillColumn({
      databaseId,
      propertyId: property.id,
      wish: wish.trim(),
      isOnlyEmpty,
      signal: own.signal,
      onProgress: (done, all) => setProgress(`${done} of ${all} rows done…`),
    });
    const back = changed > 0 ? { label: "Undo", run: undo } : undefined;
    const filled = changed > 0 ? `Filled ${cells(changed)}` : "Nothing was filled";
    say(problem && !own.signal.aborted ? `${filled}. ${problem}` : filled, back);
    onClose();
  };

  if (!isReady) {
    return (
      <div className="fill-form">
        <p>AI needs a key first. A free one from Google needs no card.</p>
        <button
          type="button"
          className="main-button"
          onClick={() => {
            onClose();
            setUi({ isAiSetUpOpen: true });
          }}
        >
          Set up AI
        </button>
      </div>
    );
  }
  return (
    <form
      className="fill-form"
      onSubmit={(event) => {
        event.preventDefault();
        void fill();
      }}
    >
      <label htmlFor="fill-wish">What should “{property.name}” hold?</label>
      <textarea
        id="fill-wish"
        autoFocus
        rows={2}
        className="field"
        placeholder="For example: a summary in one line"
        disabled={progress !== null}
        value={wish}
        onChange={(event) => setWish(event.target.value)}
      />
      <div className="fill-ideas">
        {(IDEAS[property.type] ?? []).map((idea) => (
          <button key={idea} type="button" className="suggestion" onClick={() => setWish(idea)}>
            {idea}
          </button>
        ))}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={isOnlyEmpty}
        className="menu-row"
        onClick={() => setIsOnlyEmpty(!isOnlyEmpty)}
      >
        <span className="menu-label">Only empty cells</span>
        <span className="switch" data-on={isOnlyEmpty} />
      </button>
      {progress ? (
        <div className="service-row" role="status">
          <span className="menu-label">{progress}</span>
          <button type="button" className="text-button" onClick={() => stop.current?.abort()}>
            Stop
          </button>
        </div>
      ) : (
        <button type="submit" className="main-button" disabled={count === 0 || !wish.trim()}>
          {count === 0 ? "Nothing to fill" : `Fill ${cells(count)}`}
        </button>
      )}
    </form>
  );
}
