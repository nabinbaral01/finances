import { notFound } from "next/navigation";
import { ItemForm } from "@/components/admin-forms";
import { PageHead } from "@/components/ui";
import { staffCtx } from "@/lib/context";
import { db, plain } from "@/lib/db";
import { L, tr } from "@/lib/i18n";
import { unitsOf } from "@/lib/units";

export default async function ItemPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params, { office } = await staffCtx("ADMIN", "STOREKEEPER");
  const item = id === "new" ? null : await db.item.findFirst({ where: { id, officeId: office.id } });
  if (id !== "new" && !item) notFound();
  const cats = await db.item.findMany({ where: { officeId: office.id, category: { not: null } }, distinct: ["category"], select: { category: true } });
  return <><PageHead crumbs={[[L.items, "/items"], [item?.name ?? L.newDoc]]} title={item?.name ?? tr("नयाँ सामान")} /><ItemForm item={plain(item)} categories={cats.map((c) => c.category!)} units={unitsOf(office)} /></>;
}
