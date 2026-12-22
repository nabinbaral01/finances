/** Recycle bin, against jinsi_test. "Exactly the same" means every column of every row, compared inside PostgreSQL's own text. */
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import bcrypt from "bcryptjs";
import type { DocType, IssueMethod, ItemType, Role } from "@prisma/client";

process.env.DATABASE_URL = process.env.TEST_DATABASE_URL ?? "postgresql://postgres:postgres@localhost:5544/jinsi_test";
const { db } = await import("@/lib/db");
const { saveDocument, runAction } = await import("@/lib/services/documents");
const { verifyItem } = await import("@/lib/services/posting");
const { assignUnits, createFy, startInspection, saveInspection } = await import("@/lib/services/admin");
const { previewDelete, moveToBin, restore } = await import("@/lib/services/recycle");
const { fyRange, fyStartYearOf, todayIso, dateOf, isoOf } = await import("@/lib/dates");

const YEAR = fyStartYearOf(todayIso()) - 1, start = fyRange(YEAR).start, PW = "correct horse battery";
const day = (n: number) => isoOf(new Date(+dateOf(start) + n * 86400000));
const hash = await bcrypt.hash(PW, 4);
// Lekha budget for the test year: orders hold it, सिफारिस go to Lekha (tests/integration/lekha-budget.ts).
const { lekhaTestBudget } = await import("./lekha-budget");
const B = (await lekhaTestBudget(db, YEAR)).fields;

async function setup(issueMethod: IssueMethod = "FIFO") {
  const tag = Math.random().toString(36).slice(2, 10);
  const office = await db.office.create({ data: { name: `Bin ${tag}`, code: tag, issueMethod } }), fy = await createFy(db, office.id, YEAR);
  const user = async (role: Role) => ({ id: (await db.user.create({ data: { officeId: office.id, name: role, email: `${role}.${tag}@bin.local`, passwordHash: hash, role } })).id, role, officeId: office.id });
  const admin = await user("ADMIN"), store = await user("STOREKEEPER");
  const item = (code: string, name: string, type: ItemType) => db.item.create({ data: { officeId: office.id, code, name, type, unit: "थान" } });
  const pen = await item("1", "कलम", "CONSUMABLE"), ink = await item("2", "मसी", "CONSUMABLE"), desk = await item("3", "टेबुल", "NON_CONSUMABLE");
  const doc = async (type: DocType, t: ItemType, input: any, upTo: "draft" | "approved" = "approved") => {
    const id = await saveDocument(admin, type, t, null, input);
    if (upTo === "draft") return id;
    if (type === "REQUISITION") await runAction(admin, type, id, "store", { decision: "IN_STOCK" });
    await runAction(admin, type, id, "recommend");
    if (type === "PURCHASE_ORDER") await runAction(admin, type, id, "finance");
    await runAction(admin, type, id, "approve");
    return id;
  };
  const receive = (n: number, it: typeof pen, qty: number, rate: number, extra: any = {}) => doc("RECEIPT", it.type, { date: day(n), receivedDate: day(n), source: "PURCHASE", vatApplicable: false, lines: [{ itemId: it.id, qty, rate }], ...extra });
  const ask = (n: number, it: typeof pen, qty: number, upTo?: "draft") => doc("REQUISITION", it.type, { date: day(n), purpose: "काम", lines: [{ itemId: it.id, qty }] }, upTo);
  const issue = async (n: number, it: typeof pen, qty: number, requisitionId?: string) => doc("ISSUE", "CONSUMABLE", { date: day(n), receiverName: "राम", requisitionId: requisitionId ?? (await ask(n, it, qty)), lines: [{ itemId: it.id, qty }] });
  const order = (n: number, it: typeof pen, qty: number, requisitionId?: string) => doc("PURCHASE_ORDER", it.type, { date: day(n), requisitionId, supplierName: "क फर्म", vatApplicable: false, ...B, lines: [{ itemId: it.id, qty, rate: 33.33 }] });
  const pay = (n: number, receiptId: string, amount: string, t: ItemType = "CONSUMABLE") => doc("PAYMENT", t, { date: day(n), receiptId, ...B, lines: [{ description: "भुक्तानी", amount }] });
  /** every business row of the office, as PostgreSQL text */
  const dump = async () => {
    const own = ["Requisition", "PurchaseOrder", "Receipt", "Issue", "Transfer", "Disposal", "PaymentRecommendation", "StockLot", "AssetUnit", "LedgerEntry", "Inspection", "Item", "Supplier", "Approval", "DocumentCounter"];
    const out: Record<string, string[]> = {}, q = async (name: string, sql: string) => { out[name] = (await db.$queryRawUnsafe<{ x: string }[]>(sql, office.id)).map((r) => r.x).sort(); };
    for (const n of own) await q(n, `SELECT to_jsonb(t)::text x FROM "${n}" t WHERE "officeId" = $1`);
    for (const n of own.slice(0, 7)) await q(`${n}Line`, `SELECT to_jsonb(t)::text x FROM "${n}Line" t JOIN "${n}" d ON d."id" = t."docId" WHERE d."officeId" = $1`);
    await q("InspectionLine", `SELECT to_jsonb(t)::text x FROM "InspectionLine" t JOIN "Inspection" d ON d."id" = t."inspectionId" WHERE d."officeId" = $1`);
    await q("AssetAssignment", `SELECT to_jsonb(t)::text x FROM "AssetAssignment" t JOIN "AssetUnit" d ON d."id" = t."assetUnitId" WHERE d."officeId" = $1`);
    return out;
  };
  const drop = async (sel: Parameters<typeof previewDelete>[1], password?: string) => moveToBin(admin, sel, (await previewDelete(admin, sel)).token, password);
  const one = (type: DocType, id: string) => ({ docs: [{ type, id }] });
  const binned = (batchId: string) => db.recycleRecord.findMany({ where: { batchId }, orderBy: [{ date: "asc" }, { no: "asc" }] });
  const steady = async () => { for (const it of [pen, ink, desk]) expect(await verifyItem(db, it.id), it.name).toEqual({ qtyOk: true, amountOk: true }); };
  return { office, fy, admin, store, pen, ink, desk, doc, receive, ask, issue, order, pay, dump, drop, one, binned, steady };
}
type Env = Awaited<ReturnType<typeof setup>>;
let e: Env;
beforeEach(async () => { e = await setup(); });
afterAll(() => db.$disconnect());

/** opening stock, a full purchase, issues over two lots, a reversal, assets with custody, transfer, disposal, inspections, drafts */
async function busyOffice() {
  const opening = await e.receive(0, e.pen, 7, 11.37, { source: "OPENING" });
  const req = await e.ask(1, e.pen, 40), po = await e.order(2, e.pen, 30, req);
  const rc = await e.receive(3, e.pen, 30, 33.33, { purchaseOrderId: po, otherCost: "10.01" });
  const pay = await e.pay(4, rc, "500.55");
  const iss = await e.issue(5, e.pen, 20, req);
  const undone = await e.issue(6, e.pen, 3);
  await runAction(e.admin, "ISSUE", undone, "reverse", { note: "गल्ती", date: day(7) });
  const inkRc = await e.receive(3, e.ink, 9, 3.33);
  const deskReq = await e.ask(1, e.desk, 2), deskRc = await e.receive(3, e.desk, 4, 1000.01, { otherCost: "7" });
  const units = await db.assetUnit.findMany({ where: { officeId: e.office.id }, orderBy: { idNo: "asc" } });
  await assignUnits(e.admin, [units[0].id], { holder: "सीता", department: "योजना", location: "२०१", condition: "NEEDS_REPAIR", date: day(5), remarks: null, requisitionId: deskReq });
  const tr = await e.doc("TRANSFER", "NON_CONSUMABLE", { date: day(8), toOffice: "वडा", decisionNo: "1", decisionDate: day(8), lines: [{ assetUnitId: units[1].id }] });
  const di = await e.doc("DISPOSAL", "NON_CONSUMABLE", { date: day(9), method: "WRITE_OFF", decisionNo: "2", decisionDate: day(9), lines: [{ assetUnitId: units[2].id }] });
  const draft = await e.ask(9, e.ink, 1, "draft");
  for (const t of ["CONSUMABLE", "NON_CONSUMABLE"] as const) {
    const id = await startInspection(e.admin, t, day(10));
    await saveInspection(e.admin, id, (await db.inspectionLine.findMany({ where: { inspectionId: id } })).map((l) => ({ id: l.id, countedQty: l.ledgerQty.toString(), condition: null, remarks: null })), true);
  }
  await e.steady();
  return { opening, req, po, rc, pay, iss, undone, inkRc, deskReq, deskRc, units, tr, di, draft };
}

describe("delete all", () => {
  it("restores every record, number, balance and link exactly", async () => {
    const d = await busyOffice(), before = await e.dump();
    const { batchId, count } = await e.drop({ all: true }, PW);
    // opening stock stays, everything else is gone and numbering restarts after what stayed
    expect(await db.receipt.findMany({ where: { officeId: e.office.id }, select: { id: true } })).toEqual([{ id: d.opening }]);
    for (const m of ["requisition", "purchaseOrder", "issue", "transfer", "disposal", "paymentRecommendation", "inspection", "assetUnit"] as const) expect(await (db as any)[m].count({ where: { officeId: e.office.id } }), m).toBe(0);
    expect((await db.ledgerEntry.findMany({ where: { officeId: e.office.id } })).map((r) => [Number(r.inQty), Number(r.balanceQty), Number(r.balanceAmount)])).toEqual([[7, 7, 79.59]]);
    expect(await db.stockLot.findMany({ where: { officeId: e.office.id }, select: { qtyRemaining: true } }).then((x) => x.map((l) => Number(l.qtyRemaining)))).toEqual([7]);
    expect(Object.fromEntries((await db.documentCounter.findMany({ where: { officeId: e.office.id } })).map((c) => [c.formType, c.lastNo]))).toMatchObject({ RECEIPT: 1, REQUISITION: 0, ISSUE: 0 });
    await e.steady();
    expect(await e.binned(batchId)).toHaveLength(count);
    await restore(e.admin, batchId, null);
    expect(await e.dump()).toEqual(before);
    expect(await db.recycleBatch.count({ where: { officeId: e.office.id } })).toBe(0);
    expect(await db.recycleRow.count({ where: { batchId } })).toBe(0);
  });

  it("refuses to restore all over new numbers, and gives free numbers when choosing", async () => {
    await busyOffice();
    const { batchId } = await e.drop({ all: true }, PW);
    const fresh = await e.receive(2, e.ink, 5, 2), after = await e.dump();
    expect((await db.receipt.findUniqueOrThrow({ where: { id: fresh } })).no).toBe(2);
    await expect(restore(e.admin, batchId, null)).rejects.toThrow(/नम्बर/);
    expect(await e.dump()).toEqual(after);
    const all = await e.binned(batchId), r = await restore(e.admin, batchId, all.map((x) => x.docId));
    expect(r.renumbered).toHaveLength(1);
    const nos = (await db.receipt.findMany({ where: { officeId: e.office.id }, orderBy: { no: "asc" } })).map((x) => x.no);
    expect(nos).toEqual([1, 2, 3, 4, 5]);
    for (const l of await db.ledgerEntry.findMany({ where: { officeId: e.office.id, source: "RECEIPT" } })) expect(l.sourceNo).toBe((await db.receipt.findUniqueOrThrow({ where: { id: l.sourceId! } })).no);
    expect((await db.documentCounter.findFirstOrThrow({ where: { officeId: e.office.id, formType: "RECEIPT" } })).lastNo).toBe(5);
    await e.steady();
  });

  it("restores group by group without losing or doubling anything", async () => {
    await busyOffice();
    const before = await e.dump(), { batchId } = await e.drop({ all: true }, PW);
    const total = (await e.binned(batchId)).length;
    let seen = 0;
    for (let left = await e.binned(batchId); left.length; left = await e.binned(batchId)) {
      const g = left.at(-1)!, mates = left.filter((x) => x.group === g.group);
      const r = await restore(e.admin, batchId, [g.docId]);
      expect(r.count).toBe(mates.length); seen += r.count;
      await e.steady();
    }
    expect(seen).toBe(total);
    expect(await e.dump()).toEqual(before);
  });
});

describe("delete some", () => {
  it("takes dependants along, corrects stock, and restores exactly", async () => {
    const d = await busyOffice(), before = await e.dump();
    const p = await previewDelete(e.admin, e.one("RECEIPT", d.rc));
    expect(new Set(p.records.map((r) => r.docId))).toEqual(new Set([d.rc, d.pay, d.iss, d.undone])); // the issue used this receipt's stock
    expect(new Set(p.records.map((r) => r.group)).size).toBe(1);
    const { batchId } = await e.drop(e.one("RECEIPT", d.rc));
    await e.steady();
    expect(await restore(e.admin, batchId, [d.pay]).then((r) => r.count)).toBe(4); // ticking one brings all four
    expect(await e.dump()).toEqual(before);
  });
  it.each(["pay", "undone", "tr", "di", "draft", "deskReq", "deskRc", "req", "opening"] as const)("deletes and restores one: %s", async (k) => {
    const d = await busyOffice(), before = await e.dump();
    const type = { pay: "PAYMENT", undone: "ISSUE", tr: "TRANSFER", di: "DISPOSAL", draft: "REQUISITION", deskReq: "REQUISITION", deskRc: "RECEIPT", req: "REQUISITION", opening: "RECEIPT" }[k] as DocType;
    const { batchId } = await e.drop(e.one(type, d[k]));
    await e.steady();
    if (k === "deskReq") expect((await db.assetUnit.findUniqueOrThrow({ where: { id: d.units[0].id } })).holder).toBeNull();
    if (k === "tr") expect((await db.assetUnit.findUniqueOrThrow({ where: { id: d.units[1].id } })).status).toBe("ACTIVE");
    if (k === "deskRc") expect((await db.inspectionLine.findMany({ where: { inspection: { officeId: e.office.id }, removedUnitNo: { not: null } } })).length).toBe(2);
    await restore(e.admin, batchId, null);
    expect(await e.dump()).toEqual(before);
  });
  it("needs the parent back first when they were deleted separately", async () => {
    const d = await busyOffice(), before = await e.dump();
    const a = await e.drop(e.one("PAYMENT", d.pay)), b = await e.drop(e.one("RECEIPT", d.rc));
    await expect(restore(e.admin, a.batchId, null)).rejects.toThrow(/पहिले.*दाखिला/);
    await restore(e.admin, b.batchId, null); await restore(e.admin, a.batchId, null);
    expect(await e.dump()).toEqual(before);
  });
  it("refuses when the stock, asset ID or order was used up meanwhile, and changes nothing", async () => {
    await e.receive(1, e.pen, 10, 5);
    const i1 = await e.issue(2, e.pen, 8), b1 = await e.drop(e.one("ISSUE", i1));
    await e.issue(3, e.pen, 5);
    const desk = await e.receive(1, e.desk, 1, 9, { lines: [{ itemId: e.desk.id, qty: 1, rate: 9, idNos: "D-1" }] }), b2 = await e.drop(e.one("RECEIPT", desk));
    await e.receive(1, e.desk, 1, 9, { lines: [{ itemId: e.desk.id, qty: 1, rate: 9, idNos: "D-1" }] });
    const po = await e.order(1, e.ink, 5), rc = await e.receive(2, e.ink, 5, 1, { purchaseOrderId: po }), b3 = await e.drop(e.one("RECEIPT", rc));
    await e.receive(3, e.ink, 4, 1, { purchaseOrderId: po });
    const now = await e.dump();
    await expect(restore(e.admin, b1.batchId, null)).rejects.toThrow(/मौज्दात/);
    await expect(restore(e.admin, b2.batchId, null)).rejects.toThrow(/D-1/);
    await expect(restore(e.admin, b3.batchId, null)).rejects.toThrow(/खरिद आदेश/);
    expect(await e.dump()).toEqual(now);
    expect(await db.recycleBatch.count({ where: { officeId: e.office.id } })).toBe(3);
  });
  it("works under weighted average, where later issues go along", async () => {
    e = await setup("WEIGHTED_AVERAGE");
    await e.receive(1, e.pen, 10, 100);
    await e.issue(2, e.pen, 4);
    const r2 = await e.receive(3, e.pen, 10, 120), i2 = await e.issue(4, e.pen, 9), before = await e.dump();
    const p = await previewDelete(e.admin, e.one("RECEIPT", r2));
    expect(new Set(p.records.map((r) => r.docId))).toEqual(new Set([r2, i2]));
    const { batchId } = await e.drop(e.one("RECEIPT", r2));
    expect(await db.ledgerEntry.findMany({ where: { itemId: e.pen.id }, orderBy: { seq: "desc" }, take: 1 }).then((x) => [Number(x[0].balanceQty), Number(x[0].balanceAmount)])).toEqual([6, 600]);
    expect((await verifyItem(db, e.pen.id)).qtyOk).toBe(true);
    await restore(e.admin, batchId, null);
    expect(await e.dump()).toEqual(before);
    const all = await e.drop({ all: true }, PW);
    await restore(e.admin, all.batchId, null);
    expect(await e.dump()).toEqual(before);
    const again = await e.drop(e.one("RECEIPT", r2));
    await e.issue(5, e.pen, 1);
    await expect(restore(e.admin, again.batchId, null)).rejects.toThrow(/भारित औसत/);
  });
});

describe("protection", () => {
  it("refuses wrong password, wrong role, a stale list and another office, and changes nothing", async () => {
    const d = await busyOffice(), before = await e.dump(), t = (await previewDelete(e.admin, { all: true })).token;
    for (const pw of [undefined, "", "wrong"]) await expect(moveToBin(e.admin, { all: true }, t, pw)).rejects.toThrow(/पासवर्ड/);
    await expect(moveToBin(e.store, { all: true }, t, PW)).rejects.toThrow(/एडमिन/);
    await expect(previewDelete(e.store, e.one("ISSUE", d.iss))).rejects.toThrow(/एडमिन/);
    await expect(moveToBin(e.admin, { all: true }, "old", PW)).rejects.toThrow(/परिवर्तन/);
    const other = await setup();
    await expect(previewDelete(other.admin, e.one("ISSUE", d.iss))).rejects.toThrow(/भेटिएन/);
    expect(await e.dump()).toEqual(before);
    const { batchId } = await e.drop(e.one("PAYMENT", d.pay));
    await expect(restore(e.store, batchId, null)).rejects.toThrow(/एडमिन/);
    await expect(restore(other.admin, batchId, null)).rejects.toThrow(/बिनमा छैन/);
  });
  it("leaves closed years alone", async () => {
    const d = await busyOffice(), { batchId } = await e.drop(e.one("PAYMENT", d.pay));
    await db.fiscalYear.update({ where: { id: e.fy.id }, data: { status: "CLOSED" } });
    await createFy(db, e.office.id, YEAR + 1);
    await expect(previewDelete(e.admin, e.one("ISSUE", d.iss))).rejects.toThrow(/बन्द/);
    await expect(restore(e.admin, batchId, null)).rejects.toThrow(/बन्द/);
  });
  it("keeps what the bin needs, and the database refuses to lose a copy or a ledger row", async () => {
    const po = await e.order(1, e.ink, 5), { batchId } = await e.drop(e.one("PURCHASE_ORDER", po));
    await expect(db.item.delete({ where: { id: e.ink.id } })).rejects.toThrow(/recycle bin/);
    await expect(db.supplier.deleteMany({ where: { officeId: e.office.id } })).rejects.toThrow(/recycle bin/);
    await expect(db.recycleRow.deleteMany({ where: { batchId } })).rejects.toThrow(/before they are restored/);
    await expect(db.recycleRow.updateMany({ where: { batchId }, data: { docId: "x" } })).rejects.toThrow(/cannot be changed/);
    await db.item.delete({ where: { id: e.desk.id } }); // never used anywhere
    await restore(e.admin, batchId, null);
  });
  it("two people at once: one delete and one restore win, numbers stay unique", async () => {
    const d = await busyOffice(), before = await e.dump(), sel = e.one("RECEIPT", d.rc), { token } = await previewDelete(e.admin, sel);
    const del = await Promise.allSettled([moveToBin(e.admin, sel, token), moveToBin(e.admin, sel, token)]);
    expect(del.map((r) => r.status).sort()).toEqual(["fulfilled", "rejected"]);
    const { batchId } = (del.find((r) => r.status === "fulfilled") as PromiseFulfilledResult<any>).value;
    const back = await Promise.allSettled([restore(e.admin, batchId, null), restore(e.admin, batchId, null)]);
    expect(back.map((r) => r.status).sort()).toEqual(["fulfilled", "rejected"]);
    expect(await e.dump()).toEqual(before);
  });
  it("writes both actions to the audit log", async () => {
    const po = await e.order(1, e.ink, 5), { batchId } = await e.drop(e.one("PURCHASE_ORDER", po));
    await restore(e.admin, batchId, null);
    const log = await db.auditLog.findMany({ where: { entity: "RECYCLE_BIN", entityId: batchId }, orderBy: { at: "asc" } });
    expect(log.map((l) => [l.action, l.userId, (l.newValues as any).records])).toEqual([["DELETE", e.admin.id, ["खरिद आदेश नं. १"]], ["RESTORE", e.admin.id, ["खरिद आदेश नं. १"]]]);
  });
});
