import ne from "./ne";
import en from "./en";
export const L = process.env.NEXT_PUBLIC_LOCALE === "en" ? en : ne;
/** Printed government forms are always in Nepali. */
export const NE = ne;
