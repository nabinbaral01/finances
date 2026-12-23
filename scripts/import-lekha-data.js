// Moves every record of an existing Lekha system (vouchers, lines, payees, budget, balances, users, salary,
// audit log …) into this combined system's database, exactly as they are.
//
//   SOURCE_DATABASE_URL=<old Lekha database> TARGET_DATABASE_URL=<this system's database> node scripts/import-lekha-data.js
//       compares the two and changes nothing
//   … node scripts/import-lekha-data.js --apply
//       replaces this system's Lekha data with the old one's, in one transaction (all or nothing)
//
// The source is only read. Rows are copied inside PostgreSQL as JSON text, so amounts (BIGINT paisa) never pass
// through JavaScript numbers; the audit log is copied with its hashes, so its tamper check stays intact.
// Login sessions are not copied (everyone signs in again). Jinsi Khata's tables (schema "jinsi") are emptied
// with --apply, because their users and office belong to the old organisation's ids; Jinsi then makes its
// office again from the real organisation on the first visit. Use it only while Jinsi holds no real data.
const { PrismaClient } = require('@prisma/client');

const apply = process.argv.includes('--apply');
const SOURCE = process.env.SOURCE_DATABASE_URL;
const TARGET = process.env.TARGET_DATABASE_URL;
if (!SOURCE || !TARGET) {
  console.error('Set SOURCE_DATABASE_URL (old Lekha) and TARGET_DATABASE_URL (this system). Use direct (unpooled) URLs.');
  process.exit(1);
}
if (SOURCE === TARGET) {
  console.error('Source and target are the same database.');
  process.exit(1);
}
const SKIP = new Set(['_prisma_migrations', 'Session']); // never copied
const q = (name) => `"${name.replace(/"/g, '""')}"`;

const tables = async (db) =>
  (await db.$queryRawUnsafe(`SELECT table_name AS t FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE' ORDER BY 1`)).map((r) => r.t);
const columns = async (db, t) =>
  (await db.$queryRawUnsafe(`SELECT column_name AS c FROM information_schema.columns WHERE table_schema = 'public' AND table_name = $1 ORDER BY ordinal_position`, t)).map((r) => r.c);
const count = async (db, t) => Number((await db.$queryRawUnsafe(`SELECT count(*)::bigint AS n FROM public.${q(t)}`))[0].n);

/** Parents before children, from the target's foreign keys. */
async function loadOrder(db, names) {
  const fks = await db.$queryRawUnsafe(`
    SELECT c.relname AS child, p.relname AS parent FROM pg_constraint k
    JOIN pg_class c ON c.oid = k.conrelid JOIN pg_class p ON p.oid = k.confrelid JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE k.contype = 'f' AND n.nspname = 'public'`);
  const deps = new Map(names.map((t) => [t, new Set()]));
  for (const { child, parent } of fks) if (deps.has(child) && deps.has(parent) && child !== parent) deps.get(child).add(parent);
  const out = [], seen = new Set();
  const visit = (t, path = new Set()) => {
    if (seen.has(t)) return;
    if (path.has(t)) throw new Error(`Foreign-key cycle at ${t}`);
    path.add(t);
    for (const p of deps.get(t)) visit(p, path);
    seen.add(t);
    out.push(t);
  };
  names.forEach((t) => visit(t));
  return out;
}

(async () => {
  const src = new PrismaClient({ datasourceUrl: SOURCE });
  const dst = new PrismaClient({ datasourceUrl: TARGET });
  try {
    // 1. The source must be a Lekha database no newer than this system.
    const srcTables = await tables(src), dstTables = await tables(dst);
    if (!srcTables.includes('Voucher') || !srcTables.includes('Organization')) throw new Error('The source is not a Lekha database (no Voucher/Organization table).');
    const done = async (db) => (await db.$queryRawUnsafe(`SELECT migration_name AS m FROM public."_prisma_migrations" WHERE finished_at IS NOT NULL`)).map((r) => r.m);
    const srcMig = await done(src), dstMig = new Set(await done(dst));
    const ahead = srcMig.filter((m) => !dstMig.has(m));
    if (ahead.length) throw new Error(`The source has migrations this system does not have: ${ahead.join(', ')}. Update this system first.`);
    const missing = srcTables.filter((t) => !SKIP.has(t) && !dstTables.includes(t));
    if (missing.length) throw new Error(`Tables only in the source: ${missing.join(', ')}`);

    // 2. What would move.
    const copy = srcTables.filter((t) => !SKIP.has(t));
    console.log('Table                        source   target now');
    for (const t of copy) console.log(`${t.padEnd(28)} ${String(await count(src, t)).padStart(7)} ${String(await count(dst, t)).padStart(10)}`);
    const [org] = await src.$queryRawUnsafe(`SELECT "nameNe", "code" FROM public."Organization" ORDER BY "createdAt" LIMIT 1`);
    const [money] = await src.$queryRawUnsafe(`SELECT count(*)::bigint AS n, COALESCE(SUM("totalAmount"), 0)::text AS total FROM public."Voucher" WHERE status = 'APPROVED'`);
    console.log(`\nSource organisation: ${org?.nameNe} (${org?.code}); approved vouchers: ${money.n}, total ${money.total} paisa`);
    if (!apply) {
      console.log('\nNothing changed. Run again with --apply to replace this system\'s Lekha data with the source\'s.');
      return;
    }

    // 3. Replace, in one transaction on the target.
    const order = await loadOrder(dst, copy);
    const jinsi = (await dst.$queryRawUnsafe(`SELECT table_name AS t FROM information_schema.tables WHERE table_schema = 'jinsi' AND table_type = 'BASE TABLE' AND table_name <> '_prisma_migrations'`)).map((r) => r.t);
    await dst.$transaction(async (tx) => {
      const lekhaOwn = dstTables.filter((t) => t !== '_prisma_migrations');
      // The audit log refuses deletes and truncation by trigger: lifted for this load only, inside the transaction.
      await tx.$executeRawUnsafe(`ALTER TABLE public."AuditLog" DISABLE TRIGGER USER`);
      await tx.$executeRawUnsafe(`TRUNCATE ${lekhaOwn.map((t) => `public.${q(t)}`).join(', ')} CASCADE`);
      if (jinsi.length) {
        for (const t of jinsi) await tx.$executeRawUnsafe(`ALTER TABLE jinsi.${q(t)} DISABLE TRIGGER USER`);
        await tx.$executeRawUnsafe(`TRUNCATE ${jinsi.map((t) => `jinsi.${q(t)}`).join(', ')} CASCADE`);
        for (const t of jinsi) await tx.$executeRawUnsafe(`ALTER TABLE jinsi.${q(t)} ENABLE TRIGGER USER`);
      }
      for (const t of order) {
        const dstCols = new Set(await columns(tx, t));
        const srcCols = (await columns(src, t)).filter((c) => dstCols.has(c));
        const cols = srcCols.map(q).join(', ');
        // JSON columns travel as their exact text: a JSON null must stay a JSON null, not become SQL NULL
        // (the audit log's hashes cover them).
        const jsonCols = new Set((await src.$queryRawUnsafe(`SELECT column_name AS c FROM information_schema.columns WHERE table_schema = 'public' AND table_name = $1 AND data_type IN ('json', 'jsonb')`, t)).map((r) => r.c));
        const out = srcCols.map((c) => (jsonCols.has(c) ? `${q(c)}::text AS ${q(c)}` : q(c))).join(', ');
        const back = srcCols.map((c) => (jsonCols.has(c) ? `(e->>'${c}')::jsonb` : `r.${q(c)}`)).join(', ');
        const total = await count(src, t);
        for (let off = 0; off < total; off += 1000) {
          // ctid order is stable while the source is not being written; the row count check below catches anything else.
          const [{ j }] = await src.$queryRawUnsafe(`SELECT COALESCE(json_agg(x), '[]')::text AS j FROM (SELECT ${out} FROM public.${q(t)} ORDER BY ctid LIMIT 1000 OFFSET ${off}) x`);
          await tx.$executeRawUnsafe(`INSERT INTO public.${q(t)} (${cols}) SELECT ${back} FROM json_array_elements($1::json) e, LATERAL json_populate_record(NULL::public.${q(t)}, e) r`, j);
        }
        const got = await count(tx, t);
        if (got !== total) throw new Error(`${t}: copied ${got} of ${total} rows`);
        console.log(`copied ${t}: ${got}`);
      }
      await tx.$executeRawUnsafe(`ALTER TABLE public."AuditLog" ENABLE TRIGGER USER`);
      // Number sequences carry on after the copied rows.
      const seqs = await tx.$queryRawUnsafe(`
        SELECT c.table_name AS t, c.column_name AS c, pg_get_serial_sequence('public.' || quote_ident(c.table_name), c.column_name) AS s
        FROM information_schema.columns c WHERE c.table_schema = 'public' AND c.column_default LIKE 'nextval(%'`);
      for (const { t, c, s } of seqs) if (s) await tx.$executeRawUnsafe(`SELECT setval('${s}', COALESCE((SELECT MAX(${q(c)}) FROM public.${q(t)}), 0) + 1, false)`);
      // The money must be the same to the paisa.
      const [after] = await tx.$queryRawUnsafe(`SELECT count(*)::bigint AS n, COALESCE(SUM("totalAmount"), 0)::text AS total FROM public."Voucher" WHERE status = 'APPROVED'`);
      if (String(after.n) !== String(money.n) || after.total !== money.total) throw new Error(`Approved vouchers differ after copy: ${after.n}/${after.total} vs ${money.n}/${money.total}`);
    }, { timeout: 600000, maxWait: 60000 });
    console.log(`\nDone: approved vouchers ${money.n}, total ${money.total} paisa, same as the source. Users sign in with their old passwords.`);
  } catch (e) {
    console.error(`\nNot done (nothing changed): ${e.message}`);
    process.exitCode = 1;
  } finally {
    await src.$disconnect();
    await dst.$disconnect();
  }
})();
