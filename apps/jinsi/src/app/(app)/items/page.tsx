import Link from "next/link";
import { Plus } from "lucide-react";
import { DeleteItems } from "@/components/item-delete";
import { PickAll, PickRow } from "@/components/recycle";
import { Badge, Button, Empty, Input, PageHead, Select, TableWrap, tableClass } from "@/components/ui";
import { staffCtx } from "@/lib/context";
import { db } from "@/lib/db";
import { L, tr } from "@/lib/i18n";

export default async function Items({ searchParams }: { searchParams: Promise<{ q?: string; type?: string }> }) {
  const { user, office, fmt } = await staffCtx(), { q = "", type } = await searchParams;
  const text = { contains: q.trim(), mode: "insensitive" as const };
  const items = await db.item.findMany({ where: { officeId: office.id, ...((type === "CONSUMABLE" || type === "NON_CONSUMABLE") && { type }), ...(q && { OR: [{ name: text }, { code: text }, { category: text }] }) }, orderBy: { code: "asc" } });
  const edit = user.role === "ADMIN" || user.role === "STOREKEEPER", admin = user.role === "ADMIN";
  return (
    <>
      <PageHead crumbs={[[L.items]]} title={L.items}>{admin && <DeleteItems />}{edit && <Button asChild><Link href="/items/new"><Plus />{L.newDoc}</Link></Button>}</PageHead>
      <form className="mb-4 flex max-w-2xl flex-wrap gap-2"><Input className="max-w-xs" name="q" defaultValue={q} aria-label={L.search} placeholder={tr("नाम, सङ्केत नं. वा वर्ग")} /><Select className="max-w-44" name="type" aria-label={L.type} blank={L.all} options={{ NON_CONSUMABLE: L.khapne, CONSUMABLE: L.kharcha }} defaultValue={type ?? ""} /><Button type="submit" variant="outline">{L.search}</Button></form>
      {!items.length ? <Empty /> : <TableWrap><table className={tableClass}>
        <thead><tr>{admin && <th className="w-8"><PickAll /></th>}<th>{L.code}</th><th>{L.itemName}</th><th>{L.type}</th><th>{L.unit}</th><th>{L.spec}</th><th>{L.category}</th><th className="text-right">{tr("न्यूनतम मौज्दात")}</th></tr></thead>
        <tbody>{items.map((i) => <tr key={i.id}>{admin && <td><PickRow id={i.id} label={i.name} /></td>}<td>{i.code}</td><td>{edit ? <Link className="font-medium text-primary hover:underline" href={`/items/${i.id}`}>{i.name}</Link> : i.name} {!i.active && <Badge className="bg-slate-200">{tr("निष्क्रिय")}</Badge>}</td><td>{i.type === "CONSUMABLE" ? L.kharcha : L.khapne}</td><td>{i.unit}</td><td>{i.spec}</td><td>{i.category}</td><td className="text-right">{fmt.qty(i.reorderLevel)}</td></tr>)}</tbody>
      </table></TableWrap>}
    </>
  );
}
