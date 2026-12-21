import { notFound, redirect } from "next/navigation";
import { DocForm } from "@/components/doc-form";
import { PageHead } from "@/components/ui";
import { getCtx } from "@/lib/context";
import { db } from "@/lib/db";
import { docBySlug, isKind, KIND_TYPE } from "@/lib/docs/config";
import { editable, formOptions } from "@/lib/docs/form-data";
import { L } from "@/lib/i18n";

export default async function EditDoc({ params }: { params: Promise<{ kind: string; doc: string; id: string }> }) {
  const { kind, doc: slug, id } = await params;
  const cfg = docBySlug(slug);
  if (!isKind(kind) || !cfg || (cfg.only && cfg.only !== KIND_TYPE[kind])) notFound();
  const { user, office } = await getCtx(), itemType = KIND_TYPE[kind];
  if (!cfg.creators.includes(user.role)) redirect(`/${kind}/${slug}`);
  const row = await (db as any)[cfg.delegate].findFirst({ where: { id, officeId: office.id, itemType }, include: { lines: { orderBy: { sn: "asc" } } } });
  if (!row) notFound();
  if (row.status !== "DRAFT" || (row.preparedById !== user.id && user.role !== "ADMIN")) redirect(`/${kind}/${slug}/${id}`);
  const initial = editable(row);
  const options = await formOptions(office.id, cfg.type, itemType);
  return (
    <>
      <PageHead crumbs={[[L[kind], `/${kind}`], [cfg.title, `/${kind}/${slug}`], [L.edit]]} title={`${cfg.title} — ${L.edit}`} />
      <DocForm type={cfg.type} itemType={itemType} id={id} initial={initial} vatRate={(row.vatRate ?? office.vatRate).toString()} canAddItem={user.role === "ADMIN" || user.role === "STOREKEEPER"} {...options} />
    </>
  );
}
