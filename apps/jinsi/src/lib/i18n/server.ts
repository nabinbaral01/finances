/**
 * Lets L and T() (./index.ts) know the language of the request being drawn on the server, including while
 * client components are rendered there. Loaded once by the root layout.
 */
import "server-only";
import { cookies } from "next/headers";
import { LANG_COOKIE, type Lang } from "./index";

type SyncCookies = { get(name: string): { value: string } | undefined };
(globalThis as unknown as { __jinsiLang?: () => Lang | undefined }).__jinsiLang = () => {
  try {
    // Next 15 still answers synchronously here; outside a request (scripts, tests) this throws: default language.
    return (cookies() as unknown as SyncCookies).get(LANG_COOKIE)?.value === "en" ? "en" : "ne";
  } catch {
    return undefined;
  }
};
