// Runs the Prisma CLI against the shared database, in the "jinsi" schema:
//   node scripts/prisma.mjs migrate deploy
// Reads DATABASE_URL from the environment, or from apps/jinsi/.env, else apps/server/.env (the Lekha one).
import { execSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { jinsiDbUrl, jinsiDirectUrl } from "./db-url.mjs";

const env = { ...process.env };
for (const file of [".env", "../server/.env"]) {
  if (env.DATABASE_URL || env.JINSI_DATABASE_URL) break;
  if (existsSync(file)) Object.assign(env, { ...parseEnv(readFileSync(file, "utf8")), ...process.env });
}
const args = process.argv.slice(2);
const migrating = args[0] === "migrate" || args[0] === "db";
// Migrations need a direct (unpooled) connection: poolers do not support Prisma Migrate's advisory locks.
env.JINSI_DATABASE_URL = migrating ? jinsiDirectUrl(env) : jinsiDbUrl(env);
execSync(`npx prisma ${args.join(" ")}`, { stdio: "inherit", env });
