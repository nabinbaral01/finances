import Link from "next/link";
import { PageHead } from "@/components/ui";
import { staffCtx } from "@/lib/context";
import { L, tr } from "@/lib/i18n";
import { REPORTS } from "@/lib/reports";

export default async function Reports() {
  await staffCtx();
  const rows: [string, string, string][] = [...Object.entries(REPORTS).map(([k, r]) => [`/reports/${k}`, tr(r.title), tr(r.desc)] as [string, string, string]), ["/kharcha/khata", L.ledgerConsumable, tr("सामान अनुसार खाता, मिति छानेर")], ["/khapne/khata", L.ledgerAsset, tr("सम्पत्ति अनुसार खाता, मिति छानेर")]];
  return <><PageHead crumbs={[[L.reports]]} title={L.reports} /><ul className="divide-y divide-line border-y border-line">{rows.map(([h, t, d]) => <li key={h}><Link href={h} className="block px-2 py-3.5 hover:bg-primary-soft/50"><span className="block text-lg font-medium text-primary">{t}</span><span className="text-muted">{d}</span></Link></li>)}</ul></>;
}
