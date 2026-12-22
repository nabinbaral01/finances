-- बजेट रोक्का and भुक्तानी सिफारिस from Jinsi Khata (apps/jinsi). Posting is unchanged: books still come only
-- from approved vouchers. These tables only hold budget for approved purchase orders, and hand payment
-- recommendations over to the accountant.

-- AlterTable
ALTER TABLE "Voucher" ADD COLUMN     "paymentRequestId" TEXT;

-- CreateTable
CREATE TABLE "BudgetReservation" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "fiscalYearId" TEXT NOT NULL,
    "fundId" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "amount" BIGINT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "sourceId" TEXT NOT NULL,
    "sourceNo" INTEGER NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "createdBy" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "releasedAt" TIMESTAMP(3),
    "releasedBy" TEXT,
    "releaseReason" TEXT,

    CONSTRAINT "BudgetReservation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PaymentRequest" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "fundId" TEXT NOT NULL,
    "accountId" TEXT,
    "expenseCode" TEXT NOT NULL DEFAULT '',
    "activityNo" TEXT NOT NULL DEFAULT '',
    "reservationId" TEXT,
    "sourceId" TEXT NOT NULL,
    "sourceNo" INTEGER NOT NULL,
    "orderNo" INTEGER,
    "dateAd" DATE NOT NULL,
    "vendorName" TEXT NOT NULL,
    "vendorPan" TEXT NOT NULL DEFAULT '',
    "billNo" TEXT NOT NULL DEFAULT '',
    "billDateAd" DATE,
    "vatIncluded" BOOLEAN NOT NULL DEFAULT false,
    "amount" BIGINT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "createdBy" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "withdrawnAt" TIMESTAMP(3),

    CONSTRAINT "PaymentRequest_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "BudgetReservation_sourceId_key" ON "BudgetReservation"("sourceId");

-- CreateIndex
CREATE INDEX "BudgetReservation_fiscalYearId_fundId_accountId_status_idx" ON "BudgetReservation"("fiscalYearId", "fundId", "accountId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "PaymentRequest_sourceId_key" ON "PaymentRequest"("sourceId");

-- CreateIndex
CREATE INDEX "PaymentRequest_orgId_status_idx" ON "PaymentRequest"("orgId", "status");

-- CreateIndex
CREATE INDEX "Voucher_paymentRequestId_idx" ON "Voucher"("paymentRequestId");


ALTER TABLE "BudgetReservation" ADD CONSTRAINT "BudgetReservation_amount_check" CHECK ("amount" > 0);
ALTER TABLE "BudgetReservation" ADD CONSTRAINT "BudgetReservation_status_check" CHECK ("status" IN ('OPEN', 'RELEASED'));
ALTER TABLE "PaymentRequest" ADD CONSTRAINT "PaymentRequest_amount_check" CHECK ("amount" > 0);
ALTER TABLE "PaymentRequest" ADD CONSTRAINT "PaymentRequest_status_check" CHECK ("status" IN ('PENDING', 'WITHDRAWN'));

-- बजेट स्थिति per fiscal year, fund and expense head, in paisa:
--   approved  = SUM of budget entries (विनियोजन, रकमान्तर, थप, घट)
--   spent     = expense of APPROVED vouchers (as in every book)
--   reserved  = open रोक्का, less what approved vouchers made from its payment requests have used of it
--   available = approved − reserved − spent
-- The one definition used by Lekha's report and by Jinsi Khata (display and the check when an order is approved).
-- Lekha's own check on voucher approval (vouchers.service.ts) applies the same rule in code.
CREATE VIEW "BudgetStatus" AS
WITH alloc AS (
  SELECT "fiscalYearId", "fundId", "accountId", SUM("amount") AS amt FROM "BudgetEntry" GROUP BY 1, 2, 3
), spent AS (
  SELECT v."fiscalYearId", v."fundId", l."accountId", SUM(CASE WHEN l."side" = 'DR' THEN l."amount" ELSE -l."amount" END) AS amt
  FROM "VoucherLine" l JOIN "Voucher" v ON v."id" = l."voucherId"
  WHERE v."status" = 'APPROVED' AND l."accountKind" = 'EXPENSE'
  GROUP BY 1, 2, 3
), held AS (
  SELECT r."fiscalYearId", r."fundId", r."accountId", SUM(GREATEST(r."amount" - COALESCE(u.used, 0), 0)) AS amt
  FROM "BudgetReservation" r
  LEFT JOIN LATERAL (
    SELECT SUM(CASE WHEN l."side" = 'DR' THEN l."amount" ELSE -l."amount" END) AS used
    FROM "PaymentRequest" q
    JOIN "Voucher" v ON v."paymentRequestId" = q."id" AND v."status" = 'APPROVED'
    JOIN "VoucherLine" l ON l."voucherId" = v."id" AND l."accountId" = r."accountId"
    WHERE q."reservationId" = r."id"
  ) u ON true
  WHERE r."status" = 'OPEN'
  GROUP BY 1, 2, 3
), keys AS (
  SELECT "fiscalYearId", "fundId", "accountId" FROM alloc
  UNION SELECT "fiscalYearId", "fundId", "accountId" FROM spent
  UNION SELECT "fiscalYearId", "fundId", "accountId" FROM held
)
SELECT k."fiscalYearId", k."fundId", k."accountId",
       COALESCE(a.amt, 0)::bigint AS "approved",
       COALESCE(h.amt, 0)::bigint AS "reserved",
       COALESCE(s.amt, 0)::bigint AS "spent",
       (COALESCE(a.amt, 0) - COALESCE(h.amt, 0) - COALESCE(s.amt, 0))::bigint AS "available"
FROM keys k
LEFT JOIN alloc a ON a."fiscalYearId" = k."fiscalYearId" AND a."fundId" = k."fundId" AND a."accountId" = k."accountId"
LEFT JOIN spent s ON s."fiscalYearId" = k."fiscalYearId" AND s."fundId" = k."fundId" AND s."accountId" = k."accountId"
LEFT JOIN held h ON h."fiscalYearId" = k."fiscalYearId" AND h."fundId" = k."fundId" AND h."accountId" = k."accountId";
