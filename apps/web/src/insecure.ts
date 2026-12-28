/** On addresses without https, browsers also leave out the clipboard. See index.html. */
if (!("clipboard" in navigator) || !navigator.clipboard) {
  const writeText = async (text: string) => {
    const field = document.createElement("textarea");
    field.value = text;
    field.style.cssText = "position: fixed; opacity: 0";
    // Inside an open window, because nothing outside it can be selected.
    const before = document.activeElement;
    (before?.closest("dialog, [popover]") ?? document.body).append(field);
    field.select();
    const isCopied = document.execCommand("copy");
    field.remove();
    if (before instanceof HTMLElement) before.focus();
    if (!isCopied) throw new Error("The browser did not allow copying");
  };
  Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
}

export {};
