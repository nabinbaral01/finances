import { PrismaClient, type Prisma } from "@prisma/client";
import { jinsiDbUrl } from "../../scripts/db-url.mjs";

/**
 * Jinsi Khata shares one PostgreSQL database with the Lekha (accounts) system. Lekha's tables
 * live in its own schema (public); Jinsi's live in the "jinsi" schema, so the two never mix.
 * The URL is DATABASE_URL (the same one Lekha uses) with ?schema=jinsi, unless JINSI_DATABASE_URL is set.
 */
const url = jinsiDbUrl(process.env);
/** The schema every Jinsi query runs in (validated: it is written into SQL below). */
export const JINSI_SCHEMA = new URL(url).searchParams.get("schema") ?? "jinsi";
if (!/^[a-z_][a-z0-9_]*$/.test(JINSI_SCHEMA)) throw new Error(`Bad Jinsi schema name: ${JINSI_SCHEMA}`);

// In development the client survives hot reloads, but not a changed DATABASE_URL in .env.
const g = globalThis as unknown as { jinsiDb?: { url?: string; client: PrismaClient } };
export const db = g.jinsiDb && g.jinsiDb.url === url ? g.jinsiDb.client : new PrismaClient({ datasourceUrl: url });
if (process.env.NODE_ENV !== "production") g.jinsiDb = { url, client: db };
export type Tx = Prisma.TransactionClient;

/**
 * Every write runs in one transaction holding a per-office lock, so numbers, lots and
 * balances can never be raced by two people saving at the same moment.
 * The transaction is pinned to the Jinsi schema only (not public), so a raw SQL statement can
 * never read or change a Lekha table by accident, even through a connection pooler.
 */
export function officeTx<T>(officeId: string, fn: (tx: Tx) => Promise<T>) {
  return db.$transaction(
    async (tx) => {
      await tx.$executeRawUnsafe(`SET LOCAL search_path TO "${JINSI_SCHEMA}"`);
      await tx.$queryRaw`SELECT 1 AS ok FROM pg_advisory_xact_lock(hashtext(${officeId}))`;
      return fn(tx);
    },
    { timeout: 30000, maxWait: 15000 },
  );
}

/** Decimals and Dates -> strings, so rows can be handed to client components. */
export const plain = (v: unknown): any => JSON.parse(JSON.stringify(v ?? null));
