-- One login for Lekha and Jinsi Khata (apps/jinsi, tables in the "jinsi" schema of this database).
-- JINSI users work only in Jinsi Khata, with the Jinsi role in "jinsiRole"; the Lekha API refuses them.
ALTER TYPE "Role" ADD VALUE IF NOT EXISTS 'JINSI';
ALTER TABLE "User" ADD COLUMN "jinsiRole" TEXT;
-- A Jinsi role is given to JINSI users only, and every JINSI user has one.
-- (role is compared as text: a new enum value cannot be used in the transaction that adds it.)
ALTER TABLE "User" ADD CONSTRAINT "User_jinsiRole_check" CHECK (
  ("jinsiRole" IS NULL AND "role"::text <> 'JINSI')
  OR ("role"::text = 'JINSI' AND "jinsiRole" IN ('ADMIN', 'STOREKEEPER', 'REQUESTER', 'RECOMMENDER', 'APPROVER', 'FINANCE', 'AUDITOR'))
);
