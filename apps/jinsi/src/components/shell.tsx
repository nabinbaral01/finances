"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { SignOutButton } from "./lekha-session";
import { LEKHA_HOME } from "@/lib/base";
import type { Role } from "@prisma/client";
import { ArrowLeftRight, Wallet, Boxes, ChevronDown, ClipboardCheck, HandCoins, FileClock, History, Home, KeyRound, ListTree, Menu, Settings, Sofa, Trash2, Users, X } from "lucide-react";
import { L, tr } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { DigitToggle, FySelect, LangToggle } from "./prefs";
import { Notices } from "./notices";

// The order the office asked for: the same four first in both groups. The other खर्च हुने forms are linked from /kharcha.
const sub = (kind: "khapne" | "kharcha"): [string, string][] => [
  [`/${kind}/kharid-adesh`, L.purchaseOrder], [`/${kind}/dakhila`, L.receipt], [`/${kind}/maag`, L.requisition],
  [`/${kind}/khata`, kind === "khapne" ? L.ledgerAsset : L.ledgerConsumable],
  ...(kind === "khapne" ? [["/khapne/bhuktani", L.payment], ["/khapne/hastantaran", L.transfer], ["/khapne/nisarga", L.disposal]] : []) as [string, string][],
];

export function Shell({ user, office, fyId, fys, dev, children }: {
  /** mainAdmin: the Lekha Super Admin, who heads both systems. Nobody else is shown the Lekha system. */
  user: { name: string; role: Role; mainAdmin: boolean }; office: string; fyId: string; fys: Record<string, string>; dev: boolean; children: React.ReactNode;
}) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const kindOfPath = (p: string) => (/^\/(assets)(\/|$)/.test(p) ? "khapne" : p.split("/")[1]);
  // The group being worked in opens by itself; the others stay as the user left them.
  const [groups, setGroups] = useState<Record<string, boolean>>(() => ({ [kindOfPath(path)]: true }));
  useEffect(() => { setOpen(false); setGroups((g) => ({ ...g, [kindOfPath(path)]: true })); }, [path]);
  const on = (h: string) => path === h || (h !== "/" && path.startsWith(h + "/"));
  const link = (href: string, label: string, Icon?: typeof Home) => (
    <Link key={href} href={href} aria-current={on(href) ? "page" : undefined}
      className={cn("flex items-center gap-2.5 rounded-md px-3 py-1.5 hover:bg-canvas", !Icon && "py-1 pl-10 text-sm", on(href) && "bg-primary-soft font-medium text-primary")}>
      {Icon && <Icon className="size-4.5 shrink-0" aria-hidden />}{label}
    </Link>
  );
  const toggle = (k: string) => setGroups((g) => ({ ...g, [k]: !g[k] }));
  const staff = user.role !== "REQUESTER";
  const group = (kind: "khapne" | "kharcha", Icon: typeof Home) => (
    <div>
      <div className={cn("flex items-center rounded-md hover:bg-canvas", on(`/${kind}`) && "bg-primary-soft font-medium text-primary")}>
        <Link href={`/${kind}`} aria-current={path === `/${kind}` ? "page" : undefined} className="flex flex-1 items-center gap-2.5 rounded-md py-1.5 pl-3"
          onClick={() => { if (path === `/${kind}`) toggle(kind); }}><Icon className="size-4.5 shrink-0" aria-hidden />{L[kind]}</Link>
        <button type="button" onClick={() => toggle(kind)} aria-expanded={!!groups[kind]} aria-controls={`nav-${kind}`} aria-label={tr("{0} मेनु", L[kind])} className="grid h-9 w-10 place-items-center rounded-md">
          <ChevronDown className={cn("size-4 transition-transform", !groups[kind] && "-rotate-90")} aria-hidden />
        </button>
      </div>
      <div id={`nav-${kind}`} hidden={!groups[kind]}>{(staff ? sub(kind) : sub(kind).filter(([h]) => h.endsWith("/maag"))).map(([h, l]) => link(h, l))}</div>
    </div>
  );
  return (
    <div className="min-h-screen lg:pl-64 print:pl-0">
      <aside className={cn("no-print fixed inset-y-0 left-0 z-40 flex w-64 flex-col border-r border-line bg-white transition-transform lg:translate-x-0", open ? "translate-x-0" : "-translate-x-full invisible lg:visible")}>
        <div className="flex h-14 items-center justify-between border-t-4 border-b-2 border-t-accent border-b-primary px-4">
          <Link href="/" className="text-lg font-bold text-primary">{L.app}</Link>
          <button type="button" className="lg:hidden" aria-label={tr("मेनु बन्द")} onClick={() => setOpen(false)}><X className="size-5" /></button>
        </div>
        <nav aria-label={tr("मुख्य मेनु")} className="flex-1 space-y-1 overflow-y-auto p-2.5">
          {link("/", L.home, Home)}{group("khapne", Sofa)}{group("kharcha", Boxes)}
          {staff && <div className="mt-3 space-y-0.5 border-t border-line pt-3">
            {link("/items", L.items, ClipboardCheck)}{link("/assets", L.assets, ListTree)}{link("/inspection", L.inspection, FileClock)}{link("/bheti", tr("भेटी बुझेको भरपाई"), HandCoins)}{link("/reports", L.reports, History)}{link("/budget", tr("बजेट स्थिति"), Wallet)}
            {(user.role === "ADMIN" || user.role === "AUDITOR") && link("/audit", L.audit, KeyRound)}
            {user.role === "ADMIN" && <>{link("/users", L.users, Users)}{link("/recycle-bin", L.recycleBin, Trash2)}{link("/settings", L.settings, Settings)}</>}
          </div>}
        </nav>
      </aside>
      {open && <button type="button" aria-label={tr("मेनु बन्द")} className="no-print fixed inset-0 z-30 bg-black/30 lg:hidden" onClick={() => setOpen(false)} />}
      {/* Nepal government style: crimson stripe on top, office name in crimson, flag-blue line below. */}
      <header className="no-print sticky top-0 z-20 flex h-14 items-center gap-3 border-t-4 border-b-2 border-t-accent border-b-primary bg-white px-4">
        <button type="button" className="lg:hidden" aria-label={tr("मेनु")} aria-expanded={open} onClick={() => setOpen(true)}><Menu className="size-5" /></button>
        <p className="min-w-0 flex-1 truncate font-bold text-accent">{office}</p>
        {user.mainAdmin && <a href={LEKHA_HOME} className="flex h-9 items-center gap-1.5 rounded-md border border-line px-2.5 text-sm hover:bg-canvas" title={tr("लेखा प्रणालीमा जानुहोस्")}><ArrowLeftRight className="size-4" aria-hidden /><span className="hidden sm:inline">{tr("लेखा प्रणाली")}</span></a>}
        <Notices />
        <div className="hidden sm:block"><LangToggle /></div>
        <div className="hidden sm:block"><DigitToggle dev={dev} /></div>
        <FySelect value={fyId} options={fys} />
        <details className="relative">
          <summary className="flex h-9 list-none items-center rounded-md border border-line px-2.5 text-sm"><span className="max-w-32 truncate">{user.name}</span></summary>
          <div className="absolute right-0 mt-1 w-56 rounded-md border border-line bg-white p-1.5 shadow-lg">
            <p className="border-b border-line px-2.5 py-2 text-sm">{user.name}<span className="block text-muted">{L.roles[user.role]}</span></p>
            <Link href="/account" className="mt-1 flex items-center gap-2 rounded px-2.5 py-2 hover:bg-canvas"><KeyRound className="size-4" />{L.password}</Link>
            <SignOutButton className="flex w-full items-center gap-2 rounded px-2.5 py-2 hover:bg-canvas" />
          </div>
        </details>
      </header>
      <main className="print-root mx-auto max-w-[1500px] p-4 sm:p-6">{children}</main>
    </div>
  );
}
