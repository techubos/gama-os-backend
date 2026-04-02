-- CreateEnum
CREATE TYPE "DeviceUnitStatus" AS ENUM ('AVAILABLE', 'RESERVED', 'SOLD', 'TRADE_IN', 'ON_DEMAND', 'RETURNED');

-- CreateEnum
CREATE TYPE "DeviceCondition" AS ENUM ('NEW', 'EXCELLENT', 'GOOD', 'FAIR', 'POOR');

-- AlterTable
ALTER TABLE "Client" ADD COLUMN     "portalToken" TEXT;

-- AlterTable
ALTER TABLE "Store" ADD COLUMN     "linkBioConfig" JSONB DEFAULT '{"links":[],"theme":"classico","social":{"whatsapp":"","instagram":"","facebook":"","email":""},"enabled":false}';

-- CreateTable
CREATE TABLE "DeviceUnit" (
    "id" TEXT NOT NULL,
    "storeId" TEXT NOT NULL,
    "productId" TEXT,
    "brand" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "color" TEXT,
    "storage" TEXT,
    "imei" TEXT,
    "serialNumber" TEXT,
    "condition" "DeviceCondition" NOT NULL DEFAULT 'GOOD',
    "status" "DeviceUnitStatus" NOT NULL DEFAULT 'AVAILABLE',
    "costPrice" INTEGER NOT NULL DEFAULT 0,
    "salePrice" INTEGER NOT NULL DEFAULT 0,
    "supplierId" TEXT,
    "notes" TEXT,
    "acquiredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "soldAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DeviceUnit_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DevicePurchase" (
    "id" TEXT NOT NULL,
    "storeId" TEXT NOT NULL,
    "deviceUnitId" TEXT NOT NULL,
    "sellerName" TEXT NOT NULL,
    "sellerCpf" TEXT NOT NULL,
    "paidAmount" INTEGER NOT NULL DEFAULT 0,
    "expectedSalePrice" INTEGER NOT NULL DEFAULT 0,
    "notes" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DevicePurchase_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DeviceTradeIn" (
    "id" TEXT NOT NULL,
    "storeId" TEXT NOT NULL,
    "deviceUnitId" TEXT NOT NULL,
    "clientId" TEXT,
    "saleId" TEXT,
    "creditValue" INTEGER NOT NULL DEFAULT 0,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DeviceTradeIn_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "DeviceUnit_storeId_idx" ON "DeviceUnit"("storeId");

-- CreateIndex
CREATE INDEX "DeviceUnit_storeId_status_idx" ON "DeviceUnit"("storeId", "status");

-- CreateIndex
CREATE INDEX "DeviceUnit_storeId_createdAt_idx" ON "DeviceUnit"("storeId", "createdAt");

-- CreateIndex
CREATE INDEX "DeviceUnit_storeId_brand_idx" ON "DeviceUnit"("storeId", "brand");

-- CreateIndex
CREATE INDEX "DeviceUnit_storeId_model_idx" ON "DeviceUnit"("storeId", "model");

-- CreateIndex
CREATE INDEX "DeviceUnit_storeId_imei_idx" ON "DeviceUnit"("storeId", "imei");

-- CreateIndex
CREATE INDEX "DeviceUnit_storeId_serialNumber_idx" ON "DeviceUnit"("storeId", "serialNumber");

-- CreateIndex
CREATE UNIQUE INDEX "DeviceUnit_storeId_imei_key" ON "DeviceUnit"("storeId", "imei");

-- CreateIndex
CREATE UNIQUE INDEX "DeviceUnit_storeId_serialNumber_key" ON "DeviceUnit"("storeId", "serialNumber");

-- CreateIndex
CREATE INDEX "DevicePurchase_storeId_idx" ON "DevicePurchase"("storeId");

-- CreateIndex
CREATE INDEX "DevicePurchase_storeId_createdAt_idx" ON "DevicePurchase"("storeId", "createdAt");

-- CreateIndex
CREATE INDEX "DeviceTradeIn_storeId_idx" ON "DeviceTradeIn"("storeId");

-- CreateIndex
CREATE INDEX "DeviceTradeIn_storeId_createdAt_idx" ON "DeviceTradeIn"("storeId", "createdAt");

-- CreateIndex
CREATE INDEX "DeviceTradeIn_storeId_saleId_idx" ON "DeviceTradeIn"("storeId", "saleId");

-- AddForeignKey
ALTER TABLE "DeviceUnit" ADD CONSTRAINT "DeviceUnit_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "Store"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DeviceUnit" ADD CONSTRAINT "DeviceUnit_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DevicePurchase" ADD CONSTRAINT "DevicePurchase_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "Store"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DevicePurchase" ADD CONSTRAINT "DevicePurchase_deviceUnitId_fkey" FOREIGN KEY ("deviceUnitId") REFERENCES "DeviceUnit"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DevicePurchase" ADD CONSTRAINT "DevicePurchase_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DeviceTradeIn" ADD CONSTRAINT "DeviceTradeIn_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "Store"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DeviceTradeIn" ADD CONSTRAINT "DeviceTradeIn_deviceUnitId_fkey" FOREIGN KEY ("deviceUnitId") REFERENCES "DeviceUnit"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DeviceTradeIn" ADD CONSTRAINT "DeviceTradeIn_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DeviceTradeIn" ADD CONSTRAINT "DeviceTradeIn_saleId_fkey" FOREIGN KEY ("saleId") REFERENCES "Sale"("id") ON DELETE SET NULL ON UPDATE CASCADE;
