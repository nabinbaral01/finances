import Link from "next/link";
import { notFound } from "next/navigation";
import { Empty, Input, Button, PageHead, TableWrap, tableClass } from "@/components/ui";
import { staffCtx } from "@/lib/context";
import { isKind, KIND_TYPE } from "@/lib/docs/config";
import { toLatin } from "@/lib/format";
import { L, tr } from "@/lib/i18n";
import { sum } from "@/lib/ledger/math";
import { itemBalances } from "@/lib/reports";

export default async function LedgerList({ params, searchParams }: { params: Promise<{ kind: string }>; searchParams: Promise<{ q?: string }> }) {
  const { kind } = await params, q = (await searchParams).q?.trim() ?? "";
  if (!isKind(kind)) notFound();
  const { office, fy, fmt } = await staffCtx();
  const n = (s: string) => toLatin(s).toLowerCase();
  const rows = (await itemBalances(office.id, fy.id, KIND_TYPE[kind])).filter((r) => n(`${r.item.code} ${r.item.name} ${r.item.category ?? ""}`).includes(n(q)));
  const title = kind === "khapne" ? L.ledgerAsset : L.ledgerConsumable;
  return (
    <>
      <PageHead crumbs={[[L[kind], `/${kind}`], [title]]} title={title} />
      <form className="mb-4 flex max-w-md gap-2"><Input name="q" defaultValue={q} aria-label={L.search} placeholder={tr("सामान वा सङ्केत नं.")} /><Button type="submit" variant="outline">{L.search}</Button></form>
      {!rows.length ? <Empty /> : <TableWrap><table className={tableClass}>
        <thead><tr><th>{L.code}</th><th>{L.itemName}</th><th>{L.category}</th><th>{L.unit}</th><th className="text-right">{tr("बाँकी परिमाण")}</th><th className="text-right">{tr("बाँकी रकम")}</th></tr></thead>
        <tbody>{rows.map(({ item: i, qty, amount }) => <tr key={i.id}><td>{i.code}</td><td><Link className="font-medium text-primary hover:underline" href={`/${kind}/khata/${i.id}`}>{i.name}</Link></td><td>{i.category}</td><td>{i.unit}</td><td className="text-right">{fmt.qty(qty)}</td><td className="text-right">{fmt.money(amount)}</td></tr>)}
          <tr className="font-semibold"><td colSpan={5}>{L.subtotal}</td><td className="text-right">{fmt.money(sum(rows.map((r) => r.amount)))}</td></tr></tbody>
      </table></TableWrap>}
    </>
  );
}
