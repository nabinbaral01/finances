/**
 * Workflow for every form: मस्यौदा → सिफारिस → स्वीकृत (→ उल्टो प्रविष्टि).
 * Approved documents are never edited; only approval and reversal touch the ledger.
 */
import type { DocType, FiscalYear, ItemType, LedgerSource, Office, Role } from "@prisma/client";
import { officeTx, plain, type Tx } from "../db";
import { AppError } from "../errors";
import { adToBs, fyLabel, isoOf, todayIso } from "../dates";
import { toDev } from "../format";
import { DOCS } from "../docs/config";
import { SCHEMAS } from "../docs/schemas";
import { D, docTotals, insufficient, money, sum } from "../ledger/math";
import { postReceipt, postStockOut, postUnitsOut, reversePosting } from "./posting";
import { releaseBudget, reserveBudget, sendPaymentRequest, withdrawPaymentRequest } from "../lekha";

export type Actor = { id: string; role: Role; officeId: string; name?: string | null };
const LIVE = { notIn: ["CANCELLED", "REVERSED"] as ("CANCELLED" | "REVERSED")[] };
const POSTS: Partial<Record<DocType, LedgerSource>> = { RECEIPT: "RECEIPT", ISSUE: "ISSUE", TRANSFER: "TRANSFER", DISPOSAL: "DISPOSAL" };

export const table = (tx: Tx, type: DocType): any => (tx as any)[DOCS[type].delegate];

const who = { select: { id: true, name: true, post: true } };
export function docInclude(type: DocType) {
  const line: any = { orderBy: { sn: "asc" } };
  if (type !== "PAYMENT") line.include = { item: true };
  if (type === "TRANSFER" || type === "DISPOSAL") line.include.assetUnit = true;
  const inc: any = { lines: line, fy: true, preparedBy: who, recommendedBy: who, approvedBy: who, reversedBy: who };
  if (type === "REQUISITION") inc.storeBy = who;
  if (type === "PURCHASE_ORDER") { inc.financeBy = who; inc.requisition = { include: { fy: true } }; }
  if (type === "RECEIPT") inc.purchaseOrder = { include: { fy: true } };
  if (type === "ISSUE") inc.requisition = { include: { fy: true } };
  if (type === "PAYMENT") inc.receipt = { include: { fy: true, lines: true } };
  return inc;
}

export async function audit(tx: Tx, user: Actor, action: string, entity: string, entityId: string | null, entityNo: string | null, oldValues?: unknown, newValues?: unknown) {
  await tx.auditLog.create({ data: {
    officeId: user.officeId, userId: user.id, action, entity, entityId, entityNo,
    oldValues: oldValues === undefined ? undefined : plain(oldValues), newValues: newValues === undefined ? undefined : plain(newValues),
  } });
}

/** The open fiscal year that contains `date`, or a clear refusal. */
export async function openFyFor(tx: Tx, officeId: string, date: Date): Promise<FiscalYear> {
  const fy = await tx.fiscalYear.findFirst({ where: { officeId, status: "OPEN" } });
  if (!fy) throw new AppError("कुनै आर्थिक वर्ष खुला छैन। सेटिङमा गएर आर्थिक वर्ष खोल्नुहोस्।");
  if (date < fy.startDate || date > fy.endDate)
    throw new AppError(`मिति ${toDev(adToBs(date))} खुला आर्थिक वर्ष ${toDev(fyLabel(fy.startYear))} भित्र पर्दैन। अघिल्लो वर्ष बन्द भएको छ वा अर्को वर्ष खोल्न बाँकी छ।`);
  if (isoOf(date) > todayIso()) throw new AppError("भविष्यको मिति राख्न मिल्दैन।");
  return fy;
}

async function nextNo(tx: Tx, officeId: string, fyId: string, formType: DocType) {
  const key = { officeId, fyId, formType };
  const c = await tx.documentCounter.upsert({ where: { officeId_fyId_formType: key }, create: { ...key, lastNo: 1 }, update: { lastNo: { increment: 1 } } });
  return c.lastNo;
}

function must(cond: unknown, msg: string): asserts cond { if (!cond) throw new AppError(msg); }

async function load(tx: Tx, user: Actor, type: DocType, id: string) {
  const doc = await table(tx, type).findFirst({ where: { id, officeId: user.officeId }, include: docInclude(type) });
  must(doc, "यो कागजात भेटिएन।");
  return doc;
}

const qtyByItem = (lines: { itemId: string; qty: any }[]) => {
  const m = new Map<string, ReturnType<typeof D>>();
  for (const l of lines) m.set(l.itemId, (m.get(l.itemId) ?? D(0)).plus(D(l.qty)));
  return m;
};

/** Approved quantity on the parent document minus what other live children already used. */
export async function remainingQty(tx: Tx, child: "RECEIPT" | "ISSUE", parentId: string, exceptId?: string) {
  const [parent, fk] = child === "RECEIPT" ? (["PURCHASE_ORDER", "purchaseOrderId"] as const) : (["REQUISITION", "requisitionId"] as const);
  const p = await table(tx, parent).findUnique({ where: { id: parentId }, include: { lines: true } });
  const used = await table(tx, child).findMany({ where: { [fk]: parentId, status: LIVE, id: { not: exceptId ?? "" } }, include: { lines: true } });
  const left = qtyByItem(p?.lines ?? []);
  for (const [k, q] of qtyByItem(used.flatMap((u: any) => u.lines))) left.set(k, (left.get(k) ?? D(0)).minus(q));
  return left;
}

export function receiptTotals(r: any) {
  return docTotals(r.lines.map((l: any) => l.amount), r.vatApplicable ? r.vatRate : 0, r.otherCost ?? 0);
}

/** Business rules that need other records. Runs when saving and again when approving. */
async function check(tx: Tx, user: Actor, type: DocType, itemType: ItemType, d: any, selfId?: string) {
  const parent = async (t: DocType, id: string, label: string) => {
    const p = await table(tx, t).findFirst({ where: { id, officeId: user.officeId, itemType }, include: { lines: true } });
    must(p && p.status === "APPROVED", `सम्बन्धित ${label} स्वीकृत अवस्थामा छैन।`);
    return p;
  };
  const items = new Map<string, any>();
  if (type !== "PAYMENT" && type !== "DISPOSAL" && !(type === "TRANSFER" && itemType === "NON_CONSUMABLE")) {
    for (const l of d.lines) {
      must(l.itemId, "सामान छान्नुहोस्।");
      const it = items.get(l.itemId) ?? (await tx.item.findFirst({ where: { id: l.itemId, officeId: user.officeId, type: itemType } }));
      must(it, "छानिएको सामान यस प्रकारको सूचीमा छैन।");
      must(D(l.qty).gt(0), `"${it.name}" को परिमाण भर्नुहोस्।`);
      must(itemType === "CONSUMABLE" || D(l.qty).isInteger(), `"${it.name}" को परिमाण पूर्णाङ्कमा हुनुपर्छ।`);
      items.set(l.itemId, it);
    }
  }
  const withinParent = async (child: "RECEIPT" | "ISSUE", parentId: string, label: string) => {
    const left = await remainingQty(tx, child, parentId, selfId);
    for (const [id, q] of qtyByItem(d.lines)) {
      must(left.has(id), `"${items.get(id).name}" सम्बन्धित ${label}मा छैन।`);
      must(q.lte(left.get(id)!), `"${items.get(id).name}": ${label} अनुसार बाँकी ${toDev(left.get(id)!.toString())} मात्र छ, ${toDev(q.toString())} राख्न मिल्दैन।`);
    }
  };
  const inStock = async () => {
    for (const [id, q] of qtyByItem(d.lines)) {
      const lots = await tx.stockLot.findMany({ where: { itemId: id, date: { lte: d.date } } });
      const have = sum(lots.map((l) => l.qtyRemaining));
      if (q.gt(have)) throw insufficient(items.get(id).name, have, q);
    }
  };
  const units = async () => {
    const seen = new Set<string>();
    for (const l of d.lines) {
      must(l.assetUnitId, "सम्पत्ति (पहिचान नं.) छान्नुहोस्।");
      must(!seen.has(l.assetUnitId), "एउटै सम्पत्ति दुई पटक राख्न मिल्दैन।");
      seen.add(l.assetUnitId);
      const u = await tx.assetUnit.findFirst({ where: { id: l.assetUnitId, officeId: user.officeId } });
      must(u && u.status === "ACTIVE", `पहिचान नं. "${u?.idNo ?? "?"}" अब कार्यालयको मौज्दातमा छैन।`);
      l.itemId = u.itemId; l.qty = "1"; l.spec = u.spec;
    }
  };

  if (type === "PURCHASE_ORDER" && d.requisitionId) await parent("REQUISITION", d.requisitionId, "माग फाराम");
  if (type === "RECEIPT") {
    must(d.receivedDate <= d.date, "सामान प्राप्त मिति दाखिला मितिभन्दा पछिको हुन सक्दैन।");
    if (d.purchaseOrderId) {
      const po = await parent("PURCHASE_ORDER", d.purchaseOrderId, "खरिद आदेश");
      must(d.source === "PURCHASE", "खरिद आदेशबाट बनेको दाखिलाको स्रोत खरिद नै हुनुपर्छ।");
      must(d.date >= po.date, "दाखिला मिति खरिद आदेश मितिभन्दा अघिको हुन सक्दैन।");
      await withinParent("RECEIPT", d.purchaseOrderId, "खरिद आदेश");
    }
  }
  if (type === "ISSUE") {
    const r = await parent("REQUISITION", d.requisitionId, "माग फाराम");
    must(d.date >= r.date, "निकासा मिति माग मितिभन्दा अघिको हुन सक्दैन।");
    await withinParent("ISSUE", d.requisitionId, "माग फाराम");
    await inStock();
  }
  if (type === "TRANSFER") await (itemType === "CONSUMABLE" ? inStock() : units());
  if (type === "DISPOSAL") await units();
  if (type === "PAYMENT") {
    const r = await parent("RECEIPT", d.receiptId, "दाखिला");
    must(r.source === "PURCHASE", "खरिदबाट प्राप्त दाखिलाको मात्र भुक्तानी सिफारिस हुन्छ।");
    const others = await tx.paymentRecommendation.findMany({ where: { receiptId: r.id, status: LIVE, id: { not: selfId ?? "" } }, include: { lines: true } });
    const left = receiptTotals(r).grand.minus(sum(others.flatMap((o) => o.lines.map((l) => l.amount))));
    const asked = sum(d.lines.map((l: any) => l.amount));
    must(asked.lte(left), `यो दाखिलामा भुक्तानी गर्न बाँकी रु. ${toDev(left.toFixed(2))} मात्र छ, रु. ${toDev(asked.toFixed(2))} सिफारिस गर्न मिल्दैन।`);
  }
}

/** Create (id = null) or update a draft. Only its preparer may change it. */
export async function saveDocument(user: Actor, type: DocType, itemType: ItemType, id: string | null, input: unknown): Promise<string> {
  const cfg = DOCS[type];
  must(cfg.creators.includes(user.role), `तपाईंलाई ${cfg.title} तयार गर्ने अधिकार छैन।`);
  must(!cfg.only || cfg.only === itemType, "यो फाराम यस प्रकारको सामानका लागि होइन।");
  const parsed = SCHEMAS[type].safeParse(input);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const row = issue.path[0] === "lines" && typeof issue.path[1] === "number" ? `पङ्क्ति ${toDev(issue.path[1] + 1)}: ` : "";
    throw new AppError(row + issue.message);
  }
  return officeTx(user.officeId, async (tx) => {
    const { lines, ...head } = parsed.data as any;
    const office = await tx.office.findUniqueOrThrow({ where: { id: user.officeId } });
    const fy = await openFyFor(tx, user.officeId, head.date);
    const old = id ? await load(tx, user, type, id) : null;
    if (old) {
      must(old.status === "DRAFT", "स्वीकृत वा सिफारिस भइसकेको कागजात सम्पादन गर्न मिल्दैन।");
      must(old.preparedById === user.id || user.role === "ADMIN", "तयार गर्ने व्यक्तिले मात्र मस्यौदा सम्पादन गर्न सक्छ।");
      must(old.fyId === fy.id && old.itemType === itemType, "अर्को आर्थिक वर्षको मस्यौदा सम्पादन गर्न मिल्दैन।");
    }
    await check(tx, user, type, itemType, { ...head, lines }, id ?? undefined);

    if (type === "PURCHASE_ORDER" || type === "RECEIPT") {
      const po = head.purchaseOrderId ? await tx.purchaseOrder.findUnique({ where: { id: head.purchaseOrderId } }) : null;
      head.vatRate = po?.vatRate ?? office.vatRate;
      for (const l of lines) l.amount = money(D(l.qty).mul(D(l.rate))).toString();
    }
    if (type === "RECEIPT") {
      head.otherCost ??= "0";
      if (head.source !== "PURCHASE") Object.assign(head, { vatApplicable: false, billNo: null, billDate: null });
      if (head.source === "OPENING") head.supplierName = null;
    }
    if (type === "PURCHASE_ORDER") {
      const { supplierName: name, supplierAddress: address, supplierPan: pan, supplierPhone: phone } = head;
      const s = await tx.supplier.upsert({
        where: { officeId_name: { officeId: user.officeId, name } },
        create: { officeId: user.officeId, name, address, pan, phone },
        update: { address: address ?? undefined, pan: pan ?? undefined, phone: phone ?? undefined },
      });
      head.supplierId = s.id;
    }
    const rows = lines.map((l: any, i: number) => ({ ...l, sn: i + 1 }));
    let doc;
    if (old) {
      doc = await table(tx, type).update({ where: { id }, data: { ...head, lines: { deleteMany: {}, createMany: { data: rows } } }, include: { lines: true } });
    } else {
      const no = await nextNo(tx, user.officeId, fy.id, type);
      doc = await table(tx, type).create({
        data: { ...head, officeId: user.officeId, fyId: fy.id, itemType, no, preparedById: user.id, lines: { createMany: { data: rows } } },
        include: { lines: true },
      });
    }
    await audit(tx, user, old ? "UPDATE" : "CREATE", type, doc.id, String(doc.no), old ? strip(old) : undefined, doc);
    return doc.id as string;
  });
}
const strip = ({ fy, preparedBy, recommendedBy, approvedBy, reversedBy, requisition, purchaseOrder, receipt, storeBy, financeBy, ...d }: any) => ({
  ...d, lines: d.lines.map(({ item, assetUnit, ...l }: any) => l),
});

async function step(tx: Tx, user: Actor, type: DocType, doc: any, action: string, data: any, note?: string | null) {
  await table(tx, type).update({ where: { id: doc.id }, data });
  await tx.approval.create({ data: { officeId: user.officeId, docType: type, docId: doc.id, action, note, userId: user.id } });
  await audit(tx, user, action, type, doc.id, String(doc.no), { status: doc.status }, { ...data, note: note ?? undefined });
}

export type Action = "recommend" | "store" | "finance" | "approve" | "return" | "cancel" | "reverse";
export type ActionInput = { note?: string; date?: string; decision?: "BUY" | "IN_STOCK" };

/** Which buttons this user may see — and the same rules are enforced in runAction. */
export function allowedActions(user: Pick<Actor, "id" | "role">, type: DocType, d: any): Action[] {
  const out: Action[] = [];
  // An admin may take every step, including on documents they prepared. Each step is still logged under their name.
  const admin = user.role === "ADMIN", is = (...r: Role[]) => admin || r.includes(user.role);
  const mine = d.preparedById === user.id, open = d.status === "DRAFT" || d.status === "RECOMMENDED", mayJudge = admin || !mine;
  if (type === "REQUISITION" && open && is("STOREKEEPER")) out.push("store");
  if (type === "PURCHASE_ORDER" && d.status === "RECOMMENDED" && is("FINANCE") && !d.financeById) out.push("finance");
  if (d.status === "DRAFT" && is("RECOMMENDER") && mayJudge) out.push("recommend");
  if (d.status === "RECOMMENDED" && is("APPROVER") && mayJudge) out.push("approve");
  if (d.status === "RECOMMENDED" && is("APPROVER", "RECOMMENDER", "FINANCE")) out.push("return");
  if (open && (is("APPROVER") || (mine && d.status === "DRAFT"))) out.push("cancel");
  if (d.status === "APPROVED" && is("APPROVER") && mayJudge) out.push("reverse");
  return out;
}

export async function runAction(user: Actor, type: DocType, id: string, action: Action, input: ActionInput = {}) {
  return officeTx(user.officeId, async (tx) => {
    const doc = await load(tx, user, type, id);
    if (user.role !== "ADMIN" && doc.preparedById === user.id && (action === "approve" || action === "recommend" || action === "reverse"))
      throw new AppError("आफैंले तयार गरेको कागजात आफैंले सिफारिस, स्वीकृत वा उल्टाउन मिल्दैन।");
    must(allowedActions(user, type, doc).includes(action), "अहिलेको अवस्थामा वा तपाईंको भूमिकाले यो काम गर्न मिल्दैन।");
    const note = input.note?.trim().slice(0, 500) || null;
    const now = new Date();
    const office: Office = await tx.office.findUniqueOrThrow({ where: { id: user.officeId } });

    switch (action) {
      case "store":
        must(input.decision === "BUY" || input.decision === "IN_STOCK", "बजारबाट खरिद वा मौज्दात मध्ये एउटा छान्नुहोस्।");
        return step(tx, user, type, doc, "STORE_CHECK", { storeDecision: input.decision, storeById: user.id, storeAt: now }, note);
      case "recommend":
        return step(tx, user, type, doc, "RECOMMEND", { status: "RECOMMENDED", recommendedById: user.id, recommendedAt: now }, note);
      case "finance":
        must(doc.lekhaFundId && doc.budgetSubhead && doc.expenseHead, "कोष, बजेट उपशीर्षक नं. र खर्च शीर्षक नं. नभरी बजेट पुष्टि गर्न मिल्दैन। कागजात फिर्ता पठाउनुहोस्।");
        return step(tx, user, type, doc, "BUDGET_CONFIRM", { financeById: user.id, financeAt: now }, note);
      case "return": {
        must(note, "फिर्ता पठाउनुको कारण लेख्नुहोस्।");
        const clear: any = { status: "DRAFT", recommendedById: null, recommendedAt: null };
        if (type === "PURCHASE_ORDER") Object.assign(clear, { financeById: null, financeAt: null });
        return step(tx, user, type, doc, "RETURN", clear, note);
      }
      case "cancel":
        must(note, "रद्द गर्नुको कारण लेख्नुहोस्।");
        return step(tx, user, type, doc, "CANCEL", { status: "CANCELLED" }, note);
      case "approve": {
        if (type === "REQUISITION") must(doc.storeDecision, "स्टोरकिपरले मौज्दात जाँच गरेपछि मात्र स्वीकृत गर्न मिल्छ।");
        if (type === "PURCHASE_ORDER") must(doc.financeById, "आर्थिक प्रशासन शाखाले बजेट पुष्टि गरेपछि मात्र स्वीकृत गर्न मिल्छ।");
        const fy = await openFyFor(tx, user.officeId, doc.date);
        must(fy.id === doc.fyId, "यो कागजातको आर्थिक वर्ष बन्द भइसकेको छ।");
        await check(tx, user, type, doc.itemType, doc, doc.id);
        const ctx = { tx, office, fyId: fy.id };
        if (type === "RECEIPT") await postReceipt(ctx, doc);
        if (type === "ISSUE") await postStockOut(ctx, doc, "ISSUE", doc.receiverName);
        if (type === "TRANSFER") await (doc.itemType === "CONSUMABLE" ? postStockOut : postUnitsOut)(ctx, doc, "TRANSFER", doc.toOffice);
        if (type === "DISPOSAL") await postUnitsOut(ctx, doc, "DISPOSAL", DOCS.DISPOSAL.party(doc));
        // Lekha: the order holds its budget (रोक्का); the सिफारिस goes to the accountant. No money moves here.
        if (type === "PURCHASE_ORDER") await reserveBudget(tx, user, doc);
        if (type === "PAYMENT") await sendPaymentRequest(tx, user, doc);
        return step(tx, user, type, doc, "APPROVE", { status: "APPROVED", approvedById: user.id, approvedAt: now }, note);
      }
      case "reverse": {
        must(note, "उल्टो प्रविष्टिको कारण अनिवार्य छ।");
        must(/^\d{4}-\d{2}-\d{2}$/.test(input.date ?? ""), "उल्टो प्रविष्टिको मिति भर्नुहोस्।");
        const date = new Date(`${input.date}T00:00:00Z`);
        must(date >= doc.date, "उल्टो प्रविष्टिको मिति मूल कागजातको मितिभन्दा अघिको हुन सक्दैन।");
        const fy = await openFyFor(tx, user.officeId, date);
        await refuseIfUsed(tx, type, id);
        const source = POSTS[type];
        if (source) await reversePosting({ tx, office, fyId: fy.id }, doc, source, date, note);
        if (type === "PURCHASE_ORDER") await releaseBudget(tx, doc.id, user.name ?? "", `खरिद आदेश उल्टो प्रविष्टि: ${note}`);
        if (type === "PAYMENT") await withdrawPaymentRequest(tx, doc.id);
        return step(tx, user, type, doc, "REVERSE", { status: "REVERSED", reversedById: user.id, reversedAt: now, reversalDate: date, reversalReason: note }, note);
      }
    }
  });
}

/** A document that others were built on must be undone last. */
async function refuseIfUsed(tx: Tx, type: DocType, id: string) {
  const live = { status: LIVE };
  const used =
    type === "REQUISITION"
      ? (await tx.purchaseOrder.count({ where: { requisitionId: id, ...live } })) + (await tx.issue.count({ where: { requisitionId: id, ...live } })) + (await tx.assetAssignment.count({ where: { requisitionId: id } }))
      : type === "PURCHASE_ORDER" ? await tx.receipt.count({ where: { purchaseOrderId: id, ...live } })
      : type === "RECEIPT" ? await tx.paymentRecommendation.count({ where: { receiptId: id, ...live } })
      : 0;
  must(!used, "यसमा आधारित अर्को कागजात सक्रिय छ। पहिले त्यसलाई रद्द वा उल्टो प्रविष्टि गर्नुहोस्।");
}
