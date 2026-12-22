/**
 * Jinsi Khata lives under /jinsi (basePath in next.config.mjs). <Link>, router and redirect() add it
 * by themselves; plain <a href> and fetch() do not, so they use these.
 */
export const BASE = "/jinsi";
/** A Jinsi address for a plain <a> or fetch(), e.g. jinsiHref("/api/export/ledger"). */
export const jinsiHref = (path: string) => `${BASE}${path}`;

/** The Lekha system (root of the same site): its login page, and its API that Jinsi calls for sign-out and password. */
export const LEKHA_HOME = "/";
export const LEKHA_API = "/api";
