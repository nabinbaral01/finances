import Link from "next/link";
import { Plus } from "lucide-react";
import { Badge, Button, PageHead, TableWrap, tableClass } from "@/components/ui";
import { staffCtx } from "@/lib/context";
import { db } from "@/lib/db";
import { L } from "@/lib/i18n";

export default async function UsersPage() {
  const { office } = await staffCtx("ADMIN");
  const users = await db.user.findMany({ where: { officeId: office.id }, orderBy: { name: "asc" }, omit: { passwordHash: true } });
  return (
    <>
      <PageHead crumbs={[[L.users]]} title={L.users}><Button asChild><Link href="/users/new"><Plus />{L.newDoc}</Link></Button></PageHead>
      <TableWrap><table className={tableClass}><thead><tr><th>{L.name}</th><th>{L.email}</th><th>भूमिका</th><th>{L.post}</th><th>{L.department}</th><th>{L.status}</th></tr></thead>
        <tbody>{users.map((u) => <tr key={u.id}><td><Link className="font-medium text-primary hover:underline" href={`/users/${u.id}`}>{u.name}</Link></td><td>{u.email}</td><td>{L.roles[u.role]}</td><td>{u.post}</td><td>{u.department}</td><td><Badge className={u.active ? "bg-green-100 text-green-900" : "bg-slate-200"}>{u.active ? "सक्रिय" : "निष्क्रिय"}</Badge></td></tr>)}</tbody></table></TableWrap>
    </>
  );
}
