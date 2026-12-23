import { notFound } from "next/navigation";
import { BsDate } from "@/components/bs-date";
import { AssetLedger, ConsumableLedger } from "@/components/paper/ledger";
import { PrintButton } from "@/components/print-button";
import { Button, PageHead } from "@/components/ui";
import { staffCtx } from "@/lib/context";
import { isKind, KIND_TYPE } from "@/lib/docs/config";
import { L, tr } from "@/lib/i18n";
import { jinsiHref } from "@/lib/base";
import { getLedger } from "@/lib/reports";

export default async function LedgerPage({ params, searchParams }: { params: Promise<{ kind: string; itemId: string }>; searchParams: Promise<{ from?: string; to?: string }> }) {
  const { kind, itemId } = await params, q = await searchParams;
  if (!isKind(kind)) notFound();
  const { office, fy, fmt } = await staffCtx();
  const iso = (s?: string) => (/^\d{4}-\d{2}-\d{2}$/.test(s ?? "") ? s : undefined), from = iso(q.from), to = iso(q.to);
  const data = await getLedger(office.id, itemId, fy, from, to);
  if (!data || data.item.type !== KIND_TYPE[kind]) notFound();
  const Paper = kind === "khapne" ? AssetLedger : ConsumableLedger, title = kind === "khapne" ? L.ledgerAsset : L.ledgerConsumable;
  const qs = new URLSearchParams({ item: itemId, ...(from && { from }), ...(to && { to }) });
  return (
    <>
      <PageHead crumbs={[[L[kind], `/${kind}`], [title, `/${kind}/khata`], [data.item.name]]} title={data.item.name}>
        <form className="flex items-center gap-2"><BsDate className="w-36" name="from" value={from} label={L.from} /><span>—</span><BsDate className="w-36" name="to" value={to} label={L.to} /><Button type="submit" variant="outline">{tr("हेर्नुहोस्")}</Button></form>
        <Button asChild variant="outline"><a href={jinsiHref(`/api/export/ledger?${qs}`)}>{L.excel}</a></Button><PrintButton />
      </PageHead>
      <Paper data={data} office={office} fy={fy} fmt={fmt} />
    </>
  );
}
