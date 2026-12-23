/**
 * Screen language: नेपाली (default) or English, chosen per browser with the switch in the top bar (cookie
 * jinsi_lang). Printed government forms are always in Nepali (NE).
 *
 * L and T() read the language of the page being drawn: in the browser from the cookie; on the server from the
 * request's cookie (registered by ./server.ts, loaded by the root layout). So one office can work in Nepali
 * while another user reads English, at the same time.
 */
import ne from "./ne";
import en from "./en";
import phrasesEn from "./phrases-en";

export type Lang = "ne" | "en";
export const LANG_COOKIE = "jinsi_lang";
const g = globalThis as unknown as { __jinsiLang?: () => Lang | undefined };

export function lang(): Lang {
  if (typeof window !== "undefined") return new RegExp(`(?:^|;\\s*)${LANG_COOKIE}=en(?:;|$)`).test(document.cookie) ? "en" : "ne";
  return g.__jinsiLang?.() ?? (process.env.NEXT_PUBLIC_LOCALE === "en" ? "en" : "ne");
}

/** Screen labels in the current language. */
export const L: typeof ne = new Proxy({} as typeof ne, {
  get: (_t, k) => (lang() === "en" ? en : ne)[k as keyof typeof ne],
  has: (_t, k) => k in ne,
  ownKeys: () => Reflect.ownKeys(ne),
  getOwnPropertyDescriptor: (_t, k) => ({ enumerable: true, configurable: true, value: (lang() === "en" ? en : ne)[k as keyof typeof ne] }),
});

/** A phrase written in both languages where it is used: T("सुरक्षित भयो।", "Saved."). */
export const T = (neText: string, enText: string) => (lang() === "en" ? enText : neText);

/**
 * Screen text written in Nepali in the code: tr("सुरक्षित भयो।") gives the English from ./phrases-en.ts when the
 * screen is in English (the Nepali itself if no English is there yet). {0}, {1} … are filled with the extra
 * arguments: tr("नं. {0}", no).
 */
export function tr(neText: string, ...args: unknown[]): string {
  const s = lang() === "en" ? (phrasesEn[neText] ?? neText) : neText;
  return args.length ? s.replace(/\{(\d+)\}/g, (_m, i) => String(args[Number(i)] ?? "")) : s;
}

/** Printed government forms are always in Nepali. */
export const NE = ne;
