import { createContext, useContext, type ComponentType } from "react";

export type DatabaseLook = "table" | "board" | "list";

export type AiTask =
  | "ask"
  | "change"
  | "improve"
  | "fix"
  | "shorter"
  | "longer"
  | "simplify"
  | "tone"
  | "translate"
  | "explain"
  | "summarize"
  | "actions"
  | "continue"
  | "brainstorm"
  | "outline"
  | "quiz"
  | "explainCode"
  | "fixCode"
  | "commentCode"
  | "readImage"
  | "describeImage";

export type AiRequest = {
  task: AiTask;
  /** The person's own words, a tone or a language. */
  ask?: string;
  /** The text to work on, as Markdown. */
  text?: string;
  /** The whole page as Markdown, when there is no such text. */
  page?: string;
  /** The link of an image. */
  image?: string;
};

export type EditorAi = {
  /** Whether a model can be asked now. */
  isReady: () => boolean;
  setUp: () => void;
  /** Gives the answer piece by piece. Its errors carry a message for the person. */
  write: (request: AiRequest, signal: AbortSignal) => AsyncIterable<string>;
  /** Makes a database from a description, and returns its id. */
  createDatabase: (description: string, signal: AbortSignal) => Promise<string>;
};

/** What the editor needs from the app around it. Without one, it edits text only. */
export type EditorHost = {
  PageName: ComponentType<{ id: string }>;
  Database: ComponentType<{ id: string }>;
  pageAddress: (id: string) => string;
  pageTitle: (id: string) => string;
  findPages: (query: string) => { id: string; title: string }[];
  /** Makes a page inside this one, and returns its id. */
  createPage: (title?: string) => string;
  createDatabase: (look: DatabaseLook) => Promise<string>;
  openPage: (id: string, inNewTab?: boolean) => void;
  comment: (blockId: string, about: string) => void;
  say: (text: string) => void;
  ai?: EditorAi;
};

export const HostContext = createContext<EditorHost | null>(null);
export const useHost = () => useContext(HostContext);
