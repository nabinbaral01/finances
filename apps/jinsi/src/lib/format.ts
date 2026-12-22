import { D, type Num } from "./ledger/math";
import { adToBs } from "./dates";

const DEV = "०१२३४५६७८९";
export const toDev = (s: string | number) => String(s).replace(/\d/g, (c) => DEV[+c]);
export const toLatin = (s: string) => s.replace(/[०-९]/g, (c) => String(DEV.indexOf(c)));

/** 1234567.5 -> 12,34,567.50 */
export function nepaliCommas(v: Num, dp = 2) {
  const [int, frac] = D(v).abs().toFixed(dp).split(".");
  const head = int.slice(0, -3), tail = int.slice(-3);
  const grouped = head ? head.replace(/\B(?=(\d{2})+(?!\d))/g, ",") + "," + tail : tail;
  return (D(v).lt(0) ? "-" : "") + grouped + (frac ? "." + frac : "");
}

export type Fmt = ReturnType<typeof makeFmt>;
export function makeFmt(dev: boolean) {
  const n = (s: string | number | null | undefined) => (s == null ? "" : dev ? toDev(s) : String(s));
  const blank = (v: unknown) => v == null || v === "";
  return {
    dev, n,
    money: (v: Num | null | undefined) => (blank(v) ? "" : n(nepaliCommas(v!))),
    /** up to 4 decimals, so quantity × rate can be checked by hand */
    rate: (v: Num | null | undefined) => (blank(v) ? "" : n(nepaliCommas(v!, Math.max(2, D(v!).dp())))),
    qty: (v: Num | null | undefined) => (blank(v) ? "" : n(nepaliCommas(v!, D(v!).dp()))),
    date: (d: Date | string | null | undefined) => n(adToBs(d)),
  };
}
