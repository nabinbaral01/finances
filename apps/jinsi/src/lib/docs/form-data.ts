import "server-only";
import type { DocType, ItemType } from "@prisma/client";
import { db, plain } from "../db";
import { todayIso, isoOf } from "../dates";
import { toLatin } from "../format";
import { D, sum } from "../ledger/math";
import { unitsOf } from "../units";
import { receiptTotals, remainingQty } from "../services/documents";
import { lekhaBudgetHeads } from "../lekha";

/** Pickers for the entry form. Stock comes from the lots, not from typed figures. */
export async function formOptions(officeId: string, type: DocType, itemType: ItemType) {
  const needItems = type !== "PAYMENT" && type !== "DISPOSAL";
  const [items, lots, units, suppliers, office, codes, budget] = await Promise.all([
    needItems ? db.item.findMany({ where: { officeId, type: itemType, active: true }, orderBy: { code: "asc" } }) : [],
    itemType === "CONSUMABLE" ? db.stockLot.groupBy({ by: ["itemId"], where: { officeId }, _sum: { qtyRemaining: true } }) : [],
    itemType === "NON_CONSUMABLE" && (type === "TRANSFER" || type === "DISPOSAL") ? db.assetUnit.findMany({ where: { officeId, status: "ACTIVE" }, include: { item: true }, orderBy: { idNo: "asc" } }) : [],
    type === "PURCHASE_ORDER" || type === "RECEIPT" ? db.supplier.findMany({ where: { officeId }, orderBy: { name: "asc" } }) : [],
    db.office.findUniqueOrThrow({ where: { id: officeId }, select: { unitNames: true } }),
    db.item.findMany({ where: { officeId }, select: { code: true } }),
    // खर्च शीर्षक and बजेट उपशीर्षक come from the Lekha system's budget heads.
    type === "PURCHASE_ORDER" || type === "PAYMENT" ? lekhaBudgetHeads() : { heads: [], subheads: [] },
  ]);
  const stock = new Map(lots.map((l) => [l.itemId, l._sum.qtyRemaining?.toString() ?? "0"]));
  // A code to start from when an item is added on the form: one more than the highest plain number in use.
  const used = codes.map((c) => toLatin(c.code)).filter((c) => /^\d{1,9}$/.test(c)).map(Number);
  return {
    unitNames: unitsOf(office), nextCode: String(Math.max(0, ...used) + 1),
    items: items.map((i) => ({ id: i.id, code: i.code, name: i.name, unit: i.unit, spec: i.spec, stock: stock.get(i.id) ?? "0" })),
    units: units.map((u) => ({ id: u.id, idNo: u.idNo, name: u.item.name, model: u.model, cost: u.cost.toString(), holder: u.holder })),
    suppliers: suppliers.map(({ name, address, pan, phone }) => ({ name, address, pan, phone })),
    budgetHeads: budget.heads, budgetSubheads: budget.subheads,
  };
}

/** Starting values for a new form; `from` is the approved document it is built on. */
export async function initialDoc(officeId: string, type: DocType, itemType: ItemType, from?: string) {
  const today = todayIso(), base: any = { date: today, lines: [] };
  const own = { id: from ?? "", officeId, itemType, status: "APPROVED" as const };
  const lineOf = (l: any, qty: any = l.qty) => ({ itemId: l.itemId, spec: l.spec ?? "", qty: String(qty), remarks: "" });

  if (type === "PURCHASE_ORDER") {
    const r = from ? await db.requisition.findFirst({ where: own, include: { lines: { orderBy: { sn: "asc" } } } }) : null;
    return { ...base, vatApplicable: true, requisitionId: r?.id, lines: r?.lines.map((l) => lineOf(l)) ?? [], source_no: r?.no };
  }
  if (type === "RECEIPT") {
    const po = from ? await db.purchaseOrder.findFirst({ where: own, include: { lines: { orderBy: { sn: "asc" } } } }) : null;
    if (!po) return { ...base, receivedDate: today, source: "PURCHASE", vatApplicable: true };
    const left = await remainingQty(db, "RECEIPT", po.id);
    const lines = po.lines.flatMap((l) => {
      const have = left.get(l.itemId) ?? D(0), q = have.lt(D(l.qty)) ? have : D(l.qty);
      left.set(l.itemId, have.minus(q));
      return q.gt(0) ? [{ ...lineOf(l, q), model: l.model ?? "", rate: l.rate.toString() }] : [];
    });
    return { ...base, receivedDate: today, source: "PURCHASE", purchaseOrderId: po.id, supplierName: po.supplierName, vatApplicable: po.vatApplicable, lines, source_no: po.no };
  }
  if (type === "ISSUE") {
    const r = from ? await db.requisition.findFirst({ where: own, include: { lines: { orderBy: { sn: "asc" } }, preparedBy: true } }) : null;
    if (!r) return null;
    const left = await remainingQty(db, "ISSUE", r.id);
    const lines = r.lines.flatMap((l) => {
      const have = left.get(l.itemId) ?? D(0), q = have.lt(D(l.qty)) ? have : D(l.qty);
      left.set(l.itemId, have.minus(q));
      return q.gt(0) ? [lineOf(l, q)] : [];
    });
    return { ...base, requisitionId: r.id, receiverName: r.preparedBy.name, department: r.department, lines, source_no: r.no };
  }
  if (type === "PAYMENT") {
    const r = from ? await db.receipt.findFirst({ where: { ...own, source: "PURCHASE" }, include: { lines: { include: { item: true } }, purchaseOrder: true, payments: { where: { status: { notIn: ["CANCELLED", "REVERSED"] } }, include: { lines: true } } } }) : null;
    if (!r) return null;
    const left = receiptTotals(r).grand.minus(sum(r.payments.flatMap((p) => p.lines.map((l) => l.amount))));
    const po = r.purchaseOrder;
    return {
      ...base, receiptId: r.id, budgetSubhead: po?.budgetSubhead, expenseHead: po?.expenseHead, activityNo: po?.activityNo, source_no: r.no,
      lines: [{ description: `${r.supplierName ?? ""} — ${r.lines.map((l) => l.item.name).join(", ")} खरिद`.slice(0, 480), documents: [r.billNo && `बिल नं. ${r.billNo}`, `दाखिला नं. ${r.no}`, po && `खरिद आदेश नं. ${po.no}`].filter(Boolean).join(", "), amount: left.toFixed(2), decisionDate: po?.decisionDate ? isoOf(po.decisionDate) : "" }],
    };
  }
  return { ...base, decisionDate: "" };
}

/** An existing draft in the shape the form edits. */
export function editable(doc: any) {
  const d = plain(doc);
  for (const k of Object.keys(d)) if (/Date$|^date$/.test(k) && d[k]) d[k] = d[k].slice(0, 10);
  d.lines = d.lines.map(({ item, assetUnit, id, docId, sn, ...l }: any) => ({ ...l, decisionDate: l.decisionDate?.slice(0, 10) }));
  return d;
}
