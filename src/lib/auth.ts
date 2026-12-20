import type { NextAuthOptions } from "next-auth";
import Credentials from "next-auth/providers/credentials";
import bcrypt from "bcryptjs";
import { db } from "./db";

const MAX_TRIES = 5, LOCK_MINUTES = 15;
// Compared against when the email is unknown, so response time does not reveal accounts.
const DUMMY = "$2b$10$CwTycUXWue0Thq9StjUM0uJ8Z8W4G8wq7V5vJ9K9q1QkQ1hQ1y9eK";

export const authOptions: NextAuthOptions = {
  session: { strategy: "jwt", maxAge: 10 * 60 * 60 },
  pages: { signIn: "/login" },
  providers: [
    Credentials({
      credentials: { email: {}, password: {} },
      async authorize(c) {
        const email = c?.email?.trim().toLowerCase() ?? "", password = c?.password ?? "";
        const u = await db.user.findUnique({ where: { email } }).catch((e) => {
          console.error(e);
          throw new Error("DatabaseUnavailable"); // the login page must not call this a wrong password
        });
        const ok = await bcrypt.compare(password, u?.passwordHash ?? DUMMY);
        if (!u || !u.active) return null;
        if (u.lockedUntil && u.lockedUntil > new Date()) return null;
        if (!ok) {
          const tries = u.failedLogins + 1;
          await db.user.update({ where: { id: u.id }, data: tries >= MAX_TRIES
            ? { failedLogins: 0, lockedUntil: new Date(Date.now() + LOCK_MINUTES * 60000) }
            : { failedLogins: { increment: 1 } } });
          return null;
        }
        if (u.failedLogins || u.lockedUntil) await db.user.update({ where: { id: u.id }, data: { failedLogins: 0, lockedUntil: null } });
        return { id: u.id, name: u.name };
      },
    }),
  ],
  callbacks: {
    jwt({ token, user }) { if (user) token.uid = user.id; return token; },
    session({ session, token }) { session.user = { id: token.uid, name: token.name ?? "" }; return session; },
  },
};
