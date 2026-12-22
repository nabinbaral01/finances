import { expect, it } from "vitest";
import { adToBs, bsToAd, dateOf, fyRange, fyStartYearOf, isoOf } from "@/lib/dates";
import { makeFmt, toLatin } from "@/lib/format";

it("converts BS and AD both ways", () => {
  expect(adToBs("2026-12-17")).toBe("2083-09-02");
  expect(bsToAd(2083, 9, 2)).toBe("2026-12-17");
  expect(adToBs(dateOf("2026-12-17"))).toBe("2083-09-02");
  for (let t = Date.UTC(2020, 0, 1); t < Date.UTC(2032, 0, 1); t += 86400000) {
    const iso = isoOf(new Date(t));
    const [y, m, d] = adToBs(iso).split("-").map(Number);
    expect(bsToAd(y, m, d)).toBe(iso);
  }
});
it("rejects days that do not exist", () => expect(bsToAd(2083, 9, 32)).toBeNull());
it("runs the fiscal year from Shrawan 1 to the end of Asar", () => {
  expect(fyStartYearOf(bsToAd(2083, 3, 31)!)).toBe(2082);
  expect(fyStartYearOf(bsToAd(2083, 4, 1)!)).toBe(2083);
  const a = fyRange(2082), b = fyRange(2083);
  expect(+dateOf(b.start) - +dateOf(a.end)).toBe(86400000);
});
it("formats Nepali numbers", () => {
  expect(makeFmt(true).money("1234567")).toBe("१२,३४,५६७.००");
  expect(makeFmt(false).money("-100")).toBe("-100.00");
  expect(makeFmt(false).money("12345678901.5")).toBe("12,34,56,78,901.50");
  expect(toLatin("२०८३-०९")).toBe("2083-09");
});
