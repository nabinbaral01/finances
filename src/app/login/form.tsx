"use client";
import { useEffect, useState } from "react";
import { signIn } from "next-auth/react";
import { Alert, Button, Input, Labeled } from "@/components/ui";
import { L } from "@/lib/i18n";

export function LoginForm() {
  const [error, setError] = useState(""), [busy, setBusy] = useState(false), [ready, setReady] = useState(false);
  // Until the page script runs, a submit would be a plain browser form post: keep it off, and never GET.
  useEffect(() => setReady(true), []);
  return (
    <form method="post" className="space-y-4" onSubmit={async (e) => {
      e.preventDefault();
      setBusy(true); setError("");
      const d = new FormData(e.currentTarget);
      const r = await signIn("credentials", { redirect: false, email: d.get("email"), password: d.get("password") }).catch(() => null);
      if (r?.ok && !r.error) { window.location.href = "/"; return; }
      setError(r?.error === "CredentialsSignin"
        ? "इमेल वा पासवर्ड मिलेन। ५ पटक गलत भएमा खाता १५ मिनेटका लागि रोकिन्छ।"
        : "सर्भर वा डाटाबेससँग जडान हुन सकेन। डाटाबेस चलिरहेको छ कि जाँचेर फेरि प्रयास गर्नुहोस्।"); setBusy(false);
    }}>
      {error && <Alert tone="red">{error}</Alert>}
      <Labeled label={L.email}><Input name="email" type="email" autoComplete="username" required autoFocus /></Labeled>
      <Labeled label={L.password}><Input name="password" type="password" autoComplete="current-password" required /></Labeled>
      <Button type="submit" className="w-full" disabled={busy || !ready}>{busy ? "लगइन हुँदैछ…" : L.login}</Button>
    </form>
  );
}
