import Link from "next/link";
import { notFound } from "next/navigation";
import { BsDate } from "@/components/bs-date";
import { KV, Sheet } from "@/components/paper/sheet";
import { PrintButton } from "@/components/print-button";
import { Button, Empty, PageHead } from "@/components/ui";
import { staffCtx } from "@/lib/context";
import { fyLabel } from "@/lib/dates";
import { L, tr } from "@/lib/i18n";
import { jinsiHref } from "@/lib/base";
import { REPORTS, type RCol } from "@/lib/reports";

const ISO = /^\d{4}-\d{2}-\d{2}$/;
export default async function ReportPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ from?: string; to?: string }> }) {
  const { slug } = await params, q = await searchParams, { office, fy, fmt: f } = await staffCtx();
  const def = Object.hasOwn(REPORTS, slug) ? REPORTS[slug] : null;
  if (!def) notFound();
  const from = ISO.test(q.from ?? "") ? q.from : undefined, to = ISO.test(q.to ?? "") ? q.to : undefined;
  const r = (await def.run({ officeId: office.id, fy, from, to }))!;
  const show = (c: RCol, v: any) => c.kind === "money" ? f.money(v) : c.kind === "qty" ? f.qty(v) : c.kind === "rate" ? f.rate(v) : c.kind === "date" ? f.date(v) : f.n(v);
  const num = (c: RCol) => (c.kind && c.kind !== "date" && c.kind !== "text" ? "num" : "");
  const grouped = r.cols.some((c) => c.group);
  const heads = r.cols.flatMap((c, i) => !c.group ? [{ label: c.label, span: 1, rows: 2 }] : r.cols[i - 1]?.group === c.group ? [] : [{ label: c.group, span: r.cols.filter((x) => x.group === c.group).length, rows: 1 }]);
  return (
    <>
      <PageHead crumbs={[[L.reports, "/reports"], [tr(def.title)]]} title={tr(def.title)}>
        {def.range && <form className="flex items-center gap-2"><BsDate className="w-36" name="from" value={from} label={L.from} /><span>—</span><BsDate className="w-36" name="to" value={to} label={L.to} /><Button type="submit" variant="outline">{tr("हेर्नुहोस्")}</Button></form>}
        <Button asChild variant="outline"><a href={jinsiHref(`/api/export/${slug}?${new URLSearchParams({ ...(from && { from }), ...(to && { to }) })}`)}>{L.excel}</a></Button><PrintButton />
      </PageHead>
      {!r.rows.length ? <Empty /> : <Sheet office={office} formKey="" title={r.title} orientation="landscape">
        <div className="mb-2 flex justify-between"><KV k={tr("आर्थिक वर्ष")}>{f.n(fyLabel(fy.startYear))}</KV>{(from || to) && <KV k={tr("अवधि")}>{f.date(from ?? fy.startDate)} — {f.date(to ?? fy.endDate)}</KV>}</div>
        <table className="grid-table">
          <thead>{grouped ? <><tr>{heads.map((h, i) => <th key={i} colSpan={h.span} rowSpan={h.rows}>{h.label}</th>)}</tr><tr>{r.cols.filter((c) => c.group).map((c) => <th key={c.key}>{c.label}</th>)}</tr></> : <tr>{r.cols.map((c) => <th key={c.key}>{c.label}</th>)}</tr>}</thead>
          <tbody>{r.rows.map((row, i) => <tr key={i}>{r.cols.map((c, k) => <td key={c.key} className={num(c)}>{row.href && k === (r.cols[1]?.key === "name" ? 1 : 0) ? <Link href={row.href} className="text-primary underline print:text-black print:no-underline">{show(c, row[c.key])}</Link> : show(c, row[c.key])}</td>)}</tr>)}
            {r.totals && <tr className="font-semibold">{r.cols.map((c, i) => <td key={c.key} className={num(c)}>{i === 0 ? tr("जम्मा") : show(c, r.totals![c.key])}</td>)}</tr>}</tbody>
        </table>
      </Sheet>}
    </>
  );
}
