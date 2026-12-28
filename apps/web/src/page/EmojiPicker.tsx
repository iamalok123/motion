import type { CompactEmoji } from "emojibase";
import data from "emojibase-data/en/compact.json";
import messages from "emojibase-data/en/messages.json";
import { startTransition, useDeferredValue, useEffect, useMemo, useState } from "react";
import versions from "emojibase-data/versions/emoji.json";
import { Popup, type Anchor } from "../shell/Popup";
import { say } from "../shell/toast";
import { keepFile, pickImage } from "../store/files";

const RECENT_KEY = "motion.emoji.v1";
const COLUMNS = 10;

/** Many devices cannot draw newer ones yet, and would show a box. */
const NEWEST = 15.1;
const TOO_NEW = new Set(
  Object.entries(versions).flatMap(([version, codes]) => (Number(version) > NEWEST ? codes : [])),
);

const EMOJI = (data as CompactEmoji[]).filter(
  // Group 2 holds parts of other emoji, such as skin tones.
  ({ group, hexcode }) => group !== undefined && group !== 2 && !TOO_NEW.has(hexcode),
);
const GROUPS = messages.groups.filter(({ order }) => EMOJI.some((emoji) => emoji.group === order));

const readRecent = (): string[] => {
  try {
    return JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]") as string[];
  } catch {
    return [];
  }
};

function Grid({
  title,
  emoji,
  onPick,
}: {
  title: string;
  emoji: { unicode: string; label: string }[];
  onPick: (icon: string) => void;
}) {
  return (
    <section>
      <p className="menu-title">{title}</p>
      <div className="emoji-grid">
        {emoji.map(({ unicode, label }) => (
          <button
            key={unicode}
            type="button"
            data-emoji
            title={label}
            aria-label={label}
            onClick={() => onPick(unicode)}
          >
            {unicode}
          </button>
        ))}
      </div>
    </section>
  );
}

export default function EmojiPicker({
  anchor,
  hasIcon,
  allowImages = true,
  onPick,
  onClose,
}: {
  anchor: Anchor;
  hasIcon: boolean;
  allowImages?: boolean;
  onPick: (icon: string | null) => void;
  onClose: () => void;
}) {
  const [query, setQuery] = useState("");
  const wanted = useDeferredValue(query.trim().toLowerCase());
  // The first groups at once, the many others right after.
  const [isWhole, setIsWhole] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => startTransition(() => setIsWhole(true)), 220);
    return () => clearTimeout(timer);
  }, []);
  const recent = useMemo(() => {
    const byIcon = new Map(EMOJI.map((emoji) => [emoji.unicode, emoji]));
    return readRecent().flatMap((icon) => byIcon.get(icon) ?? []);
  }, []);
  const found = useMemo(
    () =>
      wanted
        ? EMOJI.filter(
            ({ label, tags }) =>
              label.includes(wanted) || tags?.some((tag) => tag.startsWith(wanted)),
          ).slice(0, 120)
        : null,
    [wanted],
  );
  const pick = (icon: string) => {
    try {
      const next = [icon, ...readRecent().filter((other) => other !== icon)].slice(0, 20);
      localStorage.setItem(RECENT_KEY, JSON.stringify(next));
    } catch {
      // Only the list of recent ones is lost.
    }
    onPick(icon);
    onClose();
  };
  const random = () => pick(EMOJI[Math.floor(Math.random() * EMOJI.length)]?.unicode ?? "🙂");

  return (
    <Popup anchor={anchor} label="Choose an icon" className="emoji-picker" onClose={onClose}>
      <div className="emoji-top">
        <b>Emoji</b>
        <span className="space" />
        <button type="button" className="text-button" onClick={random}>
          Random
        </button>
        {allowImages && (
          <button
            type="button"
            className="text-button"
            onClick={() =>
              pickImage((file) => {
                keepFile(file).then(onPick, (error: Error) => say(error.message));
                onClose();
              })
            }
          >
            Upload
          </button>
        )}
        {hasIcon && (
          <button
            type="button"
            className="text-button"
            onClick={() => {
              onPick(null);
              onClose();
            }}
          >
            Remove
          </button>
        )}
      </div>
      <input
        data-autofocus
        className="field"
        placeholder="Filter…"
        aria-label="Filter emoji"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter" && found?.[0]) pick(found[0].unicode);
        }}
      />
      <div
        className="emoji-list"
        onKeyDown={(event) => {
          const step = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: COLUMNS, ArrowUp: -COLUMNS }[
            event.key
          ];
          if (!step) return;
          event.preventDefault();
          const all = [...event.currentTarget.querySelectorAll<HTMLElement>("[data-emoji]")];
          all[all.indexOf(document.activeElement as HTMLElement) + step]?.focus();
        }}
      >
        {found ? (
          found.length > 0 ? (
            <Grid title="Results" emoji={found} onPick={pick} />
          ) : (
            <p className="menu-empty">No results</p>
          )
        ) : (
          <>
            {recent.length > 0 && <Grid title="Recent" emoji={recent} onPick={pick} />}
            {GROUPS.slice(0, isWhole ? undefined : 1).map(({ order, message }) => (
              <Grid
                key={order}
                title={message.charAt(0).toUpperCase() + message.slice(1)}
                emoji={EMOJI.filter((emoji) => emoji.group === order)}
                onPick={pick}
              />
            ))}
          </>
        )}
      </div>
    </Popup>
  );
}
