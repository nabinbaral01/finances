"use server";
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import bcrypt from "bcryptjs";
import { Prisma, type AssetCondition, type DocType, type ItemType } from "@prisma/client";
import { z } from "zod";
import { db, officeTx } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { getUser } from "@/lib/context";
import { DOCS, DEFAULT_FORM_NUMBERS } from "@/lib/docs/config";
import { isoOf } from "@/lib/dates";
import { toLatin } from "@/lib/format";
import { DEFAULT_UNITS, isUnitName } from "@/lib/units";
import * as docs from "@/lib/services/documents";
import * as admin from "@/lib/services/admin";
import * as bin from "@/lib/services/recycle";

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

const password = z.string().min(10, "पासवर्ड कम्तीमा १० अक्षरको हुनुपर्छ।").max(72, "पासवर्ड धेरै लामो भयो।");
const userSchema = z.object({
  name: z.string().trim().min(1, "नाम भर्नुहोस्।").max(100), email: z.string().trim().toLowerCase().pipe(z.email("इमेल मिलेन।")),
  role: z.enum(["ADMIN", "STOREKEEPER", "REQUESTER", "RECOMMENDER", "APPROVER", "FINANCE", "AUDITOR"]), post: opt(), department: opt(), active: z.boolean(), password: z.string(),
});
export async function saveUser(id: string | null, input: unknown) {
  return run(async (u) => {
    onlyAdmin(u);
    const { password: pw, ...d } = userSchema.parse(input);
    need(id || pw, "पासवर्ड भर्नुहोस्।");
    need(id !== u.id || (d.active && d.role === "ADMIN"), "आफ्नै एडमिन अधिकार हटाउन मिल्दैन।");
    const data = { ...d, ...(pw ? { passwordHash: await bcrypt.hash(password.parse(pw), 10), failedLogins: 0, lockedUntil: null } : {}) };
    return officeTx(u.officeId, async (tx) => {
      const old = id ? await tx.user.findFirst({ where: { id, officeId: u.officeId } }) : null;
      need(!id || old, "प्रयोगकर्ता भेटिएन।");
      const n = old ? await tx.user.update({ where: { id: old.id }, data }) : await tx.user.create({ data: { ...data, passwordHash: data.passwordHash!, officeId: u.officeId } });
      const show = (x: typeof n | null) => x ? { name: x.name, email: x.email, role: x.role, post: x.post, department: x.department, active: x.active } : undefined;
      await docs.audit(tx, u, old ? "UPDATE" : "CREATE", "USER", n.id, n.email, show(old), { ...show(n), passwordChanged: !!pw });
      return n.id;
    });
  });
}
export async function changePassword(current: string, next: string) {
  return run(async (u) => {
    const me = await db.user.findUniqueOrThrow({ where: { id: u.id } });
    need(await bcrypt.compare(String(current), me.passwordHash), "हालको पासवर्ड मिलेन।");
    await db.user.update({ where: { id: u.id }, data: { passwordHash: await bcrypt.hash(password.parse(next), 10) } });
    await docs.audit(db, u, "PASSWORD", "USER", u.id, me.email);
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
