import { notFound, redirect } from "next/navigation";
import { DocForm } from "@/components/doc-form";
import { Alert, PageHead } from "@/components/ui";
import { getCtx } from "@/lib/context";
import { docBySlug, isKind, KIND_TYPE } from "@/lib/docs/config";
import { initialDoc, formOptions } from "@/lib/docs/form-data";
import { L, tr } from "@/lib/i18n";

export default async function NewDoc({ params, searchParams }: { params: Promise<{ kind: string; doc: string }>; searchParams: Promise<{ from?: string }> }) {
  const { kind, doc: slug } = await params;
  const cfg = docBySlug(slug);
  if (!isKind(kind) || !cfg || (cfg.only && cfg.only !== KIND_TYPE[kind])) notFound();
  const { user, office, fmt } = await getCtx(), itemType = KIND_TYPE[kind];
  if (!cfg.creators.includes(user.role)) redirect(`/${kind}/${slug}`);
  const initial = await initialDoc(office.id, cfg.type, itemType, (await searchParams).from);
  if (!initial) redirect(`/${kind}/${slug}`);
  const options = await formOptions(office.id, cfg.type, itemType);
  return (
    <>
      <PageHead crumbs={[[L[kind], `/${kind}`], [cfg.title, `/${kind}/${slug}`], [L.newDoc]]} title={`${cfg.title} — ${L.newDoc}`} />
      {initial.source_no && <Alert tone="blue">{{ PURCHASE_ORDER: L.requisition, RECEIPT: L.purchaseOrder, ISSUE: L.requisition, PAYMENT: L.receipt }[cfg.type as "RECEIPT"]}  {tr("नं.")} {fmt.n(initial.source_no)}  {tr("बाट विवरण भरिएको छ।")}</Alert>}
      <DocForm type={cfg.type} itemType={itemType} id={null} initial={initial} vatRate={office.vatRate.toString()} canAddItem={user.role === "ADMIN" || user.role === "STOREKEEPER"} {...options} />
    </>
  );
}
