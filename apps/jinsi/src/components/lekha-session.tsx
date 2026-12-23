"use client";
import { useEffect, useState } from "react";
import { LogOut } from "lucide-react";
import { BASE, LEKHA_API, LEKHA_HOME } from "@/lib/base";
import { Alert, Button, Input, Labeled } from "./ui";
import { tr } from "@/lib/i18n";

/** Ends the shared login (the Lekha session), then shows the login page. */
export async function signOut() {
  await fetch(`${LEKHA_API}/auth/logout`, { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: "{}" }).catch(() => {});
  window.location.href = LEKHA_HOME;
}

export function SignOutButton({ className }: { className?: string }) {
  return <button type="button" onClick={signOut} className={className}><LogOut className="size-4" />{tr("बाहिर निस्कनुहोस्")}</button>;
}

/** Not signed in: the one login page is the Lekha system's; it brings the user back here. */
export function ToLogin() {
  useEffect(() => { window.location.replace(`${LEKHA_HOME}?next=${encodeURIComponent(`${BASE}/`)}`); }, []);
  return <a href={LEKHA_HOME} className="text-primary underline">{tr("लगइन पृष्ठमा जानुहोस्")}</a>;
}

const ERRORS = (): Record<string, string> => ({
  PASSWORD_CURRENT_WRONG: tr("हालको पासवर्ड मिलेन।"),
  PASSWORD_WEAK: tr("नयाँ पासवर्ड कम्तीमा ८ अक्षरको हुनुपर्छ, र त्यसमा अक्षर र अङ्क दुवै हुनुपर्छ।"),
  SESSION_EXPIRED: tr("कृपया फेरि लगइन गर्नुहोस्।"),
});

/** Changes the shared login's password (the same one used for the Lekha system). */
export function PasswordForm() {
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null), [busy, setBusy] = useState(false);
  return (
    <form className="max-w-sm space-y-4" onSubmit={async (e) => {
      e.preventDefault();
      const form = e.currentTarget, v = Object.fromEntries(new FormData(form)) as Record<string, string>;
      setBusy(true); setMsg(null);
      const r = await fetch(`${LEKHA_API}/auth/me/password`, { method: "PATCH", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ current: v.current, next: v.next }) }).catch(() => null);
      const code = r && !r.ok ? ((await r.json().catch(() => null))?.code as string | undefined) : undefined;
      setMsg(r?.ok ? { ok: true, text: tr("पासवर्ड परिवर्तन भयो। अब लेखा र जिन्सी दुवैमा नयाँ पासवर्ड प्रयोग गर्नुहोस्।") } : { ok: false, text: (code && ERRORS()[code]) || tr("पासवर्ड परिवर्तन हुन सकेन। फेरि प्रयास गर्नुहोस्।") });
      if (r?.ok) form.reset();
      setBusy(false);
    }}>
      {msg && <Alert tone={msg.ok ? "green" : "red"}>{msg.text}</Alert>}
      <Labeled label={tr("हालको पासवर्ड")} required><Input name="current" type="password" required autoComplete="current-password" /></Labeled>
      <Labeled label={tr("नयाँ पासवर्ड")} required hint={tr("कम्तीमा ८ अक्षर, अक्षर र अङ्क दुवै")}><Input name="next" type="password" required minLength={8} autoComplete="new-password" /></Labeled>
      <Button type="submit" disabled={busy}>{tr("सुरक्षित गर्नुहोस्")}</Button>
    </form>
  );
}
