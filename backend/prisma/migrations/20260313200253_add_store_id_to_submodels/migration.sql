/*
  Warnings:

  - The values [NEW,NEGOTIATING,LOST] on the enum `QuoteStatus` will be removed. If these variants are still used in the database, this will fail.
  - You are about to drop the column `convertedToId` on the `Quote` table. All the data in the column will be lost.
  - You are about to drop the column `discount` on the `Quote` table. All the data in the column will be lost.
  - You are about to drop the column `grossAmount` on the `Quote` table. All the data in the column will be lost.
  - You are about to drop the column `netAmount` on the `Quote` table. All the data in the column will be lost.
  - You are about to drop the column `scenarios` on the `Quote` table. All the data in the column will be lost.
  - You are about to drop the column `serviceOrderId` on the `Quote` table. All the data in the column will be lost.
  - A unique constraint covering the columns `[originQuoteId]` on the table `ServiceOrder` will be added. If there are existing duplicate values, this will fail.
  - A unique constraint covering the columns `[serviceOrderId,storeId]` on the table `Warranty` will be added. If there are existing duplicate values, this will fail.
  - A unique constraint covering the columns `[saleId,storeId]` on the table `Warranty` will be added. If there are existing duplicate values, this will fail.
  - Added the required column `storeId` to the `OSPhoto` table without a default value. This is not possible if the table is not empty.
  - Added the required column `storeId` to the `Payment` table without a default value. This is not possible if the table is not empty.
  - Added the required column `storeId` to the `RefreshToken` table without a default value. This is not possible if the table is not empty.
  - Added the required column `storeId` to the `ServiceItem` table without a default value. This is not possible if the table is not empty.
  - Added the required column `storeId` to the `StatusHistory` table without a default value. This is not possible if the table is not empty.

*/
-- CreateEnum
CREATE TYPE "QuoteItemType" AS ENUM ('PRODUCT', 'SERVICE');

-- CreateEnum
CREATE TYPE "AlertCondition" AS ENUM ('LESS_THAN', 'GREATER_THAN', 'EQUAL_TO');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "PaymentMethod" ADD VALUE 'VOUCHER';
ALTER TYPE "PaymentMethod" ADD VALUE 'INTERNAL_CREDIT';

-- AlterEnum
BEGIN;
CREATE TYPE "QuoteStatus_new" AS ENUM ('DRAFT', 'SENT', 'APPROVED', 'REJECTED', 'EXPIRED', 'CONVERTED');
ALTER TABLE "public"."Quote" ALTER COLUMN "status" DROP DEFAULT;
ALTER TABLE "Quote" ALTER COLUMN "status" TYPE "QuoteStatus_new" USING ("status"::text::"QuoteStatus_new");
ALTER TYPE "QuoteStatus" RENAME TO "QuoteStatus_old";
ALTER TYPE "QuoteStatus_new" RENAME TO "QuoteStatus";
DROP TYPE "public"."QuoteStatus_old";
ALTER TABLE "Quote" ALTER COLUMN "status" SET DEFAULT 'DRAFT';
COMMIT;

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "UserRole" ADD VALUE 'CASHIER';
ALTER TYPE "UserRole" ADD VALUE 'DEV';

-- DropForeignKey
ALTER TABLE "Quote" DROP CONSTRAINT "Quote_convertedToId_fkey";

-- DropForeignKey
ALTER TABLE "Quote" DROP CONSTRAINT "Quote_serviceOrderId_fkey";

-- DropIndex
DROP INDEX "Quote_convertedToId_key";

-- AlterTable
ALTER TABLE "Commission" ADD COLUMN     "paidAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "OSPhoto" ADD COLUMN     "storeId" TEXT NOT NULL;

-- AlterTable
ALTER TABLE "Payment" ADD COLUMN     "storeId" TEXT NOT NULL;

-- AlterTable
ALTER TABLE "Quote" DROP COLUMN "convertedToId",
DROP COLUMN "discount",
DROP COLUMN "grossAmount",
DROP COLUMN "netAmount",
DROP COLUMN "scenarios",
DROP COLUMN "serviceOrderId",
ALTER COLUMN "issue" DROP NOT NULL,
ALTER COLUMN "status" SET DEFAULT 'DRAFT';

-- AlterTable
ALTER TABLE "RefreshToken" ADD COLUMN     "storeId" TEXT NOT NULL;

-- AlterTable
ALTER TABLE "ServiceItem" ADD COLUMN     "storeId" TEXT NOT NULL;

-- AlterTable
ALTER TABLE "ServiceOrder" ADD COLUMN     "originQuoteId" TEXT;

-- AlterTable
ALTER TABLE "StatusHistory" ADD COLUMN     "storeId" TEXT NOT NULL;

-- CreateTable
CREATE TABLE "FinancialPeriod" (
    "id" TEXT NOT NULL,
    "storeId" TEXT NOT NULL,
    "month" INTEGER NOT NULL,
    "year" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "closedAt" TIMESTAMP(3),
    "closedBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FinancialPeriod_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "QuoteScenario" (
    "id" TEXT NOT NULL,
    "storeId" TEXT NOT NULL,
    "quoteId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "isRecommended" BOOLEAN NOT NULL DEFAULT false,
    "grossAmount" INTEGER NOT NULL DEFAULT 0,
    "discount" INTEGER NOT NULL DEFAULT 0,
    "netAmount" INTEGER NOT NULL DEFAULT 0,
    "profit" INTEGER NOT NULL DEFAULT 0,
    "margin" DECIMAL(5,2) NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "QuoteScenario_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "QuoteItem" (
    "id" TEXT NOT NULL,
    "storeId" TEXT NOT NULL,
    "scenarioId" TEXT NOT NULL,
    "type" "QuoteItemType" NOT NULL,
    "productId" TEXT,
    "description" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL DEFAULT 1,
    "price" INTEGER NOT NULL DEFAULT 0,
    "costPrice" INTEGER NOT NULL DEFAULT 0,
    "discount" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "QuoteItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SavedReport" (
    "id" TEXT NOT NULL,
    "storeId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "module" TEXT NOT NULL,
    "config" JSONB NOT NULL,
    "isFavorite" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SavedReport_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ReportAlert" (
    "id" TEXT NOT NULL,
    "storeId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "metric" TEXT NOT NULL,
    "condition" "AlertCondition" NOT NULL,
    "value" DECIMAL(12,2) NOT NULL,
    "notifyVia" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "lastTrigger" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ReportAlert_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ScheduledReport" (
    "id" TEXT NOT NULL,
    "storeId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "reportType" TEXT NOT NULL,
    "format" TEXT NOT NULL,
    "frequency" TEXT NOT NULL,
    "dayOfWeek" INTEGER,
    "dayOfMonth" INTEGER,
    "time" TEXT NOT NULL,
    "recipients" JSONB NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "lastRun" TIMESTAMP(3),
    "nextRun" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ScheduledReport_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StoreDailyMetric" (
    "id" TEXT NOT NULL,
    "storeId" TEXT NOT NULL,
    "date" TIMESTAMP(3) NOT NULL,
    "salesCount" INTEGER NOT NULL DEFAULT 0,
    "salesRevenue" INTEGER NOT NULL DEFAULT 0,
    "salesCost" INTEGER NOT NULL DEFAULT 0,
    "salesProfit" INTEGER NOT NULL DEFAULT 0,
    "osOpened" INTEGER NOT NULL DEFAULT 0,
    "osClosed" INTEGER NOT NULL DEFAULT 0,
    "transactionsIn" INTEGER NOT NULL DEFAULT 0,
    "transactionsOut" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StoreDailyMetric_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DashboardSnapshot" (
    "id" TEXT NOT NULL,
    "storeId" TEXT NOT NULL,
    "date" TIMESTAMP(3) NOT NULL,
    "revenue" INTEGER NOT NULL DEFAULT 0,
    "profit" INTEGER NOT NULL DEFAULT 0,
    "profitMargin" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "salesCount" INTEGER NOT NULL DEFAULT 0,
    "ticketAverage" INTEGER NOT NULL DEFAULT 0,
    "osOpened" INTEGER NOT NULL DEFAULT 0,
    "osClosed" INTEGER NOT NULL DEFAULT 0,
    "transactionsIn" INTEGER NOT NULL DEFAULT 0,
    "transactionsOut" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DashboardSnapshot_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "FinancialPeriod_storeId_idx" ON "FinancialPeriod"("storeId");

-- CreateIndex
CREATE UNIQUE INDEX "FinancialPeriod_storeId_month_year_key" ON "FinancialPeriod"("storeId", "month", "year");

-- CreateIndex
CREATE INDEX "QuoteScenario_quoteId_idx" ON "QuoteScenario"("quoteId");

-- CreateIndex
CREATE INDEX "QuoteScenario_storeId_idx" ON "QuoteScenario"("storeId");

-- CreateIndex
CREATE INDEX "QuoteItem_scenarioId_idx" ON "QuoteItem"("scenarioId");

-- CreateIndex
CREATE INDEX "QuoteItem_productId_idx" ON "QuoteItem"("productId");

-- CreateIndex
CREATE INDEX "QuoteItem_storeId_idx" ON "QuoteItem"("storeId");

-- CreateIndex
CREATE INDEX "SavedReport_storeId_userId_idx" ON "SavedReport"("storeId", "userId");

-- CreateIndex
CREATE INDEX "ReportAlert_storeId_userId_idx" ON "ReportAlert"("storeId", "userId");

-- CreateIndex
CREATE INDEX "ScheduledReport_storeId_userId_idx" ON "ScheduledReport"("storeId", "userId");

-- CreateIndex
CREATE INDEX "StoreDailyMetric_storeId_date_idx" ON "StoreDailyMetric"("storeId", "date");

-- CreateIndex
CREATE UNIQUE INDEX "StoreDailyMetric_storeId_date_key" ON "StoreDailyMetric"("storeId", "date");

-- CreateIndex
CREATE INDEX "DashboardSnapshot_storeId_date_idx" ON "DashboardSnapshot"("storeId", "date");

-- CreateIndex
CREATE UNIQUE INDEX "DashboardSnapshot_storeId_date_key" ON "DashboardSnapshot"("storeId", "date");

-- CreateIndex
CREATE INDEX "Client_storeId_createdAt_idx" ON "Client"("storeId", "createdAt");

-- CreateIndex
CREATE INDEX "Commission_storeId_saleId_idx" ON "Commission"("storeId", "saleId");

-- CreateIndex
CREATE INDEX "Commission_storeId_serviceOrderId_idx" ON "Commission"("storeId", "serviceOrderId");

-- CreateIndex
CREATE INDEX "FinancialTransaction_storeId_paidDate_idx" ON "FinancialTransaction"("storeId", "paidDate");

-- CreateIndex
CREATE INDEX "FinancialTransaction_storeId_categoryId_idx" ON "FinancialTransaction"("storeId", "categoryId");

-- CreateIndex
CREATE INDEX "FinancialTransaction_storeId_dueDate_status_idx" ON "FinancialTransaction"("storeId", "dueDate", "status");

-- CreateIndex
CREATE INDEX "OSPhoto_storeId_idx" ON "OSPhoto"("storeId");

-- CreateIndex
CREATE INDEX "Payment_storeId_idx" ON "Payment"("storeId");

-- CreateIndex
CREATE INDEX "Quote_storeId_status_createdAt_idx" ON "Quote"("storeId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "RefreshToken_storeId_idx" ON "RefreshToken"("storeId");

-- CreateIndex
CREATE INDEX "Sale_storeId_status_createdAt_idx" ON "Sale"("storeId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "ServiceItem_storeId_idx" ON "ServiceItem"("storeId");

-- CreateIndex
CREATE UNIQUE INDEX "ServiceOrder_originQuoteId_key" ON "ServiceOrder"("originQuoteId");

-- CreateIndex
CREATE INDEX "ServiceOrder_storeId_status_createdAt_idx" ON "ServiceOrder"("storeId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "StatusHistory_storeId_idx" ON "StatusHistory"("storeId");

-- CreateIndex
CREATE INDEX "Warranty_storeId_status_endDate_idx" ON "Warranty"("storeId", "status", "endDate");

-- CreateIndex
CREATE UNIQUE INDEX "Warranty_serviceOrderId_storeId_key" ON "Warranty"("serviceOrderId", "storeId");

-- CreateIndex
CREATE UNIQUE INDEX "Warranty_saleId_storeId_key" ON "Warranty"("saleId", "storeId");

-- AddForeignKey
ALTER TABLE "RefreshToken" ADD CONSTRAINT "RefreshToken_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "Store"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ServiceOrder" ADD CONSTRAINT "ServiceOrder_originQuoteId_fkey" FOREIGN KEY ("originQuoteId") REFERENCES "Quote"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StatusHistory" ADD CONSTRAINT "StatusHistory_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "Store"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OSPhoto" ADD CONSTRAINT "OSPhoto_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "Store"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ServiceItem" ADD CONSTRAINT "ServiceItem_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "Store"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "Store"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinancialPeriod" ADD CONSTRAINT "FinancialPeriod_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "Store"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WarrantyClaim" ADD CONSTRAINT "WarrantyClaim_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "Store"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuoteScenario" ADD CONSTRAINT "QuoteScenario_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "Store"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuoteScenario" ADD CONSTRAINT "QuoteScenario_quoteId_fkey" FOREIGN KEY ("quoteId") REFERENCES "Quote"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuoteItem" ADD CONSTRAINT "QuoteItem_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "Store"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuoteItem" ADD CONSTRAINT "QuoteItem_scenarioId_fkey" FOREIGN KEY ("scenarioId") REFERENCES "QuoteScenario"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuoteItem" ADD CONSTRAINT "QuoteItem_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SavedReport" ADD CONSTRAINT "SavedReport_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "Store"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SavedReport" ADD CONSTRAINT "SavedReport_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReportAlert" ADD CONSTRAINT "ReportAlert_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "Store"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReportAlert" ADD CONSTRAINT "ReportAlert_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ScheduledReport" ADD CONSTRAINT "ScheduledReport_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "Store"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ScheduledReport" ADD CONSTRAINT "ScheduledReport_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StoreDailyMetric" ADD CONSTRAINT "StoreDailyMetric_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "Store"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DashboardSnapshot" ADD CONSTRAINT "DashboardSnapshot_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "Store"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
