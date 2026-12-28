import {
  CodeXml,
  Heading1,
  Heading2,
  Heading3,
  Lightbulb,
  List,
  ListCollapse,
  ListOrdered,
  ListTodo,
  Minus,
  Table,
  TextQuote,
  Type,
  type LucideIcon,
} from "lucide-react";
import type { BlockChoice, Color, ColorKind } from "../commands";

/** The icon of each kind of block, and what to type to get it. */
export const LOOKS: Record<BlockChoice["id"], { icon: LucideIcon; hint?: string }> = {
  text: { icon: Type },
  heading1: { icon: Heading1, hint: "#" },
  heading2: { icon: Heading2, hint: "##" },
  heading3: { icon: Heading3, hint: "###" },
  bulletedList: { icon: List, hint: "-" },
  numberedList: { icon: ListOrdered, hint: "1." },
  todoList: { icon: ListTodo, hint: "[]" },
  toggleList: { icon: ListCollapse, hint: ">" },
  callout: { icon: Lightbulb },
  quote: { icon: TextQuote, hint: '"' },
  table: { icon: Table },
  divider: { icon: Minus, hint: "---" },
  code: { icon: CodeXml, hint: "```" },
};

export const COLOR_KINDS: readonly { kind: ColorKind; title: string }[] = [
  { kind: "textColor", title: "Text color" },
  { kind: "backgroundColor", title: "Background color" },
];

export function colorLabel(kind: ColorKind, color: Color): string {
  const noun = kind === "textColor" ? "text" : "background";
  return `${color.charAt(0).toUpperCase()}${color.slice(1)} ${noun}`;
}

export function Swatch({ kind, color }: { kind: ColorKind; color: Color }) {
  const isText = kind === "textColor";
  const style =
    color === "default"
      ? undefined
      : {
          borderColor: `var(--motion-${color}-border)`,
          [isText ? "color" : "backgroundColor"]:
            `var(--motion-${color}-${isText ? "text" : "background"})`,
        };
  return (
    <span className="motion-swatch" style={style} aria-hidden="true">
      {isText && "A"}
    </span>
  );
}
