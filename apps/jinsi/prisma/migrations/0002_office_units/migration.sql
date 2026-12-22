-- The office's own list of units. NULL keeps the standard list.
ALTER TABLE "Office" ADD COLUMN "unitNames" JSONB;
