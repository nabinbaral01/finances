import { redirect } from "next/navigation";
import { getSession, getUser } from "@/lib/context";
import { L, tr } from "@/lib/i18n";
import { LEKHA_HOME } from "@/lib/base";
import { SignOutButton, ToLogin } from "@/components/lekha-session";

export const metadata = { title: "लगइन" };
/**
 * There is one login for the whole system: the Lekha login page. Signed in with Jinsi access → home.
 * Not signed in → sent to that login page. Signed in without Jinsi access (Lekha-only staff) → told so.
 */
export default async function Login() {
  if (await getUser()) redirect("/");
  const session = await getSession();
  return (
    <main className="grid min-h-screen place-items-center border-t-[6px] border-accent bg-canvas p-4">
      <div className="w-full max-w-sm rounded-lg border border-line border-t-4 border-t-primary bg-white p-7">
        <h1 className="mb-3 text-2xl font-bold text-accent">{L.app}</h1>
        {session ? <>
          <p className="mb-5">{tr("तपाईंको खाता (")}{session.username}{tr(") लाई जिन्सी खाता हेर्ने अनुमति छैन। अनुमति मुख्य एडमिनले दिनुहुन्छ।")}</p>
          <div className="flex flex-wrap items-center gap-4">
            <a href={LEKHA_HOME} className="text-primary underline">{tr("पछाडि जानुहोस्")}</a>
            <SignOutButton className="flex items-center gap-2 rounded border border-line px-3 py-1.5 hover:bg-canvas" />
          </div>
        </> : <><p className="mb-4 text-muted">{tr("लगइन पृष्ठमा लगिँदैछ…")}</p><ToLogin /></>}
      </div>
    </main>
  );
}
