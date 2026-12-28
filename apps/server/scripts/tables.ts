// Prints the tables that accounts need: node scripts/tables.ts > migrations/0001_accounts.sql
import { DatabaseSync } from "node:sqlite";
import { getMigrations } from "better-auth/db/migration";
import { authOptions } from "../src/options.ts";

const options = authOptions({
  origin: "http://localhost",
  secret: "only-for-making-the-tables-0123456789",
  google: { clientId: "x", clientSecret: "x" },
  hasEmail: true,
  send: () => Promise.resolve(),
});
const { compileMigrations } = await getMigrations({
  ...options,
  database: new DatabaseSync(":memory:"),
});
console.log(await compileMigrations());
console.log(
  '\ncreate table "workspace" ("id" text not null primary key, "ownerId" text not null unique);',
);
