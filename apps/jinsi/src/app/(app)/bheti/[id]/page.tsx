import Link from "next/link";
import { notFound } from "next/navigation";
import { Pencil } from "lucide-react";
import { DeleteBheti } from "@/components/bheti";
import type { BhetiLine } from "@/lib/bheti";
import { fill } from "@/components/paper/sheet";
import { PrintButton } from "@/components/print-button";
import { Alert, Button, PageHead } from "@/components/ui";
import { staffCtx } from "@/lib/context";
import { db } from "@/lib/db";
import { fyLabel } from "@/lib/dates";
import { tr } from "@/lib/i18n";

/** Dotted blank filled in by the computer, as on the paper form. */
const Fill = ({ children }: { children: React.ReactNode }) => <span className="border-b border-dotted border-black px-1 font-semibold">{children}</span>;

export default async function BhetiPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params, { user, office, fmt: f } = await staffCtx();
  const r = await db.bhetiReceipt.findFirst({ where: { id, officeId: office.id }, include: { createdBy: { select: { name: true } } } });
  if (!r) notFound();
  const lines = (r.lines as BhetiLine[]) ?? [];
  const edit = user.role === "ADMIN" || user.role === "STOREKEEPER";
  const label = tr("भरपाई नं. {0}", f.n(r.no));
  return (
    <>
      <PageHead crumbs={[[tr("भेटी बुझेको भरपाई"), "/bheti"], [label]]} title={`${label} (${f.n(fyLabel(r.fyStartYear))})`}>
        <PrintButton />
        {edit && <Button variant="outline" asChild><Link href={`/bheti/${r.id}/edit`}><Pencil />{tr("सच्याउनुहोस्")}</Link></Button>}
        {user.role === "ADMIN" && <DeleteBheti id={r.id} label={label} />}
      </PageHead>
      {r.note && <div className="no-print mb-4"><Alert tone="blue">{r.note}</Alert></div>}
      <div className="sheet-scroll overflow-x-auto rounded-md border border-line bg-canvas p-3 sm:p-5">
        <style>{"@page { size: A4 portrait; margin: 10mm; }"}</style>
        <article className="sheet portrait leading-8" style={{ fontSize: 14 }} lang="ne">
          <header className="mb-6 text-center text-[18px] font-bold leading-8">
            <p>{office.name}{office.address ? ` ${office.address}` : ""}</p>
            <h2>रकम तथा जिन्सी बुझेको भरपाई</h2>
          </header>
          <p className="mb-6 text-justify">
            दाँदै पाथीभरा क्षेत्र अन्तरगत श्री पाथीभरा मन्दिरमा तीर्थालु भक्तजनहरूले मातामा अर्पण गरिएको भेटि तथा सुन चाँदी पाथीभरा टुलोफेदी स्थित
            अस्थायी प्रहरी चौकीमा जम्मा गरि भण्डारण गरिएको मिति <Fill>{f.date(r.fromDate)}</Fill> देखि मिति <Fill>{f.date(r.toDate)}</Fill> सम्मको सम्पूर्ण
            रकमलाई बोरामा लाहाछाप गरि प्रहरी चौकीबाट प्राप्त भरपाई सहितको भेटिपाती यस पाथीभरा क्षेत्र विकास समितिका कर्मचारी <Fill>{r.staffName}</Fill> बाट
            सि.सि. क्यामेराको निगरानी भित्र प्रहरी <Fill>{r.policeName}</Fill> बाट बुझिलिई यो भरपाई गरिदिए। इति संवत <Fill>{f.date(r.date)}</Fill>
          </p>
          <table className="grid-table">
            <thead><tr><th className="w-12">सि.नं.</th><th>विवरण</th><th>संख्या</th><th>कैफियत</th><th className="w-32">बुझाउने</th><th className="w-32">बुझिलिने</th></tr></thead>
            <tbody>{fill(lines, 3).map((l, i) => (
              <tr key={i} style={{ height: 56 }}>
                <td className="c">{l && f.n(i + 1)}</td><td>{l?.description}</td><td className="c">{l && f.n(l.quantity)}</td><td>{l?.remarks}</td><td /><td />
              </tr>
            ))}</tbody>
          </table>
        </article>
      </div>
      <p className="no-print mt-3 text-sm text-muted">{tr("भर्ने: {0}", r.createdBy.name)}</p>
    </>
  );
}
