import { describe, expect, it } from "vitest";
import { allocate, averageOut, consumeFifo, docTotals, landedCosts, runningBalances, sum } from "@/lib/ledger/math";

const s = (x: { toString(): string }) => x.toString();
const lot = (id: string, q: number, r: number) => ({ id, qtyRemaining: q, amountRemaining: q * r, rate: r });

describe("balance", () => {
  it("runs row by row for quantity and amount", () => {
    const b = runningBalances([
      { inQty: 10, inAmount: 1000, outQty: 0, outAmount: 0 },
      { inQty: 5, inAmount: 600, outQty: 0, outAmount: 0 },
      { inQty: 0, inAmount: 0, outQty: 12, outAmount: 1240 },
    ]);
    expect(b.map((x) => [s(x.balanceQty), s(x.balanceAmount), s(x.balanceRate)])).toEqual([
      ["10", "1000", "100"], ["15", "1600", "106.6667"], ["3", "360", "120"],
    ]);
  });
  it("refuses a negative balance anywhere in the sequence", () => {
    expect(() => runningBalances([
      { inQty: 0, inAmount: 0, outQty: 1, outAmount: 10 },
      { inQty: 5, inAmount: 50, outQty: 0, outAmount: 0 },
    ])).toThrow(/ऋणात्मक/);
  });
  it("returns to the earlier balance after a reversal (negative row)", () => {
    const b = runningBalances([
      { inQty: 10, inAmount: 1000, outQty: 0, outAmount: 0 },
      { inQty: 0, inAmount: 0, outQty: 4, outAmount: 400 },
      { inQty: 0, inAmount: 0, outQty: -4, outAmount: -400 },
    ]);
    expect([s(b[2].balanceQty), s(b[2].balanceAmount)]).toEqual(["10", "1000"]);
  });
});

describe("FIFO", () => {
  it("splits one issue across two lots at different rates", () => {
    const p = consumeFifo([lot("a", 10, 100), lot("b", 10, 120)], 15);
    expect(p.map((x) => [x.lotId, s(x.qty), s(x.rate), s(x.amount)])).toEqual([["a", "10", "100", "1000"], ["b", "5", "120", "600"]]);
  });
  it("blocks negative stock with a Nepali message", () => {
    expect(() => consumeFifo([lot("a", 3, 10)], 4, "पेपर")).toThrow(/मौज्दात अपुग/);
  });
  it("leaves no paisa behind when a lot with a recurring rate is used up", () => {
    let l = { id: "a", qtyRemaining: 3, amountRemaining: 100, rate: 33.3333 } as any;
    const amounts = [1, 1, 1].map((q) => {
      const [p] = consumeFifo([l], q);
      l = { ...l, qtyRemaining: l.qtyRemaining - q, amountRemaining: +(l.amountRemaining - +p.amount).toFixed(2) };
      return s(p.amount);
    });
    expect(amounts).toEqual(["33.33", "33.33", "33.34"]);
  });
  it("handles fractional quantities exactly", () => {
    const p = consumeFifo([lot("a", 0.3, 10)], 0.1);
    expect(s(p[0].qty)).toBe("0.1");
  });
});

describe("cost", () => {
  it("adds VAT and splits other cost by value", () => {
    const c = landedCosts([{ qty: 10, amount: 1000 }, { qty: 1, amount: 3000 }], { vatRate: 13, vatInCost: true, otherCost: 400 });
    expect(c.map((x) => [s(x.costAmount), s(x.costRate)])).toEqual([["1230", "123"], ["3690", "3690"]]);
  });
  it("leaves VAT out when the office can claim it", () => {
    expect(s(landedCosts([{ qty: 10, amount: 1000 }], { vatRate: 13, vatInCost: false, otherCost: 0 })[0].costAmount)).toBe("1000");
  });
  it("splits by quantity when the goods were free", () => {
    const c = landedCosts([{ qty: 1, amount: 0 }, { qty: 3, amount: 0 }], { vatRate: 0, vatInCost: true, otherCost: 100 });
    expect(c.map((x) => s(x.costAmount))).toEqual(["25", "75"]);
  });
  it("always allocates exactly the total", () => {
    const a = allocate("100", [1, 1, 1, 0]);
    expect([a.map(s), s(sum(a))]).toEqual([["33.33", "33.33", "33.34", "0"], "100"]);
  });
  it("totals a purchase order", () => {
    const t = docTotals(["999.99", "0.01"], 13);
    expect([s(t.subtotal), s(t.vat), s(t.grand)]).toEqual(["1000", "130", "1130"]);
  });
});

it("weighted average empties the balance exactly", () => {
  expect(s(averageOut(3, "100", 1).amount)).toBe("33.33");
  expect(s(averageOut(2, "66.67", 2).amount)).toBe("66.67");
});
