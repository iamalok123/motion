import type { MotionEditorInstance } from "@motion/editor";
import { useEffect, useState } from "react";

type Heading = { id: string; level: number; text: string };

function headingsOf(editor: MotionEditorInstance): Heading[] {
  const found: Heading[] = [];
  editor.prosemirrorState.doc.descendants((node, _pos, parent) => {
    if (node.type.name === "heading" && node.textContent) {
      const id = parent?.attrs.id as string;
      found.push({ id, level: node.attrs.level as number, text: node.textContent });
    }
    return !node.isTextblock;
  });
  return found;
}

/** Short lines at the right edge, one for each heading. They open into a list. */
export function Outline({ editor }: { editor: MotionEditorInstance }) {
  const [headings, setHeadings] = useState(() => headingsOf(editor));
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const refresh = () => {
      timer = undefined;
      const next = headingsOf(editor);
      setHeadings((now) => (JSON.stringify(now) === JSON.stringify(next) ? now : next));
    };
    const stop = editor.onChange(() => {
      timer ??= setTimeout(refresh, 400);
    });
    return () => {
      clearTimeout(timer);
      stop();
    };
  }, [editor]);
  if (headings.length < 2) return null;
  return (
    <nav className="outline" aria-label="Headings on this page">
      <div className="outline-lines" aria-hidden="true">
        {headings.slice(0, 40).map(({ id, level }) => (
          <i key={id} data-level={level} />
        ))}
      </div>
      <div className="outline-list popup">
        {headings.map(({ id, level, text }) => (
          <button
            key={id}
            type="button"
            className="menu-row"
            style={{ paddingLeft: 8 + (level - 1) * 12 }}
            onClick={() =>
              document
                .querySelector(`.page-view:not([hidden]) [data-id="${CSS.escape(id)}"]`)
                ?.scrollIntoView({ behavior: "smooth", block: "start" })
            }
          >
            <span className="menu-label">{text}</span>
          </button>
        ))}
      </div>
    </nav>
  );
}
