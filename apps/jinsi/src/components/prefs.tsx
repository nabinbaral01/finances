"use client";
import { createContext, useContext, useMemo, useTransition } from "react";
import { makeFmt, type Fmt } from "@/lib/format";
import { setPref } from "@/actions";

const Ctx = createContext<Fmt>(makeFmt(true));
export const useFmt = () => useContext(Ctx);
export function FmtProvider({ dev, children }: { dev: boolean; children: React.ReactNode }) {
  return <Ctx.Provider value={useMemo(() => makeFmt(dev), [dev])}>{children}</Ctx.Provider>;
}
export function DigitToggle({ dev }: { dev: boolean }) {
  const [busy, go] = useTransition();
  return (
    <button type="button" disabled={busy} onClick={() => go(() => setPref("digits", dev ? "en" : "ne"))} aria-label="अङ्क परिवर्तन"
      className="flex h-9 items-center overflow-hidden rounded-md border border-line text-sm">
      <span className={`px-2 py-1.5 ${dev ? "bg-primary text-white" : ""}`}>१२३</span><span className={`px-2 py-1.5 ${dev ? "" : "bg-primary text-white"}`}>123</span>
    </button>
  );
}
export function FySelect({ value, options }: { value: string; options: Record<string, string> }) {
  const [busy, go] = useTransition();
  return (
    <select aria-label="आर्थिक वर्ष" value={value} disabled={busy} onChange={(e) => { const v = e.target.value; go(() => setPref("fy", v)); }} className="h-9 rounded-md border border-line bg-white px-2 text-sm">
      {Object.entries(options).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
    </select>
  );
}
