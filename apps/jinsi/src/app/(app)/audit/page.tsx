import Link from "next/link";
import { Button, Empty, Input, PageHead, TableWrap, tableClass } from "@/components/ui";
import { staffCtx } from "@/lib/context";
import { db } from "@/lib/db";
import { todayIso } from "@/lib/dates";
import { DOCS } from "@/lib/docs/config";
import { L, tr } from "@/lib/i18n";

const PAGE = 50;
const ACTION = (): Record<string, string> => ({ CREATE: tr("सिर्जना"), UPDATE: tr("सम्पादन"), STORE_CHECK: tr("मौज्दात जाँच"), RECOMMEND: tr("सिफारिस"), BUDGET_CONFIRM: tr("बजेट पुष्टि"), APPROVE: tr("स्वीकृत"), RETURN: tr("फिर्ता"), CANCEL: tr("रद्द"), REVERSE: tr("उल्टो प्रविष्टि"), CUSTODY: tr("जिम्मा"), YEAR_CLOSE: tr("वर्ष बन्द"), FINALIZE: tr("अन्तिम"), PASSWORD: tr("पासवर्ड"), DELETE: tr("मेटाइयो"), RESTORE: tr("पुनःस्थापना") });
const ENTITY = (): Record<string, string> => ({ ITEM: tr("सामान"), USER: tr("प्रयोगकर्ता"), OFFICE: tr("कार्यालय"), ASSET_UNIT: tr("सम्पत्ति"), FISCAL_YEAR: tr("आर्थिक वर्ष"), INSPECTION: tr("निरीक्षण"), RECYCLE_BIN: tr("रिसाइकल बिन"), BHETI_RECEIPT: tr("भेटी बुझेको भरपाई"), ...Object.fromEntries(Object.entries(DOCS).map(([k, d]) => [k, d.title])) });
const SKIP = /^(id|officeId|updatedAt|preparedAt|createdAt|.*ById|docId)$/;
const str = (v: unknown) => v == null || v === "" ? "—" : typeof v === "object" ? (Array.isArray(v) ? tr("{0} पङ्क्ति: ", v.length) : "") + JSON.stringify(v) : String(v);

export default async function Audit({ searchParams }: { searchParams: Promise<{ q?: string; page?: string }> }) {
  const { office, fmt } = await staffCtx("ADMIN", "AUDITOR"), { q = "", page: p } = await searchParams, page = Math.max(1, Number(p) || 1);
  const term = q.trim(), hits = (m: Record<string, string>) => Object.keys(m).filter((k) => m[k].includes(term));
  const where = { officeId: office.id, ...(term && { OR: [{ user: { name: { contains: term, mode: "insensitive" as const } } }, { entityNo: term }, { action: { in: hits(ACTION()) } }, { entity: { in: hits(ENTITY()) } }] }) };
  const [rows, total] = await Promise.all([db.auditLog.findMany({ where, include: { user: true }, orderBy: { at: "desc" }, skip: (page - 1) * PAGE, take: PAGE }), db.auditLog.count({ where })]);
  const time = (d: Date) => fmt.n(new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kathmandu", hour: "2-digit", minute: "2-digit" }).format(d));
  return (
    <>
      <PageHead crumbs={[[L.audit]]} title={L.audit} />
      <form className="mb-4 flex max-w-md gap-2"><Input name="q" defaultValue={q} aria-label={L.search} placeholder={tr("प्रयोगकर्ता, काम वा नम्बर")} /><Button type="submit" variant="outline">{L.search}</Button></form>
      {!rows.length ? <Empty /> : <TableWrap><table className={tableClass}>
        <thead><tr><th>{tr("समय")}</th><th>{tr("प्रयोगकर्ता")}</th><th>{tr("काम")}</th><th>{tr("विषय")}</th><th>{tr("पुरानो → नयाँ")}</th></tr></thead>
        <tbody>{rows.map((r) => {
          const o = (r.oldValues ?? {}) as Record<string, unknown>, n = (r.newValues ?? {}) as Record<string, unknown>;
          const changed = [...new Set([...Object.keys(n), ...(Object.keys(n).length ? [] : Object.keys(o))])].filter((k) => !SKIP.test(k) && JSON.stringify(o[k] ?? null) !== JSON.stringify(n[k] ?? null));
          return <tr key={r.id} className="align-top"><td className="whitespace-nowrap">{fmt.date(todayIso(r.at))} {time(r.at)}</td><td>{r.user?.name}</td><td>{ACTION()[r.action] ?? r.action}</td><td>{ENTITY()[r.entity] ?? r.entity} {fmt.n(r.entityNo)}</td>
            <td><details><summary className="text-primary">{fmt.n(changed.length)}  {tr("परिवर्तन")}</summary><dl className="mt-1 max-w-2xl space-y-1 text-sm">{changed.map((k) => <div key={k} className="break-words"><dt className="inline font-medium">{k}: </dt><dd className="inline">{r.oldValues ? `${str(o[k])} → ` : ""}{str(n[k])}</dd></div>)}</dl></details></td></tr>;
        })}</tbody>
      </table></TableWrap>}
      {total > PAGE && <div className="mt-4 flex justify-center gap-4">{page > 1 && <Link className="text-primary underline" href={`?${new URLSearchParams({ q, page: String(page - 1) })}`}>{tr("अघिल्लो")}</Link>}<span>{fmt.n(page)} / {fmt.n(Math.ceil(total / PAGE))}</span>{page * PAGE < total && <Link className="text-primary underline" href={`?${new URLSearchParams({ q, page: String(page + 1) })}`}>{tr("अर्को")}</Link>}</div>}
    </>
  );
}
