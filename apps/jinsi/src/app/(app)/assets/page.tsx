import Link from "next/link";
import { Button, Empty, Input, PageHead, Select, TableWrap, tableClass } from "@/components/ui";
import { staffCtx } from "@/lib/context";
import { db } from "@/lib/db";
import { L, tr } from "@/lib/i18n";

export default async function Assets({ searchParams }: { searchParams: Promise<{ q?: string; status?: string; condition?: string }> }) {
  const { office, fmt } = await staffCtx(), { q = "", status, condition } = await searchParams;
  const text = { contains: q.trim(), mode: "insensitive" as const };
  const st = status === "TRANSFERRED" || status === "DISPOSED" ? status : "ACTIVE";
  const units = await db.assetUnit.findMany({
    where: { officeId: office.id, status: st, ...(condition && condition in L.conditions && { condition: condition as "WORKING" }), ...(q && { OR: [{ idNo: text }, { holder: text }, { department: text }, { location: text }, { item: { name: text } }] }) },
    include: { item: true }, orderBy: [{ item: { code: "asc" } }, { idNo: "asc" }], take: 500,
  });
  const { REVERSED, ...statuses } = L.assetStatuses;
  return (
    <>
      <PageHead crumbs={[[L.khapne, "/khapne"], [L.assets]]} title={L.assets}><Button asChild variant="outline"><Link href="/reports/asset-register">{tr("सम्पत्ति दर्ता किताब")}</Link></Button></PageHead>
      <form className="mb-4 flex flex-wrap gap-2"><Input className="max-w-xs" name="q" defaultValue={q} aria-label={L.search} placeholder={tr("पहिचान नं., नाम, कर्मचारी वा स्थान")} /><Select className="max-w-40" name="status" aria-label={L.status} options={statuses} defaultValue={st} /><Select className="max-w-44" name="condition" aria-label={L.condition} blank={`${L.condition}: ${L.all}`} options={L.conditions} defaultValue={condition ?? ""} /><Button type="submit" variant="outline">{L.search}</Button></form>
      {!units.length ? <Empty /> : <TableWrap><table className={tableClass}>
        <thead><tr><th>{L.idNo}</th><th>{L.itemName}</th><th>{L.model}</th><th className="text-right">{tr("परल मूल्य")}</th><th>{L.holder}</th><th>{L.department}</th><th>{L.location}</th><th>{L.condition}</th></tr></thead>
        <tbody>{units.map((u) => <tr key={u.id}><td><Link className="font-medium text-primary hover:underline" href={`/assets/${u.id}`}>{u.idNo}</Link></td><td>{u.item.name}</td><td>{u.model}</td><td className="text-right">{fmt.money(u.cost)}</td><td>{u.holder ?? <span className="text-muted">{tr("स्टोर")}</span>}</td><td>{u.department}</td><td>{u.location}</td><td>{L.conditions[u.condition]}</td></tr>)}</tbody>
      </table></TableWrap>}
      {units.length === 500 && <p className="mt-3 text-muted">{tr("पहिलो")} {fmt.n(500)}  {tr("मात्र देखाइएको छ; खोजेर घटाउनुहोस्।")}</p>}
    </>
  );
}
