// The one place that decides which database and schema Jinsi Khata uses.
// Jinsi shares the Lekha database (DATABASE_URL); its tables live in their own schema, "jinsi".
import { readFileSync } from "node:fs";

/** @param {string} url @param {string} schema */
const withSchema = (url, schema) => {
  const u = new URL(url);
  u.searchParams.set("schema", schema);
  return u.toString();
};

/**
 * URL the app uses at run time: JINSI_DATABASE_URL if given, otherwise DATABASE_URL with ?schema=jinsi.
 * @param {Record<string, string | undefined>} env
 * @returns {string}
 */
export function jinsiDbUrl(env) {
  if (env.JINSI_DATABASE_URL) return env.JINSI_DATABASE_URL;
  const url = env.DATABASE_URL || fromEnvFiles();
  if (!url) throw new Error("DATABASE_URL is not set: use the same database as the Lekha system.");
  return withSchema(url, "jinsi");
}

/** Scripts run outside Next (seed, tests) have no .env loaded: read apps/jinsi/.env, else the Lekha one. */
function fromEnvFiles() {
  for (const file of [".env", "../server/.env"]) {
    try {
      const m = readFileSync(file, "utf8").match(/^\s*DATABASE_URL\s*=\s*"?([^"\r\n]+)"?/m);
      if (m) return m[1];
    } catch { /* no such file */ }
  }
  return undefined;
}

/**
 * URL for migrations: a direct (unpooled) connection when one is given, in the same schema.
 * @param {Record<string, string | undefined>} env
 * @returns {string}
 */
export function jinsiDirectUrl(env) {
  if (env.JINSI_DIRECT_URL) return env.JINSI_DIRECT_URL;
  const direct = env.DIRECT_URL || env.DATABASE_URL_UNPOOLED || env.POSTGRES_URL_NON_POOLING;
  const schema = new URL(jinsiDbUrl(env)).searchParams.get("schema") ?? "jinsi";
  return direct ? withSchema(direct, schema) : jinsiDbUrl(env);
}
