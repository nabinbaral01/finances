/**
 * रिसाइकल बिन: moves documents, with everything they posted, out of the books and back.
 * Rows are copied inside PostgreSQL (to_jsonb / jsonb_populate_record), so amounts never pass
 * through JavaScript numbers. Every delete and restore is one officeTx(): all of it, or none.
 */
import { createHash } from "node:crypto";
import { Prisma, type DocType, type ItemType } from "@prisma/client";
import { officeTx, type Tx } from "../db";
import { passwordOk, releaseBudget, reserveBudget, sendPaymentRequest, withdrawPaymentRequest } from "../lekha";
import { AppError } from "../errors";
import { DOCS } from "../docs/config";
import { toDev } from "../format";
import { L } from "../i18n";
import { D, sum } from "../ledger/math";
import { audit, receiptTotals, remainingQty, table, type Actor } from "./documents";
import { recompute, returnToLots } from "./posting";

export type BinType = DocType | "INSPECTION";
export type Selection = { all: true } | { docs: { type: DocType; id: string }[] };
export type BinRecord = { docId: string; type: BinType; itemType: ItemType; fyId: string; no: number | null; date: Date; status: string; description: string; amount: string | null; group: number };
export type Preview = { records: BinRecord[]; linked: string[]; token: string };

function must(c: unknown, m: string): asserts c { if (!c) throw new AppError(m); }
const onlyAdmin = (u: Actor) => must(u.role === "ADMIN", "रिसाइकल बिनको काम एडमिनले मात्र गर्न सक्छ।");
const TYPES = Object.keys(DOCS) as DocType[];
const HEADER: Record<DocType, string> = { REQUISITION: "Requisition", PURCHASE_ORDER: "PurchaseOrder", RECEIPT: "Receipt", ISSUE: "Issue", TRANSFER: "Transfer", DISPOSAL: "Disposal", PAYMENT: "PaymentRecommendation" };
const LIVE = ["DRAFT", "RECOMMENDED", "APPROVED"];
export const binTitle = (t: string) => (t === "INSPECTION" ? L.inspection : DOCS[t as DocType].title);
const label = (r: { type: string; no: number | null }) => `${binTitle(r.type)}${r.no ? ` नं. ${toDev(r.no)}` : ""}`;
const some = (xs: string[]) => `${xs.slice(0, 5).join(", ")}${xs.length > 5 ? ` र अन्य ${toDev(xs.length - 5)}` : ""}`;
const t = (name: string) => Prisma.raw(`"${name}"`);

/** Tables in the order rows can be inserted; `from` finds a document's rows and `owner` names the document. */
const TABLES: { name: string; from: (ids: string[]) => Prisma.Sql; owner: (ids: string[]) => Prisma.Sql }[] = [
  ...(["REQUISITION", "PURCHASE_ORDER", "RECEIPT", "ISSUE"] as const).flatMap(headAndLines),
  ...["StockLot", "AssetUnit"].map((name) => ({ name, from: (ids: string[]) => Prisma.sql`${t(name)} x JOIN "ReceiptLine" l ON l."id" = x."receiptLineId" WHERE l."docId" = ANY(${ids})`, owner: () => Prisma.sql`l."docId"` })),
  ...(["TRANSFER", "DISPOSAL", "PAYMENT"] as const).flatMap(headAndLines),
  {
    name: "AssetAssignment",
    from: (ids) => Prisma.sql`"AssetAssignment" x JOIN "AssetUnit" u ON u."id" = x."assetUnitId" JOIN "ReceiptLine" l ON l."id" = u."receiptLineId" WHERE l."docId" = ANY(${ids}) OR x."requisitionId" = ANY(${ids})`,
    owner: (ids) => Prisma.sql`CASE WHEN l."docId" = ANY(${ids}) THEN l."docId" ELSE x."requisitionId" END`,
  },
  { name: "LedgerEntry", from: (ids) => Prisma.sql`"LedgerEntry" x WHERE x."sourceId" = ANY(${ids}) ORDER BY x."seq"`, owner: () => Prisma.sql`x."sourceId"` },
  { name: "Inspection", from: (ids) => Prisma.sql`"Inspection" x WHERE x."id" = ANY(${ids})`, owner: () => Prisma.sql`x."id"` },
  { name: "InspectionLine", from: (ids) => Prisma.sql`"InspectionLine" x WHERE x."inspectionId" = ANY(${ids})`, owner: () => Prisma.sql`x."inspectionId"` },
];
function headAndLines(type: DocType) {
  const h = HEADER[type];
  return [
    { name: h, from: (ids: string[]) => Prisma.sql`${t(h)} x WHERE x."id" = ANY(${ids})`, owner: () => Prisma.sql`x."id"` },
    { name: `${h}Line`, from: (ids: string[]) => Prisma.sql`${t(`${h}Line`)} x WHERE x."docId" = ANY(${ids})`, owner: () => Prisma.sql`x."docId"` },
  ];
}

/* ---------------- what belongs together ---------------- */
type Edge = [parent: string, child: string];
/** parent → child: the child cannot stand without the parent (a payment without its receipt). */
async function dependencies(tx: Tx, officeId: string, average: boolean) {
  const q = (s: Prisma.Sql) => tx.$queryRaw<{ p: string; c: string }[]>(s);
  const rows = (await Promise.all([
    q(Prisma.sql`SELECT "requisitionId" p, "id" c FROM "PurchaseOrder" WHERE "officeId" = ${officeId} AND "requisitionId" IS NOT NULL`),
    q(Prisma.sql`SELECT "requisitionId" p, "id" c FROM "Issue" WHERE "officeId" = ${officeId}`),
    q(Prisma.sql`SELECT "purchaseOrderId" p, "id" c FROM "Receipt" WHERE "officeId" = ${officeId} AND "purchaseOrderId" IS NOT NULL`),
    q(Prisma.sql`SELECT "receiptId" p, "id" c FROM "PaymentRecommendation" WHERE "officeId" = ${officeId}`),
    // stock: whatever was given out of a receipt's lots, or any form holding one of its assets
    q(Prisma.sql`SELECT DISTINCT l."docId" p, e."sourceId" c FROM "LedgerEntry" e JOIN "StockLot" s ON s."id" = e."lotId" JOIN "ReceiptLine" l ON l."id" = s."receiptLineId" WHERE e."officeId" = ${officeId} AND e."source" IN ('ISSUE','TRANSFER') AND e."sourceId" IS NOT NULL`),
    ...["TransferLine", "DisposalLine"].map((x) => q(Prisma.sql`SELECT DISTINCT l."docId" p, d."docId" c FROM ${t(x)} d JOIN "AssetUnit" u ON u."id" = d."assetUnitId" JOIN "ReceiptLine" l ON l."id" = u."receiptLineId" WHERE u."officeId" = ${officeId}`)),
  ])).flat();
  const edges: Edge[] = rows.map((r) => [r.p, r.c]), together: Edge[] = [];
  (await q(Prisma.sql`SELECT DISTINCT a."requisitionId" p, l."docId" c FROM "AssetAssignment" a JOIN "AssetUnit" u ON u."id" = a."assetUnitId" JOIN "ReceiptLine" l ON l."id" = u."receiptLineId" WHERE u."officeId" = ${officeId} AND a."requisitionId" IS NOT NULL`))
    .forEach((r) => together.push([r.p, r.c]));
  if (average) {
    // Under average cost every later issue already carries part of what was posted before it.
    const posts = await tx.$queryRaw<{ item: string; doc: string; out: boolean }[]>`
      SELECT e."itemId" item, e."sourceId" doc, bool_or(e."source" <> 'RECEIPT') "out" FROM "LedgerEntry" e JOIN "Item" i ON i."id" = e."itemId"
      WHERE e."officeId" = ${officeId} AND e."sourceId" IS NOT NULL AND i."type" = 'CONSUMABLE' GROUP BY 1, 2 ORDER BY 1, MIN(e."seq")`;
    const by = new Map<string, typeof posts>();
    for (const p of posts) by.set(p.item, [...(by.get(p.item) ?? []), p]);
    for (const list of by.values()) list.forEach((p, i) => {
      const next = list.slice(i + 1).find((x) => x.out);
      if (next) edges.push([p.doc, next.doc]);
      if (i) together.push([list[i - 1].doc, p.doc]);
    });
  }
  return { edges, together };
}

async function describe(tx: Tx, office: string, ids: Set<string>): Promise<Omit<BinRecord, "group">[]> {
  const list = [...ids], out: Omit<BinRecord, "group">[] = [];
  const moved = new Map((await tx.$queryRaw<{ id: string; a: string }[]>`SELECT "sourceId" id, SUM("outAmount")::text a FROM "LedgerEntry" WHERE "sourceId" = ANY(${list}) AND NOT "isReversal" AND "source" <> 'RECEIPT' GROUP BY 1`).map((r) => [r.id, r.a]));
  for (const type of TYPES) {
    const include: any = { preparedBy: true, lines: type === "PAYMENT" ? true : { include: { item: { select: { name: true } } } } };
    if (type === "PAYMENT") include.receipt = true;
    for (const d of await table(tx, type).findMany({ where: { id: { in: list }, officeId: office }, include })) {
      const amount = type === "PURCHASE_ORDER" || type === "RECEIPT" || type === "PAYMENT" ? sum(d.lines.map((l: any) => l.amount)).toFixed(2) : moved.get(d.id) ?? null;
      const names = [...new Set(d.lines.map((l: any) => l.item?.name ?? l.description))] as string[];
      out.push({ docId: d.id, type, itemType: d.itemType, fyId: d.fyId, no: d.no, date: d.date, status: d.status, amount, description: [DOCS[type].party(d), some(names)].filter(Boolean).join(" — ").slice(0, 500) });
    }
  }
  for (const x of await tx.inspection.findMany({ where: { id: { in: list }, officeId: office }, include: { createdBy: true, _count: { select: { lines: true } } } }))
    out.push({ docId: x.id, type: "INSPECTION", itemType: x.itemType, fyId: x.fyId, no: null, date: x.date, status: x.finalizedAt ? "APPROVED" : "DRAFT", amount: null, description: `${x.createdBy.name} — ${toDev(x._count.lines)} सामान` });
  return out;
}

/** Everything a selection takes with it, grouped by what must come back together. */
async function plan(tx: Tx, user: Actor, sel: Selection): Promise<Preview> {
  const fy = await tx.fiscalYear.findFirst({ where: { officeId: user.officeId, status: "OPEN" } });
  must(fy, "कुनै आर्थिक वर्ष खुला छैन।");
  const office = await tx.office.findUniqueOrThrow({ where: { id: user.officeId } });
  const picked = new Set<string>(), where = { officeId: user.officeId };
  if ("all" in sel) {
    // Opening balances stay; so does every closed year.
    for (const type of TYPES) for (const d of await table(tx, type).findMany({ where: { ...where, fyId: fy.id, ...(type === "RECEIPT" && { source: { not: "OPENING" } }) }, select: { id: true } })) picked.add(d.id);
    for (const d of await tx.inspection.findMany({ where: { ...where, fyId: fy.id }, select: { id: true } })) picked.add(d.id);
  } else {
    for (const { type, id } of sel.docs) {
      must(TYPES.includes(type) && (await table(tx, type).count({ where: { ...where, id } })), "छानिएको कागजात भेटिएन। पाना रिफ्रेस गरेर फेरि छान्नुहोस्।");
      picked.add(id);
    }
  }
  must(picked.size, "मेटाउने कुनै कागजात छैन।");

  const { edges, together } = await dependencies(tx, user.officeId, office.issueMethod === "WEIGHTED_AVERAGE");
  const children = new Map<string, string[]>();
  for (const [p, c] of edges) children.set(p, [...(children.get(p) ?? []), c]);
  const ids = new Set(picked), queue = [...picked];
  while (queue.length) for (const c of children.get(queue.pop()!) ?? []) if (!ids.has(c)) { ids.add(c); queue.push(c); }

  const root = new Map([...ids].map((x) => [x, x]));
  const find = (x: string): string => { let r = x; while (root.get(r) !== r) r = root.get(r)!; root.set(x, r); return r; };
  for (const [a, b] of [...edges, ...together]) if (ids.has(a) && ids.has(b)) root.set(find(a), find(b));

  const found = await describe(tx, user.officeId, ids);
  const closed = found.filter((r) => r.fyId !== fy.id);
  must(!closed.length, `${some(closed.map(label))} बन्द भइसकेको आर्थिक वर्षको हो, त्यसैले मेटाउन मिल्दैन।`);
  const order = [...TYPES, "INSPECTION"];
  found.sort((a, b) => +a.date - +b.date || order.indexOf(a.type) - order.indexOf(b.type) || (a.no ?? 0) - (b.no ?? 0));
  const groups = new Map<string, number>();
  const records = found.map((r) => { const g = find(r.docId); if (!groups.has(g)) groups.set(g, groups.size + 1); return { ...r, group: groups.get(g)! }; });
  const token = createHash("sha256").update(records.map((r) => `${r.docId}:${r.status}`).sort().join()).digest("hex");
  return { records, linked: records.filter((r) => !picked.has(r.docId)).map((r) => r.docId), token };
}

export async function previewDelete(user: Actor, sel: Selection) {
  onlyAdmin(user);
  return officeTx(user.officeId, (tx) => plan(tx, user, sel));
}

/* ---------------- shared stock helpers ---------------- */
async function recomputeItems(tx: Tx, ids: string[]) {
  const pairs = await tx.$queryRaw<{ itemId: string; fyId: string }[]>`SELECT DISTINCT "itemId", "fyId" FROM "LedgerEntry" WHERE "itemId" = ANY(${ids}) AND "fyId" IN (SELECT "id" FROM "FiscalYear" WHERE "status" = 'OPEN')`;
  const items = new Map((await tx.item.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } })).map((i) => [i.id, i]));
  for (const p of pairs) await recompute(tx, items.get(p.itemId)!, p.fyId);
}
/** Holder, place and condition always come from the latest जिम्मा entry; without one the asset is in the store. */
const resetCustody = (tx: Tx, unitIds: string[]) => tx.$executeRaw`
  UPDATE "AssetUnit" u SET "holder" = a."holder", "department" = a."department", "location" = a."location", "condition" = COALESCE(a."condition", l."condition")
  FROM "AssetUnit" x JOIN "ReceiptLine" l ON l."id" = x."receiptLineId"
  LEFT JOIN LATERAL (SELECT * FROM "AssetAssignment" g WHERE g."assetUnitId" = x."id" ORDER BY g."createdAt" DESC, g."id" DESC LIMIT 1) a ON true
  WHERE u."id" = x."id" AND x."id" = ANY(${unitIds})`;
const lotsOf = (itemId: string) => Prisma.sql`(SELECT COALESCE(jsonb_agg(to_jsonb(s) ORDER BY s."id"), '[]'::jsonb) FROM "StockLot" s WHERE s."itemId" = ${itemId})`;

/* ---------------- delete ---------------- */
export async function moveToBin(user: Actor, sel: Selection, token: string, password?: string) {
  onlyAdmin(user);
  if ("all" in sel) {
    // The Lekha login's password (one sign-in for both systems).
    must(await officeTx(user.officeId, (tx) => passwordOk(tx, user.id, password ?? "")), "पासवर्ड मिलेन। केही पनि मेटाइएको छैन।");
  }
  return officeTx(user.officeId, async (tx) => {
    const p = await plan(tx, user, sel);
    must(p.token === token, "तपाईंले सूची हेरेपछि कागजातमा परिवर्तन भएको छ। केही मेटाइएको छैन, फेरि सूची हेर्नुहोस्।");
    const ids = p.records.map((r) => r.docId), all = "all" in sel;
    const office = await tx.office.findUniqueOrThrow({ where: { id: user.officeId } });
    const average = office.issueMethod === "WEIGHTED_AVERAGE", fyId = p.records[0].fyId;
    const counters = await tx.documentCounter.findMany({ where: { officeId: user.officeId, fyId } });
    const batch = await tx.recycleBatch.create({ data: { officeId: user.officeId, all, deletedById: user.id, issueMethod: office.issueMethod, ...(all && { counters: Object.fromEntries(counters.map((c) => [c.formType, c.lastNo])) }) } });
    await tx.recycleRecord.createMany({ data: p.records.map((r) => ({ ...r, batchId: batch.id })) });
    // Lekha: an approved सिफारिस is taken back (refused if its voucher is made), an approved order frees its रोक्का.
    for (const r of p.records) {
      if (r.type === "PAYMENT" && r.status === "APPROVED") await withdrawPaymentRequest(tx, r.docId);
      if (r.type === "PURCHASE_ORDER" && r.status === "APPROVED") await releaseBudget(tx, r.docId, user.name ?? "", "रिसाइकल बिनमा सारियो");
    }

    // 1. Copy every row exactly as it is, before anything changes.
    for (const x of TABLES) await tx.$executeRaw`INSERT INTO "RecycleRow" ("batchId", "docId", "tableName", "rowId", "data") SELECT ${batch.id}, ${x.owner(ids)}, ${x.name}, x."id", to_jsonb(x) FROM ${x.from(ids)}`;
    const touched = await tx.$queryRaw<{ itemId: string; docId: string; type: ItemType }[]>`SELECT e."itemId", MIN(e."sourceId") "docId", i."type" FROM "LedgerEntry" e JOIN "Item" i ON i."id" = e."itemId" WHERE e."sourceId" = ANY(${ids}) GROUP BY e."itemId", i."type"`;
    const pooled = average ? touched.filter((x) => x.type === "CONSUMABLE") : [];
    const before = new Map<string, unknown>();
    for (const x of pooled) before.set(x.itemId, (await tx.$queryRaw<{ s: string }[]>`SELECT ${lotsOf(x.itemId)}::text s`)[0].s);

    // 2. Undo what the documents did to stock and assets that stay.
    await tx.$executeRaw`
      UPDATE "StockLot" s SET "qtyRemaining" = s."qtyRemaining" + d.q, "amountRemaining" = s."amountRemaining" + d.a
      FROM (SELECT "lotId", SUM("outQty") q, SUM("outAmount") a FROM "LedgerEntry" WHERE "sourceId" = ANY(${ids}) AND "source" <> 'RECEIPT' AND "lotId" IS NOT NULL GROUP BY 1) d
      WHERE s."id" = d."lotId" AND (d.q <> 0 OR d.a <> 0)`;
    await tx.$executeRaw`
      UPDATE "AssetUnit" SET "status" = 'ACTIVE' WHERE "status" IN ('TRANSFERRED','DISPOSED') AND "id" IN (
        SELECT l."assetUnitId" FROM "TransferLine" l JOIN "Transfer" d ON d."id" = l."docId" WHERE d."id" = ANY(${ids}) AND d."status" = 'APPROVED'
        UNION SELECT l."assetUnitId" FROM "DisposalLine" l JOIN "Disposal" d ON d."id" = l."docId" WHERE d."id" = ANY(${ids}) AND d."status" = 'APPROVED')`;
    await tx.$executeRaw`
      UPDATE "InspectionLine" i SET "removedUnitId" = u."id", "removedUnitNo" = u."idNo", "assetUnitId" = NULL
      FROM "AssetUnit" u JOIN "ReceiptLine" l ON l."id" = u."receiptLineId" WHERE i."assetUnitId" = u."id" AND l."docId" = ANY(${ids}) AND i."inspectionId" <> ALL(${ids})`;
    const custody = await tx.$queryRaw<{ id: string }[]>`SELECT DISTINCT "assetUnitId" id FROM "AssetAssignment" WHERE "requisitionId" = ANY(${ids})`;

    // 3. Take the rows out, children first.
    for (const x of [...TABLES].reverse()) await tx.$executeRaw`DELETE FROM ${t(x.name)} x USING "RecycleRow" r WHERE r."batchId" = ${batch.id} AND r."tableName" = ${x.name} AND r."rowId" = x."id"`;
    if (custody.length) await resetCustody(tx, custody.map((c) => c.id));
    await recomputeItems(tx, touched.map((x) => x.itemId));
    for (const x of pooled) {
      // Average-cost issues are not tied to a lot: put back whatever the ledger now says is in stock.
      const last = await tx.ledgerEntry.findFirst({ where: { itemId: x.itemId, fyId }, orderBy: [{ date: "desc" }, { seq: "desc" }] });
      const lots = await tx.stockLot.findMany({ where: { itemId: x.itemId } });
      const outQty = D(last?.balanceQty).minus(sum(lots.map((l) => l.qtyRemaining))), outAmount = D(last?.balanceAmount).minus(sum(lots.map((l) => l.amountRemaining)));
      if (outQty.gt(0)) await returnToLots(tx, { itemId: x.itemId, lotId: null, outQty, outAmount });
      await tx.$executeRaw`INSERT INTO "RecycleRow" ("batchId", "docId", "tableName", "rowId", "data") VALUES (${batch.id}, ${x.docId}, 'LotState', ${x.itemId}, jsonb_build_object('before', ${before.get(x.itemId)}::jsonb, 'after', ${lotsOf(x.itemId)}))`;
    }
    if (all) for (const c of counters) {
      const top = await table(tx, c.formType).aggregate({ where: { officeId: user.officeId, fyId }, _max: { no: true } });
      await tx.documentCounter.update({ where: { officeId_fyId_formType: { officeId: user.officeId, fyId, formType: c.formType } }, data: { lastNo: top._max.no ?? 0 } });
    }
    await audit(tx, user, "DELETE", "RECYCLE_BIN", batch.id, null, undefined, { all, count: ids.length, records: p.records.map(label) });
    return { batchId: batch.id, count: ids.length };
  });
}

/* ---------------- restore ---------------- */
/** [child table, column, parent table]: rows that must exist before a restored row can point at them. */
const PARENTS: [string, string, string][] = [
  ["PurchaseOrder", "requisitionId", "Requisition"], ["Issue", "requisitionId", "Requisition"], ["Receipt", "purchaseOrderId", "PurchaseOrder"], ["PaymentRecommendation", "receiptId", "Receipt"],
  ["TransferLine", "assetUnitId", "AssetUnit"], ["DisposalLine", "assetUnitId", "AssetUnit"], ["AssetAssignment", "assetUnitId", "AssetUnit"], ["AssetAssignment", "requisitionId", "Requisition"], ["LedgerEntry", "lotId", "StockLot"],
];

/** docIds = null puts the whole batch back with its old numbers; otherwise the chosen records and all they belong with. */
export async function restore(user: Actor, batchId: string, docIds: string[] | null) {
  onlyAdmin(user);
  return officeTx(user.officeId, async (tx) => {
    const batch = await tx.recycleBatch.findFirst({ where: { id: batchId, officeId: user.officeId }, include: { records: { orderBy: [{ date: "asc" }, { no: "asc" }] } } });
    must(batch, "यो समूह रिसाइकल बिनमा छैन। पहिले नै पुनःस्थापना भइसकेको हुन सक्छ।");
    const groups = docIds && new Set(batch.records.filter((r) => docIds.includes(r.docId)).map((r) => r.group));
    const records = groups ? batch.records.filter((r) => groups.has(r.group)) : batch.records;
    must(records.length, "कम्तीमा एउटा कागजात छान्नुहोस्।");
    const ids = records.map((r) => r.docId), office = await tx.office.findUniqueOrThrow({ where: { id: user.officeId } });
    const open = await tx.fiscalYear.findFirst({ where: { officeId: user.officeId, status: "OPEN" } });
    must(open && records.every((r) => r.fyId === open.id), "यी कागजातको आर्थिक वर्ष बन्द भइसकेको छ, त्यसैले पुनःस्थापना गर्न मिल्दैन।");
    must(batch.issueMethod === office.issueMethod, `मेटाएपछि निकासा दरको विधि बदलिएको छ। सेटिङमा विधि "${L.issueMethods[batch.issueMethod]}" मा फर्काएर फेरि प्रयास गर्नुहोस्।`);

    // Numbers
    const newNo: Record<string, number> = {}, top: Partial<Record<DocType, number>> = {}, clashes: string[] = [];
    for (const type of TYPES) {
      const mine = records.filter((r) => r.type === type);
      if (!mine.length) continue;
      const taken = new Set<number>((await table(tx, type).findMany({ where: { officeId: user.officeId, fyId: open.id, no: { in: mine.map((r) => r.no) } }, select: { no: true } })).map((d: any) => d.no));
      const key = { officeId: user.officeId, fyId: open.id, formType: type };
      let last = Math.max((await tx.documentCounter.findUnique({ where: { officeId_fyId_formType: key } }))?.lastNo ?? 0, ...mine.filter((r) => !taken.has(r.no!)).map((r) => r.no!));
      for (const r of mine) if (taken.has(r.no!)) { clashes.push(label(r)); newNo[r.docId] = ++last; }
      top[type] = last;
    }
    must(docIds || !clashes.length, `${some(clashes)} — यी नम्बर नयाँ कागजातले प्रयोग गरिसकेका छन्, त्यसैले सबै पुरानै नम्बरमा फर्काउन मिल्दैन। "छानेर पुनःस्थापना" प्रयोग गर्नुहोस्; नम्बर नमिलेका कागजातले अर्को खाली नम्बर पाउँछन्।`);

    // Whatever the restored rows point at must be back first, and still be in force.
    const mine = Prisma.sql`r."batchId" = ${batchId} AND r."docId" = ANY(${ids})`;
    for (const [child, col, parent] of PARENTS) {
      const gone = await tx.$queryRaw<{ ref: string }[]>`
        SELECT DISTINCT r."data"->>${col} ref FROM "RecycleRow" r WHERE ${mine} AND r."tableName" = ${child} AND r."data"->>${col} IS NOT NULL
          AND NOT EXISTS (SELECT 1 FROM ${t(parent)} p WHERE p."id" = r."data"->>${col})
          AND NOT EXISTS (SELECT 1 FROM "RecycleRow" o WHERE o."batchId" = ${batchId} AND o."docId" = ANY(${ids}) AND o."tableName" = ${parent} AND o."rowId" = r."data"->>${col})`;
      if (gone.length) {
        const need = await tx.recycleRecord.findMany({ where: { batch: { officeId: user.officeId }, docId: { in: (await tx.recycleRow.findMany({ where: { tableName: parent, rowId: { in: gone.map((g) => g.ref) } }, select: { docId: true } })).map((x) => x.docId) } } });
        throw new AppError(`पहिले रिसाइकल बिनबाट ${some(need.map(label)) || "सम्बन्धित कागजात"} पुनःस्थापना गर्नुहोस्। छानिएको कागजात त्यसैमा आधारित छ।`);
      }
    }
    for (const [child, col, parent] of PARENTS.slice(0, 4)) {
      const dead = await tx.$queryRaw<{ no: number }[]>`SELECT p."no" FROM "RecycleRow" r JOIN ${t(parent)} p ON p."id" = r."data"->>${col} WHERE ${mine} AND r."tableName" = ${child} AND r."data"->>'status' = ANY(${LIVE}) AND p."status"::text <> 'APPROVED'`;
      const type = TYPES.find((x) => HEADER[x] === parent)!;
      must(!dead.length, `${label({ type, no: dead[0]?.no })} मेटाएपछि रद्द, फिर्ता वा उल्टाइएको छ, त्यसैले त्यसमा आधारित कागजात फर्काउन मिल्दैन।`);
    }
    const twins = await tx.$queryRaw<{ idNo: string }[]>`SELECT u."idNo" FROM "RecycleRow" r JOIN "AssetUnit" u ON u."officeId" = ${user.officeId} AND u."idNo" = r."data"->>'idNo' AND u."status" <> 'REVERSED' WHERE ${mine} AND r."tableName" = 'AssetUnit' AND r."data"->>'status' <> 'REVERSED'`;
    must(!twins.length, `पहिचान नं. ${some(twins.map((x) => x.idNo))} नयाँ सम्पत्तिले प्रयोग गरिसकेको छ। पहिले त्यो नयाँ दाखिला मेटाउनुहोस् वा उल्टाउनुहोस्।`);
    const busy = await tx.$queryRaw<{ idNo: string }[]>`
      SELECT DISTINCT u."idNo" FROM "RecycleRow" r JOIN "AssetUnit" u ON u."id" = r."data"->>'assetUnitId' JOIN "RecycleRow" h ON h."batchId" = r."batchId" AND h."rowId" = r."docId" AND h."tableName" IN ('Transfer','Disposal')
      WHERE ${mine} AND r."tableName" IN ('TransferLine','DisposalLine') AND h."data"->>'status' = 'APPROVED' AND u."status" <> 'ACTIVE'`;
    must(!busy.length, `पहिचान नं. ${some(busy.map((x) => x.idNo))} मेटाएपछि अर्को फारामबाट हस्तान्तरण वा निसर्ग भइसकेको छ। पहिले त्यो फाराम उल्टाउनुहोस्।`);

    // Stock these documents had taken must still be there.
    const taken = Prisma.sql`(SELECT r."data"->>'lotId' id, SUM((r."data"->>'outQty')::numeric) q, SUM((r."data"->>'outAmount')::numeric) a FROM "RecycleRow" r WHERE ${mine} AND r."tableName" = 'LedgerEntry' AND r."data"->>'source' <> 'RECEIPT' AND r."data"->>'lotId' IS NOT NULL GROUP BY 1)`;
    const short = await tx.$queryRaw<{ name: string }[]>`SELECT DISTINCT i."name" FROM ${taken} d JOIN "StockLot" s ON s."id" = d.id JOIN "Item" i ON i."id" = s."itemId" WHERE s."qtyRemaining" < d.q OR s."amountRemaining" < d.a`;
    must(!short.length, `${some(short.map((x) => `"${x.name}"`))} को मौज्दात मेटाएपछि अन्यत्र निकासा भइसकेको छ, त्यसैले पुग्दैन। पहिले त्यो नयाँ निकासा मेटाउनुहोस् वा उल्टाउनुहोस्।`);
    await tx.$executeRaw`UPDATE "StockLot" s SET "qtyRemaining" = s."qtyRemaining" - d.q, "amountRemaining" = s."amountRemaining" - d.a FROM ${taken} d WHERE s."id" = d.id AND (d.q <> 0 OR d.a <> 0)`;
    const pooled = await tx.$queryRaw<{ itemId: string; same: boolean; name: string }[]>`
      SELECT r."rowId" "itemId", i."name", r."data"->'after' = (SELECT COALESCE(jsonb_agg(to_jsonb(s) ORDER BY s."id"), '[]'::jsonb) FROM "StockLot" s WHERE s."itemId" = r."rowId") same FROM "RecycleRow" r JOIN "Item" i ON i."id" = r."rowId" WHERE ${mine} AND r."tableName" = 'LotState'`;
    const moved = pooled.filter((x) => !x.same);
    must(!moved.length, `${some(moved.map((x) => `"${x.name}"`))} मा मेटाएपछि नयाँ कारोबार भएको छ। भारित औसत विधिमा पहिले त्यो नयाँ कारोबार मेटाउनुपर्छ।`);

    // Put the rows back.
    const units = await tx.$queryRaw<{ id: string }[]>`SELECT r."rowId" id FROM "RecycleRow" r WHERE ${mine} AND r."tableName" = 'AssetUnit'`;
    const numbers = JSON.stringify(newNo);
    for (const x of TABLES) {
      const patch = x.name === "LedgerEntry" ? Prisma.sql`CASE WHEN ${numbers}::jsonb ? r."docId" THEN jsonb_build_object('sourceNo', ${numbers}::jsonb->r."docId") ELSE '{}'::jsonb END`
        : Object.values(HEADER).includes(x.name) ? Prisma.sql`CASE WHEN ${numbers}::jsonb ? r."docId" THEN jsonb_build_object('no', ${numbers}::jsonb->r."docId") ELSE '{}'::jsonb END`
        // an inspected asset that is still in the bin: keep its number, link it again when it returns
        : x.name === "InspectionLine" ? Prisma.sql`CASE WHEN r."data"->>'assetUnitId' IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "AssetUnit" u WHERE u."id" = r."data"->>'assetUnitId')
            THEN jsonb_build_object('assetUnitId', NULL, 'removedUnitId', r."data"->>'assetUnitId', 'removedUnitNo', (SELECT b."data"->>'idNo' FROM "RecycleRow" b WHERE b."tableName" = 'AssetUnit' AND b."rowId" = r."data"->>'assetUnitId' LIMIT 1)) ELSE '{}'::jsonb END`
        : Prisma.sql`'{}'::jsonb`;
      await tx.$executeRaw`INSERT INTO ${t(x.name)} SELECT v.* FROM "RecycleRow" r CROSS JOIN LATERAL jsonb_populate_record(NULL::${t(x.name)}, r."data" || ${patch}) v WHERE ${mine} AND r."tableName" = ${x.name} ORDER BY r."id"`;
    }
    for (const [doc, status] of [["Transfer", "TRANSFERRED"], ["Disposal", "DISPOSED"]])
      await tx.$executeRaw`UPDATE "AssetUnit" SET "status" = ${status}::"AssetStatus" WHERE "id" IN (SELECT l."assetUnitId" FROM ${t(`${doc}Line`)} l JOIN ${t(doc)} d ON d."id" = l."docId" WHERE d."id" = ANY(${ids}) AND d."status" = 'APPROVED')`;
    await tx.$executeRaw`UPDATE "InspectionLine" SET "assetUnitId" = "removedUnitId", "removedUnitId" = NULL, "removedUnitNo" = NULL WHERE "removedUnitId" = ANY(${units.map((u) => u.id)})`;
    const custody = await tx.$queryRaw<{ id: string }[]>`SELECT DISTINCT r."data"->>'assetUnitId' id FROM "RecycleRow" r WHERE ${mine} AND r."tableName" = 'AssetAssignment'`;
    if (custody.length) await resetCustody(tx, custody.map((x) => x.id));
    for (const x of pooled) await tx.$executeRaw`
      UPDATE "StockLot" s SET "qtyRemaining" = b."qtyRemaining", "amountRemaining" = b."amountRemaining", "rate" = b."rate"
      FROM "RecycleRow" r CROSS JOIN LATERAL jsonb_populate_recordset(NULL::"StockLot", r."data"->'before') b WHERE ${mine} AND r."tableName" = 'LotState' AND r."rowId" = ${x.itemId} AND s."id" = b."id"`;
    const items = await tx.$queryRaw<{ id: string }[]>`SELECT DISTINCT "itemId" id FROM "LedgerEntry" WHERE "sourceId" = ANY(${ids})`;
    await recomputeItems(tx, items.map((i) => i.id));
    await withinLimits(tx, ids);

    for (const [type, no] of Object.entries(top) as [DocType, number][]) {
      const key = { officeId: user.officeId, fyId: open.id, formType: type }, was = docIds ? 0 : Number((batch.counters as Record<string, number> | null)?.[type] ?? 0);
      const now = (await tx.documentCounter.findUnique({ where: { officeId_fyId_formType: key } }))?.lastNo ?? 0;
      if (Math.max(no, was) > now) await tx.documentCounter.upsert({ where: { officeId_fyId_formType: key }, create: { ...key, lastNo: Math.max(no, was) }, update: { lastNo: Math.max(no, was) } });
    }
    // Lekha: a restored approved order holds its budget again (checked), a restored सिफारिस goes back to the accountant.
    for (const t of ["PURCHASE_ORDER", "PAYMENT"] as const)
      for (const r of records.filter((x) => x.type === t && x.status === "APPROVED")) {
        const doc = await table(tx, t).findUniqueOrThrow({ where: { id: r.docId }, include: { lines: true } });
        await (t === "PURCHASE_ORDER" ? reserveBudget(tx, user, doc) : sendPaymentRequest(tx, user, doc));
      }
    await tx.$executeRaw`DELETE FROM "RecycleRow" r WHERE ${mine}`;
    await tx.recycleRecord.deleteMany({ where: { batchId, docId: { in: ids } } });
    const left = batch.records.length - records.length;
    if (!left) await tx.recycleBatch.delete({ where: { id: batchId } });
    const renumbered = records.filter((r) => newNo[r.docId]).map((r) => `${label(r)} → ${toDev(newNo[r.docId])}`);
    await audit(tx, user, "RESTORE", "RECYCLE_BIN", batchId, null, undefined, { count: ids.length, records: records.map(label), ...(renumbered.length && { renumbered }) });
    return { count: ids.length, left, renumbered };
  });
}

/** New documents may have used up the same request, order or bill while the old ones were in the bin. */
async function withinLimits(tx: Tx, ids: string[]) {
  const over = (what: string, no: number) => new AppError(`${what} नं. ${toDev(no)} को बाँकी परिमाण वा रकम मेटाएपछि अर्को कागजातले प्रयोग गरिसकेको छ। पहिले त्यो नयाँ कागजात मेटाउनुहोस् वा उल्टाउनुहोस्।`);
  const receipts = await tx.receipt.findMany({ where: { id: { in: ids }, purchaseOrder: { isNot: null } }, distinct: ["purchaseOrderId"], include: { purchaseOrder: true } });
  for (const r of receipts) if ([...(await remainingQty(tx, "RECEIPT", r.purchaseOrderId!)).values()].some((q) => q.lt(0))) throw over(L.purchaseOrder, r.purchaseOrder!.no);
  const issues = await tx.issue.findMany({ where: { id: { in: ids } }, distinct: ["requisitionId"], include: { requisition: true } });
  for (const i of issues) if ([...(await remainingQty(tx, "ISSUE", i.requisitionId)).values()].some((q) => q.lt(0))) throw over(L.requisition, i.requisition.no);
  const pays = await tx.paymentRecommendation.findMany({ where: { id: { in: ids } }, distinct: ["receiptId"], include: { receipt: { include: { lines: true, payments: { where: { status: { in: ["DRAFT", "RECOMMENDED", "APPROVED"] } }, include: { lines: true } } } } } });
  for (const p of pays) if (sum(p.receipt.payments.flatMap((x) => x.lines.map((l) => l.amount))).gt(receiptTotals(p.receipt).grand)) throw over(L.receipt, p.receipt.no);
  const given = await tx.$queryRaw<{ no: number }[]>`
    SELECT q."no" FROM "Requisition" q JOIN "AssetAssignment" a ON a."requisitionId" = q."id" JOIN "AssetUnit" u ON u."id" = a."assetUnitId"
    WHERE q."id" IN (SELECT g."requisitionId" FROM "AssetAssignment" g JOIN "AssetUnit" v ON v."id" = g."assetUnitId" JOIN "ReceiptLine" l ON l."id" = v."receiptLineId" WHERE l."docId" = ANY(${ids}) OR g."requisitionId" = ANY(${ids}))
    GROUP BY q."id", q."no", u."itemId" HAVING COUNT(*) > (SELECT COALESCE(SUM(l."qty"), 0) FROM "RequisitionLine" l WHERE l."docId" = q."id" AND l."itemId" = u."itemId")`;
  if (given.length) throw over(L.requisition, given[0].no);
}
