-- बजेट: the Lekha fund (आन्तरिक/अनुदान × पूँजीगत/चालु) a खरिद आदेश / भुक्तानी सिफारिस is paid from.
-- Approving the order holds its budget in Lekha (public."BudgetReservation"); an approved सिफारिस is sent to
-- Lekha (public."PaymentRequest"). See src/lib/lekha.ts.
ALTER TABLE "PurchaseOrder" ADD COLUMN "lekhaFundId" TEXT;
ALTER TABLE "PaymentRecommendation" ADD COLUMN "lekhaFundId" TEXT;
