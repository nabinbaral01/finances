/**
 * Creates a real (non-demo) office with its first admin. Usage:
 *   OFFICE_NAME="…" OFFICE_CODE="…" ADMIN_NAME="…" ADMIN_EMAIL="…" ADMIN_PASSWORD="…" npm run setup
 * Run it again with other values to add another office.
 */
import bcrypt from "bcryptjs";
import { db } from "../src/lib/db";
import { createFy } from "../src/lib/services/admin";
import { fyStartYearOf, todayIso } from "../src/lib/dates";

const need = (k: string) => { const v = process.env[k]?.trim(); if (!v) throw new Error(`Set ${k}`); return v; };
async function main() {
  const name = need("OFFICE_NAME"), code = need("OFFICE_CODE"), email = need("ADMIN_EMAIL").toLowerCase(), password = need("ADMIN_PASSWORD");
  if (password.length < 10) throw new Error("ADMIN_PASSWORD must have at least 10 characters");
  await db.$transaction(async (tx) => {
    const o = await tx.office.create({ data: { name, code } });
    await createFy(tx, o.id, fyStartYearOf(todayIso()));
    await tx.user.create({ data: { officeId: o.id, name: need("ADMIN_NAME"), email, role: "ADMIN", passwordHash: await bcrypt.hash(password, 10) } });
  });
  console.log(`Office "${name}" is ready. Sign in as ${email}.`);
}
main().catch((e) => { console.error(e.message ?? e); process.exitCode = 1; }).finally(() => db.$disconnect());
