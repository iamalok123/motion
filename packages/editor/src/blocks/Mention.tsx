import { createReactInlineContentSpec } from "@blocknote/react";
import { useHost } from "../host";

const DAY = 24 * 60 * 60 * 1000;

/** Such as 2026-12-27, in local time. */
export function dayOf(date: Date): string {
  const two = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
}

export function dayLabel(day: string, now = new Date()): string {
  const date = new Date(`${day}T12:00:00`);
  if (Number.isNaN(date.getTime())) return day;
  const noon = new Date(now).setHours(12, 0, 0, 0);
  const away = Math.round((date.getTime() - noon) / DAY);
  if (away === 0) return "Today";
  if (away === 1) return "Tomorrow";
  if (away === -1) return "Yesterday";
  return date.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });
}

function MentionedPage({ id }: { id: string }) {
  const host = useHost();
  if (!host) return <span>Page</span>;
  const { PageName } = host;
  return (
    <a
      className="motion-mention-page"
      href={host.pageAddress(id)}
      draggable={false}
      onClick={(event) => {
        event.preventDefault();
        host.openPage(id, event.ctrlKey || event.metaKey);
      }}
    >
      <PageName id={id} />
    </a>
  );
}

/** A page or a day, in the middle of text. */
export const mentionSpec = createReactInlineContentSpec(
  {
    type: "mention",
    propSchema: { kind: { default: "page", values: ["page", "date"] }, value: { default: "" } },
    content: "none",
  } as const,
  {
    render: ({ inlineContent: { props } }) =>
      props.kind === "date" ? (
        <span className="motion-mention-date">@{dayLabel(props.value)}</span>
      ) : (
        <MentionedPage id={props.value} />
      ),
  },
);
