/**
 * The Lekha side the tests need: approving a खरिद आदेश holds Lekha budget, an approved सिफारिस is sent
 * to Lekha. scripts/test-db.mjs migrates and seeds Lekha (public schema) into the test database; this gives
 * the test year a Lekha fiscal year and a well-funded head in आन्तरिक चालु, and returns the document fields.
 */
import type { PrismaClient } from "@prisma/client";
import { fyRange } from "@/lib/dates";

export const BUDGET_RUPEES = 10_000_000n;

export async function lekhaTestBudget(db: PrismaClient, year: number) {
  const [org] = await db.$queryRaw<{ id: string }[]>`SELECT "id" FROM public."Organization" ORDER BY "createdAt" LIMIT 1`;
  if (!org) throw new Error("No Lekha organisation in the test database: run npm run test:db");
  const r = fyRange(year);
  const covering = () => db.$queryRaw<{ id: string }[]>`SELECT "id" FROM public."FiscalYear" WHERE "orgId" = ${org.id} AND "startAd" <= ${r.start}::date AND "endAd" >= ${r.end}::date`;
  if (!(await covering()).length)
    await db.$executeRaw`INSERT INTO public."FiscalYear" ("id", "orgId", "code", "startYear", "startBs", "endBs", "startAd", "endAd")
      VALUES (gen_random_uuid()::text, ${org.id}, ${`${year}/${String((year + 1) % 100).padStart(2, "0")}`}, ${year}, ${`${year}.04.01`}, ${`${year + 1}.03.31`}, ${r.start}::date, ${r.end}::date)
      ON CONFLICT DO NOTHING`;
  const [fy] = await covering();
  const [fund] = await db.$queryRaw<{ id: string }[]>`SELECT "id" FROM public."Fund" WHERE "orgId" = ${org.id} AND "source" = 'INTERNAL' AND "nature" = 'RECURRENT'`;
  const [head] = await db.$queryRaw<{ id: string; code: string; activityNo: string }[]>`
    SELECT "id", "code", "activityNo" FROM public."LedgerAccount" WHERE "orgId" = ${org.id} AND "kind" = 'EXPENSE' AND "nature" = 'RECURRENT' AND "active" ORDER BY "code", "activityNo" LIMIT 1`;
  const [{ have }] = await db.$queryRaw<{ have: bigint }[]>`
    SELECT COALESCE(SUM("amount"), 0)::bigint AS "have" FROM public."BudgetEntry" WHERE "fiscalYearId" = ${fy.id} AND "fundId" = ${fund.id} AND "accountId" = ${head.id}`;
  if (have < BUDGET_RUPEES * 100n)
    await db.$executeRaw`INSERT INTO public."BudgetEntry" ("id", "fiscalYearId", "fundId", "accountId", "type", "amount", "note", "createdById")
      VALUES (gen_random_uuid()::text, ${fy.id}, ${fund.id}, ${head.id}, 'APPROPRIATION'::public."BudgetEntryType", ${BUDGET_RUPEES * 100n - have}, 'jinsi test', 'test')`;
  return { fields: { lekhaFundId: fund.id, budgetSubhead: "1", expenseHead: head.code, activityNo: head.activityNo }, fy: fy.id, fund: fund.id, account: head.id };
}
