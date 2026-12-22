# जिन्सी खाता

Web app that replaces the paper म.ले.प. जिन्सी forms for Nepali federal, provincial and local offices.
Next.js 15 (App Router), TypeScript, Tailwind CSS, Prisma, PostgreSQL.

It is part of the Lekha system in this repository (see the [main README](../../README.md)):

- **Address.** Served at `/jinsi` (`basePath`) on the Lekha site. The Lekha server forwards `/jinsi/*` here.
- **Login.** Lekha's login (`src/lib/lekha.ts`). Jinsi has no password table or login form of its own.
- **Users.** Users and roles are kept in Lekha's एडमिन → प्रयोगकर्ता, by the main admin. The Lekha `SUPER_ADMIN` is Jinsi एडमिन. A Lekha user with role `JINSI` (जिन्सी खाता मात्र) gets the Jinsi role chosen for them and never sees Lekha. `ACCOUNTANT` and `AUDITOR` cannot open Jinsi. Here an admin sets only each user's शाखा.
- **Database.** Lekha's database (`DATABASE_URL`), with Jinsi's tables in the `jinsi` schema (`scripts/db-url.mjs`). Lekha's tables stay in `public`.

## Run it on your computer

From the main folder (Node.js 22 or newer; PostgreSQL is included, no Docker):

```bash
npm install && npm run install:jinsi
copy apps\server\.env.example apps\server\.env      # first time only (cp on macOS/Linux)
cd apps/server && npm run db:dev                     # terminal 1: PostgreSQL on 5544, leave it open
# terminal 2, main folder:
npm run build:core && npm run db:migrate             # Lekha (public) and Jinsi (jinsi schema)
npm run db:seed:demo -w @pa/server                   # Lekha demo logins, incl. jinsi/Jinsi12345
npm run db:seed --prefix apps/jinsi                  # optional: a demo office with items and one full cycle
npm run dev                                          # http://localhost:3000 and http://localhost:3000/jinsi/
```

Sign in at `http://localhost:3000` as `admin` / `Admin12345` (main admin: Lekha, plus Jinsi via the "जिन्सी खाता" button) or `jinsi` / `Jinsi12345` (Jinsi Khata only). Without the demo seed, the Jinsi office is created from Lekha's organisation on the first visit.

## Deploy

The Lekha deployments (office LAN, Render) start Jinsi with it: see the main README. For Vercel, make a second project with Root Directory `apps/jinsi`, and set the same `DATABASE_URL` and `DIRECT_URL` as Lekha, plus `MAIN_SITE_HOSTS`. Then add the `/jinsi` rewrite to the main `vercel.json` (details in the main README). The build runs `prisma migrate deploy` in the `jinsi` schema. Do not run `db:seed` on a live database: it makes demo data.

Turn on automatic backups in Neon or Supabase before entering real records.

## Accounting treatment

| Topic | Rule |
|---|---|
| परल मूल्य | Price + VAT + share of other costs. VAT can be left out in सेटिङ |
| Shared costs (ढुवानी) | Split by item value; by quantity if all goods were free |
| Issue rate | FIFO. One issue across two lots becomes two ledger rows. Weighted average is a setting, changeable only before the year's first transaction |
| Amounts and rates | Amounts have 2 decimals and are authoritative. Rates keep 4 decimals, and the last issue from a lot takes its exact remaining amount |
| Corrections | Approved documents are locked. A reversal adds equal negative rows and needs a reason |
| Document numbers | One series per form and fiscal year, shared by खप्ने and खर्च हुने. Drafts are cancelled, never deleted, so no number goes missing |
| Back-dated entries | Allowed within the open year. Later balances are recalculated, and the entry is refused if any balance would go negative |
| Fiscal year | One open year per office. Closing needs असार मसान्त to have passed and no pending documents, and cannot be undone |
| Asset custody (जिम्मा) | Recorded per unit with history. It does not post to the ledger, because ownership does not change |

PostgreSQL itself also refuses negative balances, edits to posted ledger figures, and any change to the audit log.

## Who does what

| Role | Can do |
|---|---|
| माग गर्ने कर्मचारी | Create and see their own माग फाराम |
| स्टोरकिपर | Prepare all forms, check stock, assign assets, run निरीक्षण |
| सिफारिस गर्ने | Recommend or send back |
| आर्थिक प्रशासन | Confirm budget on खरिद आदेश, prepare भुक्तानी सिफारिस |
| स्वीकृत गर्ने | Approve, send back, cancel, reverse |
| एडमिन | Everything: all forms and every approval step, plus settings, शाखा of users, items, year-end close, audit log (users themselves are added in Lekha) |
| लेखापरीक्षक | See and export everything |

Nobody except an एडमिन can approve, recommend or reverse a document they prepared. The audit log records each step an admin takes.

## Recycle bin

An admin can delete one form, ticked forms, or every form of the open year (सेटिङ, asks for the password). `src/lib/services/recycle.ts` copies every affected row as JSONB, undoes its effect on stock and assets, and can put it back exactly. Forms that depend on each other, or used each other's stock, move together. Opening-stock दाखिला stay on "delete all". The database lets a ledger row go only if its copy is in the bin, and lets a copy go only once its row is back. A migration that adds a required column to a copied table must also fill it in `RecycleRow.data`.

## Tests

```bash
npm test            # ledger arithmetic, dates, number formats
npm run test:db     # full workflow against a separate database (needs Lekha's db:dev on 5544)
npm run test:e2e    # clicks through Lekha + Jinsi in Chrome (needs db:dev, npm run build:all and Chrome)
```

## Where things are

```
prisma/schema.prisma          data model (jinsi schema)
src/lib/lekha.ts              shared login with Lekha, user link, first-visit office
src/lib/ledger/math.ts        balance, FIFO and cost arithmetic (no database)
src/lib/services/posting.ts   the only code that writes ledger rows, lots and asset units
src/lib/services/documents.ts numbering, checks, approval, reversal
src/lib/services/admin.ts     year-end close, custody, physical verification
src/lib/docs/config.ts        fields and columns of every form, default form numbers
src/components/paper/         printed forms
src/lib/i18n/                 ne.ts and en.ts; NEXT_PUBLIC_LOCALE=en switches menu and field labels
```
