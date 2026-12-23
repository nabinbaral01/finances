import { notFound } from "next/navigation";
import { CountForm } from "@/components/admin-forms";
import { KV, Sheet, Sign } from "@/components/paper/sheet";
import { PrintButton } from "@/components/print-button";
import { PageHead } from "@/components/ui";
import { staffCtx } from "@/lib/context";
import { db } from "@/lib/db";
import { fyLabel } from "@/lib/dates";
import { L, NE, tr } from "@/lib/i18n";
import { D, sum } from "@/lib/ledger/math";

export default async function InspectionPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params, { user, office, fmt: f } = await staffCtx();
  const x = await db.inspection.findFirst({ where: { id, officeId: office.id }, include: { fy: true, createdBy: true, lines: { include: { item: true, assetUnit: true }, orderBy: { sn: "asc" } } } });
  if (!x) notFound();
  const edit = !x.finalizedAt && (user.role === "STOREKEEPER" || user.role === "ADMIN");
  return (
    <>
      <PageHead crumbs={[[L.inspection, "/inspection"], [f.date(x.date)]]} title={`${L.inspection} — ${x.itemType === "CONSUMABLE" ? L.kharcha : L.khapne}`}><PrintButton /></PageHead>
      {edit && <CountForm id={id} initial={x.lines.map((l) => ({ id: l.id, code: l.item.code, name: l.item.name, idNo: l.assetUnit?.idNo ?? l.removedUnitNo, unit: l.item.unit, ledgerQty: l.ledgerQty.toString(), countedQty: l.countedQty?.toString() ?? "", condition: l.condition, remarks: l.remarks ?? "" }))} />}
      <Sheet office={office} formKey="INSPECTION" title={tr("जिन्सी निरीक्षण प्रतिवेदन")} orientation="landscape" stamp={x.finalizedAt ? null : tr("मस्यौदा")}>
        <div className="mb-2 flex justify-between"><KV k={tr("मालसामानको प्रकार")}>{x.itemType === "CONSUMABLE" ? tr("खर्च भएर जाने") : tr("खर्च भएर नजाने")}</KV><div><KV k={tr("आर्थिक वर्ष")}>{f.n(fyLabel(x.fy.startYear))}</KV><KV k={tr("निरीक्षण मिति")}>{f.date(x.date)}</KV></div></div>
        <table className="grid-table">
          <thead><tr>{[tr("क्र.सं."), tr("सङ्केत नं."), tr("नाम"), tr("पहिचान नं."), tr("एकाइ"), tr("खाता अनुसार परिमाण"), tr("भौतिक परिमाण"), tr("फरक"), tr("खाता अनुसार मूल्य"), tr("भौतिक अवस्था"), tr("कैफियत")].map((h) => <th key={h}>{h}</th>)}</tr></thead>
          <tbody>{x.lines.map((l) => <tr key={l.id}><td className="c">{f.n(l.sn)}</td><td>{l.item.code}</td><td>{l.item.name}</td><td>{l.assetUnit?.idNo ?? l.removedUnitNo}</td><td className="c">{l.item.unit}</td><td className="num">{f.qty(l.ledgerQty)}</td><td className="num">{f.qty(l.countedQty)}</td><td className="num">{l.countedQty && f.qty(D(l.countedQty).minus(D(l.ledgerQty)))}</td><td className="num">{f.money(l.ledgerAmount)}</td><td className="c">{l.condition && NE.conditions[l.condition]}</td><td>{l.remarks}</td></tr>)}
            <tr className="font-semibold"><td colSpan={8} className="c">{tr("जम्मा")}</td><td className="num">{f.money(sum(x.lines.map((l) => l.ledgerAmount)))}</td><td colSpan={2} /></tr></tbody>
        </table>
        <div className="mt-5 grid grid-cols-3"><Sign fmt={f} label={tr("तयार गर्ने")} who={x.createdBy} date={x.date} /><Sign fmt={f} label={tr("निरीक्षण गर्ने")} /><Sign fmt={f} label={tr("प्रमाणित गर्ने")} /></div>
      </Sheet>
    </>
  );
}
