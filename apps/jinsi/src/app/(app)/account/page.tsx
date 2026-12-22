import { PasswordForm } from "@/components/admin-forms";
import { PageHead } from "@/components/ui";
import { getCtx } from "@/lib/context";
import { L } from "@/lib/i18n";
export default async function Account() {
  await getCtx();
  return <><PageHead crumbs={[[L.password]]} title="पासवर्ड परिवर्तन" /><PasswordForm /></>;
}
