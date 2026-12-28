import { formatKeyboardShortcut } from "@blocknote/core";
import { SideMenuExtension } from "@blocknote/core/extensions";
import {
  AddBlockButton,
  DragHandleButton,
  SideMenu,
  SideMenuController,
  TableColumnHeaderItem,
  TableRowHeaderItem,
  useExtensionState,
  usePortalElement,
} from "@blocknote/react";
import {
  ArrowDown,
  ArrowUp,
  ChevronRight,
  Copy,
  MessageSquareText,
  PaintRoller,
  Repeat2,
  Sparkles,
  Trash2,
} from "lucide-react";
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { useAskAi } from "../ai/useAskAi";
import {
  choiceOf,
  deleteBlock,
  deleteBlocks,
  duplicateBlocks,
  hasColors,
  holdsText,
  moveBlocks,
  nameOf,
  plainText,
  startUndoStep,
} from "../commands";
import { useHost } from "../host";
import { useChosen } from "../selection/BlockSelection";
import { blocksOf, choose } from "../selection/chosen";
import { ColorItems, MenuItem, TurnIntoItems, useMotionEditor, useParts } from "./menuItems";

/** Beside the block, level with its first line, whatever kind of block it is. */
const besideFirstLine = {
  name: "besideFirstLine",
  fn({ x, y, elements, rects }: SideMenuPosition) {
    const reference = elements.reference;
    const block = reference instanceof Element ? reference : reference.contextElement;
    const first = block?.querySelector(".bn-inline-content, td, th, hr");
    if (!block || !first) return {};
    const box = first.getBoundingClientRect();
    const style = getComputedStyle(first);
    const line = parseFloat(style.lineHeight) + 2 * parseFloat(style.paddingTop) || box.height;
    const middle = box.top + Math.min(line, box.height) / 2 - block.getBoundingClientRect().top;
    return { x: x - 14, y: y + middle - rects.floating.height / 2 };
  },
};

type SideMenuPosition = {
  x: number;
  y: number;
  elements: { reference: Element | { contextElement?: Element } };
  rects: { floating: { height: number } };
};

const sideMenuOptions = { useFloatingOptions: { middleware: [besideFirstLine] } };

function Submenu({
  icon,
  label,
  className,
  children,
}: {
  icon: ReactNode;
  label: string;
  className: string;
  children: ReactNode;
}) {
  const { Menu } = useParts().Generic;
  const portalElement = usePortalElement();
  return (
    <Menu.Root sub position="right" portalElement={portalElement}>
      <Menu.Trigger sub>
        <Menu.Item className="bn-menu-item" subTrigger icon={icon}>
          <span className="motion-menu-text">{label}</span>
          <ChevronRight className="motion-menu-more" aria-hidden="true" size={16} />
        </Menu.Item>
      </Menu.Trigger>
      <Menu.Dropdown sub className={`bn-menu-dropdown motion-menu ${className}`}>
        {children}
      </Menu.Dropdown>
    </Menu.Root>
  );
}

function SearchField({
  query,
  onChange,
  onKeyDown,
}: {
  query: string;
  onChange: (query: string) => void;
  onKeyDown: (event: KeyboardEvent<HTMLInputElement>) => void;
}) {
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => {
    // The menu focuses itself when it opens; typing should start in the field.
    const menu = field.current?.closest("[role=menu]");
    const focusField = () => field.current?.focus();
    focusField();
    menu?.addEventListener("focus", focusField);
    return () => menu?.removeEventListener("focus", focusField);
  }, []);
  return (
    <input
      ref={field}
      className="motion-menu-search"
      type="text"
      placeholder="Search actions…"
      aria-label="Search actions"
      autoComplete="off"
      spellCheck={false}
      value={query}
      onChange={(event) => onChange(event.target.value)}
      onKeyDown={onKeyDown}
    />
  );
}

function BlockMenu() {
  const { Menu } = useParts().Generic;
  const editor = useMotionEditor();
  const host = useHost();
  const askAi = useAskAi();
  const [query, setQuery] = useState("");
  const block = useExtensionState(SideMenuExtension, {
    editor,
    selector: (state) => (state ? editor.getBlock(state.blockId) : undefined),
  });
  const chosen = useChosen(editor);
  if (!block) return null;

  const { id } = block;
  // The menu of a selected block is for the whole selection.
  const several = chosen.length > 1 && chosen.includes(id) ? chosen : null;
  const ids = several ?? [id];
  const blocks = blocksOf(editor, ids);
  const change = (run: () => void) => () => {
    startUndoStep(editor);
    run();
  };
  const hasAi =
    askAi &&
    blocks.some(
      ({ type }) => holdsText(type) || type === "table" || (!several && type === "image"),
    );
  const actions = [
    ...(hasAi
      ? [
          {
            label: "Ask AI",
            icon: Sparkles,
            keys: formatKeyboardShortcut("Mod+J"),
            run: () => askAi({ blockIds: ids }),
          },
        ]
      : []),
    ...(host && !several && block.type !== "database"
      ? [
          {
            label: "Comment",
            icon: MessageSquareText,
            keys: undefined,
            run: () => host.comment(id, plainText(block)),
          },
        ]
      : []),
    {
      label: "Duplicate",
      icon: Copy,
      keys: formatKeyboardShortcut("Mod+D"),
      run: change(() => {
        const copies = duplicateBlocks(editor, ids);
        if (several) choose(editor, copies);
      }),
    },
    {
      label: "Move up",
      icon: ArrowUp,
      keys: formatKeyboardShortcut("Mod+Shift+↑"),
      run: change(() => moveBlocks(editor, ids, "up")),
    },
    {
      label: "Move down",
      icon: ArrowDown,
      keys: formatKeyboardShortcut("Mod+Shift+↓"),
      run: change(() => moveBlocks(editor, ids, "down")),
    },
    {
      label: "Delete",
      icon: Trash2,
      keys: "Del",
      run: change(() => (several ? deleteBlocks(editor, ids) : deleteBlock(editor, id))),
    },
  ];

  const wanted = query.trim().toLowerCase();
  const matching = (label: string) => label.toLowerCase().includes(wanted);
  const canTurnInto = blocks.some(({ type }) => holdsText(type));
  const canColor = blocks.some(hasColors);
  const target = several ?? id;
  const current = several ? undefined : choiceOf(block);

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    const press = (label: string) => {
      event.preventDefault();
      const items = event.currentTarget.closest("[role=menu]")?.querySelectorAll("[role=menuitem]");
      const item = [...(items ?? [])].find((item) => item.textContent?.startsWith(label));
      if (item instanceof HTMLElement) item.click();
    };
    if (event.key === "Enter" && wanted) press("");
    else if (event.key === "Delete" && !query) press("Delete");
    else if (event.key === "d" && (event.ctrlKey || event.metaKey)) press("Duplicate");
  };

  return (
    <Menu.Dropdown className="bn-menu-dropdown bn-drag-handle-menu motion-menu">
      {/* The block this menu belongs to stays marked while the menu is open. */}
      <style>
        {!several &&
          `.motion-editor .bn-block-outer[data-id="${CSS.escape(id)}"] > .bn-block { background-color: var(--motion-selected); }`}
      </style>
      <SearchField query={query} onChange={setQuery} onKeyDown={onKeyDown} />
      {wanted ? (
        <>
          {actions
            .filter(({ label }) => matching(label))
            .map(({ label, icon: Icon, keys, run }) => (
              <MenuItem
                key={label}
                icon={<Icon aria-hidden="true" size={20} />}
                keys={keys}
                run={run}
              >
                {label}
              </MenuItem>
            ))}
          {canTurnInto && (
            <TurnIntoItems current={current?.id} blockIds={target} matching={matching} />
          )}
          {canColor && <ColorItems blockIds={target} matching={matching} />}
          <p className="motion-menu-empty">No results</p>
        </>
      ) : (
        <>
          <Menu.Label>{several ? `${several.length} blocks` : nameOf(block)}</Menu.Label>
          {canTurnInto && (
            <Submenu
              icon={<Repeat2 aria-hidden="true" size={20} />}
              label="Turn into"
              className="motion-turn-menu"
            >
              <TurnIntoItems current={current?.id} blockIds={target} />
            </Submenu>
          )}
          {canColor && (
            <Submenu
              icon={<PaintRoller aria-hidden="true" size={20} />}
              label="Color"
              className="motion-color-menu"
            >
              <ColorItems blockIds={target} />
            </Submenu>
          )}
          {!several && <TableRowHeaderItem>Header row</TableRowHeaderItem>}
          {!several && <TableColumnHeaderItem>Header column</TableColumnHeaderItem>}
          {(canTurnInto || canColor || block.type === "table") && <Menu.Divider />}
          {actions.map(({ label, icon: Icon, keys, run }) => (
            <MenuItem
              key={label}
              icon={<Icon aria-hidden="true" size={20} />}
              keys={keys}
              run={run}
            >
              {label}
            </MenuItem>
          ))}
        </>
      )}
    </Menu.Dropdown>
  );
}

function BlockButtons() {
  return (
    <SideMenu>
      <AddBlockButton />
      <DragHandleButton dragHandleMenu={BlockMenu} />
    </SideMenu>
  );
}

/** With a mouse: + and ⋮⋮ beside the block under the pointer. */
export function BlockSideMenu() {
  return <SideMenuController sideMenu={BlockButtons} floatingUIOptions={sideMenuOptions} />;
}
