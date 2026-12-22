// Creates/migrates the separate test database, then runs the integration tests.
// Default: the Lekha development PostgreSQL (port 5544), database jinsi_test. Like the real system it holds
// both: Lekha in public (migrated and seeded here, for budget and payment requests) and Jinsi in "jinsi".
import { execSync } from "node:child_process";
import { PrismaClient } from "@prisma/client";
const root = process.env.TEST_PG_ROOT ?? "postgresql://postgres:postgres@localhost:5544";
const DATABASE_URL = process.env.TEST_DATABASE_URL ?? `${root}/jinsi_test`;
if (!process.env.TEST_DATABASE_URL) {
  const p = new PrismaClient({ datasourceUrl: `${root}/postgres` });
  const [{ n }] = await p.$queryRawUnsafe("SELECT count(*)::int n FROM pg_database WHERE datname = 'jinsi_test'");
  if (!n) await p.$executeRawUnsafe("CREATE DATABASE jinsi_test ENCODING 'UTF8' TEMPLATE template0");
  await p.$disconnect();
}
const env = { ...process.env, DATABASE_URL, TEST_DATABASE_URL: DATABASE_URL, SEED_ADMIN_PASSWORD: "Test12345" };
delete env.JINSI_DATABASE_URL;
const run = (c, cwd = ".") => execSync(c, { stdio: "inherit", env, cwd });
run("npx prisma migrate deploy", "../server");
run("npx ts-node --transpile-only prisma/seed.ts", "../server");
run("node scripts/prisma.mjs migrate deploy");
run("npx vitest run tests/integration");
