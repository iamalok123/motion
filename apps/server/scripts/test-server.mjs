// Starts a server with empty storage for the browser tests, and keeps its emails in a file.
import { execSync, spawn } from "node:child_process";
import { createWriteStream, mkdirSync, rmSync } from "node:fs";
import { fileURLToPath } from "node:url";

process.chdir(fileURLToPath(new URL("..", import.meta.url)));
const folder = ".wrangler/test";
rmSync(folder, { recursive: true, force: true });
mkdirSync(folder, { recursive: true });
const env = { ...process.env, CI: "1", WRANGLER_SEND_METRICS: "false" };
const wrangler = "node node_modules/wrangler/bin/wrangler.js";
execSync(`${wrangler} d1 migrations apply motion --local --persist-to ${folder}`, { env });

const [command, ...rest] = wrangler.split(" ");
const server = spawn(
  command,
  [...rest, "dev", "--persist-to", folder, "--show-interactive-dev-session=false"],
  { env, stdio: ["ignore", "pipe", "pipe"] },
);
const log = createWriteStream(`${folder}/output.txt`);
server.stdout.pipe(log);
server.stderr.pipe(log);
server.on("exit", (code) => process.exit(code ?? 1));
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => server.kill());
