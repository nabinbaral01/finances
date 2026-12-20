import type { Metadata } from "next";
import { Mukta } from "next/font/google";
import "./globals.css";

const mukta = Mukta({ subsets: ["devanagari", "latin"], weight: ["400", "500", "600", "700"], variable: "--font-mukta" });
export const metadata: Metadata = { title: { default: "जिन्सी खाता", template: "%s — जिन्सी खाता" }, description: "सरकारी कार्यालयको जिन्सी व्यवस्थापन", robots: { index: false } };
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="ne" className={mukta.variable}><body>{children}</body></html>;
}
