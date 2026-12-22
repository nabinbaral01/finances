// Creates/migrates the separate test database, then runs the integration tests.
import { execSync } from "node:child_process";
const DATABASE_URL = process.env.TEST_DATABASE_URL ?? "postgresql://postgres:postgres@localhost:5599/jinsi_test";
const run = (c) => execSync(c, { stdio: "inherit", env: { ...process.env, DATABASE_URL } });
run("npx prisma migrate deploy");
run("npx vitest run tests/integration");
