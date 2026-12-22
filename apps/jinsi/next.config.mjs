import { existsSync, readFileSync } from "node:fs";
import { parseEnv } from "node:util";

// `next dev` keeps handing its first DATABASE_URL to restarted workers, so an edited .env
// would be ignored until the terminal is restarted. In development, .env always wins.
if (process.env.NODE_ENV === "development" && !process.env.NEXT_DIST_DIR && existsSync(".env")) {
  const { DATABASE_URL } = parseEnv(readFileSync(".env", "utf8"));
  if (DATABASE_URL) process.env.DATABASE_URL = DATABASE_URL;
}

/** @type {import('next').NextConfig} */
export default {
  // Jinsi Khata is served under /jinsi on the same site as the Lekha system, so both share one
  // login cookie. Keep in step with BASE in src/lib/base.ts.
  basePath: "/jinsi",
  // Lets a test build live beside a running `next dev` without overwriting its files.
  distDir: process.env.NEXT_DIST_DIR || ".next",
  serverExternalPackages: ["exceljs", "@prisma/client"],
  poweredByHeader: false,
  // When the main site forwards /jinsi to a separately hosted Jinsi (e.g. two Vercel projects),
  // list the main site's host here so form saves (server actions) from it are accepted.
  experimental: { serverActions: { allowedOrigins: (process.env.MAIN_SITE_HOSTS ?? "").split(",").map((h) => h.trim()).filter(Boolean) } },
  async headers() {
    return [{ source: "/:path*", headers: [
      { key: "X-Frame-Options", value: "DENY" },
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "Referrer-Policy", value: "same-origin" },
    ] }];
  },
};
