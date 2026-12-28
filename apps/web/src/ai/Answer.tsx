import { BlocksText, markdownToBlocks } from "@motion/editor";
import { useMemo } from "react";
import { PageIcon } from "../shell/PageIcon";
import { titleOf, workspace } from "../store/app";
import type { ChatMessage, Source } from "../store/types";

/** An answer with its sources. Numbers in the text open the page they came from. */
export function Answer({
  text,
  sources = [],
  onOpen,
}: {
  text: string;
  sources?: Source[];
  onOpen: (id: string) => void;
}) {
  const blocks = useMemo(() => markdownToBlocks(text), [text]);
  return (
    <BlocksText
      blocks={blocks}
      cite={(number, key) => {
        const source = sources[number - 1];
        if (!source) return `[${number}]`;
        return (
          <button
            key={key}
            type="button"
            className="cite"
            aria-label={`Source ${number}: ${source.title}`}
            title={source.title}
            onClick={() => onOpen(source.id)}
          >
            {number}
          </button>
        );
      }}
    />
  );
}

/** The pages that were sent. The ones the answer names come first. */
export function Sources({
  message: { text, sources = [] },
  onOpen,
}: {
  message: ChatMessage;
  onOpen: (id: string) => void;
}) {
  if (sources.length === 0) return null;
  const named = sources.map((_, i) => text.includes(`[${i + 1}]`));
  const list = (isNamed: boolean) =>
    sources.map(
      ({ id, title }, i) =>
        named[i] === isNamed && (
          <button key={id} type="button" className="source" onClick={() => onOpen(id)}>
            <span className="source-number">{i + 1}</span>
            <PageIcon id={id} size={16} />
            <span className="menu-label">{titleOf(workspace.get(id)?.title ?? title)}</span>
          </button>
        ),
    );
  const others = named.filter((isNamed) => !isNamed).length;
  return (
    <div className="sources">
      {list(true)}
      {others > 0 && (
        <details>
          <summary>
            {others === sources.length ? "Pages sent" : "Also sent"} ({others})
          </summary>
          {list(false)}
        </details>
      )}
    </div>
  );
}
