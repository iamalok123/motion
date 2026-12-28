import { createExtension } from "@blocknote/core";
import { createHighlightPlugin } from "prosemirror-highlight";
import { createParser } from "prosemirror-highlight/refractor";
import { Decoration } from "prosemirror-view";
import { refractor } from "refractor/core";
import { guessLanguage } from "./guess";
import { AUTO, findLanguage } from "./languages";

/** Longer code stays in one colour, so that typing in it stays fast. */
const LONGEST = 40_000;

/** How long to wait before asking again for a language that could not be downloaded. */
const RETRY_AFTER = 5_000;
const failedAt = new Map<string, number>();

type Part = { properties?: { className?: string[] }; children?: Part[] };

/** Prism's names, such as "list" or "title", must not meet the app's own class names. */
function rename(part: Part) {
  const names = part.properties?.className;
  if (part.properties && names) {
    part.properties.className = names.map((name) => (name === "token" ? name : `code-${name}`));
  }
  part.children?.forEach(rename);
}

const prism = {
  highlight(code: string, language: string) {
    const root = refractor.highlight(code, language);
    rename(root as Part);
    return root;
  },
} as typeof refractor;

const colour = createParser(prism) as (options: {
  content: string;
  language: string;
  pos: number;
  size: number;
}) => Decoration[];

/** The language of a block: the chosen one, or what its text looks like. */
export function languageOf(chosen: string | undefined, code: string) {
  return findLanguage(!chosen || chosen === AUTO ? (guessLanguage(code) ?? "plain") : chosen);
}

/**
 * Colours code. Only a block whose text changed is read again, and a language is
 * downloaded when the first block needs it.
 */
export const codeColours = createExtension({
  key: "motion-code-colours",
  prosemirrorPlugins: [
    createHighlightPlugin({
      nodeTypes: ["codeBlock"],
      parser: ({ content, language: chosen, pos, size }) => {
        const found = languageOf(chosen, content);
        // The language button shows this name.
        const name = Decoration.node(pos, pos + size, {
          style: `--motion-language: ${JSON.stringify(found?.name ?? chosen ?? "")}`,
        });
        if (!found?.load || content.length > LONGEST) return [name];
        const language = found.prism ?? found.id;
        if (refractor.registered(language)) {
          return [name, ...colour({ content, language, pos, size })];
        }
        // The plugin reads the block again as soon as this ends, so a failure must not ask at once.
        if (Date.now() - (failedAt.get(language) ?? -Infinity) < RETRY_AFTER) return [name];
        return found.load().then(
          ({ default: syntax }) => refractor.register(syntax),
          () => void failedAt.set(language, Date.now()),
        );
      },
    }),
  ],
});
