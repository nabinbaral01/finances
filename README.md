# पाथीभरा लेखा प्रणाली — Pathibhara Accounting System

Government cash-basis accounting (म.ले.प. Form 203, Bank-Cash Book, Budget Statement, TDS) for
पाथीभरा क्षेत्र विकास समिति, ताप्लेजुङ. One voucher entry drives every book: books are always
computed from approved voucher lines, never typed twice and never stored separately.

## Lekha + जिन्सी खाता: one system

This repository holds two systems that work as one website, with one database and one login:

| Address | System | Code |
|---|---|---|
| `http://<pc>:3000/` | लेखा (accounts) | `apps/server`, `apps/web`, `packages/core` |
| `http://<pc>:3000/jinsi/` | जिन्सी खाता (store and stock ledger) | `apps/jinsi` (Next.js), see [apps/jinsi/README.md](apps/jinsi/README.md) |

**Users and roles.** All users are kept in one list: एडमिन → प्रयोगकर्ता in Lekha, open only to the main admin.

| Lekha role | Lekha | Jinsi Khata |
|---|---|---|
| `SUPER_ADMIN`, प्रमुख (main admin, लेखा प्रमुख) | everything | Jinsi एडमिन, with a "लेखा प्रणाली" switch back |
| `ACCOUNTANT`, `AUDITOR` | as before | no access |
| `JINSI`, जिन्सी खाता मात्र | **no access**: every Lekha API call answers 403 `JINSI_ONLY`, and the Lekha screens send them to `/jinsi/` | the जिन्सी भूमिका chosen for them (स्टोरकिपर, माग गर्ने, सिफारिस, स्वीकृत, आर्थिक प्रशासन, लेखापरीक्षक or एडमिन) |

A Jinsi-only user is never shown a link, menu or page of the Lekha system. Changing a user's role signs them out, so they come back into the right system.

**Budget and payment between the two (posting unchanged).** Budget, bank and expense heads stay separate. Jinsi Khata sees the budget (स्वीकृत, रोक्का, खर्च, बाँकी), never the bank.

| Step | Where | What happens |
|---|---|---|
| १. माग फाराम | Jinsi | no money is involved |
| २. खरिद आदेश स्वीकृत | Jinsi | the order names a कोष (one of Lekha's 4 funds) and a खर्च शीर्षक from Lekha's list. On approval its **total with VAT is held** (बजेट रोक्का, `BudgetReservation`). Approval is refused when the head's बाँकी is short, or when a पूँजीगत head is paid from a चालु fund |
| ३. दाखिला | Jinsi | stock posting, as before |
| ४. भुक्तानी सिफारिस स्वीकृत | Jinsi | sent to Lekha (`PaymentRequest`); the bank is not touched |
| ५. लेखा जाँच | Lekha | the inbox (top bar → जिन्सी सिफारिस) shows it, and **भौचर बनाउनुहोस्** makes a draft payment voucher with head, payee (by PAN or name), bill and amount. The accountant checks it and finalises it |
| ६. भुक्तानी | Lekha | the voucher posts like every other. Only then is the expense booked and the bank goes down, and the order's रोक्का turns into खर्च |

- **One rule.** बाँकी = स्वीकृत − रोक्का − खर्च, defined once in the database view `BudgetStatus`. Lekha's report, Jinsi's बजेट स्थिति page, the check on order approval, and Lekha's own check when any voucher is approved all apply it, so the same rupees cannot be spent from both sides. Order approval waits on Lekha's approval lock.
- **Hold used = derived, not stored.** What a रोक्का has used is always computed from the approved vouchers made from its सिफारिस, so it stays right after corrections and recycle-bin restores.
- **Reversals.** Reversing an approved order (or moving it to the recycle bin) frees its रोक्का; restoring it holds the budget again, checked. Reversing a सिफारिस takes it back from Lekha, but only while Lekha has made no voucher from it. The main admin can free what is left of a रोक्का in Lekha, with a reason, and it is logged.

**How it fits together.**
- **One database.** Lekha's tables stay in the `public` schema, exactly as before, so an existing Lekha database is not moved. Jinsi's tables live in the `jinsi` schema of the same database: Jinsi uses `DATABASE_URL` with `?schema=jinsi`. Every Jinsi transaction and trigger is pinned to that schema, so Jinsi's SQL can never touch a Lekha table, even where both have a table of the same name (`User`, `FiscalYear`, `AuditLog`).
- **One login.** Lekha signs users in and sets its session cookie (`pa_session`). Jinsi reads that session from the shared database (`apps/jinsi/src/lib/lekha.ts`), and on a user's first visit it creates their Jinsi user row, linked by `lekhaUserId`. When the Jinsi office does not exist yet, it is created from Lekha's organisation, with the current fiscal year.
- **One address.** The Lekha server forwards `/jinsi/*` to Jinsi (`JINSI_URL`, set by `scripts/start-all.js`). Jinsi listens on `127.0.0.1:3001` only.

```bash
npm install && npm run install:jinsi     # two installs: Jinsi keeps its own node_modules
npm run build:all                        # core, Lekha web + server, Jinsi
npm run db:migrate                       # Lekha (public schema), then Jinsi (jinsi schema)
npm start                                # http://localhost:3000 and http://localhost:3000/jinsi/
npm run dev                              # the same without building (ts-node + next dev)
npm test && npm run test:jinsi           # Lekha tests; Jinsi unit + database tests (needs db:dev running)
```

Demo logins (`npm run db:seed:demo -w @pa/server`): `admin/Admin12345` (main admin, both systems), `lekha/Lekha12345`, `auditor/Audit12345` (Lekha only), and `jinsi/Jinsi12345` (Jinsi Khata only, स्टोरकिपर).

**Vercel (live).** Two projects, one Neon database (`finances-db`, Singapore), connected to both:

| Project | Folder | Address |
|---|---|---|
| `finances` | repository root (Lekha API + web) | https://finances-lovat-gamma.vercel.app, which users open |
| `finances-jinsi` | `apps/jinsi` | https://finances-jinsi.vercel.app, reached through the main address at `/jinsi` |

- **Shared login.** The main `vercel.json` forwards `/jinsi` to the Jinsi project, so both share one address and one login cookie. The Jinsi project has `MAIN_SITE_HOSTS` set to the main host, so form saves forwarded from it are accepted.
- **Build.** The main build migrates Lekha (`public` schema) and loads the demo data. Its logins come from the `DEMO_*_PASSWORD` variables, never the well-known defaults. The Jinsi build migrates the `jinsi` schema.
- **Deploying.** Run `vercel deploy --prod` in the repository root (main) and in `apps/jinsi` (Jinsi). If the Jinsi address ever changes, change it in `vercel.json`.

## Layout

| Path | What |
|---|---|
| `packages/core` | Shared accounting core: integer-paisa money, TDS engine, Bikram Sambat calendar, amount-in-words, voucher rules. Used by both server and browser so previews match the server exactly. |
| `apps/server` | NestJS + Prisma + PostgreSQL API. Also serves the built web app, and forwards `/jinsi` to Jinsi Khata. |
| `apps/web` | React + TypeScript + Tailwind UI (नेपाली / English, light/dark, offline fonts). |
| `apps/jinsi` | जिन्सी खाता: Next.js + Prisma app, served at `/jinsi`. It has its own `node_modules` and is not an npm workspace, so the two Prisma clients stay apart. |

## Development

Requires Node.js 22+ (tested on 24). No PostgreSQL install is needed for development; `embedded-postgres` runs a real PostgreSQL.

```bash
npm install
npm run build:core
copy apps\server\.env.example apps\server\.env   # first time only (cp on macOS/Linux)
cd apps/server
npm run db:dev            # terminal 1: starts PostgreSQL on :5544 (UTF8)
npx prisma migrate deploy
npm run db:seed:demo      # DEMO data: admin/Admin12345, lekha/Lekha12345, auditor/Audit12345
npm run start:dev         # terminal 2: API on :3000
cd ../web && npm run dev  # terminal 3: UI on :5173 (proxies /api)
```

Tests (fresh database every run):

```bash
npm test                  # from repo root: core unit tests + server end-to-end acceptance tests
```

## Office installation (LAN)

1. On the server PC install PostgreSQL 16+ and create the database **with UTF8 encoding**
   (`CREATE DATABASE pathibhara ENCODING 'UTF8' TEMPLATE template0;`). The server refuses to start on a non-UTF8 database, because Devanagari text would be corrupted.
2. Set `apps/server/.env`: `DATABASE_URL=postgresql://USER:PASS@localhost:5432/pathibhara`.
3. `npm install && npm run build:core && npm run build -w @pa/web && npm run build -w @pa/server`
4. `cd apps/server && npx prisma migrate deploy && npm run db:seed` (prints a one-time Super Admin password).
5. `npm start` → the other office PCs open `http://<server-pc-name>:3000`.

## Public demo link (cloud, Render)

`render.yaml` deploys the whole system (website + PostgreSQL) to Render's Singapore region, giving a permanent link such as `https://pathibhara-accounts.onrender.com` that works when the office PC is off.

1. Push this repository to GitHub (private repository is fine).
2. On https://render.com sign in with GitHub → **New → Blueprint** → choose the repository → Render reads `render.yaml`.
3. Type the three passwords it asks for (`DEMO_ADMIN_PASSWORD`, `DEMO_LEKHA_PASSWORD`, `DEMO_AUDITOR_PASSWORD`; ≥ 8 characters, letters and digits) → **Apply**.
4. After the first build (~5–10 min) the link is shown at the top of the service page. Users: `admin`, `lekha`, `auditor` with those passwords.

Free plan limits: the site sleeps after ~15 minutes without visitors (next visit takes about a minute to wake), and the free database expires after 30 days. For real office accounts use the LAN installation above or a paid plan.

## Accounting rules enforced (server-side, re-validated on every save)

- Money is BIGINT paisa end-to-end; exact decimal strings over JSON; no floating point anywhere.
- Dr = Cr on every voucher (also a DB CHECK that amounts are positive and gross − TDS = net).
- Budget overspend blocked; Super Admin may override with a written reason (logged).
- Shared bank account can never go negative (checked across all 4 funds).
- Voucher numbers: assigned on approval, sequential per fund + fiscal year, gap-free, approvals in date order. The starting number can be set once when moving from paper books.
- Capital heads only in पूँजीगत funds, recurrent heads only in चालु funds.
- Dates must be in an open fiscal year and in an unlocked month.
- PAN must be 9 digits; bank account required for EFT; VAT may be ticked only for VAT-registered payees; duplicate bill/amount needs explicit confirmation; TDS override/exemption needs a reason.
- Audit log is append-only (DB trigger blocks UPDATE/DELETE/TRUNCATE) and hash-chained (tamper check in the UI).

## Status (delivery plan §13)

| Phase | Status |
|---|---|
| 1. Schema, master data, roles/login, audit trail | Done |
| 2. Home navigation (आन्तरिक/अनुदान → पूँजीगत/चालु) | Done |
| 3. Voucher entry (Form 203) + tax engine + approval workflow | Done |
| 4. Bank-Cash Book + Budget Statement + print | Done (browser print / Save as PDF; Excel export pending) |
| 5. Advance (पेस्की), TDS register by payee & IRD monthly report, bank reconciliation, trial balance, other reports | TDS pending + कर जम्मा done; others pending |
| 6. Dashboard | Per-fund and home dashboards done; charts pending |
| 7. Bilingual polish, backup/restore, licensing | Bilingual done; backup/restore and licensing pending |
| 8. Acceptance tests | All client figures in §12 pass |

**Must be verified before go-live:** expense-head economic codes and activity numbers (seeded provisionally) and all TDS rates (verify with a Chartered Accountant).
