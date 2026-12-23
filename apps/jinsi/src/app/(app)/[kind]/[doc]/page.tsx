import { DeletePicked, PickAll, PickRow } from "@/components/recycle";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Plus } from "lucide-react";
import { BsDate } from "@/components/bs-date";
import { Button, Empty, Input, PageHead, Select, StatusBadge, TableWrap, tableClass } from "@/components/ui";
import { getCtx } from "@/lib/context";
import { db } from "@/lib/db";
import { dateOf } from "@/lib/dates";
import { docBySlug, isKind, KIND_TYPE } from "@/lib/docs/config";
import { toLatin } from "@/lib/format";
import { L, tr } from "@/lib/i18n";
import { sum } from "@/lib/ledger/math";

const PAGE = 50, ISO = /^\d{4}-\d{2}-\d{2}$/;
const PARTY: Record<string, string> = { PURCHASE_ORDER: "supplierName", RECEIPT: "supplierName", ISSUE: "receiverName", TRANSFER: "toOffice", REQUISITION: "purpose", DISPOSAL: "buyer", PAYMENT: "department" };

export default async function DocList({ params, searchParams }: { params: Promise<{ kind: string; doc: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const { kind, doc: slug } = await params, q = await searchParams;
  const cfg = docBySlug(slug);
  if (!isKind(kind) || !cfg || (cfg.only && cfg.only !== KIND_TYPE[kind])) notFound();
  const { user, fy, office, fmt } = await getCtx();
  if (user.role === "REQUESTER" && cfg.type !== "REQUISITION") redirect("/");
  const term = q.q?.trim() ?? "", no = Number(toLatin(term)), page = Math.max(1, Number(q.page) || 1);
  const text = { contains: term, mode: "insensitive" as const };
  const where: any = {
    officeId: office.id, fyId: fy.id, itemType: KIND_TYPE[kind], ...(user.role === "REQUESTER" && { preparedById: user.id }),
    ...(q.status && q.status in L.statuses && { status: q.status }),
    date: { ...(ISO.test(q.from ?? "") && { gte: dateOf(q.from!) }), ...(ISO.test(q.to ?? "") && { lte: dateOf(q.to!) }) },
    ...(term && { OR: [
      ...(Number.isInteger(no) && no > 0 && no < 2e9 ? [{ no }] : []), { [PARTY[cfg.type]]: text }, { preparedBy: { name: text } },
      cfg.type === "PAYMENT" ? { lines: { some: { description: text } } } : { lines: { some: { item: { OR: [{ name: text }, { code: text }] } } } },
    ] }),
  };
  const table = (db as any)[cfg.delegate];
  const include: any = { preparedBy: true, lines: cfg.type === "PAYMENT" ? true : { include: { item: true }, orderBy: { sn: "asc" } } };
  if (cfg.type === "PAYMENT") include.receipt = true;
  const [rows, total] = await Promise.all([table.findMany({ where, include, orderBy: { no: "desc" }, skip: (page - 1) * PAGE, take: PAGE }), table.count({ where })]);
  const priced = ["PURCHASE_ORDER", "RECEIPT", "PAYMENT"].includes(cfg.type);
  const create = cfg.creators.includes(user.role) && fy.status === "OPEN" && cfg.type !== "ISSUE" && cfg.type !== "PAYMENT";
  const pick = user.role === "ADMIN" && fy.status === "OPEN";
  const goto = (p: number) => `?${new URLSearchParams(Object.entries({ ...q, page: String(p) }).filter((e): e is [string, string] => !!e[1]))}`;
  return (
    <>
      <PageHead crumbs={[[L[kind], `/${kind}`], [cfg.title]]} title={cfg.title}>{pick && <DeletePicked type={cfg.type} />}{create && <Button asChild><Link href={`/${kind}/${slug}/new`}><Plus />{L.newDoc}</Link></Button>}</PageHead>
      {cfg.type === "ISSUE" && <p className="mb-4 text-muted">{tr("खर्च निकासा स्वीकृत माग फारामबाट बन्छ:")} <Link href="/kharcha/maag?status=APPROVED" className="text-primary underline">{tr("स्वीकृत माग फाराम हेर्नुहोस्")}</Link></p>}
      {cfg.type === "PAYMENT" && <p className="mb-4 text-muted">{tr("भुक्तानी सिफारिस स्वीकृत दाखिलाबाट बन्छ:")} <Link href={`/${kind}/dakhila?status=APPROVED`} className="text-primary underline">{tr("स्वीकृत दाखिला हेर्नुहोस्")}</Link></p>}
      <form className="mb-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-[2fr_1fr_1fr_1fr_auto]">
        <Input name="q" defaultValue={term} placeholder={tr("नम्बर, नाम वा सामान खोज्नुहोस्")} aria-label={L.search} />
        <Select name="status" defaultValue={q.status ?? ""} blank={`${L.status}: ${L.all}`} options={L.statuses} aria-label={L.status} />
        <BsDate name="from" value={q.from} label={`${L.date} ${L.from}`} /><BsDate name="to" value={q.to} label={`${L.date} ${L.to}`} />
        <Button type="submit" variant="outline">{L.search}</Button>
      </form>
      {!rows.length ? <Empty /> : (
        <TableWrap><table className={tableClass}>
          <thead><tr>{pick && <th className="w-10"><PickAll /></th>}<th>{L.no}</th><th>{L.date}</th><th>{cfg.type === "REQUISITION" ? tr("माग गर्ने") : tr("व्यक्ति/निकाय")}</th><th>{tr("विवरण")}</th>{priced && <th className="text-right">{tr("रकम")}</th>}<th>{L.status}</th></tr></thead>
          <tbody>{rows.map((d: any) => (
            <tr key={d.id}>
              {pick && <td><PickRow id={d.id} label={`${cfg.title} ${d.no}`} /></td>}
              <td><Link href={`/${kind}/${slug}/${d.id}`} className="font-medium text-primary hover:underline">{fmt.n(d.no)}</Link></td>
              <td className="whitespace-nowrap">{fmt.date(d.date)}</td><td>{cfg.party(d)}</td>
              <td className="max-w-md truncate">{d.lines.slice(0, 3).map((l: any) => l.item?.name ?? l.description).join(", ")}{d.lines.length > 3 && ` +${fmt.n(d.lines.length - 3)}`}</td>
              {priced && <td className="text-right">{fmt.money(sum(d.lines.map((l: any) => l.amount)))}</td>}
              <td><StatusBadge status={d.status} /></td>
            </tr>
          ))}</tbody>
        </table></TableWrap>
      )}
      {total > PAGE && <div className="mt-4 flex items-center justify-center gap-4">{page > 1 && <Link className="text-primary underline" href={goto(page - 1)}>{tr("अघिल्लो")}</Link>}<span>{fmt.n(page)} / {fmt.n(Math.ceil(total / PAGE))}</span>{page * PAGE < total && <Link className="text-primary underline" href={goto(page + 1)}>{tr("अर्को")}</Link>}</div>}
    </>
  );
}
