import Link from "next/link";
import { notFound } from "next/navigation";
import { CustodyForm } from "@/components/admin-forms";
import { Empty, PageHead } from "@/components/ui";
import { staffCtx } from "@/lib/context";
import { db } from "@/lib/db";
import { todayIso } from "@/lib/dates";
import { L, tr } from "@/lib/i18n";

export default async function Assign({ searchParams }: { searchParams: Promise<{ req?: string }> }) {
  const { office, fmt } = await staffCtx("STOREKEEPER", "ADMIN");
  const r = await db.requisition.findFirst({ where: { id: (await searchParams).req ?? "", officeId: office.id, itemType: "NON_CONSUMABLE", status: "APPROVED" }, include: { lines: { include: { item: true } }, preparedBy: true, assignments: { include: { assetUnit: { include: { item: true } } } } } });
  if (!r) notFound();
  const units = await db.assetUnit.findMany({ where: { officeId: office.id, status: "ACTIVE", holder: null, itemId: { in: r.lines.map((l) => l.itemId) } }, include: { item: true }, orderBy: { idNo: "asc" } });
  return (
    <>
      <PageHead crumbs={[[L.khapne, "/khapne"], [L.requisition, "/khapne/maag"], [tr("नं. {0}", fmt.n(r.no)), `/khapne/maag/${r.id}`], [tr("जिम्मा")]]} title={tr("जिम्मा दिनुहोस्")} />
      <ul className="mb-4">{r.lines.map((l) => <li key={l.id}>{l.item.name}{tr(": माग")} {fmt.qty(l.qty)}{tr(", जिम्मा दिइसकेको")} {fmt.n(r.assignments.filter((a) => a.assetUnit.itemId === l.itemId).length)}</li>)}</ul>
      {!units.length ? <Empty>{tr("माग गरिएको सामान स्टोरमा छैन।")} <Link className="text-primary underline" href={`/khapne/kharid-adesh/new?from=${r.id}`}>{tr("खरिद आदेश बनाउनुहोस्")}</Link></Empty>
        : <CustodyForm units={units.map((u) => ({ id: u.id, idNo: u.idNo, name: u.item.name, itemId: u.itemId, model: u.model, holder: u.holder, department: u.department, location: u.location, condition: u.condition }))} preset={units.length === 1 ? [units[0].id] : []} initial={{ holder: r.preparedBy.name, department: r.department, date: todayIso() }} requisitionId={r.id} back={`/khapne/maag/${r.id}`} />}
    </>
  );
}
