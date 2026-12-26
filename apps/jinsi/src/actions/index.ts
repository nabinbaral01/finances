"use server";
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { Prisma, type AssetCondition, type DocType, type ItemType } from "@prisma/client";
import { z } from "zod";
import { db, officeTx } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { getUser } from "@/lib/context";
import { DOCS, DEFAULT_FORM_NUMBERS, docHref } from "@/lib/docs/config";
import { dateOf, fyStartYearOf, isoOf } from "@/lib/dates";
import { toLatin } from "@/lib/format";
import { DEFAULT_UNITS, isUnitName } from "@/lib/units";
import * as docs from "@/lib/services/documents";
import * as admin from "@/lib/services/admin";
import * as bin from "@/lib/services/recycle";
import { lekhaNotices, passwordOk } from "@/lib/lekha";

export type Result = { ok: true; id?: string } | { ok: false; error: string };

async function run(fn: (u: docs.Actor) => Promise<string | void>, changes = true): Promise<Result> {
  const user = await getUser();
  if (!user) return { ok: false, error: "कृपया फेरि लगइन गर्नुहोस्।" };
  try {
    const id = await fn({ id: user.id, role: user.role, officeId: user.officeId, name: user.name });
    if (changes) revalidatePath("/", "layout");
    return { ok: true, id: id ?? undefined };
  } catch (e) {
    if (e instanceof AppError) return { ok: false, error: e.message };
    if (e instanceof z.ZodError) return { ok: false, error: e.issues[0].message };
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") return { ok: false, error: "यही सङ्केत नं. वा इमेल पहिले नै प्रयोग भइसकेको छ।" };
    console.error(e);
    return { ok: false, error: "काम पूरा हुन सकेन। कुनै विवरण सुरक्षित भएको छैन, फेरि प्रयास गर्नुहोस्।" };
  }
}
const isDoc = (t: string): t is DocType => t in DOCS;
const isType = (t: string): t is ItemType => t === "CONSUMABLE" || t === "NON_CONSUMABLE";
const need = (c: unknown, m = "अनुरोध मिलेन।") => { if (!c) throw new AppError(m); };
const onlyAdmin = (u: docs.Actor) => need(u.role === "ADMIN", "यो काम एडमिनले मात्र गर्न सक्छ।");

export async function saveDoc(type: DocType, itemType: ItemType, id: string | null, input: unknown) {
  return run((u) => { need(isDoc(type) && isType(itemType)); return docs.saveDocument(u, type, itemType, id, input); });
}
export async function docAction(type: DocType, id: string, action: docs.Action, input: docs.ActionInput) {
  return run(async (u) => { need(isDoc(type)); await docs.runAction(u, type, id, action, input); });
}

/* रिसाइकल बिन. Role and password are checked in the service, inside the transaction. */
export type BinRow = { docId: string; title: string; no: number | null; date: string; description: string; amount: string | null; group: number };
export type BinPreview = { records: BinRow[]; linked: string[]; token: string };
const binSel = z.union([z.object({ all: z.literal(true) }), z.object({ docs: z.array(z.object({ type: z.enum(Object.keys(DOCS) as [DocType, ...DocType[]]), id: z.string().max(50) })).min(1, "कम्तीमा एउटा कागजात छान्नुहोस्।").max(500) })]);
export async function binPreview(input: bin.Selection): Promise<{ ok: true; preview: BinPreview } | { ok: false; error: string }> {
  let preview!: BinPreview;
  const r = await run(async (u) => {
    const p = await bin.previewDelete(u, binSel.parse(input));
    preview = { ...p, records: p.records.map((x) => ({ docId: x.docId, title: bin.binTitle(x.type), no: x.no, date: isoOf(x.date), description: x.description, amount: x.amount, group: x.group })) };
  }, false);
  return r.ok ? { ok: true, preview } : r;
}
export async function binDelete(input: bin.Selection, token: string, password?: string) {
  return run(async (u) => { await bin.moveToBin(u, binSel.parse(input), String(token), typeof password === "string" ? password : undefined); });
}
export async function binRestore(batchId: string, docIds: string[] | null): Promise<{ ok: true; count: number; left: number; renumbered: string[] } | { ok: false; error: string }> {
  let done!: { count: number; left: number; renumbered: string[] };
  const r = await run(async (u) => { done = await bin.restore(u, String(batchId), z.array(z.string()).nullable().parse(docIds)); });
  return r.ok ? { ok: true, ...done } : r;
}

const opt = (max = 300) => z.string().trim().max(max).nullish().transform((v) => v || null);
const itemSchema = z.object({
  code: z.string().trim().min(1, "सङ्केत नं. भर्नुहोस्।").max(50), name: z.string().trim().min(1, "नाम भर्नुहोस्।").max(200),
  type: z.enum(["CONSUMABLE", "NON_CONSUMABLE"]), unit: z.string().trim().min(1, "एकाइ भर्नुहोस्।").max(50), spec: opt(), category: opt(),
  reorderLevel: opt().refine((v) => !v || /^\d{1,11}(\.\d{1,3})?$/.test(v), "न्यूनतम मौज्दात मिलेन।"), active: z.boolean(),
});
export async function saveItem(id: string | null, input: unknown) {
  return run(async (u) => {
    need(u.role === "ADMIN" || u.role === "STOREKEEPER", "तपाईंलाई सामान सूची बदल्ने अधिकार छैन।");
    const d = itemSchema.parse(input);
    return officeTx(u.officeId, async (tx) => {
      const old = id ? await tx.item.findFirst({ where: { id, officeId: u.officeId } }) : null;
      need(!id || old, "सामान भेटिएन।");
      if (old && (old.type !== d.type || old.unit !== d.unit || old.code !== d.code))
        need(!(await tx.ledgerEntry.count({ where: { itemId: old.id } })), "खातामा कारोबार भइसकेको सामानको सङ्केत नं., प्रकार वा एकाइ बदल्न मिल्दैन।");
      const it = old ? await tx.item.update({ where: { id: old.id }, data: d }) : await tx.item.create({ data: { ...d, officeId: u.officeId } });
      await docs.audit(tx, u, old ? "UPDATE" : "CREATE", "ITEM", it.id, it.code, old ?? undefined, it);
      return it.id;
    });
  });
}

/* सामान मेटाउने (Jinsi admins only, password confirmed). An item that any ledger entry, stock, asset unit,
 * inspection or document line (also one in the recycle bin) still points to cannot leave the books: it is
 * made inactive instead, so it drops out of new forms while old records stay correct. */
export type ItemDeletePlan = { remove: { id: string; code: string; name: string }[]; deactivate: { id: string; code: string; name: string }[] };
const itemIds = z.array(z.string().min(1).max(40)).min(1, "कम्तीमा एउटा सामान छान्नुहोस्।").max(500);
async function planItemDelete(tx: Prisma.TransactionClient, officeId: string, ids: string[]): Promise<ItemDeletePlan> {
  const items = await tx.item.findMany({
    where: { officeId, id: { in: ids } }, orderBy: { code: "asc" },
    select: { id: true, code: true, name: true, _count: { select: { entries: true, lots: true, units: true, inspectionLines: true, requisitionLines: true, purchaseOrderLines: true, receiptLines: true, issueLines: true, transferLines: true, disposalLines: true } } },
  });
  // A document in the recycle bin keeps its lines as copies (RecycleRow); the database refuses to delete an item they name.
  const binned = new Set((await tx.$queryRaw<{ id: string }[]>`SELECT DISTINCT "data"->>'itemId' AS "id" FROM "RecycleRow" WHERE "data"->>'itemId' = ANY(${ids})`).map((r) => r.id));
  const used = (i: (typeof items)[number]) => binned.has(i.id) || Object.values(i._count).some((n) => n > 0);
  const pick = ({ id, code, name }: (typeof items)[number]) => ({ id, code, name });
  return { remove: items.filter((i) => !used(i)).map(pick), deactivate: items.filter(used).map(pick) };
}
export async function itemDeletePreview(ids: string[]): Promise<{ ok: true; plan: ItemDeletePlan } | { ok: false; error: string }> {
  let plan: ItemDeletePlan | null = null;
  const r = await run(async (u) => { onlyAdmin(u); plan = await officeTx(u.officeId, (tx) => planItemDelete(tx, u.officeId, itemIds.parse(ids))); }, false);
  return r.ok && plan ? { ok: true, plan } : { ok: false, error: r.ok ? "अनुरोध मिलेन।" : r.error };
}
export async function deleteItems(ids: string[], password: string) {
  return run(async (u) => {
    onlyAdmin(u);
    const sel = itemIds.parse(ids);
    await officeTx(u.officeId, async (tx) => {
      need(await passwordOk(tx, u.id, typeof password === "string" ? password : ""), "पासवर्ड मिलेन। केही पनि मेटाइएको छैन।");
      const plan = await planItemDelete(tx, u.officeId, sel);
      for (const i of plan.remove) {
        const old = await tx.item.delete({ where: { id: i.id } });
        await docs.audit(tx, u, "DELETE", "ITEM", i.id, i.code, old);
      }
      for (const i of plan.deactivate) {
        const old = await tx.item.findUniqueOrThrow({ where: { id: i.id } });
        if (!old.active) continue;
        const now = await tx.item.update({ where: { id: i.id }, data: { active: false } });
        await docs.audit(tx, u, "UPDATE", "ITEM", i.id, i.code, old, now);
      }
    });
  });
}

export async function addUnit(name: string) {
  return run(async (u) => {
    need(typeof name === "string");
    await admin.changeUnits(u, (units) => {
      const n = name.trim().replace(/\s+/g, " ");
      need(isUnitName(n), "एकाइको नाम लेख्नुहोस्, सङ्ख्या मात्र होइन।");
      need(!units.some(([x]) => x.toLowerCase() === n.toLowerCase()), `"${n}" सूचीमा पहिले नै छ।`);
      need(units.length < 300, "सूचीमा बढीमा ३०० एकाइ राख्न सकिन्छ।");
      return [...units, DEFAULT_UNITS.find(([x]) => x === n) ?? [n, ""]];
    });
  });
}
export async function deleteUnit(name: string) {
  return run((u) => admin.changeUnits(u, (units) => {
    need(units.some(([x]) => x === name), "यो एकाइ सूचीमा छैन।");
    return units.filter(([x]) => x !== name);
  }));
}

const officeSchema = z.object({
  name: z.string().trim().min(1, "कार्यालयको नाम भर्नुहोस्।").max(200), level: z.enum(["FEDERAL", "PROVINCE", "LOCAL"]), ministry: opt(), code: z.string().trim().min(1, "कार्यालय कोड भर्नुहोस्।").max(50),
  address: opt(), pan: opt(50), phone: opt(50),
  logo: z.string().max(400_000, "लोगो ३०० KB भन्दा सानो हुनुपर्छ।").regex(/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/, "लोगो PNG, JPG वा WebP हुनुपर्छ।").nullable(),
  vatRate: z.string().regex(/^\d{1,2}(\.\d{1,2})?$/, "मू.अ.क. दर मिलेन।"), includeVatInCost: z.boolean(), issueMethod: z.enum(["FIFO", "WEIGHTED_AVERAGE"]), formNumbers: z.record(z.string(), z.string().trim().max(20)),
});
export async function saveOffice(input: unknown) {
  return run((u) => {
    const d = officeSchema.parse(input);
    d.formNumbers = Object.fromEntries(Object.entries(d.formNumbers).filter(([k]) => k in DEFAULT_FORM_NUMBERS));
    return admin.updateOffice(u, d);
  });
}
export async function closeYear() {
  return run(async (u) => { await admin.closeFiscalYear(u); (await cookies()).delete("fy"); });
}

/*
 * Users are kept in one place: the Lekha system's एडमिन → प्रयोगकर्ता (main admin only). Name, role,
 * post, password and active come from there (lib/lekha.ts); here a Jinsi admin sets only the शाखा.
 * Password changes go to Lekha's API from the browser (components/lekha-session.tsx).
 */
const userSchema = z.object({ department: opt() });
export async function saveUser(id: string, input: unknown) {
  return run(async (u) => {
    onlyAdmin(u);
    const d = userSchema.parse(input);
    return officeTx(u.officeId, async (tx) => {
      const old = await tx.user.findFirst({ where: { id: String(id), officeId: u.officeId } });
      if (!old) throw new AppError("प्रयोगकर्ता भेटिएन।");
      const n = await tx.user.update({ where: { id: old.id }, data: d });
      await docs.audit(tx, u, "UPDATE", "USER", n.id, n.email, { department: old.department }, { department: n.department });
      return n.id;
    });
  });
}

const conditions = ["WORKING", "NEEDS_REPAIR", "DAMAGED", "TO_AUCTION"] as const;
const custodySchema = z.object({ holder: opt(), department: opt(), location: opt(), condition: z.enum(conditions), date: z.string(), remarks: opt(), requisitionId: opt() });
export async function assignAssets(unitIds: string[], input: unknown) {
  return run((u) => admin.assignUnits(u, z.array(z.string()).max(500).parse(unitIds), custodySchema.parse(input)));
}
export async function startInspection(itemType: ItemType, date: string) {
  return run((u) => { need(isType(itemType) && /^\d{4}-\d{2}-\d{2}$/.test(date), "मिति भर्नुहोस्।"); return admin.startInspection(u, itemType, date); });
}
export async function saveInspection(id: string, rows: unknown, finalize: boolean) {
  return run((u) => admin.saveInspection(u, id, z.array(z.object({ id: z.string(), countedQty: opt(20).transform((v) => (v ? toLatin(v) : null)), condition: z.enum(conditions).nullable() as z.ZodType<AssetCondition | null>, remarks: opt(500) })).parse(rows), finalize));
}

export async function setPref(key: "fy" | "digits", value: string) {
  if (key !== "fy" && key !== "digits") return;
  (await cookies()).set(key, value.slice(0, 60), { httpOnly: true, sameSite: "lax", maxAge: 31536000, path: "/" });
  revalidatePath("/", "layout");
}

/* सूचना from the Lekha system (top bar). Every Jinsi user sees them; each user has their own "read up to". */
export type Notice = { id: string; kind: string; data: Record<string, string | number | null>; at: string; href: string | null };
export async function getNotices(): Promise<{ unread: number; items: Notice[] } | null> {
  const user = await getUser();
  if (!user) return null;
  const me = await db.user.findUnique({ where: { id: user.id }, select: { notifSeenAt: true } });
  const { items, unread } = await lekhaNotices(me?.notifSeenAt ?? null);
  const ids = [...new Set(items.map((n) => n.refId).filter(Boolean))];
  const [recs, orders] = await Promise.all([
    db.paymentRecommendation.findMany({ where: { id: { in: ids }, officeId: user.officeId }, select: { id: true, itemType: true } }),
    db.purchaseOrder.findMany({ where: { id: { in: ids }, officeId: user.officeId }, select: { id: true, itemType: true } }),
  ]);
  const href = (n: { kind: string; refId: string }) => {
    const rec = n.kind.startsWith("PR_") && recs.find((r) => r.id === n.refId), po = n.kind.startsWith("PO_") && orders.find((o) => o.id === n.refId);
    return rec ? docHref("PAYMENT", rec.itemType, rec.id) : po ? docHref("PURCHASE_ORDER", po.itemType, po.id) : null;
  };
  return { unread, items: items.map((n) => ({ id: n.id, kind: n.kind, data: n.data ?? {}, at: n.createdAt.toISOString(), href: href(n) })) };
}
export async function markNoticesSeen() {
  const user = await getUser();
  if (user) await db.user.update({ where: { id: user.id }, data: { notifSeenAt: new Date() } });
}

/* ---------- रकम तथा जिन्सी बुझेको भरपाई (भेटी): a register on its own, linked to nothing else ---------- */
const isoDate = (m: string) => z.string().regex(/^\d{4}-\d{2}-\d{2}$/, m);
const bhetiSchema = z.object({
  date: isoDate("भरपाई मिति (इति संवत) भर्नुहोस्।"),
  fromDate: isoDate("भण्डारण सुरु मिति भर्नुहोस्।"),
  toDate: isoDate("भण्डारण अन्तिम मिति भर्नुहोस्।"),
  staffName: z.string().trim().min(1, "बुझिलिने कर्मचारीको नाम भर्नुहोस्।").max(200),
  policeName: z.string().trim().min(1, "बुझाउने प्रहरीको नाम भर्नुहोस्।").max(200),
  lines: z.array(z.object({ description: z.string().trim().max(200), quantity: z.string().trim().max(200), remarks: z.string().trim().max(300) }))
    .transform((ls) => ls.filter((l) => l.description || l.quantity || l.remarks))
    .refine((ls) => ls.length > 0 && ls.length <= 30, "कम्तीमा एउटा विवरण भर्नुहोस्।")
    .refine((ls) => ls.every((l) => l.description), "हरेक पङ्क्तिमा विवरण भर्नुहोस्।"),
  note: opt(1000),
}).refine((d) => d.fromDate <= d.toDate, { message: "भण्डारणको सुरु मिति अन्तिम मितिभन्दा पछि हुन मिल्दैन।" });
const bhetiWriter = (u: docs.Actor) => need(u.role === "ADMIN" || u.role === "STOREKEEPER", "भेटी भरपाई एडमिन वा स्टोरकिपरले मात्र भर्न सक्छन्।");

export async function saveBheti(id: string | null, input: unknown) {
  return run(async (u) => {
    bhetiWriter(u);
    const d = bhetiSchema.parse(input);
    const data = { date: dateOf(d.date), fromDate: dateOf(d.fromDate), toDate: dateOf(d.toDate), staffName: d.staffName, policeName: d.policeName, lines: d.lines, note: d.note };
    return officeTx(u.officeId, async (tx) => {
      const fyStartYear = fyStartYearOf(d.date);
      if (id) {
        const old = await tx.bhetiReceipt.findFirst({ where: { id, officeId: u.officeId } });
        need(old, "यो भरपाई भेटिएन।");
        // A receipt moved into another fiscal year takes the next number there.
        const no = old!.fyStartYear === fyStartYear ? old!.no : ((await tx.bhetiReceipt.aggregate({ where: { officeId: u.officeId, fyStartYear }, _max: { no: true } }))._max.no ?? 0) + 1;
        const now = await tx.bhetiReceipt.update({ where: { id }, data: { ...data, fyStartYear, no } });
        await docs.audit(tx, u, "UPDATE", "BHETI_RECEIPT", id, String(now.no), old, now);
        return id;
      }
      const no = ((await tx.bhetiReceipt.aggregate({ where: { officeId: u.officeId, fyStartYear }, _max: { no: true } }))._max.no ?? 0) + 1;
      const row = await tx.bhetiReceipt.create({ data: { ...data, fyStartYear, no, officeId: u.officeId, createdById: u.id } });
      await docs.audit(tx, u, "CREATE", "BHETI_RECEIPT", row.id, String(no), undefined, row);
      return row.id;
    });
  });
}
/** Admin only, with the password. The audit log keeps the whole record. */
export async function deleteBheti(id: string, password: string) {
  return run(async (u) => {
    onlyAdmin(u);
    await officeTx(u.officeId, async (tx) => {
      need(await passwordOk(tx, u.id, typeof password === "string" ? password : ""), "पासवर्ड मिलेन। केही पनि मेटाइएको छैन।");
      const old = await tx.bhetiReceipt.findFirst({ where: { id: String(id), officeId: u.officeId } });
      need(old, "यो भरपाई भेटिएन।");
      await tx.bhetiReceipt.delete({ where: { id: old!.id } });
      await docs.audit(tx, u, "DELETE", "BHETI_RECEIPT", old!.id, String(old!.no), old);
    });
  });
}
