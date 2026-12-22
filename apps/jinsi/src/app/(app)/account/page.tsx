import { PasswordForm } from "@/components/lekha-session";
import { PageHead } from "@/components/ui";
import { getCtx } from "@/lib/context";
import { L } from "@/lib/i18n";
export default async function Account() {
  const { user } = await getCtx();
  return <><PageHead crumbs={[[L.password]]} title="पासवर्ड परिवर्तन" />
    <p className="mb-4 text-muted">प्रयोगकर्ता नाम: {user.email}</p>
    <PasswordForm /></>;
}
