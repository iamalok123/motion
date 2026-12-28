import { SuggestionMenuController, type DefaultReactSuggestionItem } from "@blocknote/react";
import { CalendarDays, FileText, Plus } from "lucide-react";
import { dayLabel, dayOf } from "../blocks/Mention";
import type { EditorHost } from "../host";
import type { MotionEditorInstance } from "../schema";

const DAY = 24 * 60 * 60 * 1000;

function mention(editor: MotionEditorInstance, kind: "page" | "date", value: string) {
  editor.insertInlineContent([{ type: "mention", props: { kind, value } }, " "]);
}

export function mentionItems(
  editor: MotionEditorInstance,
  host: EditorHost,
  query: string,
  now = Date.now(),
): DefaultReactSuggestionItem[] {
  const wanted = query.trim().toLowerCase();
  const days = [0, 1, -1]
    .map((away) => dayOf(new Date(now + away * DAY)))
    .filter((day) => dayLabel(day, new Date(now)).toLowerCase().startsWith(wanted))
    .map((day) => ({
      title: dayLabel(day, new Date(now)),
      group: "Date",
      icon: <CalendarDays aria-hidden="true" size={20} />,
      onItemClick: () => mention(editor, "date", day),
    }));
  const pages = host.findPages(query).map(({ id, title }) => ({
    title,
    // Two pages may have the same title.
    key: id as never,
    group: "Link to page",
    icon: <FileText aria-hidden="true" size={20} />,
    onItemClick: () => mention(editor, "page", id),
  }));
  const create = {
    title: `New “${query.trim()}” page`,
    group: "New",
    icon: <Plus aria-hidden="true" size={20} />,
    onItemClick: () => mention(editor, "page", host.createPage(query.trim())),
  };
  return [...days, ...pages, ...(wanted ? [create] : [])];
}

export function MentionMenu({ editor, host }: { editor: MotionEditorInstance; host: EditorHost }) {
  return (
    <SuggestionMenuController
      triggerCharacter="@"
      getItems={async (query) => mentionItems(editor, host, query)}
    />
  );
}
