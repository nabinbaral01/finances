import Link from "next/link";
import { Boxes, Sofa } from "lucide-react";
import { DOCS, docHref, KIND_TYPE, type Kind } from "@/lib/docs/config";
import { getCtx } from "@/lib/context";
import { db } from "@/lib/db";
import { L, tr } from "@/lib/i18n";
import { sum } from "@/lib/ledger/math";
import { itemBalances, lowStockItems, pendingDocs } from "@/lib/reports";
import { Alert, StatusBadge, TableWrap, tableClass } from "@/components/ui";

export default async function Home() {
  const { user, office, fy, fmt } = await getCtx();
  const requester = user.role === "REQUESTER";
  const all = await pendingDocs(office.id, fy.id);
  const pending = requester ? all.filter((p) => p.type === "REQUISITION" && p.doc.preparedById === user.id) : all;
  const low = requester ? [] : await lowStockItems(office.id, fy.id);
  const card = async (kind: Kind, Icon: typeof Boxes, sub: string) => {
    const type = KIND_TYPE[kind];
    const [bal, count] = requester ? [[], 0] : await Promise.all([itemBalances(office.id, fy.id, type), db.item.count({ where: { officeId: office.id, type, active: true } })]);
    const stats = [[L.totalItems, fmt.n(count)], [L.totalValue, tr("रु. {0}", fmt.money(sum(bal.map((b) => b.amount))))], [L.pending, fmt.n(pending.filter((p) => p.doc.itemType === type).length)]];
    return (
      <Link href={`/${kind}`} className="group block rounded-lg border border-line p-6 transition-colors hover:border-primary hover:bg-primary-soft/40">
        <div className="flex items-start gap-4">
          <span className="grid size-14 shrink-0 place-items-center rounded-lg bg-primary text-white"><Icon className="size-7" aria-hidden /></span>
          <div><h2 className="text-3xl font-semibold leading-tight group-hover:text-primary">{L[kind]}</h2><p className="text-muted">{sub}</p></div>
        </div>
        {!requester && <dl className="mt-6 grid grid-cols-3 gap-4 border-t border-line pt-4">{stats.map(([k, v]) => <div key={k}><dt className="text-sm text-muted">{k}</dt><dd className="text-lg font-semibold">{v}</dd></div>)}</dl>}
      </Link>
    );
  };
  return (
    <>
      <h1 className="mb-5 text-2xl font-semibold">{L.app}</h1>
      <div className="grid gap-5 lg:grid-cols-2">{await card("khapne", Sofa, L.khapneSub)}{await card("kharcha", Boxes, L.kharchaSub)}</div>
      {low.length > 0 && <div className="mt-6"><Alert><Link href="/reports/low-stock" className="underline">{fmt.n(low.length)}  {tr("सामान न्यूनतम मौज्दातमा पुगेका छन्")}</Link>: {low.slice(0, 5).map((x) => x.item.name).join(", ")}{low.length > 5 && " …"}</Alert></div>}
      {pending.length > 0 && (
        <section className="mt-6">
          <h2 className="mb-3 text-lg font-semibold">{L.pending}</h2>
          <TableWrap><table className={tableClass}>
            <thead><tr><th>{tr("फाराम")}</th><th>{L.no}</th><th>{L.date}</th><th>{L.type}</th><th>{tr("तयार गर्ने")}</th><th>{L.status}</th></tr></thead>
            <tbody>{pending.slice(0, 12).map(({ type, doc }) => (
              <tr key={doc.id}><td><Link className="text-primary hover:underline" href={docHref(type, doc.itemType, doc.id)}>{DOCS[type].title}</Link></td><td>{fmt.n(doc.no)}</td><td>{fmt.date(doc.date)}</td><td>{doc.itemType === "CONSUMABLE" ? L.kharcha : L.khapne}</td><td>{doc.preparedBy.name}</td><td><StatusBadge status={doc.status} /></td></tr>
            ))}</tbody>
          </table></TableWrap>
        </section>
      )}
    </>
  );
}
