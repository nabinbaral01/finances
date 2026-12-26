"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Bell } from "lucide-react";
import { getNotices, markNoticesSeen, type Notice } from "@/actions";
import { T } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { useFmt } from "./prefs";

/** amount in the notice is paisa (a string); the formatter wants rupees. */
const rupees = (p: unknown) => { try { const n = BigInt(String(p ?? 0)); return `${n / 100n}.${String(n % 100n).padStart(2, "0")}`; } catch { return "0"; } };

/** One line of text for a notice from the Lekha system, in the screen language. */
function useText() {
  const f = useFmt();
  return (n: Notice) => {
    const d = n.data, no = f.n(String(d.no ?? "")), amt = d.amount != null ? f.money(rupees(d.amount)) : "", why = d.reason ? `: ${d.reason}` : "";
    const vno = d.voucherNo != null ? f.n(String(d.voucherNo)) : "";
    switch (n.kind) {
      case "PR_VOUCHER_MADE": return T(`लेखा शाखाले भुक्तानी सिफारिस नं. ${no} (${d.vendor ?? ""}) को भुक्तानी भौचर बनाउँदैछ।`, `Accounts is making the payment voucher for recommendation no. ${no} (${d.vendor ?? ""}).`);
      case "PR_PAID": return T(`भुक्तानी सिफारिस नं. ${no} को भुक्तानी भयो: रु. ${amt}${vno ? `, गो.भौ.नं. ${vno}` : ""}।`, `Recommendation no. ${no} is paid: Rs. ${amt}${vno ? `, voucher no. ${vno}` : ""}.`);
      case "PR_VOUCHER_CANCELLED": return T(`लेखा शाखाले भुक्तानी सिफारिस नं. ${no} को भौचर रद्द गर्‍यो${why}`, `Accounts cancelled the voucher for recommendation no. ${no}${why}`);
      case "PR_VOUCHER_DELETED": return T(`लेखा शाखाले भुक्तानी सिफारिस नं. ${no} को भौचर मेटायो${why}`, `Accounts deleted the voucher for recommendation no. ${no}${why}`);
      case "PR_DELETED": return T(`लेखा शाखाले भुक्तानी सिफारिस नं. ${no} (${d.vendor ?? ""}) हटायो${why}`, `Accounts removed recommendation no. ${no} (${d.vendor ?? ""})${why}`);
      case "PO_HOLD_RELEASED": return T(`लेखा शाखाले खरिद आदेश नं. ${no} को बजेट रोक्का रु. ${amt} फुकुवा गर्‍यो${why}`, `Accounts released the budget hold of Rs. ${amt} for purchase order no. ${no}${why}`);
      default: return n.kind;
    }
  };
}

/** Bell in the top bar: notices from the Lekha system, with the unread count. Checks again every minute. */
export function Notices() {
  const [data, setData] = useState<{ unread: number; items: Notice[] } | null>(null), [open, setOpen] = useState(false), [fresh, setFresh] = useState(0);
  const box = useRef<HTMLDivElement>(null), text = useText(), f = useFmt();
  const load = () => getNotices().then((r) => r && setData(r)).catch(() => undefined);
  useEffect(() => { load(); const t = setInterval(load, 60000); return () => clearInterval(t); }, []);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);
  const toggle = async () => {
    const next = !open;
    setOpen(next);
    if (next) setFresh(data?.unread ?? 0); // highlighted while the list is open
    if (next && data?.unread) { await markNoticesSeen(); setData({ ...data, unread: 0 }); }
  };
  const unread = data?.unread ?? 0;
  return (
    <div ref={box} className="relative">
      <button type="button" onClick={toggle} aria-expanded={open} aria-label={T("सूचना", "Notifications")} title={T("सूचना", "Notifications")}
        className="relative grid size-9 place-items-center rounded-md border border-line hover:bg-canvas">
        <Bell className="size-4" />
        {unread > 0 && <span className="absolute -right-1.5 -top-1.5 grid min-w-5 place-items-center rounded-full bg-red-600 px-1 text-[11px] font-semibold leading-5 text-white">{unread > 9 ? "9+" : f.n(String(unread))}</span>}
      </button>
      {open && (
        <div className="absolute right-0 z-40 mt-1 w-[min(24rem,92vw)] rounded-md border border-line bg-white shadow-lg">
          <p className="border-b border-line px-3 py-2 text-sm font-semibold">{T("लेखा शाखाबाट सूचना", "Notices from Accounts")}</p>
          {!data?.items.length ? <p className="px-3 py-6 text-center text-sm text-muted">{T("कुनै सूचना छैन।", "No notices.")}</p> : (
            <ul className="max-h-96 overflow-y-auto">
              {data.items.map((n, i) => {
                const body = <><span className="block">{text(n)}</span><span className="mt-0.5 block text-xs text-muted">{f.date(n.at.slice(0, 10))} {new Date(n.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</span></>;
                return (
                  <li key={n.id} className={cn("border-b border-line text-sm last:border-0", i < fresh && "bg-primary/5")}>
                    {n.href ? <Link href={n.href} onClick={() => setOpen(false)} className="block px-3 py-2 hover:bg-canvas">{body}</Link> : <div className="px-3 py-2">{body}</div>}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
