-- रकम तथा जिन्सी बुझेको भरपाई (भेटी): a stand-alone register, linked to no stock, ledger or Lekha record.
CREATE TABLE "BhetiReceipt" (
    "id" TEXT NOT NULL,
    "officeId" TEXT NOT NULL,
    "fyStartYear" INTEGER NOT NULL,
    "no" INTEGER NOT NULL,
    "date" DATE NOT NULL,
    "fromDate" DATE NOT NULL,
    "toDate" DATE NOT NULL,
    "staffName" TEXT NOT NULL,
    "policeName" TEXT NOT NULL,
    "lines" JSONB NOT NULL,
    "note" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "BhetiReceipt_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "BhetiReceipt_officeId_fyStartYear_no_key" ON "BhetiReceipt"("officeId", "fyStartYear", "no");
CREATE INDEX "BhetiReceipt_officeId_date_idx" ON "BhetiReceipt"("officeId", "date");
ALTER TABLE "BhetiReceipt" ADD CONSTRAINT "BhetiReceipt_officeId_fkey" FOREIGN KEY ("officeId") REFERENCES "Office"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "BhetiReceipt" ADD CONSTRAINT "BhetiReceipt_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
