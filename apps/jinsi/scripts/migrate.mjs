// Applies Jinsi's migrations at build time (in the "jinsi" schema of the shared database).
// Uses DIRECT_URL / DATABASE_URL_UNPOOLED when given, because some connection poolers do not
// support the advisory locks Prisma Migrate needs (see scripts/db-url.mjs).
import { execSync } from "node:child_process";
execSync("node scripts/prisma.mjs migrate deploy", { stdio: "inherit" });
