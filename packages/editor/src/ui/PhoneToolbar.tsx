import { useEditorState } from "@blocknote/react";
import {
  ArrowDown,
  AtSign,
  ArrowUp,
  BetweenHorizontalStart,
  BetweenVerticalStart,
  ChevronDown,
  CornerDownLeft,
  Image,
  Indent,
  KeyboardOff,
  List,
  ListOrdered,
  ListTodo,
  MessageSquareText,
  Outdent,
  Plus,
  Redo2,
  Sparkles,
  TableColumnsSplit,
  TableRowsSplit,
  Trash2,
  Undo2,
  type LucideIcon,
} from "lucide-react";
import type { ReactNode } from "react";
import { useAskAi } from "../ai/useAskAi";
import {
  changeTable,
  deleteBlock,
  leaveCode,
  moveBlock,
  plainText,
  startUndoStep,
  toggleList,
  type ListType,
} from "../commands";
import { SuggestionMenu } from "@blocknote/core/extensions";
import { useHost, type EditorHost } from "../host";
import type { MotionEditorInstance } from "../schema";
import { getToolbarContext, type ToolbarContext } from "../toolbarContext";
import { addFile } from "./additions";
import { keepsKeyboard } from "./press";
import { useKeepCursorVisible } from "./useKeepCursorVisible";

export type SheetName = "add" | "turnInto" | "color" | "link" | "more";

type Actions = {
  editor: MotionEditorInstance;
  openSheet: (sheet: SheetName) => void;
  host: EditorHost | null;
  askAi: ReturnType<typeof useAskAi>;
};

type Control = {
  face: ReactNode;
  opensSheet?: boolean;
  /** Works only inside the app, not in the editor by itself. */
  needsHost?: boolean;
  needsAi?: boolean;
  run: (actions: Actions) => void;
  isOn?: (editor: MotionEditorInstance) => boolean;
  isOff?: (editor: MotionEditorInstance) => boolean;
};

const icon = (Icon: LucideIcon) => <Icon aria-hidden="true" size={22} />;

const sheet = (face: ReactNode, name: SheetName): Control => ({
  face,
  opensSheet: name !== "link",
  run: ({ openSheet }) => openSheet(name),
});

const style = (
  letter: string,
  name: "bold" | "italic" | "underline" | "strike" | "code",
): Control => ({
  face: <span className={`motion-letter is-${name}`}>{letter}</span>,
  run: ({ editor }) => editor.toggleStyles({ [name]: true }),
  isOn: (editor) => editor.getActiveStyles()[name] === true,
});

const list = (Icon: LucideIcon, type: ListType): Control => ({
  face: icon(Icon),
  run: ({ editor }) => toggleList(editor, type),
  isOn: (editor) => editor.getTextCursorPosition().block.type === type,
});

const onBlock = (Icon: LucideIcon, act: (editor: MotionEditorInstance, id: string) => void) => ({
  face: icon(Icon),
  run: ({ editor }: Actions) => act(editor, editor.getTextCursorPosition().block.id),
});

const CONTROLS = {
  "Add block": sheet(icon(Plus), "add"),
  "Ask AI": {
    face: icon(Sparkles),
    needsAi: true,
    run: ({ askAi }) => askAi?.(),
  },
  "Turn into": sheet("Turn into", "turnInto"),
  Color: sheet("Color", "color"),
  More: sheet("More", "more"),
  Link: sheet(<span className="motion-letter is-underline">Link</span>, "link"),
  Mention: {
    face: icon(AtSign),
    needsHost: true,
    run: ({ editor }) => editor.getExtension(SuggestionMenu)?.openSuggestionMenu("@"),
  },
  Comment: {
    face: icon(MessageSquareText),
    needsHost: true,
    run: ({ editor, host }) => {
      const { block } = editor.getTextCursorPosition();
      host?.comment(block.id, editor.getSelectedText() || plainText(block));
    },
  },
  "Add image": {
    face: icon(Image),
    needsHost: true,
    run: ({ editor, host }) => host && addFile(editor, host, "image"),
  },
  "To-do list": list(ListTodo, "checkListItem"),
  "Bulleted list": list(List, "bulletListItem"),
  "Numbered list": list(ListOrdered, "numberedListItem"),
  Bold: style("B", "bold"),
  Italic: style("i", "italic"),
  Underline: style("U", "underline"),
  Strikethrough: style("S", "strike"),
  Code: style("Code", "code"),
  Outdent: {
    face: icon(Outdent),
    run: ({ editor }) => editor.unnestBlock(),
    isOff: (editor) => !editor.canUnnestBlock(),
  },
  Indent: {
    face: icon(Indent),
    run: ({ editor }) => editor.nestBlock(),
    isOff: (editor) => !editor.canNestBlock(),
  },
  "Move up": onBlock(ArrowUp, (editor, id) => moveBlock(editor, id, "up")),
  "Move down": onBlock(ArrowDown, (editor, id) => moveBlock(editor, id, "down")),
  Delete: onBlock(Trash2, deleteBlock),
  "Add row": {
    face: icon(BetweenHorizontalStart),
    run: ({ editor }) => changeTable(editor, "addRow"),
  },
  "Add column": {
    face: icon(BetweenVerticalStart),
    run: ({ editor }) => changeTable(editor, "addColumn"),
  },
  "Delete row": {
    face: icon(TableRowsSplit),
    run: ({ editor }) => changeTable(editor, "deleteRow"),
  },
  "Delete column": {
    face: icon(TableColumnsSplit),
    run: ({ editor }) => changeTable(editor, "deleteColumn"),
  },
  "Leave code": { face: icon(CornerDownLeft), run: ({ editor }) => leaveCode(editor) },
  Undo: { face: icon(Undo2), run: ({ editor }) => editor.undo() },
  Redo: { face: icon(Redo2), run: ({ editor }) => editor.redo() },
} satisfies Record<string, Control>;

type ControlName = keyof typeof CONTROLS;

/** Lines are drawn between the groups. */
const LAYOUT: Record<ToolbarContext, ControlName[][]> = {
  text: [
    ["Add block", "Ask AI"],
    ["Turn into"],
    ["Mention", "Comment", "Add image"],
    ["To-do list", "Bulleted list", "Numbered list"],
    ["Bold", "Italic"],
    ["Delete"],
    ["Outdent", "Indent", "Move up", "Move down"],
    ["Undo", "Redo"],
    ["Color"],
    ["More"],
  ],
  selection: [
    ["Ask AI"],
    ["Bold", "Italic", "Underline", "Strikethrough"],
    ["Outdent", "Indent"],
    ["Code"],
    ["Link"],
    ["Comment"],
    ["Color"],
    ["Turn into"],
    ["Undo", "Redo"],
  ],
  table: [
    ["Add row", "Add column"],
    ["Delete row", "Delete column"],
    ["Bold", "Italic"],
    ["Undo", "Redo"],
    ["More"],
  ],
  code: [["Add block", "Ask AI"], ["Leave code"], ["Delete"], ["Undo", "Redo"], ["More"]],
};

export function PhoneToolbar({
  editor,
  onOpenSheet,
}: {
  editor: MotionEditorInstance;
  onOpenSheet: (sheet: SheetName) => void;
}) {
  // The toolbar exists only while the keyboard is open.
  useKeepCursorVisible(editor);
  const host = useHost();
  const askAi = useAskAi();
  const state = useEditorState({
    editor,
    selector: ({ editor }) => {
      const context = getToolbarContext(editor);
      const groups = LAYOUT[context]
        .map((group) =>
          group
            .filter((name) => {
              const { needsHost, needsAi }: Control = CONTROLS[name];
              return (host || !needsHost) && (askAi || !needsAi);
            })
            .map((name) => {
              const { isOn, isOff }: Control = CONTROLS[name];
              return { name, on: isOn?.(editor), off: isOff?.(editor) ?? false };
            }),
        )
        .filter((group) => group.length > 0);
      return { context, groups };
    },
  });
  if (!state) return null;

  return (
    <div className="motion-toolbar" role="toolbar" aria-label="Formatting">
      {/* The key brings a new set of controls back to its start. */}
      <div key={state.context} className="motion-toolbar-scroll">
        {state.groups.map((group) => (
          <div key={group[0]?.name} className="motion-toolbar-group">
            {group.map(({ name, on, off }) => {
              const { face, opensSheet, run }: Control = CONTROLS[name];
              return (
                <button
                  key={name}
                  type="button"
                  className="motion-toolbar-button"
                  aria-label={name}
                  aria-pressed={on}
                  // Not `disabled`: pressing a disabled button would close the keyboard.
                  aria-disabled={off}
                  {...keepsKeyboard}
                  onClick={() => {
                    if (off) return;
                    startUndoStep(editor);
                    run({ editor, host, askAi, openSheet: onOpenSheet });
                  }}
                >
                  {face}
                  {opensSheet && (
                    <ChevronDown className="motion-toolbar-more" aria-hidden="true" size={18} />
                  )}
                </button>
              );
            })}
          </div>
        ))}
      </div>
      <button
        type="button"
        className="motion-toolbar-button motion-toolbar-hide"
        aria-label="Hide keyboard"
        {...keepsKeyboard}
        onClick={() => editor.blur()}
      >
        {icon(KeyboardOff)}
      </button>
    </div>
  );
}
