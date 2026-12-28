import {
  AudioLines,
  Database,
  File,
  FileText,
  Image,
  Kanban,
  List,
  Video,
  type LucideIcon,
} from "lucide-react";
import { insertBlock } from "../commands";
import type { DatabaseLook, EditorHost } from "../host";
import type { MotionEditorInstance, MotionPartialBlock } from "../schema";

/** Things to add that need the app: files, pages and databases. */
export type Addition = {
  label: string;
  group: "Basic blocks" | "Media" | "Database";
  icon: LucideIcon;
  aliases: string[];
  run: (editor: MotionEditorInstance, host: EditorHost) => void;
};

type FileKind = "image" | "video" | "audio" | "file";

/** Lets the person choose a file, and shows it where the cursor is. */
export function addFile(editor: MotionEditorInstance, host: EditorHost, kind: FileKind): void {
  const input = document.createElement("input");
  input.type = "file";
  if (kind !== "file") input.accept = `${kind}/*`;
  input.onchange = () => {
    const file = input.files?.[0];
    if (!file || !editor.uploadFile) return;
    void editor.uploadFile(file).then(
      (link) => {
        if (typeof link !== "string") return;
        insertBlock(editor, { type: kind, props: { url: link, name: file.name } });
      },
      (error: unknown) =>
        host.say(error instanceof Error ? error.message : "The file was not kept."),
    );
  };
  input.click();
}

const media = (kind: FileKind, label: string, icon: LucideIcon, aliases: string[]): Addition => ({
  label,
  group: "Media",
  icon,
  aliases,
  run: (editor, host) => addFile(editor, host, kind),
});

const database = (look: DatabaseLook, label: string, icon: LucideIcon): Addition => ({
  label,
  group: "Database",
  icon,
  aliases: ["database", look],
  run: (editor, host) => {
    void host.createDatabase(look).then((id) => {
      insertBlock(editor, { type: "database", props: { database: id } } as MotionPartialBlock);
    });
  },
});

export const ADDITIONS: readonly Addition[] = [
  {
    label: "Page",
    group: "Basic blocks",
    icon: FileText,
    aliases: ["subpage", "new"],
    run: (editor, host) => {
      const id = host.createPage();
      insertBlock(editor, { type: "page", props: { page: id } });
      host.openPage(id);
    },
  },
  media("image", "Image", Image, ["photo", "picture", "img"]),
  media("video", "Video", Video, ["movie", "film"]),
  media("audio", "Audio", AudioLines, ["sound", "music"]),
  media("file", "File", File, ["attachment", "pdf", "upload"]),
  database("table", "Table view", Database),
  database("board", "Board view", Kanban),
  database("list", "List view", List),
];
