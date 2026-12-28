import { BlockNoteView } from "@blocknote/mantine";
import "@blocknote/mantine/style.css";
import { FormattingToolbarController, MobileFormattingToolbarController } from "@blocknote/react";
import { createTheme, MantineProvider } from "@mantine/core";
import { createContext, useContext, useMemo } from "react";
import { AskAiProvider } from "../ai/useAskAi";
import { HostContext, type EditorHost } from "../host";
import type { MotionEditorInstance } from "../schema";
import "./editor.css";
import { getToolbarContext } from "../toolbarContext";
import { BlockSelection } from "../selection/BlockSelection";
import { BlockHandle } from "./BlockHandle";
import { BlockSideMenu } from "./BlockMenu";
import { CodeControls } from "./CodeControls";
import { FormatCard } from "./FormatCard";
import { MentionMenu } from "./MentionMenu";
import { PhoneToolbar, type SheetName } from "./PhoneToolbar";
import { Sheet } from "./sheets";
import { SlashMenu } from "./SlashMenu";
import { usePrefersTouch } from "./usePrefersTouch";
import { useSheets } from "./useSheets";

type ToolbarProps = { editor: MotionEditorInstance; onOpenSheet: (sheet: SheetName) => void };

const ToolbarPropsContext = createContext<ToolbarProps | null>(null);

// Defined once, so BlockNote does not rebuild the toolbar on every render.
function ConnectedPhoneToolbar() {
  const props = useContext(ToolbarPropsContext);
  return props && <PhoneToolbar {...props} />;
}

const noRootElement = () => undefined;

const theme = createTheme({
  components: {
    // On the way into a submenu the pointer may cross other rows. They must not react to it.
    MenuSub: { defaultProps: { safeAreaPolygon: { blockPointerEvents: true } } },
  },
});

export function MotionEditor({
  editor,
  host = null,
  isEditable = true,
  isDark,
}: {
  editor: MotionEditorInstance;
  host?: EditorHost | null;
  isEditable?: boolean;
  /** Follows the device when absent. */
  isDark?: boolean;
}) {
  const touch = usePrefersTouch();
  const { sheet, open, close } = useSheets();
  const toolbarProps = useMemo<ToolbarProps>(
    () => ({
      editor,
      onOpenSheet: (name) =>
        open({
          name,
          // Without selected text, a colour is for the whole block.
          target:
            name === "more" || (name === "color" && getToolbarContext(editor) === "text")
              ? "block"
              : "selection",
          blockId: editor.getTextCursorPosition().block.id,
        }),
    }),
    [editor, open],
  );

  return (
    // The same settings BlockNote would use by itself, plus the theme.
    <HostContext value={host}>
      <MantineProvider theme={theme} withCssVariables={false} getRootElement={noRootElement}>
        <BlockNoteView
          editor={editor}
          editable={isEditable}
          theme={isDark === undefined ? undefined : isDark ? "dark" : "light"}
          className="motion-editor"
          formattingToolbar={false}
          slashMenu={false}
          // On phones, the Link sheet does this and checks the address.
          linkToolbar={!touch}
          sideMenu={false}
          tableHandles={!touch}
        >
          <AskAiProvider editor={editor} host={host} isEditable={isEditable}>
            <SlashMenu editor={editor} />
            {host && <MentionMenu editor={editor} host={host} />}
            <CodeControls editor={editor} />
            <BlockSelection editor={editor} isEditable={isEditable} />
            {!isEditable ? null : touch ? (
              <>
                <ToolbarPropsContext value={toolbarProps}>
                  <MobileFormattingToolbarController formattingToolbar={ConnectedPhoneToolbar} />
                </ToolbarPropsContext>
                <BlockHandle
                  editor={editor}
                  onOpenActions={(blockId) => open({ name: "more", target: "block", blockId })}
                />
              </>
            ) : (
              <>
                <FormattingToolbarController formattingToolbar={FormatCard} />
                <BlockSideMenu />
              </>
            )}
            {sheet && (
              <Sheet
                key={sheet.name}
                editor={editor}
                sheet={sheet}
                onClose={close}
                onOpen={(name) => open({ ...sheet, name })}
              />
            )}
          </AskAiProvider>
        </BlockNoteView>
      </MantineProvider>
    </HostContext>
  );
}
