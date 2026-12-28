import { useBlockNoteEditor, useComponentsContext } from "@blocknote/react";
import { Check } from "lucide-react";
import type { ReactNode } from "react";
import {
  activeColor,
  applyColor,
  BLOCK_CHOICES,
  COLORS,
  holdsText,
  startUndoStep,
  turnInto,
  type BlockChoice,
  type BlockIds,
} from "../commands";
import { choose } from "../selection/chosen";
import { motionSchema, type MotionEditorInstance } from "../schema";
import { COLOR_KINDS, colorLabel, LOOKS, Swatch } from "./looks";

export const useMotionEditor = () => useBlockNoteEditor(motionSchema);

/** BlockNote's set of interface parts, which exists everywhere inside the editor. */
export function useParts() {
  const parts = useComponentsContext();
  if (!parts) throw new Error("This must be shown inside the editor.");
  return parts;
}

export function MenuItem({
  icon,
  keys,
  isCurrent,
  run,
  children,
}: {
  icon: ReactNode;
  keys?: string;
  isCurrent?: boolean;
  run: () => void;
  children: ReactNode;
}) {
  const { Menu } = useParts().Generic;
  return (
    <Menu.Item className="bn-menu-item" icon={icon} onClick={run}>
      <span className="motion-menu-text">{children}</span>
      {keys && (
        <span className="motion-menu-keys" aria-hidden="true">
          {keys}
        </span>
      )}
      {isCurrent && <Check className="motion-menu-check" aria-label="Current" size={16} />}
    </Menu.Item>
  );
}

/** Several blocks stay selected after a change. Otherwise writing goes on. */
function goBack(editor: MotionEditorInstance, ids: BlockIds | undefined) {
  if (Array.isArray(ids)) setTimeout(() => choose(editor, ids as string[]));
  else editor.focus();
}

const CHOICES = BLOCK_CHOICES.filter((choice) => holdsText(choice.type));

/** Changes these blocks, or the selected ones when none are given. */
export function TurnIntoItems({
  current,
  blockIds,
  matching = () => true,
}: {
  current: BlockChoice["id"] | undefined;
  blockIds?: BlockIds;
  matching?: (label: string) => boolean;
}) {
  const editor = useMotionEditor();
  return CHOICES.filter((choice) => matching(choice.label)).map((choice) => {
    const { icon: Icon } = LOOKS[choice.id];
    return (
      <MenuItem
        key={choice.id}
        icon={<Icon aria-hidden="true" size={20} />}
        isCurrent={choice.id === current}
        run={() => {
          startUndoStep(editor);
          turnInto(editor, choice, blockIds);
          goBack(editor, blockIds);
        }}
      >
        {choice.label}
      </MenuItem>
    );
  });
}

/** Colours these blocks, or the selected text when no block is given. */
export function ColorItems({
  blockIds,
  matching = () => true,
}: {
  blockIds?: BlockIds;
  matching?: (label: string) => boolean;
}) {
  const editor = useMotionEditor();
  const { Menu } = useParts().Generic;
  return COLOR_KINDS.map(({ kind, title }) => {
    const colors = COLORS.filter((color) => matching(colorLabel(kind, color)));
    if (colors.length === 0) return null;
    const current = activeColor(
      editor,
      kind,
      typeof blockIds === "string" ? blockIds : blockIds?.[0],
    );
    return (
      <div key={kind}>
        <Menu.Label>{title}</Menu.Label>
        {colors.map((color) => (
          <MenuItem
            key={color}
            icon={<Swatch kind={kind} color={color} />}
            isCurrent={color === current}
            run={() => {
              startUndoStep(editor);
              applyColor(editor, kind, color, blockIds);
              goBack(editor, blockIds);
            }}
          >
            {colorLabel(kind, color)}
          </MenuItem>
        ))}
      </div>
    );
  });
}
