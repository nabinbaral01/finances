import { notFound } from "next/navigation";
import { BhetiForm } from "@/components/bheti";
import type { BhetiLine } from "@/lib/bheti";
import { PageHead } from "@/components/ui";
import { staffCtx } from "@/lib/context";
import { db } from "@/lib/db";
import { isoOf } from "@/lib/dates";
import { tr } from "@/lib/i18n";

export default async function EditBheti({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params, { office, fmt: f } = await staffCtx("ADMIN", "STOREKEEPER");
  const r = await db.bhetiReceipt.findFirst({ where: { id, officeId: office.id } });
  if (!r) notFound();
  return (
    <>
      <PageHead crumbs={[[tr("भेटी बुझेको भरपाई"), "/bheti"], [tr("भरपाई नं. {0}", f.n(r.no)), `/bheti/${r.id}`], [tr("सच्याउनुहोस्")]]} title={tr("भरपाई सच्याउनुहोस्")} />
      <BhetiForm id={r.id} initial={{ date: isoOf(r.date), fromDate: isoOf(r.fromDate), toDate: isoOf(r.toDate), staffName: r.staffName, policeName: r.policeName, lines: r.lines as BhetiLine[], note: r.note ?? "" }} />
    </>
  );
}
