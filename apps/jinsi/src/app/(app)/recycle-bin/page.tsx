import Link from "next/link";
import { Alert, Badge, Empty, PageHead, TableWrap, tableClass } from "@/components/ui";
import { staffCtx } from "@/lib/context";
import { db } from "@/lib/db";
import { todayIso } from "@/lib/dates";
import { L, tr } from "@/lib/i18n";

export default async function RecycleBin({ searchParams }: { searchParams: Promise<{ done?: string }> }) {
  const { office, fmt } = await staffCtx("ADMIN"), { done } = await searchParams;
  const batches = await db.recycleBatch.findMany({ where: { officeId: office.id }, include: { deletedBy: true, _count: { select: { records: true } } }, orderBy: { deletedAt: "desc" } });
  const time = (d: Date) => fmt.n(new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kathmandu", hour: "2-digit", minute: "2-digit" }).format(d));
  return (
    <>
      <PageHead crumbs={[[L.recycleBin]]} title={L.recycleBin} />
      {done && <Alert tone="green">{done.slice(0, 600)}</Alert>}
      <p className="mb-4 text-muted">{tr("मेटाइएका कागजात यहाँ रहन्छन् र जुनसुकै बेला फर्काउन सकिन्छ। आर्थिक वर्ष बन्द भएपछि भने फर्काउन मिल्दैन।")}</p>
      {!batches.length ? <Empty>{tr("रिसाइकल बिन खाली छ।")}</Empty> : <TableWrap><table className={tableClass}>
        <thead><tr><th>{tr("मेटाएको मिति")}</th><th>{tr("मेटाउने")}</th><th className="text-right">{tr("कागजात")}</th><th /></tr></thead>
        <tbody>{batches.map((b) => (
          <tr key={b.id}><td className="whitespace-nowrap">{fmt.date(todayIso(b.deletedAt))} {time(b.deletedAt)} {b.all && <Badge className="bg-red-100 text-red-900">{tr("सबै मेटाइएको")}</Badge>}</td><td>{b.deletedBy.name}</td><td className="text-right">{fmt.n(b._count.records)}</td>
            <td className="text-right"><Link className="font-medium text-primary hover:underline" href={`/recycle-bin/${b.id}`}>{tr("हेर्नुहोस्")}</Link></td></tr>
        ))}</tbody>
      </table></TableWrap>}
    </>
  );
}
