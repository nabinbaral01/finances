-- Recycle bin. Adds tables and guards; no existing row is changed.
CREATE TABLE "RecycleBatch" (
  "id" TEXT NOT NULL, "officeId" TEXT NOT NULL, "all" BOOLEAN NOT NULL DEFAULT false, "deletedById" TEXT NOT NULL,
  "deletedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "issueMethod" "IssueMethod" NOT NULL, "counters" JSONB,
  CONSTRAINT "RecycleBatch_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "RecycleBatch_officeId_fkey" FOREIGN KEY ("officeId") REFERENCES "Office"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "RecycleBatch_deletedById_fkey" FOREIGN KEY ("deletedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "RecycleBatch_officeId_deletedAt_idx" ON "RecycleBatch"("officeId", "deletedAt");

CREATE TABLE "RecycleRecord" (
  "docId" TEXT NOT NULL, "batchId" TEXT NOT NULL, "group" INTEGER NOT NULL, "type" TEXT NOT NULL, "itemType" "ItemType" NOT NULL, "fyId" TEXT NOT NULL,
  "no" INTEGER, "date" DATE NOT NULL, "status" TEXT NOT NULL, "description" TEXT NOT NULL, "amount" DECIMAL(16,2),
  CONSTRAINT "RecycleRecord_pkey" PRIMARY KEY ("docId"),
  CONSTRAINT "RecycleRecord_batchId_fkey" FOREIGN KEY ("batchId") REFERENCES "RecycleBatch"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "RecycleRecord_fyId_fkey" FOREIGN KEY ("fyId") REFERENCES "FiscalYear"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "RecycleRecord_batchId_group_idx" ON "RecycleRecord"("batchId", "group");

-- One row per copied database row. JSONB keeps numerics exactly, never as floating point.
CREATE TABLE "RecycleRow" (
  "id" BIGSERIAL NOT NULL, "batchId" TEXT NOT NULL, "docId" TEXT NOT NULL, "tableName" TEXT NOT NULL, "rowId" TEXT NOT NULL, "data" JSONB NOT NULL,
  CONSTRAINT "RecycleRow_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "RecycleRow_batchId_fkey" FOREIGN KEY ("batchId") REFERENCES "RecycleBatch"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "RecycleRow_tableName_rowId_idx" ON "RecycleRow"("tableName", "rowId");
CREATE INDEX "RecycleRow_batchId_tableName_docId_idx" ON "RecycleRow"("batchId", "tableName", "docId");
CREATE INDEX "RecycleRow_item_idx" ON "RecycleRow" (("data"->>'itemId'));
CREATE INDEX "RecycleRow_supplier_idx" ON "RecycleRow" (("data"->>'supplierId'));

-- An inspection stays when one of its assets goes to the bin; these remember which asset it was.
ALTER TABLE "InspectionLine" ADD COLUMN "removedUnitId" TEXT, ADD COLUMN "removedUnitNo" TEXT;

-- A ledger row may leave the ledger only when an exact copy is already in the bin.
CREATE FUNCTION jinsi_ledger_delete_needs_copy() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "RecycleRow" r WHERE r."tableName" = 'LedgerEntry' AND r."rowId" = OLD."id"
      AND r."data" - '{balanceQty,balanceRate,balanceAmount}'::text[] = to_jsonb(OLD) - '{balanceQty,balanceRate,balanceAmount}'::text[])
  THEN RAISE EXCEPTION 'DELETE on "LedgerEntry" is not allowed'; END IF;
  RETURN OLD;
END $$;
DROP TRIGGER ledger_no_delete ON "LedgerEntry";
CREATE TRIGGER ledger_no_delete BEFORE DELETE ON "LedgerEntry" FOR EACH ROW EXECUTE FUNCTION jinsi_ledger_delete_needs_copy();

-- A copy in the bin cannot be edited, and can be removed only once its row is back in its table.
CREATE FUNCTION jinsi_recycle_row_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE back BOOLEAN;
BEGIN
  IF TG_OP = 'UPDATE' THEN RAISE EXCEPTION 'Recycle bin copies cannot be changed'; END IF;
  IF OLD."tableName" = 'LotState' THEN RETURN OLD; END IF;
  EXECUTE format('SELECT EXISTS (SELECT 1 FROM %I WHERE "id" = $1)', OLD."tableName") INTO back USING OLD."rowId";
  IF NOT back THEN RAISE EXCEPTION 'Recycle bin copies cannot be deleted before they are restored'; END IF;
  RETURN OLD;
END $$;
CREATE TRIGGER recycle_row_guard BEFORE UPDATE OR DELETE ON "RecycleRow" FOR EACH ROW EXECUTE FUNCTION jinsi_recycle_row_guard();

-- What the bin needs for a restore cannot be deleted permanently.
CREATE FUNCTION jinsi_needed_by_bin() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF (TG_TABLE_NAME = 'Item' AND EXISTS (SELECT 1 FROM "RecycleRow" WHERE "data"->>'itemId' = OLD."id"))
     OR (TG_TABLE_NAME = 'Supplier' AND EXISTS (SELECT 1 FROM "RecycleRow" WHERE "data"->>'supplierId' = OLD."id"))
  THEN RAISE EXCEPTION '% is used by a record in the recycle bin; hide it instead', TG_TABLE_NAME; END IF;
  RETURN OLD;
END $$;
CREATE TRIGGER item_needed_by_bin BEFORE DELETE ON "Item" FOR EACH ROW EXECUTE FUNCTION jinsi_needed_by_bin();
CREATE TRIGGER supplier_needed_by_bin BEFORE DELETE ON "Supplier" FOR EACH ROW EXECUTE FUNCTION jinsi_needed_by_bin();
