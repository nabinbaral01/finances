/**
 * Sign-in is shared with the Lekha (accounts) system: one login, one list of users, kept by the
 * main admin in Lekha's एडमिन → प्रयोगकर्ता. Jinsi reads Lekha's session straight from the shared
 * database, so it never has a password table or a login form of its own.
 *
 * Who may open Jinsi Khata:
 *   SUPER_ADMIN (main admin, लेखा प्रमुख)  → Jinsi एडमिन, and may switch to Lekha
 *   JINSI                                → the Jinsi role chosen for them (jinsiRole); never sees Lekha
 *   ACCOUNTANT, AUDITOR                  → no access (Lekha only)
 */
import { createHash } from "node:crypto";
import bcrypt from "bcryptjs";
import { Prisma, type OfficeLevel, type Role } from "@prisma/client";
import { db, officeTx, type Tx } from "./db";
import { createFy } from "./services/admin";
import { fyStartYearOf, todayIso } from "./dates";
import { AppError } from "./errors";
import { toDev, toLatin } from "./format";
import { docTotals, sum } from "./ledger/math";

/** Lekha's schema in the shared database. */
const LEKHA_SCHEMA = process.env.LEKHA_SCHEMA || "public";
if (!/^[a-z_][a-z0-9_]*$/.test(LEKHA_SCHEMA)) throw new Error(`Bad LEKHA_SCHEMA: ${LEKHA_SCHEMA}`);
type LekhaTable = "Session" | "User" | "Organization" | "LedgerAccount" | "BudgetSubHead" | "Fund" | "FiscalYear" | "BudgetStatus" | "BudgetReservation" | "PaymentRequest" | "Voucher" | "VoucherLine" | "Notification";
const T = (table: LekhaTable) => Prisma.raw(`"${LEKHA_SCHEMA}"."${table}"`);

/** A notice for the Lekha system (shown in its top bar). amount: paisa as a string. refId: this Jinsi document. */
async function notifyLekha(tx: Tx, orgId: string, kind: "PR_SENT" | "PR_WITHDRAWN" | "PO_RESERVED" | "PO_RELEASED", refId: string, data: Record<string, string | number | null>) {
  await tx.$executeRaw`INSERT INTO ${T("Notification")} ("id", "orgId", "audience", "kind", "data", "refId", "createdAt") VALUES (gen_random_uuid()::text, ${orgId}, 'LEKHA', ${kind}, ${JSON.stringify(data)}::jsonb, ${refId}, (${new Date().toISOString()}::timestamptz AT TIME ZONE 'UTC'))`;
}

/** Lekha's session cookie (httpOnly, same site): set by Lekha's login, read here. */
export const LEKHA_COOKIE = "pa_session";
export const JINSI_ROLES = ["ADMIN", "STOREKEEPER", "REQUESTER", "RECOMMENDER", "APPROVER", "FINANCE", "AUDITOR"] as const satisfies readonly Role[];

export type LekhaUser = { id: string; orgId: string; username: string; fullName: string; post: string; role: string; jinsiRole: string | null };

/** Lekha's session for a token, with Lekha's own rules: revoked, inactive user and idle timeout end it. */
export async function lekhaSession(token: string): Promise<LekhaUser | null> {
  if (!/^[0-9a-f]{64}$/.test(token)) return null;
  const sid = createHash("sha256").update(token).digest("hex");
  const [s] = await db.$queryRaw<(LekhaUser & { revoked: boolean; active: boolean; lastSeen: Date; idle: number })[]>`
    SELECT u."id", u."orgId", u."username", u."fullName", u."post", u."role"::text AS "role", u."jinsiRole", u."active",
           s."revoked", s."lastSeen", o."sessionIdleMinutes" AS "idle"
    FROM ${T("Session")} s JOIN ${T("User")} u ON u."id" = s."userId" JOIN ${T("Organization")} o ON o."id" = u."orgId"
    WHERE s."id" = ${sid}`;
  if (!s || s.revoked || !s.active) return null;
  const idle = Date.now() - s.lastSeen.getTime();
  // Lekha stores UTC in timestamp-without-time-zone columns: write it the same way.
  if (idle > s.idle * 60000) {
    await db.$executeRaw`UPDATE ${T("Session")} SET "revoked" = true WHERE "id" = ${sid}`;
    return null;
  }
  if (idle > 30000) await db.$executeRaw`UPDATE ${T("Session")} SET "lastSeen" = (now() AT TIME ZONE 'UTC') WHERE "id" = ${sid}`;
  return { id: s.id, orgId: s.orgId, username: s.username, fullName: s.fullName, post: s.post, role: s.role, jinsiRole: s.jinsiRole };
}

/** The role this Lekha user has in Jinsi Khata, or null when Jinsi is closed to them. */
export function jinsiRoleOf(u: LekhaUser): Role | null {
  if (u.role === "SUPER_ADMIN") return "ADMIN";
  if (u.role === "JINSI") return (JINSI_ROLES as readonly string[]).includes(u.jinsiRole ?? "") ? (u.jinsiRole as Role) : null;
  return null;
}

const levelOf = (en: string): OfficeLevel => (/local|municipal|rural/i.test(en) ? "LOCAL" : /prov/i.test(en) ? "PROVINCE" : /federal|nepal gov/i.test(en) ? "FEDERAL" : "LOCAL");
const LOGO = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/;

/** First visit ever: the Jinsi office is made from Lekha's organisation, with the current fiscal year. */
async function officeFromLekha(tx: Tx, orgId: string) {
  const [o] = await tx.$queryRaw<{ nameNe: string; code: string; officeCode: string; addressNe: string; pan: string; ministryNe: string; govLevelEn: string; logo: string | null }[]>`
    SELECT "nameNe", "code", "officeCode", "addressNe", "pan", "ministryNe", "govLevelEn", "logo" FROM ${T("Organization")} WHERE "id" = ${orgId}`;
  if (!o) throw new Error("Lekha organisation not found");
  const office = await tx.office.create({ data: {
    name: o.nameNe, code: o.officeCode || o.code, level: levelOf(o.govLevelEn), ministry: o.ministryNe || null,
    address: o.addressNe || null, pan: o.pan || null, logo: o.logo && o.logo.length <= 400_000 && LOGO.test(o.logo) ? o.logo : null,
  } });
  await createFy(tx, office.id, fyStartYearOf(todayIso()));
  return office;
}

/** The Jinsi user row behind a Lekha login: made on first visit, kept in step with Lekha afterwards. */
export async function linkedUser(lu: LekhaUser, role: Role) {
  const want = { name: (lu.fullName || lu.username).slice(0, 100), role, post: lu.post || null, active: true };
  const find = () => db.user.findUnique({ where: { lekhaUserId: lu.id }, omit: { passwordHash: true }, include: { office: true } });
  let u = await find();
  if (!u) {
    // One lock for every first visit, so two tabs opening at once make one office and one user.
    await officeTx("jinsi:first-visit", async (tx) => {
      if (await tx.user.findUnique({ where: { lekhaUserId: lu.id } })) return;
      const office = (await tx.office.findFirst({ orderBy: { createdAt: "asc" } })) ?? (await officeFromLekha(tx, lu.orgId));
      // "email" is only Jinsi's unique login label: the Lekha username, made unique if an old Jinsi account has it.
      const taken = await tx.user.findUnique({ where: { email: lu.username } });
      await tx.user.create({ data: { ...want, officeId: office.id, email: taken ? `${lu.username}#${lu.id.slice(0, 8)}` : lu.username, passwordHash: "!", lekhaUserId: lu.id } });
    });
    u = await find();
  } else if (u.name !== want.name || u.role !== want.role || u.post !== want.post || !u.active) {
    await db.user.update({ where: { id: u.id }, data: want });
    u = await find();
  }
  return u;
}

/*
 * ───────── Budget: Jinsi sees the budget, never the bank ─────────
 * Lekha keeps budget per fiscal year, fund (आन्तरिक/अनुदान × पूँजीगत/चालु) and expense head. Jinsi reads
 * स्वीकृत / रोक्का / खर्च / बाँकी from Lekha's "BudgetStatus" view (the one definition), holds budget when a
 * खरिद आदेश is approved, and hands an approved भुक्तानी सिफारिस to Lekha. Lekha's posting is untouched:
 * only the accountant's approved voucher spends budget and money.
 */
export type BudgetFund = { id: string; source: "INTERNAL" | "GRANT"; nature: "CAPITAL" | "RECURRENT"; name: string };
/** available: बाँकी in rupees (string, 2 decimals) for this fund, this fiscal year; null when Lekha has no such year. */
export type BudgetHead = { code: string; activityNo: string; name: string; nature: string | null; available: Record<string, string> };
export type BudgetSubhead = { code: string; name: string };

const rupees = (paisa: bigint) => { const neg = paisa < 0n, a = neg ? -paisa : paisa; return `${neg ? "-" : ""}${a / 100n}.${String(a % 100n).padStart(2, "0")}`; };
/** Decimal amount (string or Decimal) → paisa, exactly. */
export const toPaisa = (v: { toString(): string } | string | number) => {
  const [i, f = ""] = String(v).split("."); const neg = i.startsWith("-");
  const p = BigInt(i.replace("-", "") || "0") * 100n + BigInt((f + "00").slice(0, 2));
  return neg ? -p : p;
};

/** Lekha's funds, budget heads with each fund's बाँकी for the fiscal year of `date`, and budget sub-heads. */
export async function lekhaBudget(date: Date): Promise<{ funds: BudgetFund[]; heads: BudgetHead[]; subheads: BudgetSubhead[]; fyCode: string | null }> {
  const [funds, heads, subheads, fys] = await Promise.all([
    db.$queryRaw<BudgetFund[]>`SELECT "id", "source"::text AS "source", "nature"::text AS "nature", "nameNe" AS "name" FROM ${T("Fund")} ORDER BY "source", "nature" DESC`,
    db.$queryRaw<{ id: string; code: string; activityNo: string; name: string; nature: string | null }[]>`
      SELECT "id", "code", "activityNo", "nameNe" AS "name", "nature"::text AS "nature"
      FROM ${T("LedgerAccount")} WHERE "kind" = 'EXPENSE' AND "active" ORDER BY "code", "activityNo", "sortOrder"`,
    db.$queryRaw<BudgetSubhead[]>`SELECT DISTINCT ON ("code") "code", "nameNe" AS "name" FROM ${T("BudgetSubHead")} ORDER BY "code"`,
    db.$queryRaw<{ id: string; code: string }[]>`SELECT "id", "code" FROM ${T("FiscalYear")} WHERE "startAd" <= ${date}::date AND "endAd" >= ${date}::date`,
  ]);
  const rows = fys.length ? await db.$queryRaw<{ fundId: string; accountId: string; available: bigint }[]>`
    SELECT "fundId", "accountId", "available" FROM ${T("BudgetStatus")} WHERE "fiscalYearId" IN (${Prisma.join(fys.map((f) => f.id))})` : [];
  return {
    funds, subheads, fyCode: fys[0]?.code ?? null,
    heads: heads.map((h) => ({
      code: h.code, activityNo: h.activityNo, name: h.name, nature: h.nature,
      available: Object.fromEntries(funds.filter((f) => !h.nature || f.nature === h.nature).map((f) => [f.id, rupees(rows.find((r) => r.fundId === f.id && r.accountId === h.id)?.available ?? 0n)])),
    })),
  };
}

const must = (c: unknown, m: string) => { if (!c) throw new AppError(m); };
const latin = (v: unknown) => toLatin(String(v ?? "")).trim();

/** Where a document's budget sits in Lekha: fund, fiscal year of `date`, and expense head. Inside the caller's transaction. */
async function budgetPlace(tx: Tx, d: { lekhaFundId?: string | null; expenseHead?: string | null; activityNo?: string | null }, date: Date, strict: boolean) {
  must(d.lekhaFundId, "कोष छान्नुहोस् (आन्तरिक/अनुदान, पूँजीगत/चालु)।");
  const [fund] = await tx.$queryRaw<{ id: string; orgId: string; nature: string; name: string }[]>`
    SELECT "id", "orgId", "nature"::text AS "nature", "nameNe" AS "name" FROM ${T("Fund")} WHERE "id" = ${d.lekhaFundId}`;
  must(fund, "छानिएको कोष लेखामा भेटिएन।");
  const [fy] = await tx.$queryRaw<{ id: string; code: string; closed: boolean }[]>`
    SELECT "id", "code", "closed" FROM ${T("FiscalYear")} WHERE "orgId" = ${fund.orgId} AND "startAd" <= ${date}::date AND "endAd" >= ${date}::date`;
  if (strict) must(fy && !fy.closed, "लेखामा यो मितिको आर्थिक वर्ष खुला छैन।");
  const code = latin(d.expenseHead), act = latin(d.activityNo);
  const [acc] = code ? await tx.$queryRaw<{ id: string; nature: string | null; name: string; active: boolean }[]>`
    SELECT "id", "nature"::text AS "nature", "nameNe" AS "name", "active" FROM ${T("LedgerAccount")}
    WHERE "orgId" = ${fund.orgId} AND "kind" = 'EXPENSE' AND "code" = ${code} AND "activityNo" = ${act}` : [];
  if (strict) {
    must(code, "खर्च शीर्षक नं. भर्नुहोस्।");
    must(acc && acc.active, `खर्च शीर्षक ${code}${act ? ` (क्रियाकलाप नं. ${act})` : ""} लेखाको बजेट शीर्षकमा भेटिएन। सूचीबाट छान्नुहोस्।`);
    must(!acc!.nature || acc!.nature === fund.nature, `${acc!.name} शीर्षक ${fund.name} कोषबाट खर्च गर्न मिल्दैन (पूँजीगत शीर्षक पूँजीगत कोषमा, चालु शीर्षक चालु कोषमा मात्र)।`);
  }
  return { fund, fy: fy ?? null, account: acc ?? null, code, act };
}

/**
 * खरिद आदेश स्वीकृत: holds its total with VAT on its head (बजेट रोक्का), if the head has that much left
 * (स्वीकृत − रोक्का − खर्च). Waits for Lekha's approval lock, so a voucher being approved at the same moment
 * cannot use the same rupees. Refused, with nothing saved, when the budget is short.
 */
export async function reserveBudget(tx: Tx, user: { name?: string | null }, po: any) {
  const p = await budgetPlace(tx, po, po.date, true);
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"approve:" + p.fund.orgId}))`;
  const amount = toPaisa(docTotals(po.lines.map((l: any) => l.amount), po.vatApplicable ? po.vatRate : 0).grand.toFixed(2));
  must(amount > 0n, "खरिद आदेशको रकम शून्य छ।");
  await tx.$executeRaw`UPDATE ${T("BudgetReservation")} SET "status" = 'RELEASED', "releasedAt" = now(), "releaseReason" = 'पुनः स्वीकृत' WHERE "sourceId" = ${po.id} AND "status" = 'OPEN'`;
  const [s] = await tx.$queryRaw<{ available: bigint }[]>`
    SELECT "available" FROM ${T("BudgetStatus")} WHERE "fiscalYearId" = ${p.fy!.id} AND "fundId" = ${p.fund.id} AND "accountId" = ${p.account!.id}`;
  const available = s?.available ?? 0n;
  must(amount <= available, `बजेट अपुग: ${p.fund.name} कोषको ${p.code} ${p.account!.name} शीर्षकमा बाँकी रु. ${toDev(rupees(available))} छ, यो खरिद आदेशलाई रु. ${toDev(rupees(amount))} चाहिन्छ। लेखा शाखासँग बजेट मिलाएपछि स्वीकृत गर्नुहोस्।`);
  await tx.$executeRaw`
    INSERT INTO ${T("BudgetReservation")} ("id", "orgId", "fiscalYearId", "fundId", "accountId", "amount", "status", "sourceId", "sourceNo", "description", "createdBy")
    VALUES (gen_random_uuid()::text, ${p.fund.orgId}, ${p.fy!.id}, ${p.fund.id}, ${p.account!.id}, ${amount}, 'OPEN', ${po.id}, ${po.no}, ${`खरिद आदेश नं. ${po.no}: ${po.supplierName ?? ""}`.slice(0, 300)}, ${user.name ?? ""})
    ON CONFLICT ("sourceId") DO UPDATE SET "orgId" = EXCLUDED."orgId", "fiscalYearId" = EXCLUDED."fiscalYearId", "fundId" = EXCLUDED."fundId", "accountId" = EXCLUDED."accountId",
      "amount" = EXCLUDED."amount", "status" = 'OPEN', "sourceNo" = EXCLUDED."sourceNo", "description" = EXCLUDED."description", "createdBy" = EXCLUDED."createdBy",
      "createdAt" = now(), "releasedAt" = NULL, "releasedBy" = NULL, "releaseReason" = NULL`;
  await notifyLekha(tx, p.fund.orgId, "PO_RESERVED", po.id, { no: po.no, vendor: po.supplierName ?? "", amount: amount.toString(), head: `${p.code} ${p.account!.name}` });
  return { amount, available };
}

/** खरिद आदेश उल्टो प्रविष्टि (or recycle bin): what is left of its रोक्का is free again. */
export async function releaseBudget(tx: Tx, poId: string, by: string, reason: string) {
  const freed = await tx.$queryRaw<{ orgId: string; sourceNo: number; amount: bigint }[]>`UPDATE ${T("BudgetReservation")} SET "status" = 'RELEASED', "releasedAt" = now(), "releasedBy" = ${by}, "releaseReason" = ${reason.slice(0, 500)}
    WHERE "sourceId" = ${poId} AND "status" = 'OPEN' RETURNING "orgId", "sourceNo", "amount"`;
  for (const r of freed) await notifyLekha(tx, r.orgId, "PO_RELEASED", poId, { no: r.sourceNo, amount: r.amount.toString(), reason: reason.slice(0, 300) });
}

/** भुक्तानी सिफारिस स्वीकृत: sent to Lekha for the payment voucher. No money moves here. */
export async function sendPaymentRequest(tx: Tx, user: { name?: string | null }, rec: any) {
  const receipt = await tx.receipt.findUniqueOrThrow({ where: { id: rec.receiptId }, include: { purchaseOrder: true, lines: { include: { item: true } } } });
  const po = receipt.purchaseOrder;
  const p = await budgetPlace(tx, { lekhaFundId: rec.lekhaFundId ?? po?.lekhaFundId, expenseHead: rec.expenseHead ?? po?.expenseHead, activityNo: rec.activityNo ?? po?.activityNo }, rec.date, false);
  must(p.code, "खर्च शीर्षक नं. भर्नुहोस्।");
  const amount = toPaisa(sum(rec.lines.map((l: any) => l.amount)).toFixed(2));
  must(amount > 0n, "भुक्तानी सिफारिसको रकम शून्य छ।");
  const [res] = po ? await tx.$queryRaw<{ id: string }[]>`SELECT "id" FROM ${T("BudgetReservation")} WHERE "sourceId" = ${po.id}` : [];
  const items = [...new Set(receipt.lines.map((l) => l.item.name))].join(", ");
  const pan = latin(po?.supplierPan ?? ""), vendor = receipt.supplierName || po?.supplierName || "";
  must(vendor, "दाखिलामा आपूर्तिकर्ताको नाम छैन।");
  await tx.$executeRaw`
    INSERT INTO ${T("PaymentRequest")} ("id", "orgId", "fundId", "accountId", "expenseCode", "activityNo", "reservationId", "sourceId", "sourceNo", "orderNo",
      "dateAd", "vendorName", "vendorPan", "billNo", "billDateAd", "vatIncluded", "amount", "description", "status", "createdBy")
    VALUES (gen_random_uuid()::text, ${p.fund.orgId}, ${p.fund.id}, ${p.account?.id ?? null}, ${p.code}, ${p.act}, ${res?.id ?? null}, ${rec.id}, ${rec.no}, ${po?.no ?? null},
      ${rec.date}::date, ${vendor.slice(0, 300)}, ${pan.slice(0, 9)}, ${(receipt.billNo ?? "").slice(0, 100)}, ${receipt.billDate}::date, ${receipt.vatApplicable}, ${amount}, ${items.slice(0, 300)}, 'PENDING', ${user.name ?? ""})
    ON CONFLICT ("sourceId") DO UPDATE SET "status" = 'PENDING', "withdrawnAt" = NULL, "fundId" = EXCLUDED."fundId", "accountId" = EXCLUDED."accountId",
      "expenseCode" = EXCLUDED."expenseCode", "activityNo" = EXCLUDED."activityNo", "reservationId" = EXCLUDED."reservationId", "amount" = EXCLUDED."amount", "dateAd" = EXCLUDED."dateAd"`;
  await notifyLekha(tx, p.fund.orgId, "PR_SENT", rec.id, { no: rec.no, order: po?.no ?? null, vendor, amount: amount.toString() });
}

/** भुक्तानी सिफारिस उल्टो प्रविष्टि (or recycle bin): taken back from Lekha, unless the accountant already made its voucher. */
export async function withdrawPaymentRequest(tx: Tx, recId: string) {
  const [v] = await tx.$queryRaw<{ number: number | null; status: string }[]>`
    SELECT v."number", v."status"::text AS "status" FROM ${T("Voucher")} v JOIN ${T("PaymentRequest")} q ON q."id" = v."paymentRequestId"
    WHERE q."sourceId" = ${recId} AND v."status" <> 'CANCELLED' LIMIT 1`;
  must(!v, `लेखा शाखाले यो सिफारिसको भुक्तानी भौचर${v?.number ? ` (गो.भौ.नं. ${toDev(v.number)})` : ""} बनाइसकेको छ। पहिले लेखाबाट भौचर रद्द हुनुपर्छ।`);
  const gone = await tx.$queryRaw<{ orgId: string; sourceNo: number; orderNo: number | null; vendorName: string; amount: bigint }[]>`UPDATE ${T("PaymentRequest")} SET "status" = 'WITHDRAWN', "withdrawnAt" = now()
    WHERE "sourceId" = ${recId} AND "status" = 'PENDING' RETURNING "orgId", "sourceNo", "orderNo", "vendorName", "amount"`;
  for (const r of gone) await notifyLekha(tx, r.orgId, "PR_WITHDRAWN", recId, { no: r.sourceNo, order: r.orderNo, vendor: r.vendorName, amount: r.amount.toString() });
}

/** बजेट स्थिति for Jinsi: per fund and head स्वीकृत / रोक्का / खर्च / बाँकी, and the open रोक्का of orders. */
export async function lekhaBudgetReport(date: Date) {
  const [fy] = await db.$queryRaw<{ id: string; code: string }[]>`SELECT "id", "code" FROM ${T("FiscalYear")} WHERE "startAd" <= ${date}::date AND "endAd" >= ${date}::date LIMIT 1`;
  if (!fy) return null;
  const heads = await db.$queryRaw<{ fund: string; fundId: string; code: string; activityNo: string; name: string; approved: bigint; reserved: bigint; spent: bigint; available: bigint }[]>`
    SELECT f."nameNe" AS "fund", f."id" AS "fundId", a."code", a."activityNo", a."nameNe" AS "name", s."approved", s."reserved", s."spent", s."available"
    FROM ${T("BudgetStatus")} s JOIN ${T("Fund")} f ON f."id" = s."fundId" JOIN ${T("LedgerAccount")} a ON a."id" = s."accountId"
    WHERE s."fiscalYearId" = ${fy.id} ORDER BY f."source", f."nature" DESC, a."code", a."activityNo"`;
  const holds = await db.$queryRaw<{ sourceNo: number; sourceId: string; fund: string; code: string; name: string; amount: bigint; status: string; createdAt: Date }[]>`
    SELECT r."sourceNo", r."sourceId", f."nameNe" AS "fund", a."code", a."nameNe" AS "name", r."amount", r."status", r."createdAt"
    FROM ${T("BudgetReservation")} r JOIN ${T("Fund")} f ON f."id" = r."fundId" JOIN ${T("LedgerAccount")} a ON a."id" = r."accountId"
    WHERE r."fiscalYearId" = ${fy.id} ORDER BY r."createdAt" DESC`;
  const m = (x: bigint) => rupees(x);
  return {
    fyCode: fy.code,
    heads: heads.map((h) => ({ ...h, approved: m(h.approved), reserved: m(h.reserved), spent: m(h.spent), available: m(h.available) })),
    holds: holds.map((h) => ({ ...h, amount: m(h.amount) })),
  };
}

/** For a खरिद आदेश or भुक्तानी सिफारिस page: its fund, its रोक्का, and where Lekha's payment stands. Budget only, never the bank. */
export async function lekhaDocStatus(type: string, doc: { id: string; lekhaFundId?: string | null }) {
  const [fund] = doc.lekhaFundId ? await db.$queryRaw<{ name: string }[]>`SELECT "nameNe" AS "name" FROM ${T("Fund")} WHERE "id" = ${doc.lekhaFundId}` : [];
  if (type === "PURCHASE_ORDER") {
    const [r] = await db.$queryRaw<{ amount: bigint; used: bigint; status: string }[]>`
      SELECT r."amount", r."status", COALESCE((SELECT SUM(CASE WHEN l."side" = 'DR' THEN l."amount" ELSE -l."amount" END)
        FROM ${T("PaymentRequest")} q JOIN ${T("Voucher")} v ON v."paymentRequestId" = q."id" AND v."status" = 'APPROVED'
        JOIN ${T("VoucherLine")} l ON l."voucherId" = v."id" AND l."accountId" = r."accountId" WHERE q."reservationId" = r."id"), 0)::bigint AS "used"
      FROM ${T("BudgetReservation")} r WHERE r."sourceId" = ${doc.id}`;
    return { fund: fund?.name ?? null, reserved: r ? rupees(r.amount) : null, used: r ? rupees(r.used) : null, open: r?.status === "OPEN", payment: null };
  }
  const [q] = await db.$queryRaw<{ status: string; vstatus: string | null; number: number | null }[]>`
    SELECT q."status", v."status"::text AS "vstatus", v."number" FROM ${T("PaymentRequest")} q
    LEFT JOIN ${T("Voucher")} v ON v."paymentRequestId" = q."id" AND v."status" <> 'CANCELLED' WHERE q."sourceId" = ${doc.id} LIMIT 1`;
  const payment = !q ? null : q.status === "WITHDRAWN" ? "फिर्ता लिइएको" : !q.vstatus ? "लेखा शाखामा पठाइएको — भुक्तानी भौचर बन्न बाँकी"
    : q.vstatus === "APPROVED" ? `भुक्तानी भयो (गो.भौ.नं. ${toDev(q.number ?? "")})` : "लेखा शाखाले भुक्तानी भौचर तयार गर्दैछ";
  return { fund: fund?.name ?? null, reserved: null, used: null, open: false, payment };
}

/** Password check for weighty actions: against the Lekha login when linked (old Jinsi-only rows keep their own). */
export async function passwordOk(tx: Tx, jinsiUserId: string, password: string) {
  const me = await tx.user.findUniqueOrThrow({ where: { id: jinsiUserId } });
  let hash = me.passwordHash;
  if (me.lekhaUserId) {
    const [r] = await tx.$queryRaw<{ h: string }[]>`SELECT "passwordHash" AS "h" FROM ${T("User")} WHERE "id" = ${me.lekhaUserId}`;
    hash = r?.h ?? "";
  }
  return hash.startsWith("$2") && (await bcrypt.compare(password, hash));
}

/** Notices from Lekha for Jinsi (public."Notification", audience JINSI): the newest 30, and how many are newer than `seenAt` (up to 99). */
export async function lekhaNotices(seenAt: Date | null) {
  const rows = await db.$queryRaw<{ id: string; kind: string; data: Record<string, string | number | null>; refId: string; createdAt: Date }[]>`
    SELECT "id", "kind", "data", "refId", "createdAt" FROM ${T("Notification")} WHERE "audience" = 'JINSI' ORDER BY "createdAt" DESC LIMIT 99`;
  return { items: rows.slice(0, 30), unread: rows.filter((r) => !seenAt || r.createdAt > seenAt).length };
}
