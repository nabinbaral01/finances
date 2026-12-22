/**
 * Budget with the Lekha system, against jinsi_test (which also holds Lekha's tables, see scripts/test-db.mjs):
 * an approved खरिद आदेश holds its total with VAT (बजेट रोक्का) if the head has that much left, an approved
 * भुक्तानी सिफारिस goes to Lekha (no money moves), and reversal / recycle bin give both back.
 */
import { describe, expect, it } from "vitest";
import type { Role } from "@prisma/client";

process.env.DATABASE_URL = process.env.TEST_DATABASE_URL ?? "postgresql://postgres:postgres@localhost:5544/jinsi_test";
const { db } = await import("@/lib/db");
const { saveDocument, runAction } = await import("@/lib/services/documents");
const { createFy } = await import("@/lib/services/admin");
const { previewDelete, moveToBin, restore } = await import("@/lib/services/recycle");
const { fyRange, fyStartYearOf, todayIso, dateOf, isoOf } = await import("@/lib/dates");
const { lekhaTestBudget } = await import("./lekha-budget");

const YEAR = fyStartYearOf(todayIso()) - 1, start = fyRange(YEAR).start;
const day = (n: number) => isoOf(new Date(+dateOf(start) + n * 86400000));
const L = await lekhaTestBudget(db, YEAR), B = L.fields;

/** Lekha's बाँकी (paisa) for the test head, from the same view Lekha and Jinsi use. */
const status = async () => {
  const [s] = await db.$queryRaw<{ approved: bigint; reserved: bigint; spent: bigint; available: bigint }[]>`
    SELECT "approved", "reserved", "spent", "available" FROM public."BudgetStatus" WHERE "fiscalYearId" = ${L.fy} AND "fundId" = ${L.fund} AND "accountId" = ${L.account}`;
  return s;
};
const hold = async (poId: string) => (await db.$queryRaw<{ amount: bigint; status: string }[]>`SELECT "amount", "status" FROM public."BudgetReservation" WHERE "sourceId" = ${poId}`)[0];
const request = async (recId: string) => (await db.$queryRaw<{ id: string; amount: bigint; status: string; reservationId: string | null; vendorName: string; vatIncluded: boolean }[]>`
  SELECT "id", "amount", "status", "reservationId", "vendorName", "vatIncluded" FROM public."PaymentRequest" WHERE "sourceId" = ${recId}`)[0];

async function setup() {
  const tag = Math.random().toString(36).slice(2, 10);
  const office = await db.office.create({ data: { name: `Budget ${tag}`, code: tag } });
  await createFy(db, office.id, YEAR);
  const user = async (role: Role) => ({ id: (await db.user.create({ data: { officeId: office.id, name: role, email: `${role}.${tag}@budget.local`, passwordHash: "x", role } })).id, role, officeId: office.id, name: role });
  const u = { store: await user("STOREKEEPER"), rec: await user("RECOMMENDER"), app: await user("APPROVER"), fin: await user("FINANCE"), admin: await user("ADMIN") };
  const pen = await db.item.create({ data: { officeId: office.id, code: "C-1", name: "कलम", type: "CONSUMABLE", unit: "थान" } });
  const approve = async (type: "PURCHASE_ORDER" | "RECEIPT" | "PAYMENT", id: string) => {
    await runAction(u.rec, type, id, "recommend");
    if (type === "PURCHASE_ORDER") await runAction(u.fin, type, id, "finance");
    await runAction(u.app, type, id, "approve");
    return id;
  };
  /** an order, saved and taken up to the approval step (not approved) */
  const order = async (rate: number, extra: object = {}) => {
    const id = await saveDocument(u.store, "PURCHASE_ORDER", "CONSUMABLE", null, { date: day(1), supplierName: "क फर्म", supplierPan: "123456789", vatApplicable: true, ...B, ...extra, lines: [{ itemId: pen.id, qty: 10, rate }] });
    await runAction(u.rec, "PURCHASE_ORDER", id, "recommend");
    await runAction(u.fin, "PURCHASE_ORDER", id, "finance");
    return id;
  };
  const receive = async (po: string) => approve("RECEIPT", await saveDocument(u.store, "RECEIPT", "CONSUMABLE", null, {
    date: day(2), receivedDate: day(2), source: "PURCHASE", purchaseOrderId: po, supplierName: "क फर्म", billNo: "B-77", billDate: day(2), vatApplicable: true, lines: [{ itemId: pen.id, qty: 10, rate: 100 }] }));
  const pay = async (rc: string, amount: string) => approve("PAYMENT", await saveDocument(u.store, "PAYMENT", "CONSUMABLE", null, { date: day(3), receiptId: rc, ...B, lines: [{ description: "भुक्तानी", amount }] }));
  return { office, u, pen, order, approve, receive, pay };
}

describe("बजेट रोक्का (Lekha)", () => {
  it("approving an order holds its total with VAT; reversing it frees the hold", async () => {
    const e = await setup(), before = await status();
    const po = await e.order(100); // 10 × 100 = 1,000 + 13% VAT = 1,130
    expect(await hold(po)).toBeUndefined(); // nothing is held before approval
    await runAction(e.u.app, "PURCHASE_ORDER", po, "approve");
    expect(await hold(po)).toEqual({ amount: 113000n, status: "OPEN" });
    const after = await status();
    expect(after.reserved - before.reserved).toBe(113000n);
    expect(before.available - after.available).toBe(113000n);
    expect(after.spent).toBe(before.spent); // a hold is not an expense, and no bank figure is touched

    await runAction(e.u.app, "PURCHASE_ORDER", po, "reverse", { note: "आदेश रद्द", date: day(5) });
    expect((await hold(po)).status).toBe("RELEASED");
    expect((await status()).available).toBe(before.available);
  });

  it("refuses an order the head cannot pay for, and saves nothing", async () => {
    const e = await setup(), before = await status();
    const po = await e.order(Number(before.available / 100n) + 1); // 10 × that rate is far beyond what is left
    await expect(runAction(e.u.app, "PURCHASE_ORDER", po, "approve")).rejects.toThrow(/बजेट अपुग/);
    expect((await db.purchaseOrder.findUniqueOrThrow({ where: { id: po } })).status).toBe("RECOMMENDED");
    expect(await hold(po)).toBeUndefined();
    expect(await status()).toEqual(before);
  });

  it("needs a fund and a Lekha head, and a capital head only from a capital fund", async () => {
    const e = await setup();
    await expect(e.order(10, { lekhaFundId: null })).rejects.toThrow(/कोष/); // budget confirmation needs the fund
    const po = await e.order(10, { expenseHead: "99999" });
    await expect(runAction(e.u.app, "PURCHASE_ORDER", po, "approve")).rejects.toThrow(/लेखाको बजेट शीर्षकमा भेटिएन/);
    const [cap] = await db.$queryRaw<{ code: string; activityNo: string }[]>`SELECT "code", "activityNo" FROM public."LedgerAccount" WHERE "kind" = 'EXPENSE' AND "nature" = 'CAPITAL' AND "active" LIMIT 1`;
    const po2 = await e.order(10, { expenseHead: cap.code, activityNo: cap.activityNo });
    await expect(runAction(e.u.app, "PURCHASE_ORDER", po2, "approve")).rejects.toThrow(/पूँजीगत शीर्षक पूँजीगत कोषमा/);
  });

  it("an approved सिफारिस goes to Lekha with the order's hold; it is taken back unless Lekha made its voucher", async () => {
    const e = await setup();
    const po = await e.order(100);
    await runAction(e.u.app, "PURCHASE_ORDER", po, "approve");
    const rc = await e.receive(po), rec = await e.pay(rc, "1130.00");
    const q = await request(rec);
    expect(q).toMatchObject({ amount: 113000n, status: "PENDING", vendorName: "क फर्म", vatIncluded: true });
    const [r] = await db.$queryRaw<{ id: string }[]>`SELECT "id" FROM public."BudgetReservation" WHERE "sourceId" = ${po}`;
    expect(q.reservationId).toBe(r.id);

    // The accountant has started its voucher: Jinsi can no longer take the सिफारिस back.
    const [v] = await db.$queryRaw<{ id: string }[]>`
      INSERT INTO public."Voucher" ("id", "orgId", "fiscalYearId", "fundId", "dateBs", "dateAd", "narration", "totalAmount", "preparedById", "updatedAt", "paymentRequestId")
      SELECT gen_random_uuid()::text, "orgId", ${L.fy}, ${L.fund}, '2082.04.10', ${day(3)}::date, 'test', 113000, 'test', now(), "id" FROM public."PaymentRequest" WHERE "id" = ${q.id} RETURNING "id"`;
    await expect(runAction(e.u.app, "PAYMENT", rec, "reverse", { note: "गलत", date: day(4) })).rejects.toThrow(/भौचर/);
    expect((await request(rec)).status).toBe("PENDING");

    // Cancelled in Lekha: now it can be taken back.
    await db.$executeRaw`UPDATE public."Voucher" SET "status" = 'CANCELLED' WHERE "id" = ${v.id}`;
    await runAction(e.u.app, "PAYMENT", rec, "reverse", { note: "गलत", date: day(4) });
    expect((await request(rec)).status).toBe("WITHDRAWN");
  });

  it("the recycle bin frees an order's hold, and restoring it holds the budget again", async () => {
    const e = await setup(), before = await status();
    const po = await e.order(50);
    await runAction(e.u.app, "PURCHASE_ORDER", po, "approve");
    const sel = { docs: [{ type: "PURCHASE_ORDER" as const, id: po }] };
    const { batchId } = await moveToBin(e.u.admin, sel, (await previewDelete(e.u.admin, sel)).token);
    expect((await hold(po)).status).toBe("RELEASED");
    expect((await status()).available).toBe(before.available);
    await restore(e.u.admin, batchId, null);
    expect(await hold(po)).toEqual({ amount: 56500n, status: "OPEN" });
    expect(before.available - (await status()).available).toBe(56500n);
  });
});
