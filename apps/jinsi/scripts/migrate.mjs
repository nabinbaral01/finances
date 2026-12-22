// Applies migrations at build time. Uses DIRECT_URL when given, because some
// connection poolers do not support the advisory locks Prisma Migrate needs.
import { execSync } from "node:child_process";
const env = { ...process.env };
// Neon's Vercel integration provides the direct URL as DATABASE_URL_UNPOOLED.
const direct = env.DIRECT_URL || env.DATABASE_URL_UNPOOLED;
if (direct) env.DATABASE_URL = direct;
execSync("npx prisma migrate deploy", { stdio: "inherit", env });
