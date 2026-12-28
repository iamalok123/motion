import { DatabaseSync } from "node:sqlite";
import type { Sql } from "../src/log";

/** The same database engine as a Durable Object, in memory. */
export function memorySql(): Sql {
  const db = new DatabaseSync(":memory:");
  return {
    all: <Row>(query: string, ...values: (string | number | null | ArrayBuffer)[]) => {
      const given = values.map((value) =>
        value instanceof ArrayBuffer ? new Uint8Array(value) : value,
      );
      const rows = db.prepare(query).all(...given) as Record<string, unknown>[];
      for (const row of rows) {
        if (row.data instanceof Uint8Array) row.data = Uint8Array.from(row.data).buffer;
      }
      return rows as Row[];
    },
    atOnce: (run) => {
      db.exec("BEGIN");
      try {
        const result = run();
        db.exec("COMMIT");
        return result;
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
    },
  };
}
