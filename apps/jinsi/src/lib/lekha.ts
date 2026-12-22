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

/** Lekha's schema in the shared database. */
const LEKHA_SCHEMA = process.env.LEKHA_SCHEMA || "public";
if (!/^[a-z_][a-z0-9_]*$/.test(LEKHA_SCHEMA)) throw new Error(`Bad LEKHA_SCHEMA: ${LEKHA_SCHEMA}`);
const T = (table: "Session" | "User" | "Organization") => Prisma.raw(`"${LEKHA_SCHEMA}"."${table}"`);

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

export type BudgetHead = { code: string; activityNo: string; name: string };
export type BudgetSubhead = { code: string; name: string };
/**
 * Lekha's budget heads, offered in the खरिद आदेश and भुक्तानी सिफारिस forms: खर्च शीर्षक (active
 * expense heads, each with its क्रियाकलाप नं.) and बजेट उपशीर्षक. Read only; Jinsi stores the numbers it picks.
 */
export async function lekhaBudgetHeads(): Promise<{ heads: BudgetHead[]; subheads: BudgetSubhead[] }> {
  const [heads, subheads] = await Promise.all([
    db.$queryRaw<BudgetHead[]>`
      SELECT DISTINCT ON ("code", "activityNo") "code", "activityNo", "nameNe" AS "name"
      FROM ${Prisma.raw(`"${LEKHA_SCHEMA}"."LedgerAccount"`)} WHERE "kind" = 'EXPENSE' AND "active"
      ORDER BY "code", "activityNo", "sortOrder"`,
    db.$queryRaw<BudgetSubhead[]>`SELECT DISTINCT ON ("code") "code", "nameNe" AS "name" FROM ${Prisma.raw(`"${LEKHA_SCHEMA}"."BudgetSubHead"`)} ORDER BY "code"`,
  ]);
  return { heads, subheads };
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
