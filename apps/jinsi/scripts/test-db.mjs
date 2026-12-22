// Creates/migrates the separate test database, then runs the integration tests.
// Default: the Lekha development PostgreSQL (port 5544), database jinsi_test, schema jinsi.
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
const env = { ...process.env, DATABASE_URL, TEST_DATABASE_URL: DATABASE_URL };
delete env.JINSI_DATABASE_URL;
const run = (c) => execSync(c, { stdio: "inherit", env });
run("node scripts/prisma.mjs migrate deploy");
run("npx vitest run tests/integration");
