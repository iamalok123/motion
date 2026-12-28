import type { MouseEvent, PointerEvent } from "react";

const keepFocus = (event: MouseEvent | PointerEvent) => event.preventDefault();

/** Spread on a control so that pressing it keeps the text selection and keyboard. */
export const keepsKeyboard = { onPointerDown: keepFocus, onMouseDown: keepFocus };
