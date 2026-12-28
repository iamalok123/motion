type Node = {
  type?: string;
  text?: string;
  content?: unknown;
  children?: unknown;
  rows?: unknown;
  cells?: unknown;
};

/** The words of a page as plain text, for search and counting. */
export function wordsOf(blocks: unknown): string {
  const lines: string[] = [];
  const inline = (value: unknown): string => {
    if (typeof value === "string") return value;
    if (Array.isArray(value)) return value.map(inline).join("");
    const node = value as Node | null;
    return node ? (node.text ?? inline(node.content ?? "")) : "";
  };
  const visit = (list: unknown) => {
    if (!Array.isArray(list)) return;
    for (const block of list as Node[]) {
      const table = block.content as Node | undefined;
      if (Array.isArray(table?.rows)) {
        for (const row of table.rows as Node[]) {
          lines.push((row.cells as unknown[]).map(inline).join(" "));
        }
      } else {
        const text = inline(block.content ?? "");
        if (text) lines.push(text);
      }
      visit(block.children);
    }
  };
  visit(blocks);
  return lines.join("\n");
}
