import Link from "next/link";
import { Alert, Badge, PageHead, TableWrap, tableClass } from "@/components/ui";
import { staffCtx } from "@/lib/context";
import { db } from "@/lib/db";
import { L, tr } from "@/lib/i18n";

export default async function UsersPage() {
  const { office, user } = await staffCtx("ADMIN");
  const users = await db.user.findMany({ where: { officeId: office.id }, orderBy: { name: "asc" }, omit: { passwordHash: true } });
  return (
    <>
      <PageHead crumbs={[[L.users]]} title={L.users} />
      <div className="mb-4"><Alert>
        {tr("नयाँ प्रयोगकर्ता थप्ने, भूमिका, पद र पासवर्ड बदल्ने काम मुख्य एडमिनले एडमिन → प्रयोगकर्ता बाट गर्नुहुन्छ (भूमिका: \"जिन्सी खाता मात्र\")। यहाँ शाखा मात्र बदल्न सकिन्छ।")}{user.mainAdmin && <> <a href="/admin" className="font-medium underline">{tr("प्रयोगकर्ता व्यवस्थापनमा जानुहोस्")}</a></>}
      </Alert></div>
      <TableWrap><table className={tableClass}><thead><tr><th>{L.name}</th><th>{tr("प्रयोगकर्ता नाम")}</th><th>{tr("भूमिका")}</th><th>{L.post}</th><th>{L.department}</th><th>{L.status}</th></tr></thead>
        <tbody>{users.map((u) => <tr key={u.id}><td><Link className="font-medium text-primary hover:underline" href={`/users/${u.id}`}>{u.name}</Link></td><td>{u.email}</td><td>{L.roles[u.role]}</td><td>{u.post}</td><td>{u.department}</td><td>
          {!u.lekhaUserId ? <Badge className="bg-slate-200">{tr("पुरानो खाता (लगइन छैन)")}</Badge> : <Badge className={u.active ? "bg-green-100 text-green-900" : "bg-slate-200"}>{u.active ? tr("सक्रिय") : tr("निष्क्रिय")}</Badge>}
        </td></tr>)}</tbody></table></TableWrap>
    </>
  );
}
