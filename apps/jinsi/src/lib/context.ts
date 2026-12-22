import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getServerSession } from "next-auth";
import type { Role } from "@prisma/client";
import { authOptions } from "./auth";
import { db } from "./db";
import { makeFmt } from "./format";

/** Signed-in user, read from the database so role changes and deactivation apply at once. */
export const getUser = cache(async () => {
  const s = await getServerSession(authOptions);
  if (!s?.user?.id) return null;
  const u = await db.user.findUnique({ where: { id: s.user.id }, omit: { passwordHash: true }, include: { office: true } });
  return u?.active ? u : null;
});

/** Everything a page needs: user, office, selected fiscal year and number format. */
export const getCtx = cache(async () => {
  const user = await getUser();
  if (!user) redirect("/login");
  const jar = await cookies();
  const fys = await db.fiscalYear.findMany({ where: { officeId: user.officeId }, orderBy: { startYear: "desc" } });
  if (!fys.length) throw new Error("No fiscal year: run `npm run setup`");
  const fy = fys.find((f) => f.id === jar.get("fy")?.value) ?? fys.find((f) => f.status === "OPEN") ?? fys[0];
  return { user, office: user.office, fys, fy, fmt: makeFmt(jar.get("digits")?.value !== "en") };
});

/** A requester only works with their own माग फाराम; the rest of the books are closed to them. */
export async function staffCtx(...roles: Role[]) {
  const c = await getCtx();
  if (c.user.role === "REQUESTER" || (roles.length && !roles.includes(c.user.role))) redirect("/");
  return c;
}
