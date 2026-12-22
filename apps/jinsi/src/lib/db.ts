import { PrismaClient, type Prisma } from "@prisma/client";

// In development the client survives hot reloads, but not a changed DATABASE_URL in .env.
const g = globalThis as unknown as { jinsiDb?: { url?: string; client: PrismaClient } };
const url = process.env.DATABASE_URL;
export const db = g.jinsiDb && g.jinsiDb.url === url ? g.jinsiDb.client : new PrismaClient({ datasourceUrl: url });
if (process.env.NODE_ENV !== "production") g.jinsiDb = { url, client: db };
export type Tx = Prisma.TransactionClient;

/**
 * Every write runs in one transaction holding a per-office lock, so numbers, lots and
 * balances can never be raced by two people saving at the same moment.
 */
export function officeTx<T>(officeId: string, fn: (tx: Tx) => Promise<T>) {
  return db.$transaction(
    async (tx) => {
      await tx.$queryRaw`SELECT 1 AS ok FROM pg_advisory_xact_lock(hashtext(${officeId}))`;
      return fn(tx);
    },
    { timeout: 30000, maxWait: 15000 },
  );
}

/** Decimals and Dates -> strings, so rows can be handed to client components. */
export const plain = (v: unknown): any => JSON.parse(JSON.stringify(v ?? null));
