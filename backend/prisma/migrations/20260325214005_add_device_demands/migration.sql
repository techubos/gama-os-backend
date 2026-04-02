-- CreateEnum
CREATE TYPE "DeviceDemandStatus" AS ENUM ('OPEN', 'ORDERED', 'ARRIVED', 'CLOSED', 'CANCELLED');

-- CreateTable
CREATE TABLE "DeviceDemand" (
    "id" TEXT NOT NULL,
    "storeId" TEXT NOT NULL,
    "clientId" TEXT,
    "createdById" TEXT NOT NULL,
    "brand" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "color" TEXT,
    "storage" TEXT,
    "desiredPrice" INTEGER,
    "maxPrice" INTEGER,
    "notes" TEXT,
    "status" "DeviceDemandStatus" NOT NULL DEFAULT 'OPEN',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DeviceDemand_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "DeviceDemand_storeId_idx" ON "DeviceDemand"("storeId");

-- CreateIndex
CREATE INDEX "DeviceDemand_storeId_status_idx" ON "DeviceDemand"("storeId", "status");

-- CreateIndex
CREATE INDEX "DeviceDemand_storeId_createdAt_idx" ON "DeviceDemand"("storeId", "createdAt");

-- AddForeignKey
ALTER TABLE "DeviceDemand" ADD CONSTRAINT "DeviceDemand_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "Store"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DeviceDemand" ADD CONSTRAINT "DeviceDemand_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DeviceDemand" ADD CONSTRAINT "DeviceDemand_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
