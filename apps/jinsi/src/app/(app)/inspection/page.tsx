import Link from "next/link";
import { NewInspection } from "@/components/admin-forms";
import { Badge, Empty, PageHead, TableWrap, tableClass } from "@/components/ui";
import { staffCtx } from "@/lib/context";
import { db } from "@/lib/db";
import { todayIso } from "@/lib/dates";
import { L, tr } from "@/lib/i18n";

export default async function Inspections() {
  const { user, office, fy, fmt } = await staffCtx();
  const rows = await db.inspection.findMany({ where: { officeId: office.id, fyId: fy.id }, include: { createdBy: true, lines: true }, orderBy: { createdAt: "desc" } });
  return (
    <>
      <PageHead crumbs={[[L.inspection]]} title={L.inspection} />
      {fy.status === "OPEN" && (user.role === "STOREKEEPER" || user.role === "ADMIN") && <NewInspection today={todayIso()} />}
      {!rows.length ? <Empty>{tr("यो आर्थिक वर्षमा निरीक्षण भएको छैन। सुरु गर्दा त्यस दिनको खाता बाँकी स्वतः आउँछ।")}</Empty> : <TableWrap><table className={tableClass}>
        <thead><tr><th>{L.date}</th><th>{L.type}</th><th className="text-right">{tr("सामान")}</th><th className="text-right">{tr("फरक भेटिएको")}</th><th>{tr("सुरु गर्ने")}</th><th>{L.status}</th></tr></thead>
        <tbody>{rows.map((r) => <tr key={r.id}><td><Link className="font-medium text-primary hover:underline" href={`/inspection/${r.id}`}>{fmt.date(r.date)}</Link></td><td>{r.itemType === "CONSUMABLE" ? L.kharcha : L.khapne}</td><td className="text-right">{fmt.n(r.lines.length)}</td><td className="text-right">{fmt.n(r.lines.filter((l) => l.countedQty && !l.countedQty.eq(l.ledgerQty)).length)}</td><td>{r.createdBy.name}</td><td><Badge className={r.finalizedAt ? "bg-green-100 text-green-900" : "bg-amber-100 text-amber-900"}>{r.finalizedAt ? tr("अन्तिम") : tr("जारी")}</Badge></td></tr>)}</tbody>
      </table></TableWrap>}
    </>
  );
}
