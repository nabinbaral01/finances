import * as React from "react";
import Link from "next/link";
import type { DocStatus } from "@prisma/client";
import { ChevronRight } from "lucide-react";
import { L } from "@/lib/i18n";
import { cn } from "@/lib/utils";
export { Button, buttonVariants } from "./button";

export const inputClass = "h-9 w-full rounded-md border border-line bg-white px-2.5 placeholder:text-slate-400 focus-visible:border-primary disabled:bg-canvas disabled:text-muted";
export const Input = ({ className, ...p }: React.ComponentProps<"input">) => <input className={cn(inputClass, className)} {...p} />;
export const Select = ({ className, options, blank, ...p }: React.ComponentProps<"select"> & { options: Record<string, string>; blank?: string }) => (
  <select className={cn(inputClass, "pr-7", className)} {...p}>
    {blank !== undefined && <option value="">{blank}</option>}
    {Object.entries(options).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
  </select>
);
export function Labeled({ label, required, hint, children, className }: { label: string; required?: boolean; hint?: string; children: React.ReactNode; className?: string }) {
  return (
    <label className={cn("block", className)}>
      <span className="mb-1 block text-sm font-medium">{label}{required && <span className="text-red-700"> *</span>}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-muted">{hint}</span>}
    </label>
  );
}
const STATUS: Record<DocStatus, string> = {
  DRAFT: "bg-amber-100 text-amber-900", RECOMMENDED: "bg-blue-100 text-blue-900", APPROVED: "bg-green-100 text-green-900",
  REVERSED: "bg-red-100 text-red-900", CANCELLED: "bg-slate-200 text-slate-700",
};
export const Badge = ({ className, children }: { className?: string; children: React.ReactNode }) => (
  <span className={cn("inline-block whitespace-nowrap rounded px-2 py-0.5 text-xs font-medium", className)}>{children}</span>
);
export const StatusBadge = ({ status }: { status: DocStatus }) => <Badge className={STATUS[status]}>{L.statuses[status]}</Badge>;

export type Crumb = [label: string, href?: string];
export function PageHead({ crumbs, title, children }: { crumbs: Crumb[]; title: string; children?: React.ReactNode }) {
  return (
    <div className="no-print mb-5">
      <nav aria-label="breadcrumb" className="mb-1 flex flex-wrap items-center gap-1 text-sm text-muted">
        <Link href="/" className="hover:text-primary hover:underline">{L.app}</Link>
        {crumbs.map(([l, h]) => (
          <span key={l} className="flex items-center gap-1"><ChevronRight className="size-3.5" aria-hidden />{h ? <Link href={h} className="hover:text-primary hover:underline">{l}</Link> : l}</span>
        ))}
      </nav>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">{title}</h1>
        <div className="flex flex-wrap items-center gap-2">{children}</div>
      </div>
    </div>
  );
}
export const TableWrap = ({ children }: { children: React.ReactNode }) => <div className="overflow-x-auto rounded-md border border-line">{children}</div>;
export const tableClass = "w-full text-left [&_td]:border-t [&_td]:border-line [&_td]:px-3 [&_td]:py-2 [&_th]:whitespace-nowrap [&_th]:bg-canvas [&_th]:px-3 [&_th]:py-2 [&_th]:text-sm [&_th]:font-semibold [&_tbody_tr:hover]:bg-primary-soft/50";
export const Empty = ({ children }: { children?: React.ReactNode }) => <p className="rounded-md border border-dashed border-line px-4 py-10 text-center text-muted">{children ?? L.empty}</p>;
export const Alert = ({ tone = "amber", children }: { tone?: "amber" | "red" | "blue" | "green"; children: React.ReactNode }) => (
  <div role={tone === "red" ? "alert" : "status"} className={cn("no-print mb-4 rounded-md border px-3.5 py-2.5", {
    amber: "border-amber-300 bg-amber-50 text-amber-950", red: "border-red-300 bg-red-50 text-red-900", blue: "border-blue-200 bg-primary-soft", green: "border-green-300 bg-green-50 text-green-950",
  }[tone])}>{children}</div>
);
