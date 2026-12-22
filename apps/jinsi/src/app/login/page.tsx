import { redirect } from "next/navigation";
import { getUser } from "@/lib/context";
import { L } from "@/lib/i18n";
import { LoginForm } from "./form";

export const metadata = { title: "लगइन" };
export default async function Login() {
  if (await getUser()) redirect("/");
  return (
    <main className="grid min-h-screen place-items-center bg-canvas p-4">
      <div className="w-full max-w-sm rounded-lg border border-line bg-white p-7">
        <h1 className="text-2xl font-semibold text-primary">{L.app}</h1>
        <p className="mb-6 text-muted">कार्यालयको खाताबाट लगइन गर्नुहोस्।</p>
        <LoginForm />
      </div>
    </main>
  );
}
