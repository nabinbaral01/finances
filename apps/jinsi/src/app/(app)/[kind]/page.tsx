import Link from "next/link";
import { notFound } from "next/navigation";
import type { DocType } from "@prisma/client";
import { ClipboardList, FileInput, FilePlus2, NotebookTabs } from "lucide-react";
import { PageHead } from "@/components/ui";
import { getCtx } from "@/lib/context";
import { db } from "@/lib/db";
import { DOCS, isKind, KIND_TYPE } from "@/lib/docs/config";
import { L, tr } from "@/lib/i18n";

export default async function KindPage({ params }: { params: Promise<{ kind: string }> }) {
  const { kind } = await params;
  if (!isKind(kind)) notFound();
  const { user, fy, office, fmt } = await getCtx();
  const itemType = KIND_TYPE[kind], requester = user.role === "REQUESTER";
  const waiting = async (t: DocType) => (db as any)[DOCS[t].delegate].count({ where: { officeId: office.id, fyId: fy.id, itemType, status: { in: ["DRAFT", "RECOMMENDED"] }, ...(requester && { preparedById: user.id }) } }) as Promise<number>;
  const main = [["PURCHASE_ORDER", FilePlus2], ["RECEIPT", FileInput], ["REQUISITION", ClipboardList]] as const; // same order as the menu
  const more: DocType[] = kind === "khapne" ? ["PAYMENT", "TRANSFER", "DISPOSAL"] : ["ISSUE", "PAYMENT", "TRANSFER"];
  const box = "flex min-h-32 flex-col justify-between rounded-lg border border-line p-5 transition-colors hover:border-primary hover:bg-primary-soft/40";
  const cards = await Promise.all(main.filter(([t]) => !requester || t === "REQUISITION").map(async ([t, Icon]) => {
    const n = await waiting(t);
    return <Link key={t} href={`/${kind}/${DOCS[t].slug}`} className={box}><Icon className="size-7 text-primary" aria-hidden /><span><span className="block text-xl font-semibold">{DOCS[t].title}</span><span className="text-sm text-muted">{n ? `${fmt.n(n)} ${L.pending}` : tr("बाँकी छैन")}</span></span></Link>;
  }));
  return (
    <>
      <PageHead crumbs={[[L[kind]]]} title={L[kind]} />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {cards}
        {!requester && <Link href={`/${kind}/khata`} className={box}><NotebookTabs className="size-7 text-primary" aria-hidden /><span><span className="block text-xl font-semibold">{kind === "khapne" ? L.ledgerAsset : L.ledgerConsumable}</span><span className="text-sm text-muted">{tr("स्वीकृत कागजातबाट स्वतः चढ्छ")}</span></span></Link>}
      </div>
      {!requester && <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-2"><span className="text-muted">{tr("अन्य फाराम:")}</span>{more.map((t) => <Link key={t} className="text-primary underline-offset-4 hover:underline" href={`/${kind}/${DOCS[t].slug}`}>{DOCS[t].title}</Link>)}{kind === "khapne" && <Link className="text-primary underline-offset-4 hover:underline" href="/assets">{L.assets}</Link>}</div>}
    </>
  );
}
