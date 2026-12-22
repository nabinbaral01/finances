import { notFound } from "next/navigation";
import { UserForm } from "@/components/admin-forms";
import { PageHead } from "@/components/ui";
import { staffCtx } from "@/lib/context";
import { db, plain } from "@/lib/db";
import { L } from "@/lib/i18n";

export default async function UserPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params, { office } = await staffCtx("ADMIN");
  const u = id === "new" ? null : await db.user.findFirst({ where: { id, officeId: office.id }, omit: { passwordHash: true } });
  if (id !== "new" && !u) notFound();
  return <><PageHead crumbs={[[L.users, "/users"], [u?.name ?? L.newDoc]]} title={u?.name ?? "नयाँ प्रयोगकर्ता"} /><UserForm user={plain(u)} /></>;
}
