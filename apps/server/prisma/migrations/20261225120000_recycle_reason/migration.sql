-- One voucher can be deleted (to the recycle bin) with a reason; the reason stays with it in the bin.
ALTER TABLE "RecycleBatch" ADD COLUMN "reason" TEXT NOT NULL DEFAULT '';
