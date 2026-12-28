import { formatKeyboardShortcut } from "@blocknote/core";
import {
  CreateLinkButton,
  TableCellMergeButton,
  useEditorState,
  usePortalElement,
} from "@blocknote/react";
import {
  Bold,
  ChevronDown,
  CodeXml,
  Indent,
  Italic,
  Outdent,
  RemoveFormatting,
  Sparkles,
  Strikethrough,
  Underline,
  type LucideIcon,
} from "lucide-react";
import { useAskAi } from "../ai/useAskAi";
import {
  activeColor,
  choiceOf,
  clearFormatting,
  selectedTextBlocks,
  startUndoStep,
} from "../commands";
import { LOOKS } from "./looks";
import { ColorItems, TurnIntoItems, useMotionEditor, useParts } from "./menuItems";

type StyleName = "bold" | "italic" | "underline" | "strike" | "code";

function CardButton({
  label,
  keys,
  icon: Icon,
  isOn,
  isOff,
  run,
}: {
  label: string;
  keys?: string;
  icon: LucideIcon;
  isOn?: boolean;
  isOff?: boolean;
  run: () => void;
}) {
  const editor = useMotionEditor();
  const { FormattingToolbar } = useParts();
  return (
    <FormattingToolbar.Button
      className="bn-toolbar-button"
      label={label}
      mainTooltip={label}
      secondaryTooltip={keys && formatKeyboardShortcut(keys)}
      icon={<Icon aria-hidden="true" size={20} />}
      isSelected={isOn}
      isDisabled={isOff}
      onClick={() => {
        editor.focus();
        startUndoStep(editor);
        run();
      }}
    />
  );
}

function BlockTypeRow() {
  const editor = useMotionEditor();
  const { FormattingToolbar, Generic } = useParts();
  const portalElement = usePortalElement();
  const current = useEditorState({
    editor,
    selector: ({ editor }) => {
      const block = selectedTextBlocks(editor)[0];
      const choice = block && choiceOf(block);
      return choice && { id: choice.id, label: choice.label };
    },
  });
  if (!current) return null;
  const { icon: Icon } = LOOKS[current.id];
  return (
    <>
      <Generic.Menu.Root position="bottom" portalElement={portalElement}>
        <Generic.Menu.Trigger>
          <FormattingToolbar.Button
            className="bn-toolbar-button motion-format-type"
            label="Turn into"
          >
            <Icon aria-hidden="true" size={20} />
            <span className="motion-menu-text">{current.label}</span>
            <ChevronDown className="motion-menu-more" aria-hidden="true" size={16} />
          </FormattingToolbar.Button>
        </Generic.Menu.Trigger>
        <Generic.Menu.Dropdown className="bn-menu-dropdown motion-menu motion-turn-menu">
          <Generic.Menu.Label>Turn into</Generic.Menu.Label>
          <TurnIntoItems current={current.id} />
        </Generic.Menu.Dropdown>
      </Generic.Menu.Root>
      <div className="motion-format-line" />
    </>
  );
}

function ColorButton() {
  const editor = useMotionEditor();
  const { FormattingToolbar, Generic } = useParts();
  const portalElement = usePortalElement();
  const { text, background } = useEditorState({
    editor,
    selector: ({ editor }) => ({
      text: activeColor(editor, "textColor"),
      background: activeColor(editor, "backgroundColor"),
    }),
  });
  const style = {
    color: text === "default" ? undefined : `var(--motion-${text}-text)`,
    backgroundColor:
      background === "default" ? undefined : `var(--motion-${background}-background)`,
  };
  return (
    <Generic.Menu.Root position="bottom" portalElement={portalElement}>
      <Generic.Menu.Trigger>
        <FormattingToolbar.Button
          className="bn-toolbar-button"
          label="Color"
          mainTooltip="Color"
          icon={
            <span className="motion-format-color" style={style} aria-hidden="true">
              A
            </span>
          }
        />
      </Generic.Menu.Trigger>
      <Generic.Menu.Dropdown className="bn-menu-dropdown motion-menu motion-color-menu">
        <ColorItems />
      </Generic.Menu.Dropdown>
    </Generic.Menu.Root>
  );
}

function AskAiRow() {
  const askAi = useAskAi();
  const { FormattingToolbar } = useParts();
  if (!askAi) return null;
  return (
    <>
      <FormattingToolbar.Button
        className="bn-toolbar-button motion-format-type"
        label="Ask AI"
        secondaryTooltip={formatKeyboardShortcut("Mod+J")}
        onClick={() => askAi()}
      >
        <Sparkles aria-hidden="true" size={18} className="ask-ai-spark" />
        <span className="motion-menu-text">Ask AI</span>
      </FormattingToolbar.Button>
      <div className="motion-format-line" />
    </>
  );
}

/** With a mouse: what can be done to the selected text. */
export function FormatCard() {
  const editor = useMotionEditor();
  const { FormattingToolbar } = useParts();
  const state = useEditorState({
    editor,
    selector: ({ editor }) => {
      const styles = editor.getActiveStyles();
      return {
        bold: styles.bold === true,
        italic: styles.italic === true,
        underline: styles.underline === true,
        strike: styles.strike === true,
        code: styles.code === true,
        canIndent: editor.canNestBlock(),
        canOutdent: editor.canUnnestBlock(),
      };
    },
  });
  const style = (name: StyleName) => ({
    isOn: state[name],
    run: () => editor.toggleStyles({ [name]: true }),
  });
  return (
    <FormattingToolbar.Root className="bn-toolbar bn-formatting-toolbar motion-format-card">
      <AskAiRow />
      <BlockTypeRow />
      <ColorButton />
      <CardButton label="Bold" keys="Mod+B" icon={Bold} {...style("bold")} />
      <CardButton label="Italic" keys="Mod+I" icon={Italic} {...style("italic")} />
      <CardButton label="Underline" keys="Mod+U" icon={Underline} {...style("underline")} />
      <CardButton
        label="Clear formatting"
        icon={RemoveFormatting}
        run={() => clearFormatting(editor)}
      />
      <CreateLinkButton />
      <CardButton
        label="Strikethrough"
        keys="Mod+Shift+S"
        icon={Strikethrough}
        {...style("strike")}
      />
      <CardButton label="Code" keys="Mod+E" icon={CodeXml} {...style("code")} />
      <CardButton
        label="Outdent"
        keys="Shift+Tab"
        icon={Outdent}
        isOff={!state.canOutdent}
        run={() => editor.unnestBlock()}
      />
      <CardButton
        label="Indent"
        keys="Tab"
        icon={Indent}
        isOff={!state.canIndent}
        run={() => editor.nestBlock()}
      />
      <TableCellMergeButton />
    </FormattingToolbar.Root>
  );
}
