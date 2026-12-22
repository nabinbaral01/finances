import { notFound } from "next/navigation";
import { UserForm } from "@/components/admin-forms";
import { PageHead } from "@/components/ui";
import { staffCtx } from "@/lib/context";
import { db, plain } from "@/lib/db";
import { L } from "@/lib/i18n";

/** New users are added in the Lekha system's user list, so there is no "new" here. */
export default async function UserPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params, { office } = await staffCtx("ADMIN");
  const u = await db.user.findFirst({ where: { id, officeId: office.id }, omit: { passwordHash: true } });
  if (!u) notFound();
  return <><PageHead crumbs={[[L.users, "/users"], [u.name]]} title={u.name} /><UserForm user={plain(u)} /></>;
}
