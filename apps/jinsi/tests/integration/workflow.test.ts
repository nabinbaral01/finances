/** Runs against jinsi_test on the local PostgreSQL (npm run db:local). Each test uses its own fresh office. */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { DocType, IssueMethod, ItemType, Role } from "@prisma/client";

// Never the development or production database.
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL ?? "postgresql://postgres:postgres@localhost:5544/jinsi_test";
const { db } = await import("@/lib/db");
const { saveDocument, runAction } = await import("@/lib/services/documents");
const { verifyItem } = await import("@/lib/services/posting");
const { assignUnits, closeFiscalYear, createFy, updateOffice } = await import("@/lib/services/admin");
const { fyRange, fyStartYearOf, todayIso, dateOf, isoOf } = await import("@/lib/dates");

// A year that has already ended, so closing it is allowed and no date is in the future.
const YEAR = fyStartYearOf(todayIso()) - 1;
const start = fyRange(YEAR).start;
const day = (n: number) => isoOf(new Date(+dateOf(start) + n * 86400000));
// Lekha budget for the test year: orders hold it, सिफारिस go to Lekha (tests/integration/lekha-budget.ts).
const { lekhaTestBudget } = await import("./lekha-budget");
const B = (await lekhaTestBudget(db, YEAR)).fields;

type Env = Awaited<ReturnType<typeof setup>>;
async function setup(issueMethod: IssueMethod = "FIFO") {
  const tag = Math.random().toString(36).slice(2, 10);
  const office = await db.office.create({ data: { name: `Test ${tag}`, code: tag, issueMethod } });
  await createFy(db, office.id, YEAR);
  const user = async (role: Role) => {
    const u = await db.user.create({ data: { officeId: office.id, name: role, email: `${role}.${tag}@test.local`, passwordHash: "x", role } });
    return { id: u.id, role, officeId: office.id, name: role };
  };
  const u = { store: await user("STOREKEEPER"), rec: await user("RECOMMENDER"), app: await user("APPROVER"), fin: await user("FINANCE"), req: await user("REQUESTER"), admin: await user("ADMIN") };
  const pen = await db.item.create({ data: { officeId: office.id, code: "C-1", name: "कलम", type: "CONSUMABLE", unit: "थान" } });
  const chair = await db.item.create({ data: { officeId: office.id, code: "F-1", name: "कुर्सी", type: "NON_CONSUMABLE", unit: "थान" } });
  const full = async (type: DocType, it: ItemType, input: any) => {
    const id = await saveDocument(type === "REQUISITION" ? u.req : u.store, type, it, null, input);
    if (type === "REQUISITION") await runAction(u.store, type, id, "store", { decision: "IN_STOCK" });
    await runAction(u.rec, type, id, "recommend");
    if (type === "PURCHASE_ORDER") await runAction(u.fin, type, id, "finance");
    await runAction(u.app, type, id, "approve");
    return id;
  };
  const receive = (n: number, qty: number, rate: number, extra: any = {}, item = pen) =>
    full("RECEIPT", item.type, { date: day(n), receivedDate: day(n), source: "PURCHASE", vatApplicable: false, lines: [{ itemId: item.id, qty, rate }], ...extra });
  const request = (n: number, qty: number, item = pen) => full("REQUISITION", item.type, { date: day(n), purpose: "काम", lines: [{ itemId: item.id, qty }] });
  const issueInput = async (n: number, qty: number) => ({ date: day(n), receiverName: "राम", requisitionId: await request(0, qty), lines: [{ itemId: pen.id, qty }] });
  const issue = async (n: number, qty: number) => full("ISSUE", "CONSUMABLE", await issueInput(n, qty));
  const ledger = async (item = pen) =>
    (await db.ledgerEntry.findMany({ where: { itemId: item.id }, orderBy: [{ fy: { startYear: "asc" } }, { date: "asc" }, { seq: "asc" }] }))
      .map((r) => [r.inQty, r.inAmount, r.outQty, r.outAmount, r.balanceQty, r.balanceAmount].map(Number));
  return { office, u, pen, chair, full, receive, request, issue, issueInput, ledger };
}

let e: Env;
beforeAll(() => db.$connect());
afterAll(() => db.$disconnect());
beforeEach(async () => { e = await setup(); });
const consistent = async (item = e.pen) => expect(await verifyItem(db, item.id)).toEqual({ qtyOk: true, amountOk: true });

describe("consumables", () => {
  it("receives, issues by FIFO across two lots, and keeps lots equal to the ledger", async () => {
    await e.receive(1, 10, 100);
    await e.receive(2, 10, 120);
    await e.issue(3, 15);
    expect(await e.ledger()).toEqual([
      [10, 1000, 0, 0, 10, 1000], [10, 1200, 0, 0, 20, 2200], [0, 0, 10, 1000, 10, 1200], [0, 0, 5, 600, 5, 600],
    ]);
    await consistent();
  });

  it("includes VAT and a value share of other costs in the rate", async () => {
    const id = await e.receive(1, 10, 100, { vatApplicable: true, otherCost: "70" });
    expect(await e.ledger()).toEqual([[10, 1200, 0, 0, 10, 1200]]);
    const l = await db.receiptLine.findFirstOrThrow({ where: { docId: id } });
    expect(Number(l.costRate)).toBe(120);
  });

  it("blocks issuing more than is in stock, at save and at approval", async () => {
    await e.receive(1, 5, 10);
    await expect(e.issue(2, 6)).rejects.toThrow(/मौज्दात अपुग/);
    const a = await saveDocument(e.u.store, "ISSUE", "CONSUMABLE", null, await e.issueInput(2, 4));
    const b = await saveDocument(e.u.store, "ISSUE", "CONSUMABLE", null, await e.issueInput(2, 4));
    for (const id of [a, b]) await runAction(e.u.rec, "ISSUE", id, "recommend");
    // Two approvals at the same instant: exactly one may win.
    const r = await Promise.allSettled([a, b].map((id) => runAction(e.u.app, "ISSUE", id, "approve")));
    expect(r.filter((x) => x.status === "fulfilled")).toHaveLength(1);
    await consistent();
  });

  it("does not issue stock before the date it arrived", async () => {
    await e.receive(10, 5, 10);
    await expect(e.issue(5, 1)).rejects.toThrow(/मौज्दात अपुग/);
  });

  it("recalculates later balances when a back-dated receipt is approved", async () => {
    await e.receive(5, 10, 10);
    await e.issue(7, 4);
    await e.receive(2, 1, 99);
    expect((await e.ledger()).map((r) => r.slice(4))).toEqual([[1, 99], [11, 199], [7, 159]]);
    await consistent();
  });

  it("reverses an issue and then the receipt, leaving both visible and zero balance", async () => {
    const rc = await e.receive(1, 10, 100);
    const is = await e.issue(2, 4);
    const rev = { note: "गल्ती", date: day(3) };
    await expect(runAction(e.u.app, "RECEIPT", rc, "reverse", rev)).rejects.toThrow(/निकासा/);
    await expect(runAction(e.u.app, "ISSUE", is, "reverse", { date: day(3) })).rejects.toThrow(/कारण/);
    await runAction(e.u.app, "ISSUE", is, "reverse", rev);
    await runAction(e.u.app, "RECEIPT", rc, "reverse", rev);
    expect(await e.ledger()).toEqual([[10, 1000, 0, 0, 10, 1000], [0, 0, 4, 400, 6, 600], [0, 0, -4, -400, 10, 1000], [-10, -1000, 0, 0, 0, 0]]);
    await consistent();
    await expect(runAction(e.u.app, "ISSUE", is, "reverse", rev)).rejects.toThrow();
  });

  it("uses weighted average when the office chooses it, including reversal", async () => {
    e = await setup("WEIGHTED_AVERAGE");
    const r1 = await e.receive(1, 10, 100);
    await e.receive(2, 10, 120);
    const is = await e.issue(3, 15);
    expect((await e.ledger())[2]).toEqual([0, 0, 15, 1650, 5, 550]);
    await runAction(e.u.app, "ISSUE", is, "reverse", { note: "x", date: day(4) });
    expect((await e.ledger())[3].slice(4)).toEqual([20, 2200]);
    expect((await verifyItem(db, e.pen.id)).qtyOk).toBe(true);
    void r1;
  });

  it("will not issue more than the requisition asked for", async () => {
    await e.receive(1, 10, 10);
    const input = await e.issueInput(2, 3);
    await expect(saveDocument(e.u.store, "ISSUE", "CONSUMABLE", null, { ...input, lines: [{ itemId: e.pen.id, qty: 4 }] })).rejects.toThrow(/बाँकी/);
  });
});

describe("workflow", () => {
  const reqInput = () => ({ date: day(1), purpose: "काम", lines: [{ itemId: e.pen.id, qty: 1 }] });
  it("numbers documents without gaps, even in parallel and after failures", async () => {
    await Promise.all(Array.from({ length: 6 }, () => saveDocument(e.u.req, "REQUISITION", "CONSUMABLE", null, reqInput())));
    await expect(saveDocument(e.u.req, "REQUISITION", "CONSUMABLE", null, { ...reqInput(), lines: [{ itemId: "nope", qty: 1 }] })).rejects.toThrow();
    await saveDocument(e.u.req, "REQUISITION", "NON_CONSUMABLE", null, { ...reqInput(), lines: [{ itemId: e.chair.id, qty: 1 }] });
    const nos = (await db.requisition.findMany({ where: { officeId: e.office.id }, orderBy: { no: "asc" } })).map((d) => d.no);
    expect(nos).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });
  it("separates duties and locks approved documents", async () => {
    const id = await e.receive(1, 1, 1);
    await expect(saveDocument(e.u.store, "RECEIPT", "CONSUMABLE", id, { date: day(1), receivedDate: day(1), source: "PURCHASE", lines: [{ itemId: e.pen.id, qty: 2, rate: 1 }] })).rejects.toThrow(/सम्पादन/);
    const draft = await saveDocument(e.u.store, "RECEIPT", "CONSUMABLE", null, { date: day(1), receivedDate: day(1), source: "PURCHASE", lines: [{ itemId: e.pen.id, qty: 2, rate: 1 }] });
    await expect(runAction(e.u.app, "RECEIPT", draft, "approve")).rejects.toThrow();
    await expect(runAction({ ...e.u.store, role: "RECOMMENDER" }, "RECEIPT", draft, "recommend")).rejects.toThrow(/आफैंले/);
    await expect(saveDocument(e.u.req, "RECEIPT", "CONSUMABLE", null, {})).rejects.toThrow(/अधिकार/);
  });
  it("lets an admin do every step alone, with each step logged", async () => {
    const a = e.u.admin, pen = (qty: number, x = {}) => [{ itemId: e.pen.id, qty, ...x }];
    const req = await saveDocument(a, "REQUISITION", "CONSUMABLE", null, reqInput());
    await runAction(a, "REQUISITION", req, "store", { decision: "BUY" });
    await runAction(a, "REQUISITION", req, "recommend");
    await runAction(a, "REQUISITION", req, "approve");
    const po = await saveDocument(a, "PURCHASE_ORDER", "CONSUMABLE", null, { date: day(1), supplierName: "क फर्म", vatApplicable: false, ...B, lines: pen(5, { rate: 10 }) });
    for (const s of ["recommend", "finance", "approve"] as const) await runAction(a, "PURCHASE_ORDER", po, s);
    const rcInput = { date: day(2), receivedDate: day(2), source: "PURCHASE", vatApplicable: false, lines: pen(5, { rate: 10 }) };
    const rc = await saveDocument(e.u.store, "RECEIPT", "CONSUMABLE", null, rcInput);
    await saveDocument(a, "RECEIPT", "CONSUMABLE", rc, { ...rcInput, lines: pen(4, { rate: 10 }) }); // someone else's draft
    await runAction(a, "RECEIPT", rc, "recommend");
    await runAction(a, "RECEIPT", rc, "approve");
    const own = await saveDocument(a, "RECEIPT", "CONSUMABLE", null, { ...rcInput, date: day(3) });
    for (const s of ["recommend", "approve"] as const) await runAction(a, "RECEIPT", own, s);
    await runAction(a, "RECEIPT", own, "reverse", { note: "गल्ती", date: day(4) });
    expect((await e.ledger()).at(-1)!.slice(4)).toEqual([4, 40]);
    expect(await db.approval.count({ where: { docId: own, userId: a.id } })).toBe(3);
    await consistent();
  });
  it("keeps offices apart", async () => {
    const id = await saveDocument(e.u.req, "REQUISITION", "CONSUMABLE", null, reqInput());
    const other = await setup();
    await expect(runAction(other.u.rec, "REQUISITION", id, "recommend")).rejects.toThrow(/भेटिएन/);
  });
  it("needs budget confirmation, and limits receipts and payments to the order", async () => {
    const po = await saveDocument(e.u.store, "PURCHASE_ORDER", "CONSUMABLE", null, { date: day(1), supplierName: "क फर्म", vatApplicable: true, ...B, lines: [{ itemId: e.pen.id, qty: 10, rate: 100 }] });
    await runAction(e.u.rec, "PURCHASE_ORDER", po, "recommend");
    await expect(runAction(e.u.app, "PURCHASE_ORDER", po, "approve")).rejects.toThrow(/बजेट/);
    await runAction(e.u.fin, "PURCHASE_ORDER", po, "finance");
    await runAction(e.u.app, "PURCHASE_ORDER", po, "approve");
    const rc = await e.receive(2, 6, 100, { purchaseOrderId: po, vatApplicable: true });
    await expect(e.receive(3, 5, 100, { purchaseOrderId: po })).rejects.toThrow(/बाँकी/);
    const pay = (amount: number) => e.full("PAYMENT", "CONSUMABLE", { date: day(4), receiptId: rc, ...B, lines: [{ description: "भुक्तानी", amount }] });
    await pay(600);
    await expect(pay(79)).rejects.toThrow(/बाँकी/);
    await pay(78);
    await expect(runAction(e.u.app, "RECEIPT", rc, "reverse", { note: "x", date: day(5) })).rejects.toThrow(/आधारित/);
  });
});

describe("assets", () => {
  it("creates units, assigns custody, transfers and disposes at cost", async () => {
    await e.receive(1, 3, 100, { otherCost: "1" }, e.chair);
    const units = await db.assetUnit.findMany({ where: { itemId: e.chair.id }, orderBy: { idNo: "asc" } });
    expect(units.map((u) => [u.idNo, Number(u.cost)])).toEqual([["F-1-001", 100.33], ["F-1-002", 100.33], ["F-1-003", 100.34]]);
    const rq = await e.request(1, 1, e.chair);
    const custody = { holder: "सीता", department: null, location: null, condition: "WORKING" as const, date: day(2), remarks: null, requisitionId: rq };
    await assignUnits(e.u.store, [units[0].id], custody);
    await expect(assignUnits(e.u.store, [units[1].id], custody)).rejects.toThrow(/बढी/);
    const tr = await e.full("TRANSFER", "NON_CONSUMABLE", { date: day(3), toOffice: "ख", decisionNo: "१", decisionDate: day(3), lines: [{ assetUnitId: units[1].id }] });
    await e.full("DISPOSAL", "NON_CONSUMABLE", { date: day(4), method: "WRITE_OFF", decisionNo: "२", decisionDate: day(4), lines: [{ assetUnitId: units[2].id }] });
    expect((await e.ledger(e.chair)).at(-1)!.slice(4)).toEqual([1, 100.33]);
    await runAction(e.u.app, "TRANSFER", tr, "reverse", { note: "x", date: day(5) });
    expect((await e.ledger(e.chair)).at(-1)!.slice(4)).toEqual([2, 200.66]);
    await consistent(e.chair);
  });
  it("refuses duplicate identification numbers", async () => {
    await e.receive(1, 1, 5, { lines: [{ itemId: e.chair.id, qty: 1, rate: 5, idNos: "SN1" }] }, e.chair);
    await expect(e.receive(1, 1, 5, { lines: [{ itemId: e.chair.id, qty: 1, rate: 5, idNos: "SN1" }] }, e.chair)).rejects.toThrow(/प्रयोग/);
  });
});

describe("year end", () => {
  it("carries balances forward, locks the old year and lets FIFO continue", async () => {
    await e.receive(1, 10, 100);
    await e.receive(2, 10, 120);
    const is = await e.issue(3, 5);
    const draft = await saveDocument(e.u.req, "REQUISITION", "CONSUMABLE", null, { date: day(4), purpose: "x", lines: [{ itemId: e.pen.id, qty: 1 }] });
    await expect(closeFiscalYear(e.u.admin)).rejects.toThrow(/टुङ्गो/);
    await runAction(e.u.app, "REQUISITION", draft, "cancel", { note: "x" });
    await expect(closeFiscalYear(e.u.admin, day(30))).rejects.toThrow(/असार/);
    await closeFiscalYear(e.u.admin);
    expect((await e.ledger()).at(-1)).toEqual([15, 1700, 0, 0, 15, 1700]);
    await expect(e.receive(5, 1, 1)).rejects.toThrow(/आर्थिक वर्ष/);
    // A mistake found after closing is corrected in the new year.
    const d = fyRange(YEAR + 1).start;
    await runAction(e.u.app, "ISSUE", is, "reverse", { note: "x", date: d });
    expect((await e.ledger()).at(-1)).toEqual([0, 0, -5, -500, 20, 2200]);
    await consistent();
    await expect(updateOffice(e.u.admin, { issueMethod: "WEIGHTED_AVERAGE" })).rejects.toThrow(/विधि/);
  });
});

it("the database itself refuses to edit or delete ledger and audit rows", async () => {
  await e.receive(1, 1, 1);
  const row = await db.ledgerEntry.findFirstOrThrow({ where: { itemId: e.pen.id } });
  await expect(db.ledgerEntry.update({ where: { id: row.id }, data: { inQty: 9 } })).rejects.toThrow();
  await expect(db.ledgerEntry.delete({ where: { id: row.id } })).rejects.toThrow();
  await expect(db.auditLog.deleteMany({ where: { officeId: e.office.id } })).rejects.toThrow();
});
