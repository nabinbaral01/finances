/**
 * The only code that writes ledger rows, stock lots and asset units.
 * Called from documents.ts inside officeTx(), so everything commits or nothing does.
 */
import type { Item, LedgerSource, Office } from "@prisma/client";
import type { Tx } from "../db";
import { AppError } from "../errors";
import { adToBs } from "../dates";
import { toDev } from "../format";
import { allocate, averageOut, consumeFifo, D, insufficient, landedCosts, money, rate4, runningBalances, sum, type Num } from "../ledger/math";

export type Ctx = { tx: Tx; office: Office; fyId: string };
const LATEST = [{ date: "desc" as const }, { seq: "desc" as const }];
const OLDEST = [{ date: "asc" as const }, { seq: "asc" as const }];

/** Recalculate the running balance of one item for one fiscal year, in date order. */
export async function recompute(tx: Tx, item: Pick<Item, "id" | "name">, fyId: string) {
  const rows = await tx.ledgerEntry.findMany({ where: { itemId: item.id, fyId }, orderBy: OLDEST });
  const balances = runningBalances(rows, item.name);
  for (let i = 0; i < rows.length; i++) {
    const b = balances[i], r = rows[i];
    if (b.balanceQty.eq(D(r.balanceQty)) && b.balanceAmount.eq(D(r.balanceAmount))) continue;
    await tx.ledgerEntry.update({
      where: { id: r.id },
      data: { balanceQty: b.balanceQty.toString(), balanceRate: b.balanceRate.toString(), balanceAmount: b.balanceAmount.toString() },
    });
  }
}
async function recomputeAll(ctx: Ctx, items: Pick<Item, "id" | "name">[]) {
  for (const it of new Map(items.map((i) => [i.id, i])).values()) await recompute(ctx.tx, it, ctx.fyId);
}

export const parseIds = (s: string | null | undefined) => (s ?? "").split(/[,\n]/).map((x) => x.trim()).filter(Boolean);

async function makeIdNos(ctx: Ctx, l: any) {
  const { tx, office } = ctx;
  const n = D(l.qty);
  if (!n.isInteger()) throw new AppError(`"${l.item.name}" को परिमाण पूर्णाङ्कमा हुनुपर्छ।`);
  const count = n.toNumber();
  const inUse = (ids: string[]) => tx.assetUnit.findFirst({ where: { officeId: office.id, idNo: { in: ids }, status: { not: "REVERSED" } } });
  const ids = parseIds(l.idNos);
  if (ids.length) {
    if (ids.length !== count) throw new AppError(`"${l.item.name}": ${toDev(ids.length)} वटा पहिचान नं. दिइएको छ तर परिमाण ${toDev(count)} छ।`);
    const dup = ids.find((x, k) => ids.indexOf(x) !== k) ?? (await inUse(ids))?.idNo;
    if (dup) throw new AppError(`पहिचान नं. "${dup}" पहिले नै प्रयोग भइसकेको छ।`);
    return ids;
  }
  let seq = await tx.assetUnit.count({ where: { officeId: office.id, itemId: l.itemId } });
  while (ids.length < count) {
    const id = `${l.item.code}-${String(++seq).padStart(3, "0")}`;
    if (!(await inUse([id]))) ids.push(id);
  }
  return ids;
}

/** दाखिला -> आम्दानी columns, plus FIFO lots (खर्च हुने) or individual asset units (खप्ने). */
export async function postReceipt(ctx: Ctx, doc: any) {
  const { tx, office } = ctx;
  const costs = landedCosts(doc.lines, { vatRate: doc.vatApplicable ? doc.vatRate : 0, vatInCost: office.includeVatInCost, otherCost: doc.otherCost });
  await tx.receipt.update({ where: { id: doc.id }, data: { vatInCost: office.includeVatInCost } });

  for (const [i, l] of doc.lines.entries()) {
    const amount = costs[i].costAmount.toString(), rate = costs[i].costRate.toString();
    const spec = l.spec ?? l.item.spec;
    await tx.receiptLine.update({ where: { id: l.id }, data: { costRate: rate, costAmount: amount } });
    let idNos: string[] = [];
    let lotId: string | undefined;

    if (l.item.type === "CONSUMABLE") {
      const lot = await tx.stockLot.create({ data: {
        officeId: office.id, itemId: l.itemId, receiptLineId: l.id, date: doc.date,
        qtyIn: l.qty, qtyRemaining: l.qty, rate, amountIn: amount, amountRemaining: amount,
      } });
      lotId = lot.id;
    } else {
      idNos = await makeIdNos(ctx, l);
      const unitCosts = allocate(amount, idNos.map(() => 1));
      await tx.assetUnit.createMany({ data: idNos.map((idNo, k) => ({
        officeId: office.id, itemId: l.itemId, receiptLineId: l.id, idNo, spec, model: l.model, manufacturer: l.manufacturer,
        lifeYears: l.lifeYears, source: doc.source, cost: unitCosts[k].toString(), receivedDate: doc.receivedDate, postedDate: doc.date, condition: l.condition,
      })) });
    }
    await tx.ledgerEntry.create({ data: {
      officeId: office.id, fyId: ctx.fyId, itemId: l.itemId, date: doc.date, source: "RECEIPT", sourceId: doc.id, sourceNo: doc.no, lineId: l.id, lotId,
      isOpening: doc.source === "OPENING", inQty: l.qty, inRate: rate, inAmount: amount, spec, model: l.model, manufacturer: l.manufacturer,
      lifeYears: l.lifeYears, receiptSource: doc.source, idNos: idNos.join(", ") || null, party: doc.supplierName, remarks: l.remarks,
    } });
  }
  await recomputeAll(ctx, doc.lines.map((l: any) => l.item));
}

/** खर्च निकासा / हस्तान्तरण of consumables -> निकासा columns, one row per lot used. */
export async function postStockOut(ctx: Ctx, doc: any, source: LedgerSource, party: string | null) {
  const { tx, office } = ctx;
  for (const l of doc.lines) {
    const row = {
      officeId: office.id, fyId: ctx.fyId, itemId: l.itemId, date: doc.date, source, sourceId: doc.id, sourceNo: doc.no, lineId: l.id,
      party, spec: l.spec ?? l.item.spec, remarks: l.remarks,
    };
    const lots = await tx.stockLot.findMany({ where: { itemId: l.itemId, date: { lte: doc.date }, qtyRemaining: { gt: 0 } }, orderBy: OLDEST });
    const picks = consumeFifo(lots, l.qty, l.item.name);
    const average = office.issueMethod === "WEIGHTED_AVERAGE";
    if (average) {
      await recompute(tx, l.item, ctx.fyId);
      const last = await tx.ledgerEntry.findFirst({ where: { itemId: l.itemId, fyId: ctx.fyId }, orderBy: LATEST });
      if (last && last.date > doc.date)
        throw new AppError(`"${l.item.name}" मा ${toDev(adToBs(last.date))} को प्रविष्टि भइसकेको छ। भारित औसतमा त्यसअघिको मितिमा निकासा गर्न मिल्दैन।`);
      if (!last || D(last.balanceQty).lt(D(l.qty))) throw insufficient(l.item.name, last?.balanceQty ?? 0, l.qty);
      const o = averageOut(last.balanceQty, last.balanceAmount, l.qty);
      await tx.ledgerEntry.create({ data: { ...row, outQty: l.qty, outRate: o.rate.toString(), outAmount: o.amount.toString() } });
    }
    for (const p of picks) {
      await tx.stockLot.update({ where: { id: p.lotId }, data: { qtyRemaining: { decrement: p.qty.toString() }, amountRemaining: { decrement: p.amount.toString() } } });
      if (!average) await tx.ledgerEntry.create({ data: { ...row, lotId: p.lotId, outQty: p.qty.toString(), outRate: p.rate.toString(), outAmount: p.amount.toString() } });
    }
  }
  await recomputeAll(ctx, doc.lines.map((l: any) => l.item));
}

/** हस्तान्तरण / निसर्ग of asset units, one ledger row per unit. */
export async function postUnitsOut(ctx: Ctx, doc: any, source: LedgerSource, party: string | null) {
  const { tx, office } = ctx;
  for (const l of doc.lines) {
    const u = l.assetUnit;
    if (u.status !== "ACTIVE") throw new AppError(`पहिचान नं. "${u.idNo}" अब कार्यालयको मौज्दातमा छैन।`);
    if (u.postedDate > doc.date) throw new AppError(`पहिचान नं. "${u.idNo}" ${toDev(adToBs(u.postedDate))} मा मात्र दाखिला भएको हो।`);
    await tx.assetUnit.update({ where: { id: u.id }, data: { status: source === "TRANSFER" ? "TRANSFERRED" : "DISPOSED" } });
    await tx.ledgerEntry.create({ data: {
      officeId: office.id, fyId: ctx.fyId, itemId: u.itemId, date: doc.date, source, sourceId: doc.id, sourceNo: doc.no, lineId: l.id,
      outQty: 1, outRate: u.cost, outAmount: u.cost, spec: u.spec, model: u.model, manufacturer: u.manufacturer, lifeYears: u.lifeYears,
      receiptSource: u.source, idNos: u.idNo, party, remarks: l.remarks,
    } });
  }
  await recomputeAll(ctx, doc.lines.map((l: any) => l.item));
}

/** A receipt can be undone only while everything it brought in is still untouched. */
async function undoReceiptStock(ctx: Ctx, doc: any) {
  const { tx, office } = ctx;
  for (const l of doc.lines) {
    const used = () => new AppError(`"${l.item.name}" यो दाखिलापछि निकासा वा पुनर्मूल्याङ्कन भइसकेको छ। पहिले पछिल्लो निकासा उल्टाउनुहोस्।`);
    for (const lot of await tx.stockLot.findMany({ where: { receiptLineId: l.id } })) {
      if (!lot.qtyRemaining.eq(lot.qtyIn) || !lot.amountRemaining.eq(lot.amountIn)) throw used();
      if (office.issueMethod === "WEIGHTED_AVERAGE") {
        // Under average cost every later issue already carries part of this receipt's value.
        const entry = await tx.ledgerEntry.findFirstOrThrow({ where: { source: "RECEIPT", lineId: l.id, isReversal: false } });
        if (await tx.ledgerEntry.findFirst({ where: { itemId: l.itemId, seq: { gt: entry.seq }, isReversal: false, outQty: { gt: 0 }, reversal: null } })) throw used();
      }
      await tx.stockLot.update({ where: { id: lot.id }, data: { qtyRemaining: 0, amountRemaining: 0 } });
    }
    const units = await tx.assetUnit.findMany({ where: { receiptLineId: l.id } });
    const busy = units.find((u) => u.status !== "ACTIVE" || u.holder);
    if (busy) throw new AppError(`पहिचान नं. "${busy.idNo}" जिम्मा, हस्तान्तरण वा निसर्ग भइसकेको छ। पहिले त्यो फिर्ता गर्नुहोस्।`);
    await tx.assetUnit.updateMany({ where: { receiptLineId: l.id }, data: { status: "REVERSED" } });
  }
}

export async function returnToLots(tx: Tx, r: { itemId: string; lotId: string | null; outQty: Num; outAmount: Num }) {
  if (r.lotId) {
    await tx.stockLot.update({ where: { id: r.lotId }, data: { qtyRemaining: { increment: r.outQty.toString() }, amountRemaining: { increment: r.outAmount.toString() } } });
    return;
  }
  // Weighted-average rows are not tied to a lot: refill the most recently used lots.
  let qty = D(r.outQty), amount = D(r.outAmount);
  for (const lot of await tx.stockLot.findMany({ where: { itemId: r.itemId }, orderBy: LATEST })) {
    const room = D(lot.qtyIn).minus(D(lot.qtyRemaining));
    if (room.lte(0) || qty.lte(0)) continue;
    const put = room.lt(qty) ? room : qty;
    const value = put.eq(qty) ? amount : money(amount.mul(put).div(qty));
    const newQty = D(lot.qtyRemaining).plus(put), newAmount = D(lot.amountRemaining).plus(value);
    await tx.stockLot.update({ where: { id: lot.id }, data: { qtyRemaining: newQty.toString(), amountRemaining: newAmount.toString(), rate: rate4(newAmount, newQty).toString() } });
    qty = qty.minus(put);
    amount = amount.minus(value);
  }
}

/** उल्टो प्रविष्टि: equal negative rows in the same columns; the original rows stay. */
export async function reversePosting(ctx: Ctx, doc: any, source: LedgerSource, date: Date, reason: string) {
  const { tx } = ctx;
  const rows = await tx.ledgerEntry.findMany({ where: { source, sourceId: doc.id, isReversal: false }, include: { item: true } });
  if (source === "RECEIPT") await undoReceiptStock(ctx, doc);
  for (const r of rows) {
    if (source !== "RECEIPT" && r.item.type === "CONSUMABLE") await returnToLots(tx, r);
    const { id, seq, createdAt, item, balanceQty, balanceRate, balanceAmount, reversalOfId, ...copy } = r;
    await tx.ledgerEntry.create({ data: {
      ...copy, fyId: ctx.fyId, date, isReversal: true, isOpening: r.isOpening && r.fyId === ctx.fyId, reversalOfId: id, remarks: reason,
      inQty: r.inQty.neg(), inAmount: r.inAmount.neg(), outQty: r.outQty.neg(), outAmount: r.outAmount.neg(),
    } });
  }
  if (source !== "RECEIPT") {
    const unitIds = doc.lines.map((l: any) => l.assetUnitId).filter(Boolean);
    if (unitIds.length) await tx.assetUnit.updateMany({ where: { id: { in: unitIds } }, data: { status: "ACTIVE" } });
  }
  await recomputeAll(ctx, rows.map((r) => r.item));
}

/** When an office switches method, spread the ledger value back over the remaining lots. */
export async function revalueLots(tx: Tx, officeId: string, fyId: string) {
  for (const it of await tx.item.findMany({ where: { officeId, type: "CONSUMABLE" } })) {
    const last = await tx.ledgerEntry.findFirst({ where: { itemId: it.id, fyId }, orderBy: LATEST });
    const lots = await tx.stockLot.findMany({ where: { itemId: it.id, qtyRemaining: { gt: 0 } }, orderBy: OLDEST });
    if (!last || !lots.length) continue;
    const parts = allocate(last.balanceAmount, lots.map((l) => l.qtyRemaining));
    for (const [i, l] of lots.entries())
      await tx.stockLot.update({ where: { id: l.id }, data: { amountRemaining: parts[i].toString(), rate: rate4(parts[i], l.qtyRemaining).toString() } });
  }
}

/** Consistency check: what is physically tracked must equal the ledger balance. */
export async function verifyItem(tx: Tx, itemId: string) {
  const item = await tx.item.findUniqueOrThrow({ where: { id: itemId } });
  const last = await tx.ledgerEntry.findFirst({ where: { itemId }, orderBy: [{ fy: { startYear: "desc" } }, ...LATEST] });
  const parts: { q: Num; a: Num }[] = item.type === "CONSUMABLE"
    ? (await tx.stockLot.findMany({ where: { itemId } })).map((l) => ({ q: l.qtyRemaining, a: l.amountRemaining }))
    : (await tx.assetUnit.findMany({ where: { itemId, status: "ACTIVE" } })).map((u) => ({ q: 1, a: u.cost }));
  return {
    qtyOk: sum(parts.map((p) => p.q)).eq(D(last?.balanceQty)),
    amountOk: sum(parts.map((p) => p.a)).eq(D(last?.balanceAmount)),
  };
}
