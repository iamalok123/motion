import { filterSuggestionItems, SuggestionMenu } from "@blocknote/core/extensions";
import {
  getDefaultReactSlashMenuItems,
  SuggestionMenuController,
  type DefaultReactSuggestionItem,
} from "@blocknote/react";
import { AtSign, Smile } from "lucide-react";
import { FOR_MENU } from "../ai/commands";
import { useAskAi } from "../ai/useAskAi";
import { addBlock, BLOCK_CHOICES, type BlockChoice } from "../commands";
import { useHost, type EditorHost } from "../host";
import type { MotionEditorInstance } from "../schema";
import { ADDITIONS } from "./additions";
import { LOOKS } from "./looks";

/** Other words that find a block. */
const ALIASES: Record<BlockChoice["id"], string[]> = {
  text: ["paragraph", "plain", "p"],
  heading1: ["h1", "title", "#"],
  heading2: ["h2", "subtitle", "##"],
  heading3: ["h3", "###"],
  bulletedList: ["bullet", "ul", "unordered", "-"],
  numberedList: ["ol", "ordered", "1."],
  todoList: ["todo", "task", "check", "[]"],
  toggleList: ["collapse", "expand", ">"],
  callout: ["note", "tip", "info"],
  quote: ["blockquote", "citation", '"'],
  table: ["grid", "rows", "columns"],
  divider: ["line", "separator", "hr", "---"],
  code: ["codeblock", "snippet", "```"],
};

function getItems(
  editor: MotionEditorInstance,
  host: EditorHost | null,
  askAi: ReturnType<typeof useAskAi>,
): DefaultReactSuggestionItem[] {
  const blocks = BLOCK_CHOICES.map((choice) => {
    const { icon: Icon, hint } = LOOKS[choice.id];
    return {
      title: choice.label,
      aliases: ALIASES[choice.id],
      group: "Basic blocks",
      badge: hint,
      icon: <Icon aria-hidden="true" size={20} />,
      onItemClick: () => addBlock(editor, choice),
    };
  });
  const emoji = getDefaultReactSlashMenuItems(editor)
    .filter((item) => item.title === editor.dictionary.slash_menu.emoji.title)
    .map((item) => ({
      ...item,
      group: "Inline",
      badge: ":",
      icon: <Smile aria-hidden="true" size={20} />,
    }));
  const additions = (host ? ADDITIONS : []).map(({ label, aliases, group, icon: Icon, run }) => ({
    title: label,
    aliases,
    group,
    icon: <Icon aria-hidden="true" size={20} />,
    onItemClick: () => host && run(editor, host),
  }));
  const mention = {
    title: "Mention a page or date",
    aliases: ["@", "link", "today", "date"],
    group: "Inline",
    badge: "@",
    icon: <AtSign aria-hidden="true" size={20} />,
    onItemClick: () => editor.getExtension(SuggestionMenu)?.openSuggestionMenu("@"),
  };
  const ai = (askAi ? FOR_MENU : []).map(({ label, aliases, icon: Icon, first }) => ({
    title: label,
    aliases,
    group: "AI",
    icon: <Icon aria-hidden="true" size={20} />,
    onItemClick: () => askAi?.({ first }),
  }));
  const isBasic = ({ group }: { group: string }) => group === "Basic blocks";
  return [
    ...blocks.slice(0, 1),
    ...additions.filter(isBasic),
    ...blocks.slice(1),
    ...ai,
    ...additions.filter((item) => !isBasic(item)),
    ...(host ? [mention] : []),
    ...emoji,
  ];
}

export function SlashMenu({ editor }: { editor: MotionEditorInstance }) {
  const host = useHost();
  const askAi = useAskAi();
  return (
    <SuggestionMenuController
      triggerCharacter="/"
      getItems={async (query) => filterSuggestionItems(getItems(editor, host, askAi), query)}
    />
  );
}
