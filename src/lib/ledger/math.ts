/**
 * Pure ledger arithmetic — no database, fully unit-tested.
 * Amounts (2 decimals) are authoritative; rates (4 decimals) are derived from them, so
 * rounding differences can never leave a balance of "0 quantity, 0.01 rupee".
 */
import Decimal from "decimal.js";
import { AppError } from "../errors";

export type Num = Decimal | string | number | { toString(): string };
export const D = (v: Num | null | undefined) => new Decimal(v == null || v === "" ? 0 : v.toString());
export const money = (v: Num) => D(v).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
export const rate4 = (amount: Num, qty: Num) =>
  D(qty).isZero() ? D(0) : D(amount).div(D(qty)).toDecimalPlaces(4, Decimal.ROUND_HALF_UP);
export const sum = (xs: Num[]) => xs.reduce<Decimal>((a, b) => a.plus(D(b)), D(0));

/** Split `total` in proportion to `weights`; the last non-zero weight absorbs rounding. */
export function allocate(total: Num, weights: Num[]): Decimal[] {
  const t = money(total);
  const w = weights.map(D);
  const all = sum(w);
  if (all.isZero()) return w.map(() => D(0));
  let last = 0;
  w.forEach((x, i) => { if (x.gt(0)) last = i; });
  let given = D(0);
  const out = w.map((x, i) => {
    if (i === last) return D(0);
    const share = money(t.mul(x).div(all));
    given = given.plus(share);
    return share;
  });
  out[last] = t.minus(given);
  return out;
}

export type DocTotals = { subtotal: Decimal; vat: Decimal; other: Decimal; grand: Decimal };
export function docTotals(amounts: Num[], vatRate: Num, otherCost: Num = 0): DocTotals {
  const subtotal = money(sum(amounts));
  const vat = money(subtotal.mul(D(vatRate)).div(100));
  const other = money(otherCost);
  return { subtotal, vat, other, grand: subtotal.plus(vat).plus(other) };
}

/**
 * परल मूल्य: price + (VAT when not claimable) + share of other costs.
 * Other cost is split by value; if every line is free of cost, by quantity.
 */
export function landedCosts(
  lines: { qty: Num; amount: Num }[],
  opts: { vatRate: Num; vatInCost: boolean; otherCost: Num },
) {
  const { vat, other } = docTotals(lines.map((l) => l.amount), opts.vatRate, opts.otherCost);
  const byValue = lines.map((l) => l.amount);
  const weights = sum(byValue).isZero() ? lines.map((l) => l.qty) : byValue;
  const vatShare = allocate(opts.vatInCost ? vat : 0, weights);
  const otherShare = allocate(other, weights);
  return lines.map((l, i) => {
    const costAmount = money(l.amount).plus(vatShare[i]).plus(otherShare[i]);
    return { costAmount, costRate: rate4(costAmount, l.qty) };
  });
}

export type Lot = { id: string; qtyRemaining: Num; amountRemaining: Num; rate: Num };
export type Pick = { lotId: string; qty: Decimal; rate: Decimal; amount: Decimal };

/** FIFO: lots must be given oldest first. Emptying a lot takes its full remaining amount. */
export function consumeFifo(lots: Lot[], qty: Num, itemName = "सामान"): Pick[] {
  let need = D(qty);
  if (need.lte(0)) throw new AppError("परिमाण शून्यभन्दा बढी हुनुपर्छ।");
  const available = sum(lots.map((l) => l.qtyRemaining));
  if (need.gt(available)) throw insufficient(itemName, available, need);
  const out: Pick[] = [];
  for (const lot of lots) {
    if (need.isZero()) break;
    const left = D(lot.qtyRemaining);
    if (left.isZero()) continue;
    const take = Decimal.min(left, need);
    const amount = take.eq(left)
      ? money(lot.amountRemaining)
      : Decimal.min(money(take.mul(D(lot.rate))), money(lot.amountRemaining));
    out.push({ lotId: lot.id, qty: take, rate: take.eq(left) ? rate4(amount, take) : D(lot.rate), amount });
    need = need.minus(take);
  }
  return out;
}

export function insufficient(itemName: string, available: Num, need: Num) {
  return new AppError(
    `मौज्दात अपुग: "${itemName}" को बाँकी परिमाण ${D(available)} मात्र छ, तर ${D(need)} माग गरिएको छ।`,
  );
}

/** Weighted average issue value from the balance at the time of issue. */
export function averageOut(balanceQty: Num, balanceAmount: Num, qty: Num) {
  const amount = D(qty).eq(D(balanceQty)) ? money(balanceAmount) : money(D(balanceAmount).mul(D(qty)).div(D(balanceQty)));
  return { amount, rate: rate4(amount, qty) };
}

export type Movement = { inQty: Num; inAmount: Num; outQty: Num; outAmount: Num };

/** बाँकी = अघिल्लो बाँकी + आम्दानी − निकासा, row by row. Throws if it ever goes negative. */
export function runningBalances(rows: Movement[], itemName = "सामान", start: { qty: Num; amount: Num } = { qty: 0, amount: 0 }) {
  let qty = D(start.qty);
  let amount = D(start.amount);
  return rows.map((r) => {
    qty = qty.plus(D(r.inQty)).minus(D(r.outQty));
    amount = amount.plus(D(r.inAmount)).minus(D(r.outAmount));
    if (qty.lt(0) || amount.lt(0) || (qty.isZero() && !amount.isZero()))
      throw new AppError(`यो प्रविष्टिले "${itemName}" को मौज्दात ऋणात्मक वा बेमेल बनाउँछ, त्यसैले रोकियो। मिति र परिमाण जाँच्नुहोस्।`);
    return { balanceQty: qty, balanceAmount: amount, balanceRate: rate4(amount, qty) };
  });
}
