-- One sign-in with the Lekha system: each Jinsi user row may belong to a Lekha login.
ALTER TABLE "User" ADD COLUMN "lekhaUserId" TEXT;
CREATE UNIQUE INDEX "User_lekhaUserId_key" ON "User"("lekhaUserId");

-- The database is shared with Lekha, whose tables sit in public under some of the same names
-- ("User", "FiscalYear", "AuditLog", "RecycleBatch"). Pin every Jinsi trigger function to the
-- schema it was created in, so it can never look at a Lekha table, whatever connection runs it.
ALTER FUNCTION jinsi_forbid_change() SET search_path FROM CURRENT;
ALTER FUNCTION jinsi_ledger_balance_only() SET search_path FROM CURRENT;
ALTER FUNCTION jinsi_ledger_delete_needs_copy() SET search_path FROM CURRENT;
ALTER FUNCTION jinsi_recycle_row_guard() SET search_path FROM CURRENT;
ALTER FUNCTION jinsi_needed_by_bin() SET search_path FROM CURRENT;
