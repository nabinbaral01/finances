import { notFound } from "next/navigation";
import { RestorePanel } from "@/components/recycle";
import { PageHead } from "@/components/ui";
import { staffCtx } from "@/lib/context";
import { db } from "@/lib/db";
import { isoOf, todayIso } from "@/lib/dates";
import { L, tr } from "@/lib/i18n";
import { binTitle } from "@/lib/services/recycle";

export default async function RecycleBatchPage({ params }: { params: Promise<{ id: string }> }) {
  const { office, fmt } = await staffCtx("ADMIN"), { id } = await params;
  const b = await db.recycleBatch.findFirst({ where: { id, officeId: office.id }, include: { deletedBy: true, records: { orderBy: [{ date: "asc" }, { type: "asc" }, { no: "asc" }] } } });
  if (!b) notFound();
  const when = fmt.date(todayIso(b.deletedAt));
  return (
    <>
      <PageHead crumbs={[[L.recycleBin, "/recycle-bin"], [when]]} title={tr("{0} मा {1} ले मेटाएका", when, b.deletedBy.name)} />
      <RestorePanel batchId={b.id} rows={b.records.map((r) => ({ docId: r.docId, title: binTitle(r.type), no: r.no, date: isoOf(r.date), description: r.description, amount: r.amount?.toFixed(2) ?? null, group: r.group }))} />
    </>
  );
}
