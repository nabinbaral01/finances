import Link from "next/link";
import { notFound } from "next/navigation";
import { CustodyForm } from "@/components/admin-forms";
import { Badge, PageHead } from "@/components/ui";
import { staffCtx } from "@/lib/context";
import { db } from "@/lib/db";
import { todayIso } from "@/lib/dates";
import { L, tr } from "@/lib/i18n";

export default async function AssetPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params, { user, office, fmt } = await staffCtx();
  const u = await db.assetUnit.findFirst({ where: { id, officeId: office.id }, include: { item: true, receiptLine: { include: { doc: true } }, assignments: { include: { user: true, requisition: true }, orderBy: { createdAt: "desc" } } } });
  if (!u) notFound();
  const facts: [string, React.ReactNode][] = [
    [L.itemName, `${u.item.name} (${u.item.code})`], [L.spec, u.spec], [L.model, u.model], [L.manufacturer, u.manufacturer], [L.lifeYears, fmt.n(u.lifeYears)], [tr("परल मूल्य"), tr("रु. {0}", fmt.money(u.cost))], [L.receivedDate, fmt.date(u.receivedDate)], [L.source, L.sources[u.source]],
    [L.receipt, <Link key="r" className="text-primary hover:underline" href={`/khapne/dakhila/${u.receiptLine.docId}`}>{tr("नं.")} {fmt.n(u.receiptLine.doc.no)}</Link>], [L.holder, u.holder ?? tr("स्टोर")], [L.department, u.department], [L.location, u.location], [L.condition, L.conditions[u.condition]],
  ];
  return (
    <>
      <PageHead crumbs={[[L.khapne, "/khapne"], [L.assets, "/assets"], [u.idNo]]} title={u.idNo}><Badge className={u.status === "ACTIVE" ? "bg-green-100 text-green-900" : "bg-slate-200"}>{L.assetStatuses[u.status]}</Badge></PageHead>
      <dl className="mb-8 grid gap-x-6 gap-y-3 sm:grid-cols-2 lg:grid-cols-4">{facts.map(([k, v]) => <div key={k}><dt className="text-sm text-muted">{k}</dt><dd className="font-medium">{v || "—"}</dd></div>)}</dl>
      {(user.role === "STOREKEEPER" || user.role === "ADMIN") && u.status === "ACTIVE" && <section className="mb-8 border-t border-line pt-5"><h2 className="mb-3 text-lg font-semibold">{tr("जिम्मा, स्थान वा अवस्था परिवर्तन")}</h2>
        <CustodyForm key={u.assignments.length} units={[{ id: u.id, idNo: u.idNo, name: u.item.name, itemId: u.itemId, model: u.model, holder: u.holder, department: u.department, location: u.location, condition: u.condition }]} preset={[u.id]} initial={{ holder: u.holder, department: u.department, location: u.location, condition: u.condition, date: todayIso() }} back={`/assets/${u.id}`} /></section>}
      <section className="border-t border-line pt-5"><h2 className="mb-3 text-lg font-semibold">{tr("जिम्माको इतिहास")}</h2>
        {!u.assignments.length ? <p className="text-muted">{tr("प्राप्त भएदेखि स्टोरमै छ।")}</p> : <ol className="space-y-2">{u.assignments.map((a) => <li key={a.id}>{fmt.date(a.date)} — <span className="font-medium">{a.holder ?? tr("स्टोरमा फिर्ता")}</span>{[a.department, a.location, L.conditions[a.condition], a.remarks].filter(Boolean).map((x) => `, ${x}`)} {a.requisition && <Link className="text-primary hover:underline" href={`/khapne/maag/${a.requisitionId}`}>{tr("(माग फाराम नं.")} {fmt.n(a.requisition.no)})</Link>}</li>)}</ol>}
      </section>
    </>
  );
}
