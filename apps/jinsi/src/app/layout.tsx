import type { Metadata } from "next";
import { Mukta } from "next/font/google";
import "./globals.css";
// Lets screen labels follow each request's language (नेपाली / English switch in the top bar).
import "@/lib/i18n/server";
import { lang } from "@/lib/i18n";

const mukta = Mukta({ subsets: ["devanagari", "latin"], weight: ["400", "500", "600", "700"], variable: "--font-mukta" });
export const metadata: Metadata = { title: { default: "जिन्सी खाता", template: "%s — जिन्सी खाता" }, description: "सरकारी कार्यालयको जिन्सी व्यवस्थापन", robots: { index: false } };
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang={lang()} className={mukta.variable}><body>{children}</body></html>;
}
