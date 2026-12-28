import type { ReactNode } from "react";
import type { MotionBlock } from "../schema";
import "./ai.css";

type Styles = Record<string, unknown>;
type Inline = { type: string; text?: string; href?: string; styles?: Styles; content?: unknown };

/** Shows the number of a source, such as [1]. */
export type Cite = (number: number, key: string) => ReactNode;

const MARKS = [
  ["code", "code"],
  ["bold", "strong"],
  ["italic", "em"],
  ["strike", "s"],
  ["underline", "u"],
] as const;

function styled(text: ReactNode, styles: Styles = {}): ReactNode {
  return MARKS.reduce<ReactNode>(
    (inside, [style, Tag]) => (styles[style] ? <Tag>{inside}</Tag> : inside),
    text,
  );
}

function words(content: unknown, cite?: Cite): ReactNode {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return null;
  return (content as Inline[]).map((part, i) => {
    if (part.type === "link") {
      return (
        <a key={i} href={part.href} title={part.href} target="_blank" rel="noreferrer noopener">
          {words(part.content)}
        </a>
      );
    }
    const text = part.text ?? "";
    if (!cite || part.styles?.code) return <span key={i}>{styled(text, part.styles)}</span>;
    // Every second piece is a number.
    const pieces = text.split(/\[(\d{1,2})\]/);
    return (
      <span key={i}>
        {styled(
          pieces.map((piece, at) => (at % 2 ? cite(Number(piece), `${i}-${at}`) : piece)),
          part.styles,
        )}
      </span>
    );
  });
}

type Rows = { rows: { cells: (unknown[] | { content: unknown })[] }[]; headerRows?: number };

const LISTS: Partial<Record<MotionBlock["type"], "ul" | "ol">> = {
  bulletListItem: "ul",
  toggleListItem: "ul",
  checkListItem: "ul",
  numberedListItem: "ol",
};

function Block({ block, cite }: { block: MotionBlock; cite?: Cite }) {
  const text = words(block.content, cite);
  const inside = block.children.length > 0 && <Blocks blocks={block.children} cite={cite} />;
  switch (block.type) {
    case "heading": {
      const Tag = `h${block.props.level + 2}` as "h3" | "h4" | "h5";
      return <Tag>{text}</Tag>;
    }
    case "bulletListItem":
    case "numberedListItem":
    case "toggleListItem":
      return (
        <li>
          {text}
          {inside}
        </li>
      );
    case "checkListItem":
      return (
        <li className="is-check">
          <input type="checkbox" checked={block.props.checked} readOnly tabIndex={-1} />
          <span>{text}</span>
          {inside}
        </li>
      );
    case "quote":
      return <blockquote>{text}</blockquote>;
    case "codeBlock":
      return (
        <pre>
          <code>{text}</code>
        </pre>
      );
    case "divider":
      return <hr />;
    case "table": {
      const { rows, headerRows = 0 } = block.content as unknown as Rows;
      return (
        <div className="blocks-table">
          <table>
            <tbody>
              {rows.map((row, i) => (
                <tr key={i}>
                  {row.cells.map((cell, at) => {
                    const Cell = i < headerRows ? "th" : "td";
                    return (
                      <Cell key={at}>{words(Array.isArray(cell) ? cell : cell.content, cite)}</Cell>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    }
    default:
      return (
        <>
          <p>{text}</p>
          {inside}
        </>
      );
  }
}

function Blocks({ blocks, cite }: { blocks: MotionBlock[]; cite?: Cite }) {
  const groups: { list?: "ul" | "ol"; blocks: MotionBlock[] }[] = [];
  for (const block of blocks) {
    const list = LISTS[block.type];
    const last = groups.at(-1);
    if (list && last?.list === list) last.blocks.push(block);
    else groups.push({ list, blocks: [block] });
  }
  return groups.map(({ list: List, blocks }, i) => {
    const items = blocks.map((block, at) => <Block key={at} block={block} cite={cite} />);
    return List ? <List key={i}>{items}</List> : items;
  });
}

/** Blocks as plain, light text: for answers that are not in a page yet. */
export function BlocksText({ blocks, cite }: { blocks: MotionBlock[]; cite?: Cite }) {
  return (
    <div className="blocks-text">
      <Blocks blocks={blocks} cite={cite} />
    </div>
  );
}
