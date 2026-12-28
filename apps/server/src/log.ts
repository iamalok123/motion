import {
  applyPatch,
  fromBase64,
  isGoodChange,
  isPageKey,
  keyOf,
  toBase64,
  type Change,
  type Fields,
  type FromServer,
  type Key,
  type Refusal,
  type SharedRecord,
} from "@motion/core";
import { applyUpdate, Doc, encodeStateAsUpdate, mergeUpdates } from "@motion/core/text";

type Value = string | number | null | ArrayBuffer;
/** The part of a Durable Object's storage that is used here, so that tests can bring their own. */
export type Sql = {
  all<Row>(query: string, ...values: Value[]): Row[];
  /** All of it is stored, or none. */
  atOnce<T>(run: () => T): T;
};

/** One row can hold 2 MB. */
const PART = 1_500_000;
/** After this many pieces, the text of a page becomes one piece again. */
const PIECES = 100;
/** How long a change is remembered, to notice when it is sent twice. */
const REMEMBERED = 30 * 24 * 60 * 60 * 1000;

const placed = ({ position = "i" }: Fields): Fields => ({ parentId: null, position });

/**
 * Everything in one workspace, as one numbered history. A device that says which number it has
 * gets all that is newer.
 */
export class WorkspaceLog {
  constructor(
    private sql: Sql,
    private now: () => number = Date.now,
  ) {
    const tables = [
      `CREATE TABLE IF NOT EXISTS counter (id INTEGER PRIMARY KEY CHECK (id = 1), seq INTEGER NOT NULL)`,
      `CREATE TABLE IF NOT EXISTS records (key TEXT PRIMARY KEY, seq INTEGER NOT NULL, fields TEXT) WITHOUT ROWID`,
      `CREATE INDEX IF NOT EXISTS records_seq ON records (seq)`,
      `CREATE TABLE IF NOT EXISTS applied (tx TEXT PRIMARY KEY, seq INTEGER NOT NULL, at INTEGER NOT NULL) WITHOUT ROWID`,
      `CREATE TABLE IF NOT EXISTS texts (page TEXT NOT NULL, seq INTEGER NOT NULL, part INTEGER NOT NULL, data BLOB NOT NULL, PRIMARY KEY (page, seq, part)) WITHOUT ROWID`,
      `CREATE INDEX IF NOT EXISTS texts_seq ON texts (seq)`,
      `INSERT OR IGNORE INTO counter (id, seq) VALUES (1, 0)`,
    ];
    for (const table of tables) sql.all(table);
  }

  seq(): number {
    return this.sql.all<{ seq: number }>("SELECT seq FROM counter")[0]?.seq ?? 0;
  }

  private next(): number {
    const seq = this.seq() + 1;
    this.sql.all("UPDATE counter SET seq = ?", seq);
    return seq;
  }

  /** A record's values, null when it was deleted for good, or undefined when it never was. */
  private read(key: Key): Fields | null | undefined {
    const [row] = this.sql.all<{ fields: string | null }>(
      "SELECT fields FROM records WHERE key = ?",
      key,
    );
    return row && (row.fields === null ? null : (JSON.parse(row.fields) as Fields));
  }

  private write(key: Key, fields: Fields | null, seq: number) {
    this.sql.all(
      "INSERT INTO records (key, seq, fields) VALUES (?1, ?2, ?3) ON CONFLICT (key) DO UPDATE SET seq = ?2, fields = ?3",
      key,
      seq,
      fields && JSON.stringify(fields),
    );
  }

  private parentOf(fields: Fields | null | undefined): Key | null {
    const parent = fields?.parentId;
    return typeof parent === "string" ? keyOf("page", parent) : null;
  }

  /** Whether this page would be somewhere inside itself. */
  private isLoop(key: Key, fields: Fields): boolean {
    const seen = new Set<Key>([key]);
    for (let at = this.parentOf(fields); at !== null; at = this.parentOf(this.read(at))) {
      if (seen.has(at)) return true;
      seen.add(at);
    }
    return false;
  }

  /**
   * Applies changes that belong together. `tell` is for the other devices; `answer` is for the one
   * that sent them.
   */
  change(
    tx: string,
    changes: unknown[],
  ): {
    answer: Extract<FromServer, { type: "ack" }>;
    tell: Extract<FromServer, { type: "records" }> | null;
  } {
    return this.sql.atOnce(() => {
      const [known] = this.sql.all<{ seq: number }>("SELECT seq FROM applied WHERE tx = ?", tx);
      if (known) {
        // The first answer got lost. Until this one, the device puts its change on top of
        // everything, so it has to hear what was changed after it.
        const records = changes.filter(isGoodChange).flatMap(({ key }): SharedRecord[] => {
          const fields = this.read(key);
          return fields === undefined ? [] : [fields ? { key, fields } : { key, isGone: true }];
        });
        return { answer: { type: "ack", tx, seq: known.seq, records }, tell: null };
      }

      const seq = this.next();
      const refused: Key[] = [];
      const touched = new Map<Key, SharedRecord>();
      const differs = new Set<Key>();
      const store = (key: Key, fields: Fields | null) => {
        this.write(key, fields, seq);
        touched.set(key, fields ? { key, fields } : { key, isGone: true });
      };

      const good = changes.filter((change): change is Change => {
        if (isGoodChange(change)) return true;
        const key = (change as { key?: unknown } | null)?.key;
        if (typeof key === "string") refused.push(key as Key);
        return false;
      });
      for (const change of good) {
        const { key } = change;
        const before = this.read(key);
        if ("isGone" in change) {
          if (before !== null) store(key, null);
          if (isPageKey(key)) this.sql.all("DELETE FROM texts WHERE page = ?", key.slice(5));
        } else if (before === null) {
          touched.set(key, { key, isGone: true });
          differs.add(key);
        } else store(key, applyPatch(before ?? {}, change.patch));
      }

      // What a device could not know: that a page was deleted, or moved, somewhere else.
      const fix = (key: Key, fields: Fields) => {
        store(key, fields);
        differs.add(key);
      };
      for (const change of good) {
        const { key } = change;
        if (!isPageKey(key)) continue;
        if ("isGone" in change) {
          const inside = this.sql.all<{ key: Key }>(
            "SELECT key FROM records WHERE json_extract(fields, '$.parentId') = ?",
            key.slice(5),
          );
          for (const child of inside) {
            const fields = this.read(child.key);
            if (fields) fix(child.key, { ...fields, ...placed(fields) });
          }
          continue;
        }
        const fields = this.read(key);
        if (!fields) continue;
        const parent = this.parentOf(fields);
        const isLost = parent !== null && this.read(parent) === null;
        if (isLost || this.isLoop(key, fields)) fix(key, { ...fields, ...placed(fields) });
      }

      const at = this.now();
      this.sql.all("INSERT INTO applied (tx, seq, at) VALUES (?, ?, ?)", tx, seq, at);
      if (seq % 500 === 0) this.sql.all("DELETE FROM applied WHERE at < ?", at - REMEMBERED);
      const records = [...touched.values()].filter((record) => differs.has(record.key));
      return {
        answer: {
          type: "ack",
          tx,
          seq,
          ...(records.length && { records }),
          ...(refused.length && { refused }),
        },
        tell: { type: "records", seq, records: [...touched.values()] },
      };
    });
  }

  private piecesOf(page: string, after = 0): { seq: number; data: Uint8Array }[] {
    const rows = this.sql.all<{ seq: number; data: ArrayBuffer }>(
      "SELECT seq, data FROM texts WHERE page = ? AND seq > ? ORDER BY seq, part",
      page,
      after,
    );
    const pieces = new Map<number, Uint8Array[]>();
    for (const { seq, data } of rows) {
      pieces.set(seq, [...(pieces.get(seq) ?? []), new Uint8Array(data)]);
    }
    return [...pieces].map(([seq, parts]) => {
      const data = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
      let at = 0;
      for (const part of parts) {
        data.set(part, at);
        at += part.length;
      }
      return { seq, data };
    });
  }

  private addPiece(page: string, seq: number, data: Uint8Array) {
    for (let part = 0; part * PART < data.length || part === 0; part++) {
      const bytes = data.slice(part * PART, (part + 1) * PART);
      this.sql.all(
        "INSERT INTO texts (page, seq, part, data) VALUES (?, ?, ?, ?)",
        page,
        seq,
        part,
        bytes.buffer,
      );
    }
  }

  private together(pieces: Uint8Array[]): Uint8Array {
    const doc = new Doc();
    for (const piece of pieces) applyUpdate(doc, piece);
    return encodeStateAsUpdate(doc);
  }

  /** Stores part of a page's text. Returns its number, or why it was refused. */
  text(page: string, data: string): { seq: number } | { why: Refusal } {
    const fields = this.read(keyOf("page", page));
    // A deleted page takes no more text. One that never was is a mistake of the app.
    if (!fields) return { why: "missing" };
    let bytes: Uint8Array;
    try {
      bytes = fromBase64(data);
      // One damaged piece would keep every device from opening the page.
      this.together([bytes]);
    } catch {
      return { why: "invalid" };
    }
    return this.sql.atOnce(() => {
      const seq = this.next();
      const [count] = this.sql.all<{ pieces: number }>(
        "SELECT count(*) AS pieces FROM texts WHERE page = ?",
        page,
      );
      if ((count?.pieces ?? 0) >= PIECES) {
        const all = [...this.piecesOf(page).map((piece) => piece.data), bytes];
        this.sql.all("DELETE FROM texts WHERE page = ?", page);
        this.addPiece(page, seq, this.together(all));
      } else this.addPiece(page, seq, bytes);
      return { seq };
    });
  }

  /** Everything after `since`, a message at a time, ending with "ready". */
  *missed(since: number): Generator<FromServer> {
    const rows = this.sql.all<{ key: Key; fields: string | null }>(
      "SELECT key, fields FROM records WHERE seq > ? ORDER BY seq",
      since,
    );
    for (let i = 0; i < rows.length; i += 200) {
      const records = rows
        .slice(i, i + 200)
        .map(({ key, fields }): SharedRecord =>
          fields === null ? { key, isGone: true } : { key, fields: JSON.parse(fields) as Fields },
        );
      yield { type: "records", records };
    }
    const pages = this.sql.all<{ page: string }>(
      "SELECT page FROM texts WHERE seq > ? GROUP BY page ORDER BY max(seq)",
      since,
    );
    for (const { page } of pages) {
      const pieces = this.piecesOf(page, since).map((piece) => piece.data);
      const data = pieces.length === 1 && pieces[0] ? pieces[0] : mergeUpdates(pieces);
      yield { type: "text", page, data: toBase64(data) };
    }
    yield { type: "ready", seq: this.seq() };
  }
}
