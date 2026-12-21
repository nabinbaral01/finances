# जिन्सी खाता

Web app that replaces the paper म.ले.प. जिन्सी forms for Nepali federal, provincial and local offices.
Next.js 15 (App Router), TypeScript, Tailwind CSS, Prisma, PostgreSQL, NextAuth.

## Run it on your computer

Needs Node.js 20 or newer. PostgreSQL is included for local use, so Docker is not required.

```bash
npm install
cp .env.example .env        # then set NEXTAUTH_SECRET
npm run db:local            # terminal 1: starts PostgreSQL on port 5599, leave it open
npm run db:migrate          # terminal 2
npm run db:seed             # demo office, items and one full cycle
npm run dev                 # http://localhost:3000
```

Demo sign-ins (password `Jinsi@12345` for all):

| Email | Role |
|---|---|
| `staff@jinsi.local` | माग गर्ने कर्मचारी |
| `store@jinsi.local` | स्टोरकिपर |
| `recommend@jinsi.local` | सिफारिस गर्ने |
| `finance@jinsi.local` | आर्थिक प्रशासन |
| `approve@jinsi.local` | स्वीकृत गर्ने |
| `admin@jinsi.local` | एडमिन |
| `audit@jinsi.local` | लेखापरीक्षक (read-only) |

## Deploy on Vercel

1. **Create the database.** Make a PostgreSQL project on [Neon](https://neon.tech) or [Supabase](https://supabase.com) and copy its connection strings. You need the pooled one for the app and the direct one for migrations.
2. **Push the code to GitHub.**
   ```bash
   git init && git add . && git commit -m "Jinsi Khata"
   git remote add origin https://github.com/<you>/<repo>.git
   git push -u origin main
   ```
3. **Import it in Vercel:** Add New → Project → choose the repository. Keep the detected settings.
4. **Add environment variables** before the first deploy:

   | Name | Value |
   |---|---|
   | `DATABASE_URL` | pooled connection string. On Supabase's port 6543 pooler, add `?pgbouncer=true` |
   | `DIRECT_URL` | direct connection string, used only for migrations |
   | `NEXTAUTH_SECRET` | output of `openssl rand -base64 32` |
   | `NEXTAUTH_URL` | your site address, e.g. `https://jinsi.vercel.app` |

5. **Deploy.** The build runs `prisma migrate deploy`, so the tables are created for you. For Preview deployments, set a different `DATABASE_URL`, otherwise they migrate the live database.
6. **Create your office and first admin.** Run this once from your computer:
   ```bash
   DATABASE_URL="<direct string>" OFFICE_NAME="…" OFFICE_CODE="…" \
   ADMIN_NAME="…" ADMIN_EMAIL="…" ADMIN_PASSWORD="…" npm run setup
   ```
   Do not run `db:seed` on a live database: its passwords are public.
7. **Sign in as the admin.** Fill in सेटिङ, add users, then add items in सामान सूची. Enter existing stock as a दाखिला with source **शुरु मौज्दात (अ.ल्या.)**.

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
| एडमिन | Everything: all forms and every approval step, plus settings, users, items, year-end close, audit log |
| लेखापरीक्षक | See and export everything |

Nobody except an एडमिन can approve, recommend or reverse a document they prepared. The audit log records each step an admin takes.

## Recycle bin

An admin can delete one form, ticked forms, or every form of the open year (सेटिङ, asks for the password). `src/lib/services/recycle.ts` copies every affected row as JSONB, undoes its effect on stock and assets, and can put it back exactly. Forms that depend on each other, or used each other's stock, move together. Opening-stock दाखिला stay on "delete all". The database lets a ledger row go only if its copy is in the bin, and lets a copy go only once its row is back. A migration that adds a required column to a copied table must also fill it in `RecycleRow.data`.

## Tests

```bash
npm test            # ledger arithmetic, dates, number formats
npm run test:db     # full workflow against a separate database (needs db:local)
npm run test:e2e    # clicks through the app in Chrome (needs db:local and Chrome)
```

## Where things are

```
prisma/schema.prisma          data model
src/lib/ledger/math.ts        balance, FIFO and cost arithmetic (no database)
src/lib/services/posting.ts   the only code that writes ledger rows, lots and asset units
src/lib/services/documents.ts numbering, checks, approval, reversal
src/lib/services/admin.ts     year-end close, custody, physical verification
src/lib/docs/config.ts        fields and columns of every form, default form numbers
src/components/paper/         printed forms
src/lib/i18n/                 ne.ts and en.ts; NEXT_PUBLIC_LOCALE=en switches menu and field labels
```
