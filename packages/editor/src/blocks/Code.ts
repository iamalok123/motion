import { createCodeBlockSpec } from "@blocknote/core";

const ICONS = {
  down: '<path d="m6 9 6 6 6-6"/>',
  copy: '<rect width="13" height="13" x="8.5" y="8.5" rx="2.5"/><path d="M15.5 5.5V5A2.5 2.5 0 0 0 13 2.5H5A2.5 2.5 0 0 0 2.5 5v8A2.5 2.5 0 0 0 5 15.5h.5"/>',
  wrap: '<path d="M3 5.5h18M3 18.5h6M3 12h15a3.25 3.25 0 0 1 0 6.5h-4"/><path d="m16 16-2.5 2.5L16 21"/>',
  more: '<circle cx="5" cy="12" r="1.1"/><circle cx="12" cy="12" r="1.1"/><circle cx="19" cy="12" r="1.1"/>',
};

/** A name that `CodeControls` knows. */
export type CodeAction = "language" | "copy" | "wrap" | "more";

function button(action: CodeAction, label: string, icon: string) {
  const element = document.createElement("button");
  element.type = "button";
  element.dataset.code = action;
  element.ariaLabel = label;
  element.title = label;
  element.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${icon}</svg>`;
  return element;
}

const base = createCodeBlockSpec();
const drawCode = base.implementation.render as (this: never, ...args: never[]) => { dom: Node };

/** BlockNote's code block with Motion's buttons. Plain elements, so many blocks stay cheap. */
export const codeBlockSpec = {
  ...base,
  config: {
    ...base.config,
    propSchema: { ...base.config.propSchema, wrap: { default: false } },
  },
  implementation: {
    ...base.implementation,
    render(...args: never[]) {
      const view = drawCode.apply(this as never, args);
      const controls = document.createElement("div");
      controls.className = "motion-code-controls";
      controls.contentEditable = "false";
      controls.append(
        button("language", "Language", ICONS.down),
        button("copy", "Copy code", ICONS.copy),
        button("wrap", "Wrap lines", ICONS.wrap),
        button("more", "Code actions", ICONS.more),
      );
      (view.dom as HTMLElement).prepend(controls);
      return { ...view, stopEvent: (event: Event) => event.composedPath().includes(controls) };
    },
  },
} as unknown as CodeSpec;

type Base = typeof base;
type CodeSpec = Omit<Base, "config"> & {
  config: Omit<Base["config"], "propSchema"> & {
    propSchema: Base["config"]["propSchema"] & { readonly wrap: { default: boolean } };
  };
};
