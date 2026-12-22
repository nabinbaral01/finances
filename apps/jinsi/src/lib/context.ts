import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { Role } from "@prisma/client";
import { db } from "./db";
import { makeFmt } from "./format";
import { LEKHA_COOKIE, jinsiRoleOf, lekhaSession, linkedUser } from "./lekha";

/** The shared Lekha login behind this request, if any (see lib/lekha.ts). */
export const getSession = cache(async () => {
  const token = (await cookies()).get(LEKHA_COOKIE)?.value;
  return token ? lekhaSession(token) : null;
});

/**
 * Signed-in user, read from the database so role changes and deactivation apply at once.
 * Null when nobody is signed in, or when the login has no Jinsi access (Lekha-only staff).
 * mainAdmin: the Lekha Super Admin, the only one who also sees the Lekha system.
 */
export const getUser = cache(async () => {
  const lu = await getSession();
  const role = lu && jinsiRoleOf(lu);
  if (!lu || !role) return null;
  const u = await linkedUser(lu, role);
  return u?.active ? { ...u, mainAdmin: lu.role === "SUPER_ADMIN" } : null;
});

/** Everything a page needs: user, office, selected fiscal year and number format. */
export const getCtx = cache(async () => {
  const user = await getUser();
  if (!user) redirect("/login");
  const jar = await cookies();
  const fys = await db.fiscalYear.findMany({ where: { officeId: user.officeId }, orderBy: { startYear: "desc" } });
  if (!fys.length) throw new Error("No fiscal year for this office");
  const fy = fys.find((f) => f.id === jar.get("fy")?.value) ?? fys.find((f) => f.status === "OPEN") ?? fys[0];
  return { user, office: user.office, fys, fy, fmt: makeFmt(jar.get("digits")?.value !== "en") };
});

/** A requester only works with their own माग फाराम; the rest of the books are closed to them. */
export async function staffCtx(...roles: Role[]) {
  const c = await getCtx();
  if (c.user.role === "REQUESTER" || (roles.length && !roles.includes(c.user.role))) redirect("/");
  return c;
}
