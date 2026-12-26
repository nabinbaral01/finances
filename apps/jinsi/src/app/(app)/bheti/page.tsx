import Link from "next/link";
import { Plus } from "lucide-react";
import { Button, Empty, Input, PageHead, TableWrap, tableClass } from "@/components/ui";
import type { BhetiLine } from "@/lib/bheti";
import { staffCtx } from "@/lib/context";
import { db } from "@/lib/db";
import { fyLabel } from "@/lib/dates";
import { tr } from "@/lib/i18n";

/** रकम तथा जिन्सी बुझेको भरपाई: a register on its own; it changes no stock, ledger or Lekha record. */
export default async function BhetiList({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { user, office, fy, fmt: f } = await staffCtx(), { q = "" } = await searchParams;
  const text = { contains: q.trim(), mode: "insensitive" as const };
  const rows = await db.bhetiReceipt.findMany({
    where: { officeId: office.id, fyStartYear: fy.startYear, ...(q.trim() && { OR: [{ staffName: text }, { policeName: text }] }) },
    orderBy: [{ date: "desc" }, { no: "desc" }],
  });
  const edit = user.role === "ADMIN" || user.role === "STOREKEEPER";
  const title = tr("भेटी बुझेको भरपाई");
  return (
    <>
      <PageHead crumbs={[[title]]} title={title}>{edit && <Button asChild><Link href="/bheti/new"><Plus />{tr("नयाँ भरपाई")}</Link></Button>}</PageHead>
      <p className="mb-4 max-w-3xl text-sm text-muted">{tr("प्रहरी चौकीमा भण्डारण गरिएको भेटी (नगद, सुन चाँदी) बुझिलिएको अभिलेख। यो जिन्सी खाता, मौज्दात वा लेखासँग जोडिएको छैन।")}</p>
      <form className="mb-4 flex max-w-xl gap-2"><Input name="q" defaultValue={q} aria-label={tr("खोज्नुहोस्")} placeholder={tr("प्रहरी वा कर्मचारीको नाम")} /><Button type="submit" variant="outline">{tr("खोज्नुहोस्")}</Button></form>
      {!rows.length ? <Empty>{tr("आर्थिक वर्ष {0} मा कुनै भरपाई छैन।", f.n(fyLabel(fy.startYear)))}</Empty> : <TableWrap><table className={tableClass}>
        <thead><tr><th>{tr("नं.")}</th><th>{tr("भरपाई मिति")}</th><th>{tr("भण्डारण अवधि")}</th><th>{tr("बुझाउने प्रहरी")}</th><th>{tr("बुझिलिने कर्मचारी")}</th><th>{tr("विवरण")}</th></tr></thead>
        <tbody>{rows.map((r) => {
          const lines = (r.lines as BhetiLine[]) ?? [];
          return <tr key={r.id}>
            <td><Link className="font-medium text-primary hover:underline" href={`/bheti/${r.id}`}>{f.n(r.no)}</Link></td>
            <td className="whitespace-nowrap">{f.date(r.date)}</td>
            <td className="whitespace-nowrap">{f.date(r.fromDate)} – {f.date(r.toDate)}</td>
            <td>{r.policeName}</td><td>{r.staffName}</td>
            <td className="text-sm">{lines.map((l) => [l.description, l.quantity].filter(Boolean).join(": ")).join("; ")}</td>
          </tr>;
        })}</tbody>
      </table></TableWrap>}
    </>
  );
}
