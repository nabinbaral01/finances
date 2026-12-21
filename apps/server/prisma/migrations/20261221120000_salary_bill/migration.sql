-- तलबी भरपाई: incentive and social security tax of each month, and each worker's usual incentive and allowance.
-- Salaries already entered keep their amounts (no tax is added to them).
ALTER TABLE "SalaryEntry" ADD COLUMN "incentive" BIGINT NOT NULL DEFAULT 0;
ALTER TABLE "SalaryEntry" ADD COLUMN "tax" BIGINT NOT NULL DEFAULT 0;
ALTER TABLE "SalaryWorker" ADD COLUMN "incentive" BIGINT NOT NULL DEFAULT 0;
ALTER TABLE "SalaryWorker" ADD COLUMN "allowance" BIGINT NOT NULL DEFAULT 0;
ALTER TABLE "SalaryWorker" ADD COLUMN "taxed" BOOLEAN NOT NULL DEFAULT true;
