import { useEditorState } from "@blocknote/react";
import { TextSelection } from "prosemirror-state";
import { useEffect, useEffectEvent, useRef, type ClipboardEvent, type KeyboardEvent } from "react";
import { deleteBlocks, duplicateBlocks, holdsText, moveBlocks, startUndoStep } from "../commands";
import type { MotionEditorInstance } from "../schema";
import { useAskAi } from "../ai/useAskAi";
import { boxBetween, scrollSpeed, touched, type BlockBox, type Point } from "./boxes";
import { blocksOf, choose, chosenIn, spanWords, toClipboard, withWords } from "./chosen";

/** The mouse has to move this far, so that a click stays a click. */
const DRAG_DISTANCE = 4;

/** What reacts to a press itself. */
const CONTROLS =
  "button, a, input, textarea, select, label, img, video, iframe, nav, [role], [tabindex], [contenteditable]";
/** A press here belongs to the selection, and does not end it. */
const KEEPS = ".bn-side-menu, [role=menu], [role=dialog], dialog, .motion-chosen";

export const useChosen = (editor: MotionEditorInstance): readonly string[] =>
  useEditorState({ editor, selector: () => chosenIn(editor.prosemirrorState) });

/** Every block that can be seen, from top to bottom, as places inside the scrolled page. */
function measure(dom: Element, view: Element): BlockBox[] {
  const frame = view.getBoundingClientRect();
  const [x, y] = [view.scrollLeft - frame.left, view.scrollTop - frame.top];
  return [...dom.querySelectorAll<HTMLElement>(".bn-block-outer")].flatMap((block) => {
    const box = block.querySelector(".bn-block-content")?.getBoundingClientRect();
    // Inside a closed toggle.
    if (!box?.height) return [];
    return {
      id: block.dataset.id ?? "",
      left: box.left + x,
      right: box.right + x,
      top: box.top + y,
      bottom: box.bottom + y,
    };
  });
}

/** Whether a press here is beside the text, and not on something that uses it itself. */
function isBeside(event: PointerEvent, view: Element, dom: Element): boolean {
  const { target, clientX: x, clientY: y } = event;
  if (!(target instanceof Element) || !view.contains(target)) return false;
  // On the scroll bar.
  if (x >= view.getBoundingClientRect().left + view.clientWidth) return false;
  if (!dom.contains(target)) {
    const control = target.closest(CONTROLS);
    return !control || !view.contains(control) || control === view || control.contains(dom);
  }
  if (target.closest(".bn-block-content")) return false;
  const text = dom.querySelector(".bn-block-content")?.getBoundingClientRect();
  if (!text || x < text.left || x > text.right) return true;
  // Left of a block that is set in.
  const beside = document.elementFromPoint(text.right - 8, y)?.closest(".bn-block-content");
  return !!beside && beside.getBoundingClientRect().left > x;
}

type Drag = {
  /** Where it began: on the screen, and inside the scrolled page. */
  from: Point;
  start: Point;
  pointer: Point;
  boxes: BlockBox[];
  isMoving: boolean;
  frame: number;
  time: number;
};

/** Whole blocks: a drag beside the text selects them, and keys then work on all of them. */
export function BlockSelection({
  editor,
  isEditable,
}: {
  editor: MotionEditorInstance;
  isEditable: boolean;
}) {
  const chosen = useChosen(editor);
  const askAi = useAskAi();
  const layer = useRef<HTMLDivElement>(null);
  const marquee = useRef<HTMLDivElement>(null);
  /** Where Shift and an arrow or a click goes on from. */
  const range = useRef({ anchor: "", head: "" });
  const isAny = chosen.length > 0;

  // The keys go here instead of into the text.
  useEffect(() => {
    if (isAny) layer.current?.focus({ preventScroll: true });
  }, [isAny]);

  const visibleIds = () => {
    const { domElement } = editor;
    const view = domElement?.closest(".bn-scroll-container");
    return domElement && view ? measure(domElement, view).map((box) => box.id) : [];
  };
  const chooseTo = (head: string) => {
    const ids = visibleIds();
    const now = chosenIn(editor.prosemirrorState);
    if (!now.includes(range.current.anchor)) range.current.anchor = now[0] ?? head;
    const ends = [ids.indexOf(range.current.anchor), ids.indexOf(head)];
    range.current.head = head;
    choose(editor, ids.slice(Math.min(...ends), Math.max(...ends) + 1));
  };
  const show = (id: string) =>
    editor.domElement
      ?.querySelector(`.bn-block-outer[data-id="${CSS.escape(id)}"] .bn-block-content`)
      ?.scrollIntoView({ block: "nearest" });

  /** A click beside the text writes in that line. */
  const goTo = ({ x, y }: Point) => {
    const view = editor.prosemirrorView;
    const text = editor.domElement?.querySelector(".bn-block-content")?.getBoundingClientRect();
    if (!text || !isEditable) return;
    const left = Math.max(text.left + 6, Math.min(x, text.right - 6));
    const found = view.posAtCoords({ left, top: y });
    if (!found) return;
    const place = TextSelection.near(view.state.doc.resolve(found.pos));
    view.dispatch(view.state.tr.setSelection(place));
    view.focus();
  };

  const onPress = useEffectEvent((event: PointerEvent, view: HTMLElement, dom: HTMLElement) => {
    if (event.button !== 0 || event.pointerType === "touch") return null;
    const { target } = event;
    if (!(target instanceof Element) || target.closest(KEEPS)) return null;
    const now = chosenIn(editor.prosemirrorState);
    const block = dom.contains(target) && target.closest<HTMLElement>(".bn-block-outer");
    if (event.shiftKey && now.length && block) {
      chooseTo(block.dataset.id ?? "");
      return "taken";
    }
    if (now.length) choose(editor, []);
    if (event.shiftKey || !isBeside(event, view, dom)) return null;
    return "drag";
  });
  const onClick = useEffectEvent(goTo);
  const onChosen = useEffectEvent((ids: string[], isDown: boolean) => {
    const ends = isDown ? [ids[0], ids.at(-1)] : [ids.at(-1), ids[0]];
    range.current = { anchor: ends[0] ?? "", head: ends[1] ?? "" };
  });

  useEffect(() => {
    const dom = editor.domElement;
    const view = dom?.closest<HTMLElement>(".bn-scroll-container");
    if (!dom || !view) return;
    let drag: Drag | null = null;
    /** The press is ours, so the browser must not select words or move the caret. */
    let isTaken = false;

    const inPage = ({ x, y }: Point): Point => {
      const frame = view.getBoundingClientRect();
      return { x: x - frame.left + view.scrollLeft, y: y - frame.top + view.scrollTop };
    };

    const draw = () => {
      if (!drag?.isMoving || !marquee.current) return;
      const frame = view.getBoundingClientRect();
      const box = boxBetween(drag.start, inPage(drag.pointer));
      const ids = touched(drag.boxes, box);
      choose(editor, ids);
      onChosen(ids, drag.pointer.y >= drag.from.y);
      // Drawn on the screen, and cut off where the page ends.
      const left = Math.max(frame.left, box.left + frame.left - view.scrollLeft);
      const top = Math.max(frame.top, box.top + frame.top - view.scrollTop);
      const right = Math.min(
        frame.left + view.clientWidth,
        box.right + frame.left - view.scrollLeft,
      );
      const bottom = Math.min(frame.bottom, box.bottom + frame.top - view.scrollTop);
      Object.assign(marquee.current.style, {
        left: `${left}px`,
        top: `${top}px`,
        width: `${Math.max(0, right - left)}px`,
        height: `${Math.max(0, bottom - top)}px`,
      });
      marquee.current.hidden = false;
    };

    /** Runs every frame, so the page goes on moving while the mouse is still. */
    const follow = (time: number) => {
      if (!drag) return;
      const { top, bottom } = view.getBoundingClientRect();
      const speed = scrollSpeed(drag.pointer.y, drag.from.y, top, bottom);
      if (speed) view.scrollTop += (speed * Math.min(time - drag.time, 50)) / 1000;
      drag.time = time;
      draw();
      drag.frame = requestAnimationFrame(follow);
    };

    // Images that load and closed parts that open move the blocks.
    const observer = new ResizeObserver(() => {
      if (drag?.isMoving) drag.boxes = measure(dom, view);
    });

    const begin = (pointerId: number) => {
      if (!drag) return;
      drag.isMoving = true;
      drag.boxes = measure(dom, view);
      drag.time = performance.now();
      view.setPointerCapture(pointerId);
      view.dataset.selecting = "true";
      getSelection()?.removeAllRanges();
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
      observer.observe(dom);
      drag.frame = requestAnimationFrame(follow);
    };

    const end = () => {
      if (!drag) return;
      cancelAnimationFrame(drag.frame);
      observer.disconnect();
      drag = null;
      delete view.dataset.selecting;
      if (marquee.current) marquee.current.hidden = true;
    };

    const onPointerDown = (event: PointerEvent) => {
      isTaken = false;
      if (drag) return;
      const answer = onPress(event, view, dom);
      isTaken = answer !== null;
      if (answer !== "drag") return;
      const from = { x: event.clientX, y: event.clientY };
      drag = {
        from,
        pointer: from,
        start: inPage(from),
        boxes: [],
        isMoving: false,
        frame: 0,
        time: 0,
      };
    };
    const onMouseDown = (event: MouseEvent) => {
      if (isTaken) event.preventDefault();
    };
    const onPointerMove = (event: PointerEvent) => {
      if (!drag) return;
      drag.pointer = { x: event.clientX, y: event.clientY };
      const { from, pointer } = drag;
      const distance = Math.hypot(pointer.x - from.x, pointer.y - from.y);
      if (!drag.isMoving && distance >= DRAG_DISTANCE) begin(event.pointerId);
    };
    const onPointerUp = (event: PointerEvent) => {
      if (!drag) return;
      drag.pointer = { x: event.clientX, y: event.clientY };
      const { isMoving, from } = drag;
      draw();
      end();
      if (!isMoving) {
        if (event.target instanceof Node && dom.contains(event.target)) onClick(from);
        else if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
        return;
      }
      // Below the text, a click would add a line.
      const stop = (click: MouseEvent) => {
        click.stopPropagation();
        click.preventDefault();
      };
      window.addEventListener("click", stop, { capture: true, once: true });
      setTimeout(() => window.removeEventListener("click", stop, true));
    };
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (!drag?.isMoving || event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      end();
      choose(editor, []);
    };
    // The whole selection goes along when one of its blocks is dragged by its handle.
    const onDragStart = (event: DragEvent) => {
      const now = chosenIn(editor.prosemirrorState);
      if (now.length < 2 || !(event.target instanceof Element)) return;
      if (event.target.closest(".bn-side-menu")) spanWords(editor, now);
    };

    document.addEventListener("pointerdown", onPointerDown, true);
    view.addEventListener("mousedown", onMouseDown, true);
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    window.addEventListener("pointercancel", end);
    window.addEventListener("blur", end);
    window.addEventListener("keydown", onKey, true);
    view.addEventListener("dragstart", onDragStart, true);
    return () => {
      end();
      document.removeEventListener("pointerdown", onPointerDown, true);
      view.removeEventListener("mousedown", onMouseDown, true);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("pointercancel", end);
      window.removeEventListener("blur", end);
      window.removeEventListener("keydown", onKey, true);
      view.removeEventListener("dragstart", onDragStart, true);
    };
  }, [editor]);

  const change = (run: () => void) => {
    startUndoStep(editor);
    run();
  };
  const remove = () => {
    change(() => deleteBlocks(editor, chosen));
    editor.focus();
  };

  const step = (by: 1 | -1, isExtending: boolean) => {
    const ids = visibleIds();
    const covers = (id: string) =>
      chosen.some(
        (outer) =>
          outer === id ||
          !!editor.domElement?.querySelector(
            `[data-id="${CSS.escape(outer)}"] [data-id="${CSS.escape(id)}"]`,
          ),
      );
    if (isExtending) {
      const known = ids.indexOf(range.current.head);
      const at = known < 0 ? ids.indexOf(chosen.at(by > 0 ? -1 : 0) ?? "") : known;
      const next = ids[at + by];
      if (!next) return;
      chooseTo(next);
      show(next);
      return;
    }
    let at = ids.indexOf(chosen.at(by > 0 ? -1 : 0) ?? "") + by;
    while (by > 0 && ids[at] !== undefined && covers(ids[at] ?? "")) at++;
    const next = ids[at];
    if (!next) return;
    range.current = { anchor: next, head: next };
    choose(editor, [next]);
    show(next);
  };

  const write = () => {
    const last = blocksOf(editor, chosen).at(-1);
    if (!last || !isEditable || !(holdsText(last.type) || last.type === "table")) return;
    editor.setTextCursorPosition(last, "end");
    editor.focus();
  };

  const COMMANDS: Record<string, () => void> = {
    Backspace: remove,
    Delete: remove,
    Enter: write,
    Tab: () => change(() => withWords(editor, chosen, () => editor.nestBlock())),
    "Shift+Tab": () => change(() => withWords(editor, chosen, () => editor.unnestBlock())),
    "Mod+d": () => change(() => choose(editor, duplicateBlocks(editor, chosen))),
    "Mod+Shift+ArrowUp": () => change(() => moveBlocks(editor, chosen, "up")),
    "Mod+Shift+ArrowDown": () => change(() => moveBlocks(editor, chosen, "down")),
    "Mod+z": () => editor.undo(),
    "Mod+Shift+z": () => editor.redo(),
    "Mod+y": () => editor.redo(),
    ...(askAi && { "Mod+j": () => askAi({ blockIds: chosen }) }),
  };
  const STYLES: Record<string, object> = {
    "Mod+b": { bold: true },
    "Mod+i": { italic: true },
    "Mod+u": { underline: true },
    "Mod+Shift+s": { strike: true },
    "Mod+e": { code: true },
  };

  const onKeyDown = (event: KeyboardEvent) => {
    const { shiftKey, key } = event;
    const letter = key.length === 1 ? key.toLowerCase() : key;
    const isMod = event.ctrlKey || event.metaKey;
    const name = `${isMod ? "Mod+" : ""}${shiftKey ? "Shift+" : ""}${letter}`;
    const style = STYLES[name];
    if (key === "Escape") choose(editor, []);
    else if (name === "Mod+a") choose(editor, visibleIds());
    else if (!isMod && (key === "ArrowUp" || key === "ArrowDown")) {
      step(key === "ArrowDown" ? 1 : -1, shiftKey);
    } else if (isEditable && style) {
      change(() => withWords(editor, chosen, () => editor.toggleStyles(style)));
    } else if (isEditable && COMMANDS[name]) COMMANDS[name]();
    else return;
    event.preventDefault();
    event.stopPropagation();
  };

  const onCopy = (event: ClipboardEvent) => {
    for (const [type, data] of Object.entries(toClipboard(editor, chosen))) {
      event.clipboardData.setData(type, data);
    }
    event.preventDefault();
  };
  const onPaste = (event: ClipboardEvent) => {
    event.preventDefault();
    const last = chosen.at(-1);
    if (!last || !isEditable) return;
    startUndoStep(editor);
    const [line] = editor.insertBlocks([{ type: "paragraph" }], last, "after");
    if (line) editor.setTextCursorPosition(line);
    editor.focus();
    const { clipboardData } = event.nativeEvent;
    editor.domElement?.dispatchEvent(
      new window.ClipboardEvent("paste", { clipboardData, bubbles: true, cancelable: true }),
    );
  };

  return (
    <>
      <div
        ref={layer}
        className="motion-chosen"
        tabIndex={-1}
        role="group"
        aria-label={`${chosen.length} selected ${chosen.length === 1 ? "block" : "blocks"}`}
        onKeyDown={isAny ? onKeyDown : undefined}
        onCopy={isAny ? onCopy : undefined}
        onCut={
          isAny
            ? (event) => {
                onCopy(event);
                if (isEditable) remove();
              }
            : undefined
        }
        onPaste={isAny ? onPaste : undefined}
      />
      <div ref={marquee} className="motion-marquee" aria-hidden="true" hidden />
    </>
  );
}
