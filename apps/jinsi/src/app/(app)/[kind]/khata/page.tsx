import Link from "next/link";
import { notFound } from "next/navigation";
import { Empty, Input, Button, PageHead, TableWrap, tableClass } from "@/components/ui";
import { staffCtx } from "@/lib/context";
import { isKind, KIND_TYPE } from "@/lib/docs/config";
import { toLatin } from "@/lib/format";
import { L, tr } from "@/lib/i18n";
import { sum } from "@/lib/ledger/math";
import { itemBalances } from "@/lib/reports";

export default async function LedgerList({ params, searchParams }: { params: Promise<{ kind: string }>; searchParams: Promise<{ q?: string; all?: string }> }) {
  const { kind } = await params, sp = await searchParams, q = sp.q?.trim() ?? "", all = sp.all === "1";
  if (!isKind(kind)) notFound();
  const { office, fy, fmt } = await staffCtx();
  const n = (s: string) => toLatin(s).toLowerCase();
  const found = (await itemBalances(office.id, fy.id, KIND_TYPE[kind])).filter((r) => n(`${r.item.code} ${r.item.name} ${r.item.category ?? ""}`).includes(n(q)));
  // An inactive item (taken off the item list but used in old documents) with nothing left is hidden unless asked for.
  const idle = (r: (typeof found)[number]) => !r.item.active && Number(String(r.qty)) === 0 && Number(String(r.amount)) === 0;
  const rows = all ? found : found.filter((r) => !idle(r)), hidden = found.length - rows.length;
  const query = q ? `q=${encodeURIComponent(q)}` : "";
  const title = kind === "khapne" ? L.ledgerAsset : L.ledgerConsumable;
  return (
    <>
      <PageHead crumbs={[[L[kind], `/${kind}`], [title]]} title={title} />
      <form className="mb-4 flex max-w-md gap-2"><Input name="q" defaultValue={q} aria-label={L.search} placeholder={tr("सामान वा सङ्केत नं.")} />{all && <input type="hidden" name="all" value="1" />}<Button type="submit" variant="outline">{L.search}</Button></form>
      {(hidden > 0 || all) && (
        <p className="mb-3 text-sm text-muted">
          {all
            ? <Link className="text-primary hover:underline" href={`/${kind}/khata${query ? `?${query}` : ""}`}>{tr("निष्क्रिय सामान लुकाउनुहोस्")}</Link>
            : <>{tr("बाँकी नभएका {0} वटा निष्क्रिय सामान लुकाइएको छ।", fmt.n(String(hidden)))} <Link className="text-primary hover:underline" href={`/${kind}/khata?all=1${query ? `&${query}` : ""}`}>{tr("देखाउनुहोस्")}</Link></>}
        </p>
      )}
      {!rows.length ? <Empty /> : <TableWrap><table className={tableClass}>
        <thead><tr><th>{L.code}</th><th>{L.itemName}</th><th>{L.category}</th><th>{L.unit}</th><th className="text-right">{tr("बाँकी परिमाण")}</th><th className="text-right">{tr("बाँकी रकम")}</th></tr></thead>
        <tbody>{rows.map(({ item: i, qty, amount }) => <tr key={i.id}><td>{i.code}</td><td><Link className="font-medium text-primary hover:underline" href={`/${kind}/khata/${i.id}`}>{i.name}</Link>{!i.active && <span className="ml-2 rounded bg-slate-200 px-1.5 text-xs">{tr("निष्क्रिय")}</span>}</td><td>{i.category}</td><td>{i.unit}</td><td className="text-right">{fmt.qty(qty)}</td><td className="text-right">{fmt.money(amount)}</td></tr>)}
          <tr className="font-semibold"><td colSpan={5}>{L.subtotal}</td><td className="text-right">{fmt.money(sum(rows.map((r) => r.amount)))}</td></tr></tbody>
      </table></TableWrap>}
    </>
  );
}
