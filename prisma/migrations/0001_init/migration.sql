-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "OfficeLevel" AS ENUM ('FEDERAL', 'PROVINCE', 'LOCAL');

-- CreateEnum
CREATE TYPE "IssueMethod" AS ENUM ('FIFO', 'WEIGHTED_AVERAGE');

-- CreateEnum
CREATE TYPE "Role" AS ENUM ('ADMIN', 'STOREKEEPER', 'REQUESTER', 'RECOMMENDER', 'APPROVER', 'FINANCE', 'AUDITOR');

-- CreateEnum
CREATE TYPE "FyStatus" AS ENUM ('OPEN', 'CLOSED');

-- CreateEnum
CREATE TYPE "ItemType" AS ENUM ('CONSUMABLE', 'NON_CONSUMABLE');

-- CreateEnum
CREATE TYPE "DocType" AS ENUM ('REQUISITION', 'PURCHASE_ORDER', 'RECEIPT', 'ISSUE', 'TRANSFER', 'DISPOSAL', 'PAYMENT');

-- CreateEnum
CREATE TYPE "DocStatus" AS ENUM ('DRAFT', 'RECOMMENDED', 'APPROVED', 'REVERSED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "StoreDecision" AS ENUM ('BUY', 'IN_STOCK');

-- CreateEnum
CREATE TYPE "ReceiptSource" AS ENUM ('PURCHASE', 'TRANSFER_IN', 'GRANT', 'DONATION', 'OTHER', 'OPENING');

-- CreateEnum
CREATE TYPE "DisposalMethod" AS ENUM ('AUCTION', 'WRITE_OFF');

-- CreateEnum
CREATE TYPE "AssetCondition" AS ENUM ('WORKING', 'NEEDS_REPAIR', 'DAMAGED', 'TO_AUCTION');

-- CreateEnum
CREATE TYPE "AssetStatus" AS ENUM ('ACTIVE', 'TRANSFERRED', 'DISPOSED', 'REVERSED');

-- CreateEnum
CREATE TYPE "LedgerSource" AS ENUM ('OPENING', 'RECEIPT', 'ISSUE', 'TRANSFER', 'DISPOSAL');

-- CreateTable
CREATE TABLE "Office" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "level" "OfficeLevel" NOT NULL DEFAULT 'LOCAL',
    "ministry" TEXT,
    "code" TEXT NOT NULL,
    "address" TEXT,
    "pan" TEXT,
    "phone" TEXT,
    "logo" TEXT,
    "vatRate" DECIMAL(5,2) NOT NULL DEFAULT 13,
    "includeVatInCost" BOOLEAN NOT NULL DEFAULT true,
    "issueMethod" "IssueMethod" NOT NULL DEFAULT 'FIFO',
    "formNumbers" JSONB NOT NULL DEFAULT '{}',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Office_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "User" (
    "id" TEXT NOT NULL,
    "officeId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "role" "Role" NOT NULL,
    "post" TEXT,
    "department" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "failedLogins" INTEGER NOT NULL DEFAULT 0,
    "lockedUntil" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FiscalYear" (
    "id" TEXT NOT NULL,
    "officeId" TEXT NOT NULL,
    "startYear" INTEGER NOT NULL,
    "startDate" DATE NOT NULL,
    "endDate" DATE NOT NULL,
    "status" "FyStatus" NOT NULL DEFAULT 'OPEN',
    "closedAt" TIMESTAMP(3),

    CONSTRAINT "FiscalYear_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Item" (
    "id" TEXT NOT NULL,
    "officeId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "type" "ItemType" NOT NULL,
    "unit" TEXT NOT NULL,
    "spec" TEXT,
    "category" TEXT,
    "reorderLevel" DECIMAL(14,3),
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Item_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Supplier" (
    "id" TEXT NOT NULL,
    "officeId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "address" TEXT,
    "pan" TEXT,
    "phone" TEXT,

    CONSTRAINT "Supplier_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Requisition" (
    "id" TEXT NOT NULL,
    "officeId" TEXT NOT NULL,
    "fyId" TEXT NOT NULL,
    "itemType" "ItemType" NOT NULL,
    "no" INTEGER NOT NULL,
    "date" DATE NOT NULL,
    "status" "DocStatus" NOT NULL DEFAULT 'DRAFT',
    "remarks" TEXT,
    "preparedById" TEXT NOT NULL,
    "preparedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "recommendedById" TEXT,
    "recommendedAt" TIMESTAMP(3),
    "approvedById" TEXT,
    "approvedAt" TIMESTAMP(3),
    "reversedById" TEXT,
    "reversedAt" TIMESTAMP(3),
    "reversalDate" DATE,
    "reversalReason" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "department" TEXT,
    "purpose" TEXT,
    "storeDecision" "StoreDecision",
    "storeById" TEXT,
    "storeAt" TIMESTAMP(3),

    CONSTRAINT "Requisition_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RequisitionLine" (
    "id" TEXT NOT NULL,
    "docId" TEXT NOT NULL,
    "sn" INTEGER NOT NULL,
    "itemId" TEXT NOT NULL,
    "spec" TEXT,
    "qty" DECIMAL(14,3) NOT NULL,
    "remarks" TEXT,

    CONSTRAINT "RequisitionLine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PurchaseOrder" (
    "id" TEXT NOT NULL,
    "officeId" TEXT NOT NULL,
    "fyId" TEXT NOT NULL,
    "itemType" "ItemType" NOT NULL,
    "no" INTEGER NOT NULL,
    "date" DATE NOT NULL,
    "status" "DocStatus" NOT NULL DEFAULT 'DRAFT',
    "remarks" TEXT,
    "preparedById" TEXT NOT NULL,
    "preparedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "recommendedById" TEXT,
    "recommendedAt" TIMESTAMP(3),
    "approvedById" TEXT,
    "approvedAt" TIMESTAMP(3),
    "reversedById" TEXT,
    "reversedAt" TIMESTAMP(3),
    "reversalDate" DATE,
    "reversalReason" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "requisitionId" TEXT,
    "supplierId" TEXT,
    "supplierName" TEXT NOT NULL,
    "supplierAddress" TEXT,
    "supplierPan" TEXT,
    "supplierPhone" TEXT,
    "decisionNo" TEXT,
    "decisionDate" DATE,
    "budgetSubhead" TEXT,
    "expenseHead" TEXT,
    "activityNo" TEXT,
    "deliveryDate" DATE,
    "vatApplicable" BOOLEAN NOT NULL DEFAULT true,
    "vatRate" DECIMAL(5,2) NOT NULL DEFAULT 13,
    "financeById" TEXT,
    "financeAt" TIMESTAMP(3),

    CONSTRAINT "PurchaseOrder_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PurchaseOrderLine" (
    "id" TEXT NOT NULL,
    "docId" TEXT NOT NULL,
    "sn" INTEGER NOT NULL,
    "itemId" TEXT NOT NULL,
    "spec" TEXT,
    "qty" DECIMAL(14,3) NOT NULL,
    "remarks" TEXT,
    "model" TEXT,
    "rate" DECIMAL(14,2) NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,

    CONSTRAINT "PurchaseOrderLine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Receipt" (
    "id" TEXT NOT NULL,
    "officeId" TEXT NOT NULL,
    "fyId" TEXT NOT NULL,
    "itemType" "ItemType" NOT NULL,
    "no" INTEGER NOT NULL,
    "date" DATE NOT NULL,
    "status" "DocStatus" NOT NULL DEFAULT 'DRAFT',
    "remarks" TEXT,
    "preparedById" TEXT NOT NULL,
    "preparedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "recommendedById" TEXT,
    "recommendedAt" TIMESTAMP(3),
    "approvedById" TEXT,
    "approvedAt" TIMESTAMP(3),
    "reversedById" TEXT,
    "reversedAt" TIMESTAMP(3),
    "reversalDate" DATE,
    "reversalReason" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "purchaseOrderId" TEXT,
    "source" "ReceiptSource" NOT NULL DEFAULT 'PURCHASE',
    "supplierName" TEXT,
    "billNo" TEXT,
    "billDate" DATE,
    "receivedDate" DATE NOT NULL,
    "otherCost" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "vatApplicable" BOOLEAN NOT NULL DEFAULT true,
    "vatRate" DECIMAL(5,2) NOT NULL DEFAULT 13,
    "vatInCost" BOOLEAN,

    CONSTRAINT "Receipt_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ReceiptLine" (
    "id" TEXT NOT NULL,
    "docId" TEXT NOT NULL,
    "sn" INTEGER NOT NULL,
    "itemId" TEXT NOT NULL,
    "spec" TEXT,
    "qty" DECIMAL(14,3) NOT NULL,
    "remarks" TEXT,
    "model" TEXT,
    "idNos" TEXT,
    "manufacturer" TEXT,
    "lifeYears" INTEGER,
    "condition" "AssetCondition" NOT NULL DEFAULT 'WORKING',
    "rate" DECIMAL(14,2) NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "costRate" DECIMAL(14,4),
    "costAmount" DECIMAL(14,2),

    CONSTRAINT "ReceiptLine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Issue" (
    "id" TEXT NOT NULL,
    "officeId" TEXT NOT NULL,
    "fyId" TEXT NOT NULL,
    "itemType" "ItemType" NOT NULL,
    "no" INTEGER NOT NULL,
    "date" DATE NOT NULL,
    "status" "DocStatus" NOT NULL DEFAULT 'DRAFT',
    "remarks" TEXT,
    "preparedById" TEXT NOT NULL,
    "preparedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "recommendedById" TEXT,
    "recommendedAt" TIMESTAMP(3),
    "approvedById" TEXT,
    "approvedAt" TIMESTAMP(3),
    "reversedById" TEXT,
    "reversedAt" TIMESTAMP(3),
    "reversalDate" DATE,
    "reversalReason" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "requisitionId" TEXT NOT NULL,
    "receiverName" TEXT,
    "department" TEXT,

    CONSTRAINT "Issue_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "IssueLine" (
    "id" TEXT NOT NULL,
    "docId" TEXT NOT NULL,
    "sn" INTEGER NOT NULL,
    "itemId" TEXT NOT NULL,
    "spec" TEXT,
    "qty" DECIMAL(14,3) NOT NULL,
    "remarks" TEXT,

    CONSTRAINT "IssueLine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Transfer" (
    "id" TEXT NOT NULL,
    "officeId" TEXT NOT NULL,
    "fyId" TEXT NOT NULL,
    "itemType" "ItemType" NOT NULL,
    "no" INTEGER NOT NULL,
    "date" DATE NOT NULL,
    "status" "DocStatus" NOT NULL DEFAULT 'DRAFT',
    "remarks" TEXT,
    "preparedById" TEXT NOT NULL,
    "preparedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "recommendedById" TEXT,
    "recommendedAt" TIMESTAMP(3),
    "approvedById" TEXT,
    "approvedAt" TIMESTAMP(3),
    "reversedById" TEXT,
    "reversedAt" TIMESTAMP(3),
    "reversalDate" DATE,
    "reversalReason" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "toOffice" TEXT NOT NULL,
    "decisionNo" TEXT NOT NULL,
    "decisionDate" DATE NOT NULL,

    CONSTRAINT "Transfer_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TransferLine" (
    "id" TEXT NOT NULL,
    "docId" TEXT NOT NULL,
    "sn" INTEGER NOT NULL,
    "itemId" TEXT NOT NULL,
    "spec" TEXT,
    "qty" DECIMAL(14,3) NOT NULL,
    "remarks" TEXT,
    "assetUnitId" TEXT,

    CONSTRAINT "TransferLine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Disposal" (
    "id" TEXT NOT NULL,
    "officeId" TEXT NOT NULL,
    "fyId" TEXT NOT NULL,
    "itemType" "ItemType" NOT NULL,
    "no" INTEGER NOT NULL,
    "date" DATE NOT NULL,
    "status" "DocStatus" NOT NULL DEFAULT 'DRAFT',
    "remarks" TEXT,
    "preparedById" TEXT NOT NULL,
    "preparedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "recommendedById" TEXT,
    "recommendedAt" TIMESTAMP(3),
    "approvedById" TEXT,
    "approvedAt" TIMESTAMP(3),
    "reversedById" TEXT,
    "reversedAt" TIMESTAMP(3),
    "reversalDate" DATE,
    "reversalReason" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "method" "DisposalMethod" NOT NULL,
    "decisionNo" TEXT NOT NULL,
    "decisionDate" DATE NOT NULL,
    "buyer" TEXT,

    CONSTRAINT "Disposal_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DisposalLine" (
    "id" TEXT NOT NULL,
    "docId" TEXT NOT NULL,
    "sn" INTEGER NOT NULL,
    "itemId" TEXT NOT NULL,
    "spec" TEXT,
    "qty" DECIMAL(14,3) NOT NULL,
    "remarks" TEXT,
    "assetUnitId" TEXT NOT NULL,
    "saleAmount" DECIMAL(14,2),

    CONSTRAINT "DisposalLine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PaymentRecommendation" (
    "id" TEXT NOT NULL,
    "officeId" TEXT NOT NULL,
    "fyId" TEXT NOT NULL,
    "itemType" "ItemType" NOT NULL,
    "no" INTEGER NOT NULL,
    "date" DATE NOT NULL,
    "status" "DocStatus" NOT NULL DEFAULT 'DRAFT',
    "remarks" TEXT,
    "preparedById" TEXT NOT NULL,
    "preparedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "recommendedById" TEXT,
    "recommendedAt" TIMESTAMP(3),
    "approvedById" TEXT,
    "approvedAt" TIMESTAMP(3),
    "reversedById" TEXT,
    "reversedAt" TIMESTAMP(3),
    "reversalDate" DATE,
    "reversalReason" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "receiptId" TEXT NOT NULL,
    "department" TEXT,
    "budgetSubhead" TEXT,
    "expenseHead" TEXT,
    "activityNo" TEXT,
    "componentNo" TEXT,

    CONSTRAINT "PaymentRecommendation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PaymentRecommendationLine" (
    "id" TEXT NOT NULL,
    "docId" TEXT NOT NULL,
    "sn" INTEGER NOT NULL,
    "description" TEXT NOT NULL,
    "documents" TEXT,
    "amount" DECIMAL(14,2) NOT NULL,
    "decisionMaker" TEXT,
    "decisionDate" DATE,

    CONSTRAINT "PaymentRecommendationLine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AssetUnit" (
    "id" TEXT NOT NULL,
    "officeId" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "receiptLineId" TEXT NOT NULL,
    "idNo" TEXT NOT NULL,
    "spec" TEXT,
    "model" TEXT,
    "manufacturer" TEXT,
    "lifeYears" INTEGER,
    "source" "ReceiptSource" NOT NULL,
    "cost" DECIMAL(14,2) NOT NULL,
    "receivedDate" DATE NOT NULL,
    "postedDate" DATE NOT NULL,
    "holder" TEXT,
    "department" TEXT,
    "location" TEXT,
    "condition" "AssetCondition" NOT NULL DEFAULT 'WORKING',
    "status" "AssetStatus" NOT NULL DEFAULT 'ACTIVE',

    CONSTRAINT "AssetUnit_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AssetAssignment" (
    "id" TEXT NOT NULL,
    "assetUnitId" TEXT NOT NULL,
    "requisitionId" TEXT,
    "date" DATE NOT NULL,
    "holder" TEXT,
    "department" TEXT,
    "location" TEXT,
    "condition" "AssetCondition" NOT NULL,
    "remarks" TEXT,
    "userId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AssetAssignment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StockLot" (
    "id" TEXT NOT NULL,
    "seq" SERIAL NOT NULL,
    "officeId" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "receiptLineId" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "qtyIn" DECIMAL(14,3) NOT NULL,
    "qtyRemaining" DECIMAL(14,3) NOT NULL,
    "rate" DECIMAL(14,4) NOT NULL,
    "amountIn" DECIMAL(14,2) NOT NULL,
    "amountRemaining" DECIMAL(14,2) NOT NULL,

    CONSTRAINT "StockLot_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LedgerEntry" (
    "id" TEXT NOT NULL,
    "seq" SERIAL NOT NULL,
    "officeId" TEXT NOT NULL,
    "fyId" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "source" "LedgerSource" NOT NULL,
    "sourceId" TEXT,
    "sourceNo" INTEGER,
    "lineId" TEXT,
    "lotId" TEXT,
    "isReversal" BOOLEAN NOT NULL DEFAULT false,
    "reversalOfId" TEXT,
    "isOpening" BOOLEAN NOT NULL DEFAULT false,
    "inQty" DECIMAL(14,3) NOT NULL DEFAULT 0,
    "inRate" DECIMAL(14,4) NOT NULL DEFAULT 0,
    "inAmount" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "outQty" DECIMAL(14,3) NOT NULL DEFAULT 0,
    "outRate" DECIMAL(14,4) NOT NULL DEFAULT 0,
    "outAmount" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "balanceQty" DECIMAL(14,3) NOT NULL DEFAULT 0,
    "balanceRate" DECIMAL(14,4) NOT NULL DEFAULT 0,
    "balanceAmount" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "spec" TEXT,
    "model" TEXT,
    "idNos" TEXT,
    "manufacturer" TEXT,
    "lifeYears" INTEGER,
    "receiptSource" "ReceiptSource",
    "party" TEXT,
    "remarks" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LedgerEntry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Approval" (
    "id" TEXT NOT NULL,
    "officeId" TEXT NOT NULL,
    "docType" "DocType" NOT NULL,
    "docId" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "note" TEXT,
    "userId" TEXT NOT NULL,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Approval_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AuditLog" (
    "id" TEXT NOT NULL,
    "officeId" TEXT NOT NULL,
    "userId" TEXT,
    "action" TEXT NOT NULL,
    "entity" TEXT NOT NULL,
    "entityId" TEXT,
    "entityNo" TEXT,
    "oldValues" JSONB,
    "newValues" JSONB,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AuditLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DocumentCounter" (
    "officeId" TEXT NOT NULL,
    "fyId" TEXT NOT NULL,
    "formType" "DocType" NOT NULL,
    "lastNo" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "DocumentCounter_pkey" PRIMARY KEY ("officeId","fyId","formType")
);

-- CreateTable
CREATE TABLE "Inspection" (
    "id" TEXT NOT NULL,
    "officeId" TEXT NOT NULL,
    "fyId" TEXT NOT NULL,
    "itemType" "ItemType" NOT NULL,
    "date" DATE NOT NULL,
    "finalizedAt" TIMESTAMP(3),
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Inspection_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InspectionLine" (
    "id" TEXT NOT NULL,
    "inspectionId" TEXT NOT NULL,
    "sn" INTEGER NOT NULL,
    "itemId" TEXT NOT NULL,
    "assetUnitId" TEXT,
    "ledgerQty" DECIMAL(14,3) NOT NULL,
    "ledgerAmount" DECIMAL(14,2) NOT NULL,
    "countedQty" DECIMAL(14,3),
    "condition" "AssetCondition",
    "remarks" TEXT,

    CONSTRAINT "InspectionLine_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- CreateIndex
CREATE UNIQUE INDEX "FiscalYear_officeId_startYear_key" ON "FiscalYear"("officeId", "startYear");

-- CreateIndex
CREATE INDEX "Item_officeId_type_idx" ON "Item"("officeId", "type");

-- CreateIndex
CREATE UNIQUE INDEX "Item_officeId_code_key" ON "Item"("officeId", "code");

-- CreateIndex
CREATE UNIQUE INDEX "Supplier_officeId_name_key" ON "Supplier"("officeId", "name");

-- CreateIndex
CREATE INDEX "Requisition_officeId_itemType_status_idx" ON "Requisition"("officeId", "itemType", "status");

-- CreateIndex
CREATE UNIQUE INDEX "Requisition_officeId_fyId_no_key" ON "Requisition"("officeId", "fyId", "no");

-- CreateIndex
CREATE INDEX "PurchaseOrder_officeId_itemType_status_idx" ON "PurchaseOrder"("officeId", "itemType", "status");

-- CreateIndex
CREATE UNIQUE INDEX "PurchaseOrder_officeId_fyId_no_key" ON "PurchaseOrder"("officeId", "fyId", "no");

-- CreateIndex
CREATE INDEX "Receipt_officeId_itemType_status_idx" ON "Receipt"("officeId", "itemType", "status");

-- CreateIndex
CREATE UNIQUE INDEX "Receipt_officeId_fyId_no_key" ON "Receipt"("officeId", "fyId", "no");

-- CreateIndex
CREATE INDEX "Issue_officeId_itemType_status_idx" ON "Issue"("officeId", "itemType", "status");

-- CreateIndex
CREATE UNIQUE INDEX "Issue_officeId_fyId_no_key" ON "Issue"("officeId", "fyId", "no");

-- CreateIndex
CREATE INDEX "Transfer_officeId_itemType_status_idx" ON "Transfer"("officeId", "itemType", "status");

-- CreateIndex
CREATE UNIQUE INDEX "Transfer_officeId_fyId_no_key" ON "Transfer"("officeId", "fyId", "no");

-- CreateIndex
CREATE INDEX "Disposal_officeId_itemType_status_idx" ON "Disposal"("officeId", "itemType", "status");

-- CreateIndex
CREATE UNIQUE INDEX "Disposal_officeId_fyId_no_key" ON "Disposal"("officeId", "fyId", "no");

-- CreateIndex
CREATE INDEX "PaymentRecommendation_officeId_itemType_status_idx" ON "PaymentRecommendation"("officeId", "itemType", "status");

-- CreateIndex
CREATE UNIQUE INDEX "PaymentRecommendation_officeId_fyId_no_key" ON "PaymentRecommendation"("officeId", "fyId", "no");

-- CreateIndex
CREATE INDEX "AssetUnit_officeId_idNo_idx" ON "AssetUnit"("officeId", "idNo");

-- CreateIndex
CREATE INDEX "AssetUnit_officeId_itemId_status_idx" ON "AssetUnit"("officeId", "itemId", "status");

-- CreateIndex
CREATE INDEX "StockLot_itemId_date_seq_idx" ON "StockLot"("itemId", "date", "seq");

-- CreateIndex
CREATE UNIQUE INDEX "LedgerEntry_reversalOfId_key" ON "LedgerEntry"("reversalOfId");

-- CreateIndex
CREATE INDEX "LedgerEntry_itemId_fyId_date_seq_idx" ON "LedgerEntry"("itemId", "fyId", "date", "seq");

-- CreateIndex
CREATE INDEX "LedgerEntry_source_sourceId_idx" ON "LedgerEntry"("source", "sourceId");

-- CreateIndex
CREATE INDEX "Approval_docType_docId_idx" ON "Approval"("docType", "docId");

-- CreateIndex
CREATE INDEX "AuditLog_officeId_at_idx" ON "AuditLog"("officeId", "at");

-- AddForeignKey
ALTER TABLE "User" ADD CONSTRAINT "User_officeId_fkey" FOREIGN KEY ("officeId") REFERENCES "Office"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FiscalYear" ADD CONSTRAINT "FiscalYear_officeId_fkey" FOREIGN KEY ("officeId") REFERENCES "Office"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Item" ADD CONSTRAINT "Item_officeId_fkey" FOREIGN KEY ("officeId") REFERENCES "Office"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Supplier" ADD CONSTRAINT "Supplier_officeId_fkey" FOREIGN KEY ("officeId") REFERENCES "Office"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Requisition" ADD CONSTRAINT "Requisition_officeId_fkey" FOREIGN KEY ("officeId") REFERENCES "Office"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Requisition" ADD CONSTRAINT "Requisition_fyId_fkey" FOREIGN KEY ("fyId") REFERENCES "FiscalYear"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Requisition" ADD CONSTRAINT "Requisition_preparedById_fkey" FOREIGN KEY ("preparedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Requisition" ADD CONSTRAINT "Requisition_recommendedById_fkey" FOREIGN KEY ("recommendedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Requisition" ADD CONSTRAINT "Requisition_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Requisition" ADD CONSTRAINT "Requisition_reversedById_fkey" FOREIGN KEY ("reversedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Requisition" ADD CONSTRAINT "Requisition_storeById_fkey" FOREIGN KEY ("storeById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RequisitionLine" ADD CONSTRAINT "RequisitionLine_docId_fkey" FOREIGN KEY ("docId") REFERENCES "Requisition"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RequisitionLine" ADD CONSTRAINT "RequisitionLine_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "Item"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PurchaseOrder" ADD CONSTRAINT "PurchaseOrder_officeId_fkey" FOREIGN KEY ("officeId") REFERENCES "Office"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PurchaseOrder" ADD CONSTRAINT "PurchaseOrder_fyId_fkey" FOREIGN KEY ("fyId") REFERENCES "FiscalYear"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PurchaseOrder" ADD CONSTRAINT "PurchaseOrder_preparedById_fkey" FOREIGN KEY ("preparedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PurchaseOrder" ADD CONSTRAINT "PurchaseOrder_recommendedById_fkey" FOREIGN KEY ("recommendedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PurchaseOrder" ADD CONSTRAINT "PurchaseOrder_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PurchaseOrder" ADD CONSTRAINT "PurchaseOrder_reversedById_fkey" FOREIGN KEY ("reversedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PurchaseOrder" ADD CONSTRAINT "PurchaseOrder_requisitionId_fkey" FOREIGN KEY ("requisitionId") REFERENCES "Requisition"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PurchaseOrder" ADD CONSTRAINT "PurchaseOrder_supplierId_fkey" FOREIGN KEY ("supplierId") REFERENCES "Supplier"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PurchaseOrder" ADD CONSTRAINT "PurchaseOrder_financeById_fkey" FOREIGN KEY ("financeById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PurchaseOrderLine" ADD CONSTRAINT "PurchaseOrderLine_docId_fkey" FOREIGN KEY ("docId") REFERENCES "PurchaseOrder"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PurchaseOrderLine" ADD CONSTRAINT "PurchaseOrderLine_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "Item"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Receipt" ADD CONSTRAINT "Receipt_officeId_fkey" FOREIGN KEY ("officeId") REFERENCES "Office"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Receipt" ADD CONSTRAINT "Receipt_fyId_fkey" FOREIGN KEY ("fyId") REFERENCES "FiscalYear"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Receipt" ADD CONSTRAINT "Receipt_preparedById_fkey" FOREIGN KEY ("preparedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Receipt" ADD CONSTRAINT "Receipt_recommendedById_fkey" FOREIGN KEY ("recommendedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Receipt" ADD CONSTRAINT "Receipt_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Receipt" ADD CONSTRAINT "Receipt_reversedById_fkey" FOREIGN KEY ("reversedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Receipt" ADD CONSTRAINT "Receipt_purchaseOrderId_fkey" FOREIGN KEY ("purchaseOrderId") REFERENCES "PurchaseOrder"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReceiptLine" ADD CONSTRAINT "ReceiptLine_docId_fkey" FOREIGN KEY ("docId") REFERENCES "Receipt"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReceiptLine" ADD CONSTRAINT "ReceiptLine_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "Item"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Issue" ADD CONSTRAINT "Issue_officeId_fkey" FOREIGN KEY ("officeId") REFERENCES "Office"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Issue" ADD CONSTRAINT "Issue_fyId_fkey" FOREIGN KEY ("fyId") REFERENCES "FiscalYear"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Issue" ADD CONSTRAINT "Issue_preparedById_fkey" FOREIGN KEY ("preparedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Issue" ADD CONSTRAINT "Issue_recommendedById_fkey" FOREIGN KEY ("recommendedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Issue" ADD CONSTRAINT "Issue_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Issue" ADD CONSTRAINT "Issue_reversedById_fkey" FOREIGN KEY ("reversedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Issue" ADD CONSTRAINT "Issue_requisitionId_fkey" FOREIGN KEY ("requisitionId") REFERENCES "Requisition"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "IssueLine" ADD CONSTRAINT "IssueLine_docId_fkey" FOREIGN KEY ("docId") REFERENCES "Issue"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "IssueLine" ADD CONSTRAINT "IssueLine_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "Item"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Transfer" ADD CONSTRAINT "Transfer_officeId_fkey" FOREIGN KEY ("officeId") REFERENCES "Office"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Transfer" ADD CONSTRAINT "Transfer_fyId_fkey" FOREIGN KEY ("fyId") REFERENCES "FiscalYear"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Transfer" ADD CONSTRAINT "Transfer_preparedById_fkey" FOREIGN KEY ("preparedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Transfer" ADD CONSTRAINT "Transfer_recommendedById_fkey" FOREIGN KEY ("recommendedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Transfer" ADD CONSTRAINT "Transfer_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Transfer" ADD CONSTRAINT "Transfer_reversedById_fkey" FOREIGN KEY ("reversedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TransferLine" ADD CONSTRAINT "TransferLine_docId_fkey" FOREIGN KEY ("docId") REFERENCES "Transfer"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TransferLine" ADD CONSTRAINT "TransferLine_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "Item"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TransferLine" ADD CONSTRAINT "TransferLine_assetUnitId_fkey" FOREIGN KEY ("assetUnitId") REFERENCES "AssetUnit"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Disposal" ADD CONSTRAINT "Disposal_officeId_fkey" FOREIGN KEY ("officeId") REFERENCES "Office"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Disposal" ADD CONSTRAINT "Disposal_fyId_fkey" FOREIGN KEY ("fyId") REFERENCES "FiscalYear"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Disposal" ADD CONSTRAINT "Disposal_preparedById_fkey" FOREIGN KEY ("preparedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Disposal" ADD CONSTRAINT "Disposal_recommendedById_fkey" FOREIGN KEY ("recommendedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Disposal" ADD CONSTRAINT "Disposal_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Disposal" ADD CONSTRAINT "Disposal_reversedById_fkey" FOREIGN KEY ("reversedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DisposalLine" ADD CONSTRAINT "DisposalLine_docId_fkey" FOREIGN KEY ("docId") REFERENCES "Disposal"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DisposalLine" ADD CONSTRAINT "DisposalLine_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "Item"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DisposalLine" ADD CONSTRAINT "DisposalLine_assetUnitId_fkey" FOREIGN KEY ("assetUnitId") REFERENCES "AssetUnit"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentRecommendation" ADD CONSTRAINT "PaymentRecommendation_officeId_fkey" FOREIGN KEY ("officeId") REFERENCES "Office"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentRecommendation" ADD CONSTRAINT "PaymentRecommendation_fyId_fkey" FOREIGN KEY ("fyId") REFERENCES "FiscalYear"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentRecommendation" ADD CONSTRAINT "PaymentRecommendation_preparedById_fkey" FOREIGN KEY ("preparedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentRecommendation" ADD CONSTRAINT "PaymentRecommendation_recommendedById_fkey" FOREIGN KEY ("recommendedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentRecommendation" ADD CONSTRAINT "PaymentRecommendation_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentRecommendation" ADD CONSTRAINT "PaymentRecommendation_reversedById_fkey" FOREIGN KEY ("reversedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentRecommendation" ADD CONSTRAINT "PaymentRecommendation_receiptId_fkey" FOREIGN KEY ("receiptId") REFERENCES "Receipt"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentRecommendationLine" ADD CONSTRAINT "PaymentRecommendationLine_docId_fkey" FOREIGN KEY ("docId") REFERENCES "PaymentRecommendation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AssetUnit" ADD CONSTRAINT "AssetUnit_officeId_fkey" FOREIGN KEY ("officeId") REFERENCES "Office"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AssetUnit" ADD CONSTRAINT "AssetUnit_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "Item"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AssetUnit" ADD CONSTRAINT "AssetUnit_receiptLineId_fkey" FOREIGN KEY ("receiptLineId") REFERENCES "ReceiptLine"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AssetAssignment" ADD CONSTRAINT "AssetAssignment_assetUnitId_fkey" FOREIGN KEY ("assetUnitId") REFERENCES "AssetUnit"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AssetAssignment" ADD CONSTRAINT "AssetAssignment_requisitionId_fkey" FOREIGN KEY ("requisitionId") REFERENCES "Requisition"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AssetAssignment" ADD CONSTRAINT "AssetAssignment_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StockLot" ADD CONSTRAINT "StockLot_officeId_fkey" FOREIGN KEY ("officeId") REFERENCES "Office"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StockLot" ADD CONSTRAINT "StockLot_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "Item"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StockLot" ADD CONSTRAINT "StockLot_receiptLineId_fkey" FOREIGN KEY ("receiptLineId") REFERENCES "ReceiptLine"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LedgerEntry" ADD CONSTRAINT "LedgerEntry_officeId_fkey" FOREIGN KEY ("officeId") REFERENCES "Office"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LedgerEntry" ADD CONSTRAINT "LedgerEntry_fyId_fkey" FOREIGN KEY ("fyId") REFERENCES "FiscalYear"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LedgerEntry" ADD CONSTRAINT "LedgerEntry_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "Item"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LedgerEntry" ADD CONSTRAINT "LedgerEntry_lotId_fkey" FOREIGN KEY ("lotId") REFERENCES "StockLot"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LedgerEntry" ADD CONSTRAINT "LedgerEntry_reversalOfId_fkey" FOREIGN KEY ("reversalOfId") REFERENCES "LedgerEntry"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Approval" ADD CONSTRAINT "Approval_officeId_fkey" FOREIGN KEY ("officeId") REFERENCES "Office"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Approval" ADD CONSTRAINT "Approval_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_officeId_fkey" FOREIGN KEY ("officeId") REFERENCES "Office"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DocumentCounter" ADD CONSTRAINT "DocumentCounter_officeId_fkey" FOREIGN KEY ("officeId") REFERENCES "Office"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DocumentCounter" ADD CONSTRAINT "DocumentCounter_fyId_fkey" FOREIGN KEY ("fyId") REFERENCES "FiscalYear"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Inspection" ADD CONSTRAINT "Inspection_officeId_fkey" FOREIGN KEY ("officeId") REFERENCES "Office"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Inspection" ADD CONSTRAINT "Inspection_fyId_fkey" FOREIGN KEY ("fyId") REFERENCES "FiscalYear"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Inspection" ADD CONSTRAINT "Inspection_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InspectionLine" ADD CONSTRAINT "InspectionLine_inspectionId_fkey" FOREIGN KEY ("inspectionId") REFERENCES "Inspection"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InspectionLine" ADD CONSTRAINT "InspectionLine_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "Item"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InspectionLine" ADD CONSTRAINT "InspectionLine_assetUnitId_fkey" FOREIGN KEY ("assetUnitId") REFERENCES "AssetUnit"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Accounting guards enforced by the database itself ------------------------------
CREATE FUNCTION jinsi_forbid_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION '% on "%" is not allowed', TG_OP, TG_TABLE_NAME;
END $$;

-- Audit log and approvals are append-only.
CREATE TRIGGER audit_append_only BEFORE UPDATE OR DELETE ON "AuditLog"
  FOR EACH ROW EXECUTE FUNCTION jinsi_forbid_change();
CREATE TRIGGER approval_append_only BEFORE UPDATE OR DELETE ON "Approval"
  FOR EACH ROW EXECUTE FUNCTION jinsi_forbid_change();

-- Ledger rows are never deleted; only their running balance may be recalculated.
CREATE TRIGGER ledger_no_delete BEFORE DELETE ON "LedgerEntry"
  FOR EACH ROW EXECUTE FUNCTION jinsi_forbid_change();
CREATE FUNCTION jinsi_ledger_balance_only() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF (NEW."itemId", NEW."fyId", NEW."date", NEW."source", NEW."sourceId", NEW."inQty", NEW."inRate", NEW."inAmount", NEW."outQty", NEW."outRate", NEW."outAmount", NEW."isReversal")
     IS DISTINCT FROM
     (OLD."itemId", OLD."fyId", OLD."date", OLD."source", OLD."sourceId", OLD."inQty", OLD."inRate", OLD."inAmount", OLD."outQty", OLD."outRate", OLD."outAmount", OLD."isReversal")
  THEN RAISE EXCEPTION 'Ledger rows are immutable; post a reversal instead';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER ledger_balance_only BEFORE UPDATE ON "LedgerEntry"
  FOR EACH ROW EXECUTE FUNCTION jinsi_ledger_balance_only();

-- No negative stock, whatever the application does.
ALTER TABLE "LedgerEntry" ADD CONSTRAINT ledger_balance_not_negative CHECK ("balanceQty" >= 0 AND "balanceAmount" >= 0);
ALTER TABLE "StockLot" ADD CONSTRAINT lot_not_negative CHECK ("qtyRemaining" >= 0 AND "amountRemaining" >= 0 AND "qtyRemaining" <= "qtyIn");

-- One open fiscal year per office.
CREATE UNIQUE INDEX one_open_fy ON "FiscalYear" ("officeId") WHERE "status" = 'OPEN';
