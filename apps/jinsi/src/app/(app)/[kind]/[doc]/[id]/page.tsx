import { DeleteDoc } from "@/components/recycle";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Pencil } from "lucide-react";
import type { DocType } from "@prisma/client";
import { DocActions } from "@/components/doc-actions";
import { PaperDoc } from "@/components/paper/docs";
import { PrintButton } from "@/components/print-button";
import { Alert, Button, PageHead, StatusBadge } from "@/components/ui";
import { getCtx } from "@/lib/context";
import { db } from "@/lib/db";
import { daysBetween, isoOf, todayIso } from "@/lib/dates";
import { docBySlug, DOCS, isKind, KIND_TYPE } from "@/lib/docs/config";
import { L, tr } from "@/lib/i18n";
import { allowedActions, docInclude, receiptTotals, remainingQty } from "@/lib/services/documents";
import { D, sum } from "@/lib/ledger/math";
import { lekhaDocStatus } from "@/lib/lekha";

/** Step names, read when the page is drawn (screen language). */
const STEP = (): Record<string, string> => ({ STORE_CHECK: tr("मौज्दात जाँच"), RECOMMEND: tr("सिफारिस"), BUDGET_CONFIRM: tr("बजेट पुष्टि"), APPROVE: tr("स्वीकृत"), RETURN: tr("फिर्ता"), CANCEL: tr("रद्द"), REVERSE: tr("उल्टो प्रविष्टि") });

export default async function DocPage({ params }: { params: Promise<{ kind: string; doc: string; id: string }> }) {
  const { kind, doc: slug, id } = await params;
  const cfg = docBySlug(slug);
  if (!isKind(kind) || !cfg) notFound();
  const { user, office, fmt, fys } = await getCtx(), type = cfg.type;
  const doc = await (db as any)[cfg.delegate].findFirst({ where: { id, officeId: office.id, itemType: KIND_TYPE[kind] }, include: docInclude(type) });
  if (!doc || (user.role === "REQUESTER" && (type !== "REQUISITION" || doc.preparedById !== user.id))) notFound();

  const source = type === "RECEIPT" || type === "ISSUE" || type === "TRANSFER" || type === "DISPOSAL" ? type : null;
  const entries = source ? await db.ledgerEntry.findMany({ where: { source, sourceId: id, isReversal: false }, orderBy: { seq: "asc" } }) : [];
  if (type === "RECEIPT") for (const l of doc.lines) l.unitNos = entries.find((e) => e.lineId === l.id)?.idNos;
  const issue = type === "REQUISITION" ? await db.issue.findFirst({ where: { requisitionId: id, status: "APPROVED" }, include: { preparedBy: true }, orderBy: { no: "asc" } }) : null;
  const steps = await db.approval.findMany({ where: { docType: type, docId: id }, include: { user: true }, orderBy: { at: "asc" } });
  const actions = allowedActions(user, type, doc), store = user.role === "STOREKEEPER" || user.role === "ADMIN";

  // What can be made next from this approved document.
  const approved = doc.status === "APPROVED" && fys.some((x) => x.status === "OPEN"), next: [string, string][] = [];
  if (approved && store && type === "REQUISITION") {
    if (doc.storeDecision === "BUY") next.push([`/${kind}/kharid-adesh/new?from=${id}`, tr("खरिद आदेश बनाउनुहोस्")]);
    if (kind === "kharcha") { if ([...(await remainingQty(db, "ISSUE", id)).values()].some((q) => q.gt(0))) next.push([`/kharcha/nikasa/new?from=${id}`, tr("खर्च निकासा गर्नुहोस्")]); }
    else { next.push([`/assets/assign?req=${id}`, tr("जिम्मा दिनुहोस्")]); next.push(["/khapne/hastantaran/new", tr("हस्तान्तरण गर्नुहोस्")]); }
  }
  if (approved && store && type === "PURCHASE_ORDER" && [...(await remainingQty(db, "RECEIPT", id)).values()].some((q) => q.gt(0))) next.push([`/${kind}/dakhila/new?from=${id}`, tr("दाखिला गर्नुहोस्")]);
  if (approved && DOCS.PAYMENT.creators.includes(user.role) && type === "RECEIPT" && doc.source === "PURCHASE") {
    const paid = await db.paymentRecommendation.findMany({ where: { receiptId: id, status: { notIn: ["CANCELLED", "REVERSED"] } }, include: { lines: true } });
    if (receiptTotals(doc).grand.gt(sum(paid.flatMap((p) => p.lines.map((l) => l.amount))))) next.push([`/${kind}/bhuktani/new?from=${id}`, tr("भुक्तानी सिफारिस बनाउनुहोस्")]);
  }

  // Linked documents in both directions.
  const links: [string, string, number][] = [];
  const link = (t: DocType, d: any) => d && links.push([`/${kind}/${DOCS[t].slug}/${d.id}`, DOCS[t].title, d.no]);
  if (user.role !== "REQUESTER") {
    link("REQUISITION", doc.requisition); link("PURCHASE_ORDER", doc.purchaseOrder); if (type === "PAYMENT") link("RECEIPT", doc.receipt);
    if (type === "REQUISITION") { (await db.purchaseOrder.findMany({ where: { requisitionId: id } })).forEach((d) => link("PURCHASE_ORDER", d)); (await db.issue.findMany({ where: { requisitionId: id } })).forEach((d) => link("ISSUE", d)); }
    if (type === "PURCHASE_ORDER") (await db.receipt.findMany({ where: { purchaseOrderId: id } })).forEach((d) => link("RECEIPT", d));
    if (type === "RECEIPT") (await db.paymentRecommendation.findMany({ where: { receiptId: id } })).forEach((d) => link("PAYMENT", d));
  }
  // Current stock helps the storekeeper tick the right box.
  const stock = type === "REQUISITION" && actions.includes("store")
    ? await Promise.all(doc.lines.map(async (l: any) => ({ name: l.item.name, unit: l.item.unit, ask: l.qty, have: kind === "kharcha"
        ? D((await db.stockLot.aggregate({ where: { itemId: l.itemId }, _sum: { qtyRemaining: true } }))._sum.qtyRemaining)
        : D(await db.assetUnit.count({ where: { itemId: l.itemId, status: "ACTIVE", holder: null } })) }))) : [];
  // Lekha: fund and बजेट रोक्का of an order, and where the accountant's payment of a सिफारिस stands (never the bank).
  const lekha = (type === "PURCHASE_ORDER" || type === "PAYMENT") && user.role !== "REQUESTER" ? await lekhaDocStatus(type, doc) : null;
  const late = type === "RECEIPT" ? daysBetween(isoOf(doc.receivedDate), isoOf(doc.date)) : 0;
  // What the document waits for, and who does it: a user who cannot take that step is told who can.
  const pending = doc.status === "DRAFT" && type === "REQUISITION" && !doc.storeDecision ? { text: tr("स्टोरकिपरको मौज्दात जाँच र सिफारिस बाँकी छ।"), who: tr("स्टोरकिपर"), step: "store" }
    : doc.status === "DRAFT" ? { text: tr("सिफारिस बाँकी छ।"), who: tr("सिफारिस गर्ने"), step: "recommend" }
    : doc.status === "RECOMMENDED" ? (type === "PURCHASE_ORDER" && !doc.financeById ? { text: tr("आर्थिक प्रशासन शाखाको बजेट पुष्टि बाँकी छ।"), who: tr("आर्थिक प्रशासन"), step: "finance" }
      : type === "REQUISITION" && !doc.storeDecision ? { text: tr("स्टोरकिपरको मौज्दात जाँच बाँकी छ।"), who: tr("स्टोरकिपर"), step: "store" }
      : { text: tr("स्वीकृति बाँकी छ।"), who: tr("स्वीकृत गर्ने"), step: "approve" }) : null;
  const waiting = pending && (actions.includes(pending.step as (typeof actions)[number]) ? pending.text
    : tr("{0} यो काम \"{1}\" भूमिकाको प्रयोगकर्ता वा एडमिनले यही पेज खोलेर गर्नुहुन्छ{2}।", pending.text, pending.who, doc.preparedById === user.id ? " (तयार गर्नेले आफैं गर्न मिल्दैन)" : ""));

  return (
    <>
      <PageHead crumbs={[[L[kind], `/${kind}`], [cfg.title, `/${kind}/${slug}`], [tr("नं. {0}", fmt.n(doc.no))]]} title={tr("{0} नं. {1}", cfg.title, fmt.n(doc.no))}>
        <StatusBadge status={doc.status} />
        {doc.status === "DRAFT" && (doc.preparedById === user.id || user.role === "ADMIN") && <Button asChild variant="outline"><Link href={`/${kind}/${slug}/${id}/edit`}><Pencil />{L.edit}</Link></Button>}
        <PrintButton />
        <DocActions type={type} id={id} actions={actions} />
        {user.role === "ADMIN" && doc.fy.status === "OPEN" && <DeleteDoc type={type} id={id} back={`/${kind}/${slug}`} />}
        {next.map(([h, l], i) => <Button key={h} asChild variant={i ? "outline" : "default"}><Link href={h}>{l}</Link></Button>)}
      </PageHead>
      {waiting && <Alert>{waiting}</Alert>}
      {lekha && (lekha.fund || lekha.reserved || lekha.payment) && <Alert tone="blue">
        <span className="font-medium">{tr("लेखा:")} </span>{[lekha.fund && tr("कोष {0}", lekha.fund), lekha.reserved && tr("बजेट रोक्का {0}{1}", fmt.money(lekha.reserved), lekha.open ? (D(lekha.used ?? 0).gt(0) ? ` (भुक्तानी भएको ${fmt.money(lekha.used!)})` : "") : " (फुकुवा भएको)"), lekha.payment].filter(Boolean).join(" · ")}
      </Alert>}
      {doc.status === "REVERSED" && <Alert tone="red">{fmt.date(doc.reversalDate)}  {tr("मा")} {doc.reversedBy?.name}  {tr("ले उल्टो प्रविष्टि गरेको। कारण:")} {doc.reversalReason}</Alert>}
      {late > 7 && <Alert>{tr("सामान प्राप्त भएको")} {fmt.n(late)}  {tr("दिनपछि दाखिला गरिएको छ (सीमा:")} {fmt.n(7)}  {tr("दिन)।")}</Alert>}
      {stock.length > 0 && <Alert tone="blue"><p className="font-medium">{tr("हालको मौज्दात")}</p><ul>{stock.map((s, i) => <li key={i}>{s.name}{tr(": माग")} {fmt.qty(s.ask)}{tr(", मौज्दात")} {fmt.qty(s.have)} {s.unit}{s.have.lt(D(s.ask)) && tr(" — अपुग")}</li>)}</ul></Alert>}
      <PaperDoc type={type} doc={doc} office={office} fmt={fmt} issue={issue} out={entries.map((e) => ({ lineId: e.lineId, qty: e.outQty, rate: e.outRate, amount: e.outAmount }))} />
      <div className="no-print mt-6 grid gap-6 lg:grid-cols-2">
        <section><h2 className="mb-2 text-lg font-semibold">{tr("कारबाही विवरण")}</h2>
          <ol className="space-y-1.5"><li>{fmt.date(todayIso(doc.preparedAt))}  {tr("— तयार गर्ने:")} {doc.preparedBy.name}</li>{steps.map((s) => <li key={s.id}>{fmt.date(todayIso(s.at))} — {STEP()[s.action]}: {s.user.name}{s.note && <span className="text-muted"> ({s.note})</span>}</li>)}</ol></section>
        {links.length > 0 && <section><h2 className="mb-2 text-lg font-semibold">{tr("सम्बन्धित कागजात")}</h2><ul className="space-y-1.5">{links.map(([h, t, n]) => <li key={h}><Link href={h} className="text-primary hover:underline">{t}  {tr("नं.")} {fmt.n(n)}</Link></li>)}</ul></section>}
      </div>
    </>
  );
}
