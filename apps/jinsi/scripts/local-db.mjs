// Runs a real PostgreSQL on port 5599 for local development (no Docker needed).
// Leave this terminal open; Ctrl+C stops it. Data lives in .local-db/
import EmbeddedPostgres from "embedded-postgres";
import { existsSync } from "node:fs";

const pg = new EmbeddedPostgres({
  databaseDir: ".local-db", user: "postgres", password: "postgres", port: 5599, persistent: true,
  initdbFlags: ["--encoding=UTF8", "--locale=C"],
});
const fresh = !existsSync(".local-db/PG_VERSION");
if (fresh) await pg.initialise();
await pg.start();
if (fresh) await pg.createDatabase("jinsi");
console.log("PostgreSQL ready: postgresql://postgres:postgres@localhost:5599/jinsi");
const stop = async () => { await pg.stop(); process.exit(0); };
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
setInterval(() => {}, 1 << 30);
