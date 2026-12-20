import { CloseYear, OfficeForm } from "@/components/admin-forms";
import { Badge, PageHead } from "@/components/ui";
import { staffCtx } from "@/lib/context";
import { db, plain } from "@/lib/db";
import { fyLabel, isoOf, todayIso } from "@/lib/dates";
import { DEFAULT_FORM_NUMBERS, DOCS, formNo } from "@/lib/docs/config";
import { L } from "@/lib/i18n";
import { pendingInFy } from "@/lib/services/admin";

export default async function SettingsPage() {
  const { office, fys, fmt } = await staffCtx("ADMIN");
  const open = fys.find((x) => x.status === "OPEN");
  const label = (k: string) => k in DOCS ? DOCS[k as "RECEIPT"].title : ({ LEDGER_CONSUMABLE: "खर्च हुने खाता", LEDGER_ASSET: "सम्पत्ति खाता", INSPECTION: "निरीक्षण प्रतिवेदन" } as Record<string, string>)[k];
  return (
    <>
      <PageHead crumbs={[[L.settings]]} title={L.settings} />
      <OfficeForm office={plain(office)} formNumbers={Object.keys(DEFAULT_FORM_NUMBERS).map((k) => [k, label(k), formNo(office, k)])} />
      <section className="mt-10 border-t border-line pt-6">
        <h2 className="mb-3 text-lg font-semibold">आर्थिक वर्ष</h2>
        <ul className="mb-5 space-y-1.5">{fys.map((x) => <li key={x.id} className="flex items-center gap-3"><span className="w-20 font-medium">{fmt.n(fyLabel(x.startYear))}</span><span className="text-muted">{fmt.date(x.startDate)} — {fmt.date(x.endDate)}</span><Badge className={x.status === "OPEN" ? "bg-green-100 text-green-900" : "bg-slate-200"}>{x.status === "OPEN" ? "खुला" : "बन्द"}</Badge></li>)}</ul>
        {open && <CloseYear label={fmt.n(fyLabel(open.startYear))} ended={todayIso() > isoOf(open.endDate)} pending={await pendingInFy(db, open.id)} />}
      </section>
    </>
  );
}
