-- Bank letter for the salaries of a month: the bank's branch and the order of names, and the letter's own wording per month.
ALTER TABLE "SalaryWorker" ADD COLUMN "bankBranch" TEXT NOT NULL DEFAULT '';
ALTER TABLE "SalaryWorker" ADD COLUMN "sortOrder" INTEGER NOT NULL DEFAULT 0;

CREATE TABLE "SalaryLetter" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "bsYear" INTEGER NOT NULL,
    "bsMonth" INTEGER NOT NULL,
    "data" JSONB NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SalaryLetter_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "SalaryLetter_orgId_bsYear_bsMonth_key" ON "SalaryLetter"("orgId", "bsYear", "bsMonth");
