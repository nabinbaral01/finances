// Full browser test in its own database (jinsi_e2e) and build folder, on port 3100.
// Needs `npm run db:local` running. Screenshots and PDFs go to ./shots (or $OUT).
import { execSync, spawn } from "node:child_process";
import { PrismaClient } from "@prisma/client";
const root = "postgresql://postgres:postgres@localhost:5599";
const env = { ...process.env, DATABASE_URL: `${root}/jinsi_e2e`, NEXTAUTH_URL: "http://localhost:3100", NEXT_DIST_DIR: ".next-e2e" };
const p = new PrismaClient({ datasourceUrl: `${root}/postgres` });
await p.$executeRawUnsafe("DROP DATABASE IF EXISTS jinsi_e2e WITH (FORCE)");
await p.$executeRawUnsafe("CREATE DATABASE jinsi_e2e");
await p.$disconnect();
const run = (c) => execSync(c, { stdio: "inherit", env });
run("npx prisma migrate deploy");
run("npx tsx prisma/seed.ts");
if (!process.argv.includes("--no-build")) run("npx next build");
const server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", "3100"], { env, stdio: "inherit" });
try {
  for (let i = 0; i < 60; i++) { if (await fetch("http://localhost:3100/login").then((r) => r.ok, () => false)) break; await new Promise((r) => setTimeout(r, 500)); }
  run("node tests/e2e/smoke.mjs");
} finally { server.kill(); }
