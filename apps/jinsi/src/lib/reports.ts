import "server-only";
import type { FiscalYear, Item, LedgerEntry } from "@prisma/client";
import { db } from "./db";
import { dateOf, fyLabel } from "./dates";
import { DOCS, docHref, kindOf } from "./docs/config";
import { NE } from "./i18n";
import { D, rate4, sum } from "./ledger/math";

/* ---------------- ledger (४०७ / ४०८) ---------------- */
export type LedgerRow = LedgerEntry & { href?: string };
export async function getLedger(officeId: string, itemId: string, fy: FiscalYear, from?: string, to?: string) {
  const item = await db.item.findFirst({ where: { id: itemId, officeId } });
  if (!item) return null;
  const all = await db.ledgerEntry.findMany({ where: { itemId, fyId: fy.id }, orderBy: [{ date: "asc" }, { seq: "asc" }] });
  const before = from ? all.filter((r) => r.date < dateOf(from)) : [];
  const rows: LedgerRow[] = all
    .filter((r) => (!from || r.date >= dateOf(from)) && (!to || r.date <= dateOf(to)))
    .map((r) => ({ ...r, href: r.sourceId && r.source !== "OPENING" ? docHref(r.source, item.type, r.sourceId) : undefined }));
  const s = (k: "inQty" | "inAmount" | "outQty" | "outAmount", opening?: boolean) => sum(rows.filter((r) => opening === undefined || r.isOpening === opening).map((r) => r[k]));
  return {
    item, rows, brought: before.at(-1) ?? null, last: rows.at(-1) ?? before.at(-1) ?? null,
    totals: { openQty: s("inQty", true), openAmount: s("inAmount", true), inQty: s("inQty", false), inAmount: s("inAmount", false), allInQty: s("inQty"), allInAmount: s("inAmount"), outQty: s("outQty"), outAmount: s("outAmount") },
  };
}
const SOURCE_WORD = { OPENING: "अ.ल्या.", RECEIPT: "दाखिला", ISSUE: "निकासा", TRANSFER: "हस्ता.", DISPOSAL: "निसर्ग" } as const;
export const refOf = (r: Pick<LedgerEntry, "source" | "sourceNo" | "isReversal">) => `${SOURCE_WORD[r.source]}${r.sourceNo ? ` ${r.sourceNo}` : ""}${r.isReversal ? " (उल्टो)" : ""}`;

/* ---------------- tabular reports ---------------- */
export type RCol = { key: string; label: string; kind?: "text" | "qty" | "rate" | "money" | "date"; group?: string };
export type Report = { title: string; cols: RCol[]; rows: Record<string, any>[]; totals?: Record<string, any>; formKey?: string };
export type ReportArgs = { officeId: string; fy: FiscalYear; from?: string; to?: string; itemId?: string };

/** Current balance per item in a fiscal year. */
export async function balances(officeId: string, fyId: string) {
  const rows = await db.ledgerEntry.findMany({ where: { officeId, fyId }, orderBy: [{ itemId: "asc" }, { date: "desc" }, { seq: "desc" }], distinct: ["itemId"] });
  return new Map(rows.map((r) => [r.itemId, r]));
}

async function stockSummary(a: ReportArgs): Promise<Report> {
  const items = await db.item.findMany({ where: { officeId: a.officeId, type: "CONSUMABLE" }, orderBy: { code: "asc" } });
  const entries = await db.ledgerEntry.findMany({ where: { officeId: a.officeId, fyId: a.fy.id, item: { type: "CONSUMABLE" }, ...(a.to && { date: { lte: dateOf(a.to) } }) } });
  const by = new Map<string, LedgerEntry[]>();
  for (const e of entries) by.set(e.itemId, [...(by.get(e.itemId) ?? []), e]);
  const rows = items.filter((i) => by.has(i.id)).map((i) => {
    const es = by.get(i.id)!, early = (e: LedgerEntry) => e.isOpening || (!!a.from && e.date < dateOf(a.from));
    const net = (xs: LedgerEntry[], s: "Qty" | "Amount") => sum(xs.map((e) => e[`in${s}`])).minus(sum(xs.map((e) => e[`out${s}`])));
    const open = es.filter(early), now = es.filter((e) => !early(e));
    return {
      code: i.code, name: i.name, unit: i.unit, href: `/kharcha/khata/${i.id}`,
      oq: net(open, "Qty"), oa: net(open, "Amount"), iq: sum(now.map((e) => e.inQty)), ia: sum(now.map((e) => e.inAmount)),
      xq: sum(now.map((e) => e.outQty)), xa: sum(now.map((e) => e.outAmount)), cq: net(es, "Qty"), ca: net(es, "Amount"),
    };
  });
  const g = (label: string, k: string): RCol[] => [{ key: `${k}q`, label: "परिमाण", kind: "qty", group: label }, { key: `${k}a`, label: "रकम", kind: "money", group: label }];
  return {
    title: "मौज्दात सारांश (खर्च भएर जाने)", rows,
    cols: [{ key: "code", label: NE.code }, { key: "name", label: NE.itemName }, { key: "unit", label: NE.unit }, ...g("गत बाँकी", "o"), ...g("आम्दानी", "i"), ...g("निकासा", "x"), ...g("बाँकी", "c")],
    totals: { oa: sum(rows.map((r) => r.oa)), ia: sum(rows.map((r) => r.ia)), xa: sum(rows.map((r) => r.xa)), ca: sum(rows.map((r) => r.ca)) },
  };
}

async function assetRegister(a: ReportArgs): Promise<Report> {
  const us = await db.assetUnit.findMany({ where: { officeId: a.officeId, status: "ACTIVE" }, include: { item: true }, orderBy: [{ item: { code: "asc" } }, { idNo: "asc" }] });
  return {
    title: "सम्पत्ति दर्ता किताब",
    cols: [
      { key: "code", label: NE.code }, { key: "name", label: NE.itemName }, { key: "idNo", label: NE.idNo }, { key: "model", label: NE.model }, { key: "received", label: "प्राप्त मिति", kind: "date" },
      { key: "source", label: NE.source }, { key: "cost", label: "परल मूल्य", kind: "money" }, { key: "holder", label: NE.holder }, { key: "department", label: NE.department }, { key: "location", label: NE.location }, { key: "condition", label: NE.condition },
    ],
    rows: us.map((u) => ({ code: u.item.code, name: u.item.name, idNo: u.idNo, model: u.model, received: u.receivedDate, source: NE.sources[u.source], cost: u.cost, holder: u.holder ?? "स्टोर", department: u.department, location: u.location, condition: NE.conditions[u.condition], href: `/assets/${u.id}` })),
    totals: { cost: sum(us.map((u) => u.cost)) },
  };
}

export async function pendingDocs(officeId: string, fyId: string) {
  const out: { type: keyof typeof DOCS; doc: any }[] = [];
  for (const cfg of Object.values(DOCS)) {
    const inc: any = { preparedBy: true };
    if (cfg.type === "PAYMENT") inc.receipt = true;
    for (const doc of await (db as any)[cfg.delegate].findMany({ where: { officeId, fyId, status: { in: ["DRAFT", "RECOMMENDED"] } }, include: inc, orderBy: { date: "asc" } })) out.push({ type: cfg.type, doc });
  }
  return out;
}
async function pending(a: ReportArgs): Promise<Report> {
  return {
    title: "स्वीकृत हुन बाँकी कागजात",
    cols: [{ key: "form", label: "फाराम" }, { key: "kind", label: NE.type }, { key: "no", label: NE.no }, { key: "date", label: NE.date, kind: "date" }, { key: "party", label: "सम्बन्धित व्यक्ति/निकाय" }, { key: "by", label: "तयार गर्ने" }, { key: "status", label: NE.status }],
    rows: (await pendingDocs(a.officeId, a.fy.id)).map(({ type, doc }) => ({
      form: DOCS[type].title, kind: NE[kindOf(doc.itemType)], no: String(doc.no), date: doc.date, party: DOCS[type].party(doc), by: doc.preparedBy.name, status: NE.statuses[doc.status as "DRAFT"], href: docHref(type, doc.itemType, doc.id),
    })),
  };
}

export async function lowStockItems(officeId: string, fyId: string) {
  const bal = await balances(officeId, fyId);
  const items = await db.item.findMany({ where: { officeId, type: "CONSUMABLE", active: true, reorderLevel: { not: null } }, orderBy: { code: "asc" } });
  return items.map((i) => ({ item: i, qty: D(bal.get(i.id)?.balanceQty) })).filter((x) => x.qty.lte(D(x.item.reorderLevel)));
}
async function lowStock(a: ReportArgs): Promise<Report> {
  return {
    title: "कम मौज्दात",
    cols: [{ key: "code", label: NE.code }, { key: "name", label: NE.itemName }, { key: "unit", label: NE.unit }, { key: "level", label: "न्यूनतम मौज्दात", kind: "qty" }, { key: "qty", label: "हालको बाँकी", kind: "qty" }, { key: "short", label: "अपुग", kind: "qty" }],
    rows: (await lowStockItems(a.officeId, a.fy.id)).map(({ item: i, qty }) => ({ code: i.code, name: i.name, unit: i.unit, level: i.reorderLevel, qty, short: D(i.reorderLevel).minus(qty), href: `/kharcha/khata/${i.id}` })),
  };
}

async function issues(a: ReportArgs): Promise<Report> {
  const es = await db.ledgerEntry.findMany({
    where: { officeId: a.officeId, fyId: a.fy.id, source: "ISSUE", date: { ...(a.from && { gte: dateOf(a.from) }), ...(a.to && { lte: dateOf(a.to) }) } }, include: { item: true },
  });
  const docs = new Map((await db.issue.findMany({ where: { id: { in: [...new Set(es.map((e) => e.sourceId!))] } } })).map((d) => [d.id, d]));
  const acc = new Map<string, any>();
  for (const e of es) {
    const d = docs.get(e.sourceId!), key = [d?.department, d?.receiverName, e.itemId].join("|");
    const r = acc.get(key) ?? { department: d?.department ?? "—", receiver: d?.receiverName, code: e.item.code, name: e.item.name, unit: e.item.unit, qty: D(0), amount: D(0) };
    r.qty = r.qty.plus(D(e.outQty)); r.amount = r.amount.plus(D(e.outAmount));
    acc.set(key, r);
  }
  const rows = [...acc.values()].filter((r) => !r.qty.isZero()).sort((x, y) => `${x.department}${x.receiver}${x.code}`.localeCompare(`${y.department}${y.receiver}${y.code}`, "ne"));
  return {
    title: "शाखा/कर्मचारी अनुसार निकासा",
    cols: [{ key: "department", label: NE.department }, { key: "receiver", label: NE.receiver }, { key: "code", label: NE.code }, { key: "name", label: NE.itemName }, { key: "unit", label: NE.unit }, { key: "qty", label: NE.qty, kind: "qty" }, { key: "amount", label: "रकम", kind: "money" }],
    rows, totals: { amount: sum(rows.map((r) => r.amount)) },
  };
}

/** The same ledger as ४०७/४०८, flattened for Excel. */
async function ledger(a: ReportArgs): Promise<Report | null> {
  const l = a.itemId ? await getLedger(a.officeId, a.itemId, a.fy, a.from, a.to) : null;
  if (!l) return null;
  const c = l.item.type === "CONSUMABLE";
  const trio = (k: string, group: string): RCol[] => [{ key: `${k}q`, label: "परिमाण", kind: "qty", group }, { key: `${k}r`, label: "दर", kind: "rate", group }, { key: `${k}a`, label: "रकम", kind: "money", group }];
  const asset: RCol[] = [["spec", "स्पेसिफिकेसन"], ["model", "मोडल"], ["idNos", "पहिचान नं."], ["manufacturer", "उत्पादन गर्ने देश वा कम्पनी"], ["lifeYears", "अनुमानित आयु"], ["src", "प्राप्तिको स्रोत"]].map(([key, label]) => ({ key, label, group: "सम्पत्तिको" }));
  const line = (r: LedgerRow) => ({
    date: r.date, ref: refOf(r), spec: r.spec, model: r.model, idNos: r.idNos, manufacturer: r.manufacturer, lifeYears: r.lifeYears, src: r.receiptSource && NE.sources[r.receiptSource], remarks: r.remarks,
    ...(D(r.inQty).isZero() ? {} : c && r.isOpening ? { oq: r.inQty, or: r.inRate, oa: r.inAmount } : { iq: r.inQty, ir: r.inRate, ia: r.inAmount }),
    ...(D(r.outQty).isZero() ? {} : { xq: r.outQty, xr: r.outRate, xa: r.outAmount }), bq: r.balanceQty, br: r.balanceRate, ba: r.balanceAmount,
  });
  const b = l.brought;
  return {
    title: `${c ? "जिन्सी मालसामान खाता" : "सम्पत्ति खाता"} — ${l.item.code} ${l.item.name} (${l.item.unit}) आ.व. ${fyLabel(a.fy.startYear)}`,
    cols: [{ key: "date", label: "मिति", kind: "date" }, { key: "ref", label: "दाखिला/निकासा/हस्तान्तरण नं." }, ...(c ? trio("o", "गत आ.व.को बाँकी") : asset), ...trio("i", c ? "स्टोर दाखिला (आम्दानी)" : "आम्दानी"), ...trio("x", c ? "निकासा (खर्च)" : "हस्तान्तरण/निसर्ग"), ...trio("b", "बाँकी"), { key: "remarks", label: NE.remarks }],
    rows: [...(b ? [{ date: dateOf(a.from!), ref: "अघिल्लो बाँकी", bq: b.balanceQty, br: b.balanceRate, ba: b.balanceAmount }] : []), ...l.rows.map(line)],
    totals: { ...(c ? { oq: l.totals.openQty, oa: l.totals.openAmount, iq: l.totals.inQty, ia: l.totals.inAmount } : { iq: l.totals.allInQty, ia: l.totals.allInAmount }), xq: l.totals.outQty, xa: l.totals.outAmount, bq: l.last?.balanceQty, ba: l.last?.balanceAmount },
  };
}

export const REPORTS: Record<string, { title: string; desc: string; range?: boolean; run: (a: ReportArgs) => Promise<Report | null> }> = {
  "stock-summary": { title: "मौज्दात सारांश", desc: "खर्च भएर जाने सबै सामानको गत बाँकी, आम्दानी, निकासा र बाँकी", range: true, run: stockSummary },
  "asset-register": { title: "सम्पत्ति दर्ता किताब", desc: "खप्ने सामान, जिम्मेवार कर्मचारी, स्थान र अवस्था", run: assetRegister },
  issues: { title: "शाखा/कर्मचारी अनुसार निकासा", desc: "कसले कति सामान बुझ्यो", range: true, run: issues },
  pending: { title: "स्वीकृत हुन बाँकी", desc: "मस्यौदा र सिफारिस भएका कागजात", run: pending },
  "low-stock": { title: "कम मौज्दात", desc: "न्यूनतम मौज्दातमा पुगेका सामान", run: lowStock },
};
export const LEDGER_EXPORT = ledger;

export type ItemBalance = { item: Item; qty: any; rate: any; amount: any };
export async function itemBalances(officeId: string, fyId: string, type: Item["type"]): Promise<ItemBalance[]> {
  const bal = await balances(officeId, fyId);
  const items = await db.item.findMany({ where: { officeId, type }, orderBy: { code: "asc" } });
  return items.map((item) => { const b = bal.get(item.id); return { item, qty: b?.balanceQty ?? 0, rate: b ? rate4(b.balanceAmount, b.balanceQty) : 0, amount: b?.balanceAmount ?? 0 }; });
}
