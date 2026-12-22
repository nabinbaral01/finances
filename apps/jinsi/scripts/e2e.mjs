// Full browser test of the whole site in its own database (finance_e2e) and build folder:
// Lekha (apps/server, built) on :3100 forwarding /jinsi to Jinsi Khata on 127.0.0.1:3101.
// Needs the development PostgreSQL on 5544 (apps/server: npm run db:dev) and Lekha built
// (npm run build:all in the main folder). Screenshots and PDFs go to ./shots (or $OUT).
import { execSync, spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";
import bcrypt from "bcryptjs";
import { PrismaClient } from "@prisma/client";

const root = "postgresql://postgres:postgres@localhost:5544";
const DATABASE_URL = `${root}/finance_e2e`, PW = process.env.SEED_PASSWORD ?? "Jinsi@12345";
const server = join("..", "server");
if (!existsSync(join(server, "dist", "main.js")) || !existsSync(join("..", "web", "dist", "index.html"))) throw new Error("Build Lekha first: npm run build:all (main folder)");

const p = new PrismaClient({ datasourceUrl: `${root}/postgres` });
await p.$executeRawUnsafe("DROP DATABASE IF EXISTS finance_e2e WITH (FORCE)");
await p.$executeRawUnsafe("CREATE DATABASE finance_e2e ENCODING 'UTF8' TEMPLATE template0");
await p.$disconnect();

const env = { ...process.env, DATABASE_URL, NEXT_DIST_DIR: ".next-e2e" };
delete env.JINSI_DATABASE_URL;
const run = (c, cwd = ".") => execSync(c, { stdio: "inherit", env, cwd });
// One database: Lekha in public, Jinsi in the jinsi schema.
run("npx prisma migrate deploy", server);
run("npx ts-node --transpile-only prisma/seed-demo.ts", server);
run("node scripts/prisma.mjs migrate deploy");
run("npx tsx prisma/seed.ts");

// The demo Jinsi accounts get Lekha logins (role JINSI with their Jinsi role); the Jinsi admin is the main admin.
const db = new PrismaClient({ datasourceUrl: DATABASE_URL });
const hash = await bcrypt.hash(PW, 10);
const [{ orgId }] = await db.$queryRaw`SELECT "orgId" FROM public."User" WHERE "username" = 'admin'`;
await db.$executeRaw`UPDATE public."User" SET "passwordHash" = ${hash} WHERE "username" IN ('admin', 'lekha')`;
for (const [who, role] of [["store", "STOREKEEPER"], ["staff", "REQUESTER"], ["recommend", "RECOMMENDER"], ["finance", "FINANCE"], ["approve", "APPROVER"], ["audit", "AUDITOR"]])
  await db.$executeRaw`INSERT INTO public."User" ("id", "orgId", "username", "passwordHash", "fullName", "post", "role", "jinsiRole", "updatedAt")
    VALUES (gen_random_uuid()::text, ${orgId}, ${who}, ${hash}, ${who}, '', 'JINSI', ${role}, now())`;
await db.$executeRaw`UPDATE jinsi."User" j SET "lekhaUserId" = u."id" FROM public."User" u
  WHERE j."email" = (CASE u."username" WHEN 'admin' THEN 'admin' ELSE u."username" END) || '@jinsi.local'`;
await db.$disconnect();

if (!process.argv.includes("--no-build")) run("npx next build");
const next = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", "3101", "-H", "127.0.0.1"], { env, stdio: "inherit" });
const lekha = spawn(process.execPath, ["dist/main.js"], { cwd: server, env: { ...env, PORT: "3100", JINSI_URL: "http://127.0.0.1:3101", EMBEDDED_PG: "" }, stdio: "inherit" });
try {
  for (let i = 0; i < 90; i++) { if (await fetch("http://localhost:3100/jinsi/login").then((r) => r.ok, () => false)) break; await new Promise((r) => setTimeout(r, 500)); }
  run("node tests/e2e/smoke.mjs");
} finally { next.kill(); lekha.kill(); }
