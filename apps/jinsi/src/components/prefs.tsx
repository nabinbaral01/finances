"use client";
import { createContext, useContext, useMemo, useTransition } from "react";
import { makeFmt, type Fmt } from "@/lib/format";
import { setPref } from "@/actions";
import { LANG_COOKIE, lang, tr } from "@/lib/i18n";

const Ctx = createContext<Fmt>(makeFmt(true));
export const useFmt = () => useContext(Ctx);
export function FmtProvider({ dev, children }: { dev: boolean; children: React.ReactNode }) {
  return <Ctx.Provider value={useMemo(() => makeFmt(dev), [dev])}>{children}</Ctx.Provider>;
}
export function DigitToggle({ dev }: { dev: boolean }) {
  const [busy, go] = useTransition();
  return (
    <button type="button" disabled={busy} onClick={() => go(() => setPref("digits", dev ? "en" : "ne"))} aria-label={tr("अङ्क परिवर्तन")}
      className="flex h-9 items-center overflow-hidden rounded-md border border-line text-sm">
      <span className={`px-2 py-1.5 ${dev ? "bg-primary text-white" : ""}`}>१२३</span><span className={`px-2 py-1.5 ${dev ? "" : "bg-primary text-white"}`}>123</span>
    </button>
  );
}
/** नेपाली | English: the screen language of this browser. Printed government forms stay in Nepali. */
export function LangToggle() {
  const en = lang() === "en";
  const pick = async (v: "ne" | "en") => {
    if ((v === "en") === en) return;
    document.cookie = `${LANG_COOKIE}=${v}; path=/; max-age=31536000; samesite=lax`;
    await setPref("digits", v).catch(() => undefined); // English reads with 123, Nepali with १२३; the digit switch still works after
    window.location.reload(); // every label, on the server and in the browser, is drawn again in the new language
  };
  return (
    <div role="group" aria-label={tr("भाषा / Language")} className="flex h-9 items-center overflow-hidden rounded-md border border-line text-sm">
      <button type="button" onClick={() => pick("ne")} className={`h-full px-2.5 ${!en ? "bg-primary text-white" : "hover:bg-canvas"}`}>{tr("नेपाली")}</button>
      <button type="button" onClick={() => pick("en")} className={`h-full px-2.5 ${en ? "bg-primary text-white" : "hover:bg-canvas"}`}>English</button>
    </div>
  );
}
export function FySelect({ value, options }: { value: string; options: Record<string, string> }) {
  const [busy, go] = useTransition();
  return (
    <select aria-label={tr("आर्थिक वर्ष")} value={value} disabled={busy} onChange={(e) => { const v = e.target.value; go(() => setPref("fy", v)); }} className="h-9 rounded-md border border-line bg-white px-2 text-sm">
      {Object.entries(options).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
    </select>
  );
}
