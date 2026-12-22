import type { Role } from "@prisma/client";
import "next-auth";
declare module "next-auth" {
  interface Session { user: { id: string; name: string } }
}
declare module "next-auth/jwt" { interface JWT { uid: string } }
export type { Role };
