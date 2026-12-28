import { Copy, CopyPlus, MessageSquare, Trash2, WrapText } from "lucide-react";
import { useEffect, useState } from "react";
import { languageOf } from "../code/highlight";
import { AUTO, LANGUAGES } from "../code/languages";
import type { CodeAction } from "../blocks/Code";
import { deleteBlock, duplicateBlock, startUndoStep } from "../commands";
import { useHost } from "../host";
import type { MotionEditorInstance } from "../schema";
import { Menu, MenuList, moveFocus, Popup } from "./Popup";

const textOf = (editor: MotionEditorInstance, id: string): string => {
  const block = editor.getBlock(id);
  if (block?.type !== "codeBlock") return "";
  const content: unknown = block.content;
  if (typeof content === "string") return content;
  return (content as { text?: string }[]).map((part) => part.text ?? "").join("");
};

function LanguagePicker({
  editor,
  id,
  anchor,
  onClose,
}: {
  editor: MotionEditorInstance;
  id: string;
  anchor: Element | DOMRect;
  onClose: () => void;
}) {
  const [query, setQuery] = useState("");
  const block = editor.getBlock(id);
  if (block?.type !== "codeBlock") return null;
  const chosen = block.props.language;
  const wanted = query.trim().toLowerCase();
  const found = LANGUAGES.filter(
    ({ name, aliases }) =>
      name.toLowerCase().includes(wanted) || aliases?.some((alias) => alias.startsWith(wanted)),
  );
  const choose = (language: string) => {
    startUndoStep(editor);
    editor.updateBlock(id, { props: { language } });
    onClose();
    editor.focus();
  };
  const current = languageOf(chosen, "")?.id;
  const guessed = languageOf(AUTO, textOf(editor, id));
  return (
    <Popup
      anchor={anchor}
      align="end"
      label="Language"
      className="language-picker"
      onClose={onClose}
    >
      <div onKeyDown={moveFocus}>
        <input
          data-autofocus
          data-row
          className="field"
          placeholder="Search for a language…"
          aria-label="Search for a language"
          autoComplete="off"
          spellCheck={false}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && found[0]) choose(found[0].id);
          }}
        />
        <div className="picker-list">
          <MenuList
            onClose={onClose}
            entries={[
              ...(wanted
                ? []
                : [
                    {
                      label: "Detect language",
                      detail: guessed && guessed.id !== "plain" ? guessed.name : undefined,
                      isOn: chosen === AUTO,
                      run: () => choose(AUTO),
                    },
                    "line" as const,
                  ]),
              ...found.map((language) => ({
                label: language.name,
                isOn: chosen !== AUTO && language.id === current,
                run: () => choose(language.id),
              })),
            ]}
          />
          {found.length === 0 && <p className="menu-empty">No results</p>}
        </div>
      </div>
    </Popup>
  );
}

/** Answers the buttons that every code block shows. */
export function CodeControls({ editor }: { editor: MotionEditorInstance }) {
  const host = useHost();
  const [open, setOpen] = useState<{
    what: "language" | "more";
    id: string;
    anchor: DOMRect;
  } | null>(null);

  useEffect(() => {
    const copy = async (id: string) => {
      try {
        await navigator.clipboard.writeText(textOf(editor, id));
        host?.say("Copied code to clipboard");
      } catch {
        host?.say("The browser did not allow copying");
      }
    };
    const find = (event: Event) => {
      const button = (event.target as Element | null)?.closest?.("[data-code]");
      return button && editor.domElement?.contains(button) ? (button as HTMLElement) : null;
    };
    // The cursor, and the phone's keyboard, stay as they are.
    const onMouseDown = (event: Event) => {
      if (find(event)) event.preventDefault();
    };
    const onClick = (event: Event) => {
      const button = find(event);
      const id = button?.closest<HTMLElement>(".bn-block-outer")?.dataset.id;
      const block = id && editor.getBlock(id);
      if (!button || !block || block.type !== "codeBlock") return;
      const action = button.dataset.code as CodeAction;
      if (action === "copy") void copy(block.id);
      else if (!editor.isEditable) return;
      else if (action === "wrap") {
        editor.updateBlock(block, { props: { wrap: !block.props.wrap } });
      } else {
        // The block may be drawn anew while the menu is open, so its place is kept instead.
        setOpen({ what: action, id: block.id, anchor: button.getBoundingClientRect() });
      }
    };
    document.addEventListener("mousedown", onMouseDown, true);
    document.addEventListener("click", onClick);
    return () => {
      document.removeEventListener("mousedown", onMouseDown, true);
      document.removeEventListener("click", onClick);
    };
  }, [editor, host]);

  if (!open) return null;
  const { what, id, anchor } = open;
  const close = () => setOpen(null);
  if (what === "language") {
    return <LanguagePicker editor={editor} id={id} anchor={anchor} onClose={close} />;
  }
  const block = editor.getBlock(id);
  if (block?.type !== "codeBlock") return null;
  const change = (run: () => void) => () => {
    startUndoStep(editor);
    run();
  };
  return (
    <Menu
      anchor={anchor}
      align="end"
      label="Code actions"
      onClose={close}
      entries={[
        {
          label: "Copy code",
          icon: <Copy aria-hidden="true" size={18} />,
          run: () => void navigator.clipboard.writeText(textOf(editor, id)),
        },
        {
          label: "Wrap lines",
          icon: <WrapText aria-hidden="true" size={18} />,
          isSwitch: true,
          isOn: block.props.wrap,
          run: () => {
            editor.updateBlock(id, { props: { wrap: !block.props.wrap } });
            close();
          },
        },
        ...(host
          ? [
              {
                label: "Comment",
                icon: <MessageSquare aria-hidden="true" size={18} />,
                run: () => host.comment(id, textOf(editor, id)),
              },
            ]
          : []),
        "line",
        {
          label: "Duplicate",
          icon: <CopyPlus aria-hidden="true" size={18} />,
          run: change(() => duplicateBlock(editor, id)),
        },
        {
          label: "Delete",
          icon: <Trash2 aria-hidden="true" size={18} />,
          isDanger: true,
          run: change(() => deleteBlock(editor, id)),
        },
      ]}
    />
  );
}
