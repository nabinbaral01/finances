import Link from "next/link";
import { Plus } from "lucide-react";
import { DeleteItems } from "@/components/item-delete";
import { PickAll, PickRow } from "@/components/recycle";
import { Badge, Button, Empty, Input, PageHead, Select, TableWrap, tableClass } from "@/components/ui";
import { staffCtx } from "@/lib/context";
import { db } from "@/lib/db";
import { L, tr } from "@/lib/i18n";

export default async function Items({ searchParams }: { searchParams: Promise<{ q?: string; type?: string; state?: string }> }) {
  const { user, office, fmt } = await staffCtx(), { q = "", type, state = "" } = await searchParams;
  const text = { contains: q.trim(), mode: "insensitive" as const };
  // Deleted items that old documents still use are inactive: hidden unless asked for (state=inactive or all).
  const active = state === "all" ? {} : { active: state !== "inactive" };
  const items = await db.item.findMany({ where: { officeId: office.id, ...active, ...((type === "CONSUMABLE" || type === "NON_CONSUMABLE") && { type }), ...(q && { OR: [{ name: text }, { code: text }, { category: text }] }) }, orderBy: { code: "asc" } });
  const inactive = state === "" ? await db.item.count({ where: { officeId: office.id, active: false } }) : 0;
  const edit = user.role === "ADMIN" || user.role === "STOREKEEPER", admin = user.role === "ADMIN";
  return (
    <>
      <PageHead crumbs={[[L.items]]} title={L.items}>{admin && <DeleteItems />}{edit && <Button asChild><Link href="/items/new"><Plus />{L.newDoc}</Link></Button>}</PageHead>
      <form className="mb-4 flex max-w-2xl flex-wrap gap-2"><Input className="max-w-xs" name="q" defaultValue={q} aria-label={L.search} placeholder={tr("नाम, सङ्केत नं. वा वर्ग")} /><Select className="max-w-44" name="type" aria-label={L.type} blank={L.all} options={{ NON_CONSUMABLE: L.khapne, CONSUMABLE: L.kharcha }} defaultValue={type ?? ""} /><Select className="max-w-44" name="state" aria-label={tr("अवस्था")} blank={tr("सक्रिय मात्र")} options={{ inactive: tr("निष्क्रिय मात्र"), all: tr("सक्रिय र निष्क्रिय") }} defaultValue={state} /><Button type="submit" variant="outline">{L.search}</Button></form>
      {inactive > 0 && <p className="mb-3 text-sm text-muted">{tr("{0} वटा निष्क्रिय (मेटाइएका तर पुराना कागजातमा प्रयोग भएका) सामान लुकाइएको छ।", fmt.n(String(inactive)))} <Link className="text-primary hover:underline" href="/items?state=inactive">{tr("देखाउनुहोस्")}</Link></p>}
      {!items.length ? <Empty /> : <TableWrap><table className={tableClass}>
        <thead><tr>{admin && <th className="w-8"><PickAll /></th>}<th>{L.code}</th><th>{L.itemName}</th><th>{L.type}</th><th>{L.unit}</th><th>{L.spec}</th><th>{L.category}</th><th className="text-right">{tr("न्यूनतम मौज्दात")}</th></tr></thead>
        <tbody>{items.map((i) => <tr key={i.id}>{admin && <td><PickRow id={i.id} label={i.name} /></td>}<td>{i.code}</td><td>{edit ? <Link className="font-medium text-primary hover:underline" href={`/items/${i.id}`}>{i.name}</Link> : i.name} {!i.active && <Badge className="bg-slate-200">{tr("निष्क्रिय")}</Badge>}</td><td>{i.type === "CONSUMABLE" ? L.kharcha : L.khapne}</td><td>{i.unit}</td><td>{i.spec}</td><td>{i.category}</td><td className="text-right">{fmt.qty(i.reorderLevel)}</td></tr>)}</tbody>
      </table></TableWrap>}
    </>
  );
}
