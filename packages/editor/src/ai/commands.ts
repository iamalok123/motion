import {
  BookOpenCheck,
  Bug,
  Database,
  FileText,
  Languages,
  Lightbulb,
  ListChecks,
  ListTree,
  MessageSquareCode,
  Mic,
  PenLine,
  ScanText,
  ScrollText,
  SpellCheck,
  StretchHorizontal,
  FoldHorizontal,
  Sparkles,
  WandSparkles,
  type LucideIcon,
} from "lucide-react";
import type { AiTask } from "../host";
import type { Target } from "./apply";

export type Command = {
  label: string;
  icon: LucideIcon;
  task: AiTask | "database";
  /** Choices to pick from first. Any other words may be typed instead. */
  options?: readonly string[];
  /** Asks for a subject first, with this hint. */
  hint?: string;
};

const LANGUAGES = [
  "English",
  "Hindi",
  "Kannada",
  "Tamil",
  "Telugu",
  "Malayalam",
  "Marathi",
  "Bengali",
  "Spanish",
  "French",
  "German",
  "Portuguese",
  "Japanese",
  "Korean",
  "Chinese",
  "Arabic",
] as const;
const TONES = ["Professional", "Casual", "Friendly", "Direct", "Confident"] as const;

const translate: Command = {
  label: "Translate to",
  icon: Languages,
  task: "translate",
  options: LANGUAGES,
};
const actions: Command = { label: "Find action items", icon: ListChecks, task: "actions" };

const FOR_TEXT: Command[] = [
  { label: "Improve writing", icon: WandSparkles, task: "improve" },
  { label: "Fix spelling and grammar", icon: SpellCheck, task: "fix" },
  { label: "Explain this", icon: BookOpenCheck, task: "explain" },
  translate,
  { label: "Make shorter", icon: FoldHorizontal, task: "shorter" },
  { label: "Make longer", icon: StretchHorizontal, task: "longer" },
  { label: "Use simpler words", icon: ScrollText, task: "simplify" },
  { label: "Change tone", icon: Mic, task: "tone", options: TONES },
  { label: "Summarize", icon: FileText, task: "summarize" },
  actions,
];

const FOR_CODE: Command[] = [
  { label: "Explain code", icon: BookOpenCheck, task: "explainCode" },
  { label: "Find and fix problems", icon: Bug, task: "fixCode" },
  { label: "Add comments", icon: MessageSquareCode, task: "commentCode" },
];

const FOR_IMAGE: Command[] = [
  { label: "Copy the text in the image", icon: ScanText, task: "readImage" },
  { label: "Describe the image", icon: FileText, task: "describeImage" },
];

const continueWriting: Command = { label: "Continue writing", icon: PenLine, task: "continue" };
const summarizePage: Command = { label: "Summarize this page", icon: FileText, task: "summarize" };
const buildDatabase: Command = {
  label: "Build a database",
  icon: Database,
  task: "database",
  hint: "What should the database keep? For example: books I want to read",
};

const FROM_PAGE: Command[] = [
  continueWriting,
  summarizePage,
  { ...actions, label: "Find action items in this page" },
  { label: "Make study questions", icon: BookOpenCheck, task: "quiz" },
];

const NEW: Command[] = [
  {
    label: "Brainstorm ideas",
    icon: Lightbulb,
    task: "brainstorm",
    hint: "What should the ideas be about?",
  },
  {
    label: "Write an outline",
    icon: ListTree,
    task: "outline",
    hint: "What should the outline be about?",
  },
  buildDatabase,
];

/** What the / menu offers under "AI". */
export const FOR_MENU: { label: string; icon: LucideIcon; aliases: string[]; first?: Command }[] = [
  { label: "Ask AI", icon: Sparkles, aliases: ["ai", "write", "gemini", "draft"] },
  { ...continueWriting, aliases: ["ai"], first: continueWriting },
  { ...summarizePage, aliases: ["ai", "summary"], first: summarizePage },
  {
    ...buildDatabase,
    label: "Build a database with AI",
    aliases: ["ai", "table"],
    first: buildDatabase,
  },
];

/** What can be done here. `hasPage` says whether the page has any text yet. */
export function commandsFor(target: Target, hasPage: boolean): Command[] {
  if (target.kind === "code") return FOR_CODE;
  if (target.kind === "image") return FOR_IMAGE;
  if (target.text) return FOR_TEXT;
  return [...(hasPage ? FROM_PAGE : []), ...NEW];
}
