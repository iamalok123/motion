import {
  ArrowDown,
  ArrowUp,
  Check,
  ChevronRight,
  Copy,
  MessageSquareText,
  PaintRoller,
  Repeat2,
  Sparkles,
  Trash2,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { FOR_MENU } from "../ai/commands";
import { useAskAi } from "../ai/useAskAi";
import {
  activeColor,
  addBlock,
  applyColor,
  BLOCK_CHOICES,
  choiceOf,
  COLORS,
  deleteBlock,
  duplicateBlock,
  hasColors,
  holdsText,
  moveBlock,
  plainText,
  selectedTextBlocks,
  startUndoStep,
  turnInto,
  type BlockChoice,
} from "../commands";
import { useHost, type EditorHost } from "../host";
import { safeLink } from "../links";
import type { MotionEditorInstance } from "../schema";
import { ADDITIONS, type Addition } from "./additions";
import { BottomSheet } from "./BottomSheet";
import { COLOR_KINDS, colorLabel, LOOKS, Swatch } from "./looks";
import type { SheetName } from "./PhoneToolbar";
import { keepsKeyboard } from "./press";
import { scrollToCursor } from "./useKeepCursorVisible";
import type { OpenSheet } from "./useSheets";

type SheetProps = {
  editor: MotionEditorInstance;
  sheet: OpenSheet;
  onClose: () => void;
  onOpen: (name: SheetName) => void;
};

const TITLES: Record<SheetName, string> = {
  add: "Insert block",
  turnInto: "Turn into",
  color: "Color",
  link: "Link",
  more: "More",
};

const CONTENTS = {
  add: AddSheet,
  turnInto: TurnIntoSheet,
  color: ColorSheet,
  link: LinkSheet,
  more: MoreSheet,
};

/** Long lists fill the space above the keyboard. */
const TALL: readonly SheetName[] = ["add", "turnInto", "color"];

export function Sheet(props: SheetProps) {
  const { name } = props.sheet;
  const Contents = CONTENTS[name];
  return (
    <BottomSheet
      editor={props.editor}
      title={TITLES[name]}
      isTall={TALL.includes(name)}
      onClose={props.onClose}
    >
      <Contents {...props} />
    </BottomSheet>
  );
}

type Row = {
  label: string;
  icon: LucideIcon;
  hint?: string;
  isCurrent?: boolean;
  opensMore?: boolean;
  run: () => void;
};

/** Runs a change as its own undo step, and shows where typing goes on. */
function change(editor: MotionEditorInstance, run: () => void) {
  startUndoStep(editor);
  run();
  // A new block is drawn one frame later.
  requestAnimationFrame(() => requestAnimationFrame(() => scrollToCursor(editor)));
}

function Rows({ editor, rows }: { editor: MotionEditorInstance; rows: Row[] }) {
  return (
    <ul className="motion-sheet-rows">
      {rows.map(({ label, icon: Icon, hint, isCurrent, opensMore, run }) => (
        <li key={label}>
          <button
            type="button"
            className="motion-sheet-row"
            aria-current={isCurrent}
            {...keepsKeyboard}
            onClick={() => change(editor, run)}
          >
            <Icon aria-hidden="true" size={22} />
            <span className="motion-sheet-label">{label}</span>
            {hint && !isCurrent && (
              <span className="motion-sheet-hint" aria-hidden="true">
                {hint}
              </span>
            )}
            {isCurrent && <Check aria-hidden="true" size={20} />}
            {opensMore && (
              <ChevronRight className="motion-sheet-hint" aria-hidden="true" size={18} />
            )}
          </button>
        </li>
      ))}
    </ul>
  );
}

function AddSheet({ editor, onClose }: SheetProps) {
  const host = useHost();
  const askAi = useAskAi();
  const add = (choice: BlockChoice) => {
    addBlock(editor, choice);
    onClose();
  };
  const additions = (group: Addition["group"], app: EditorHost): Row[] =>
    ADDITIONS.filter((addition) => addition.group === group).map(({ label, icon, run }) => ({
      label,
      icon,
      run: () => {
        run(editor, app);
        onClose();
      },
    }));
  return (
    <>
      <h3 className="motion-sheet-heading">Basic blocks</h3>
      <Rows
        editor={editor}
        rows={[
          ...BLOCK_CHOICES.map((choice) => ({
            ...LOOKS[choice.id],
            label: choice.label,
            run: () => add(choice),
          })),
          ...(host ? additions("Basic blocks", host) : []),
        ]}
      />
      {askAi && (
        <section aria-label="AI">
          <h3 className="motion-sheet-heading">AI</h3>
          <Rows
            editor={editor}
            rows={FOR_MENU.map(({ label, icon, first }) => ({
              label,
              icon,
              run: () => {
                onClose();
                askAi({ first });
              },
            }))}
          />
        </section>
      )}
      {host &&
        (["Media", "Database"] as const).map((group) => (
          <section key={group} aria-label={group}>
            <h3 className="motion-sheet-heading">{group}</h3>
            <Rows editor={editor} rows={additions(group, host)} />
          </section>
        ))}
    </>
  );
}

function TurnIntoSheet({ editor, sheet, onClose }: SheetProps) {
  const blockId = sheet.target === "block" ? sheet.blockId : undefined;
  const block = blockId === undefined ? selectedTextBlocks(editor)[0] : editor.getBlock(blockId);
  const current = block && choiceOf(block);
  const turn = (choice: BlockChoice) => {
    turnInto(editor, choice, blockId);
    onClose();
  };
  const choices = BLOCK_CHOICES.filter((choice) => holdsText(choice.type));
  return (
    <>
      <h3 className="motion-sheet-heading">Basic blocks</h3>
      <Rows
        editor={editor}
        rows={choices.map((choice) => ({
          ...LOOKS[choice.id],
          label: choice.label,
          isCurrent: choice.id === current?.id,
          run: () => turn(choice),
        }))}
      />
    </>
  );
}

function MoreSheet({ editor, sheet, onClose, onOpen }: SheetProps) {
  const host = useHost();
  const askAi = useAskAi();
  const block = editor.getBlock(sheet.blockId);
  if (!block) return null;
  const { id } = block;
  const thenClose = (action: () => void) => () => {
    action();
    onClose();
  };
  const turnRow: Row = {
    label: "Turn into",
    icon: Repeat2,
    opensMore: true,
    run: () => onOpen("turnInto"),
  };
  const colorRow: Row = {
    label: "Color",
    icon: PaintRoller,
    opensMore: true,
    run: () => onOpen("color"),
  };
  const rows: Row[] = [
    ...(holdsText(block.type) ? [turnRow] : []),
    ...(hasColors(block) ? [colorRow] : []),
    ...(host
      ? [
          {
            label: "Comment",
            icon: MessageSquareText,
            run: thenClose(() => host.comment(id, plainText(block))),
          },
        ]
      : []),
    ...(askAi && !["page", "database", "divider"].includes(block.type)
      ? [{ label: "Ask AI", icon: Sparkles, run: thenClose(() => askAi({ blockIds: [id] })) }]
      : []),
    // Moving keeps the sheet open, so a block can go several places.
    { label: "Move up", icon: ArrowUp, run: () => moveBlock(editor, id, "up") },
    { label: "Move down", icon: ArrowDown, run: () => moveBlock(editor, id, "down") },
    { label: "Duplicate", icon: Copy, run: thenClose(() => duplicateBlock(editor, id)) },
    { label: "Delete", icon: Trash2, run: thenClose(() => deleteBlock(editor, id)) },
  ];
  return <Rows editor={editor} rows={rows} />;
}

function ColorSheet({ editor, sheet, onClose }: SheetProps) {
  const blockId = sheet.target === "block" ? sheet.blockId : undefined;
  return COLOR_KINDS.map(({ kind, title }) => {
    const current = activeColor(editor, kind, blockId);
    return (
      <section key={kind} aria-label={title}>
        <h3 className="motion-sheet-heading">{title}</h3>
        <ul className="motion-sheet-rows">
          {COLORS.map((color) => (
            <li key={color}>
              <button
                type="button"
                className="motion-sheet-row"
                aria-pressed={current === color}
                {...keepsKeyboard}
                onClick={() => {
                  startUndoStep(editor);
                  applyColor(editor, kind, color, blockId);
                  onClose();
                }}
              >
                <Swatch kind={kind} color={color} />
                <span className="motion-sheet-label">{colorLabel(kind, color)}</span>
                {current === color && <Check aria-hidden="true" size={20} />}
              </button>
            </li>
          ))}
        </ul>
      </section>
    );
  });
}

function LinkSheet({ editor, onClose }: SheetProps) {
  const id = useId();
  const field = useRef<HTMLInputElement>(null);
  const [current] = useState(() => editor.getSelectedLinkUrl() ?? "");
  const [isRefused, setIsRefused] = useState(false);

  useEffect(() => {
    field.current?.focus();
    return () => editor.focus();
  }, [editor]);

  const save = (event: FormEvent) => {
    event.preventDefault();
    const url = safeLink(field.current?.value ?? "");
    if (url === null) {
      setIsRefused(true);
      return;
    }
    startUndoStep(editor);
    editor.createLink(url);
    onClose();
  };

  return (
    <form className="motion-link" onSubmit={save} noValidate>
      <label htmlFor={id}>Link address</label>
      <input
        id={id}
        ref={field}
        type="text"
        inputMode="url"
        autoCapitalize="none"
        autoComplete="off"
        spellCheck={false}
        defaultValue={current}
        aria-invalid={isRefused}
        aria-describedby={`${id}-problem`}
        onChange={() => setIsRefused(false)}
      />
      <p id={`${id}-problem`} role="alert">
        {isRefused && "Enter a web, email or phone link."}
      </p>
      <div className="motion-link-buttons">
        {current && (
          <button
            type="button"
            onClick={() => {
              startUndoStep(editor);
              editor.deleteLink();
              onClose();
            }}
          >
            Remove link
          </button>
        )}
        <button type="submit">Save</button>
      </div>
    </form>
  );
}
