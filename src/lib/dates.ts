import NepaliDateModule from "nepali-date-converter";
// The package ships both CJS and ESM; normalise the default export for Node and bundlers.
const NepaliDate = ((NepaliDateModule as any).default ?? NepaliDateModule) as typeof NepaliDateModule;

/** Dates travel as AD ISO strings (YYYY-MM-DD), are stored as DATE, and are shown in BS. */
export const BS_MONTHS = ["बैशाख", "जेठ", "असार", "साउन", "भदौ", "असोज", "कात्तिक", "मंसिर", "पुस", "माघ", "फागुन", "चैत"];
const pad = (n: number) => String(n).padStart(2, "0");
const localIso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

export const isoOf = (d: Date | string) => (typeof d === "string" ? d : d.toISOString()).slice(0, 10);
export const dateOf = (iso: string) => new Date(`${iso.slice(0, 10)}T00:00:00.000Z`);

export function todayIso(now = new Date()) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kathmandu" }).format(now);
}
export function adToBsParts(iso: string) {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  const n = new NepaliDate(new Date(y, m - 1, d, 12));
  return { y: n.getYear(), m: n.getMonth() + 1, d: n.getDate() };
}
export function adToBs(d: Date | string | null | undefined) {
  if (!d) return "";
  const p = adToBsParts(isoOf(d));
  return `${p.y}-${pad(p.m)}-${pad(p.d)}`;
}
export function bsToAd(y: number, m: number, d: number): string | null {
  if (y < 2000 || y > 2089 || m < 1 || m > 12 || d < 1 || d > 32) return null;
  try {
    const iso = localIso(new NepaliDate(y, m - 1, d).toJsDate());
    const back = adToBsParts(iso);
    return back.y === y && back.m === m && back.d === d ? iso : null; // rejects e.g. 32 in a 31-day month
  } catch { return null; }
}
export const daysInBsMonth = (y: number, m: number) => [32, 31, 30, 29].find((d) => bsToAd(y, m, d)) ?? 30;

/** Nepal's fiscal year runs साउन १ – असार मसान्त. */
export function fyStartYearOf(iso: string) {
  const p = adToBsParts(iso);
  return p.m >= 4 ? p.y : p.y - 1;
}
export function fyRange(startYear: number) {
  return {
    start: bsToAd(startYear, 4, 1)!,
    end: bsToAd(startYear + 1, 3, daysInBsMonth(startYear + 1, 3))!,
  };
}
export const fyLabel = (startYear: number) => `${startYear}/${String((startYear + 1) % 100).padStart(2, "0")}`;
export const daysBetween = (a: string, b: string) => Math.round((+dateOf(b) - +dateOf(a)) / 86400000);
