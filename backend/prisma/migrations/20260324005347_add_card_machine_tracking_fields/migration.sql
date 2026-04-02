-- AlterTable
ALTER TABLE "FinancialTransaction" ADD COLUMN     "feeAmount" INTEGER DEFAULT 0,
ADD COLUMN     "feePercentage" DECIMAL(5,4),
ADD COLUMN     "grossAmount" INTEGER DEFAULT 0,
ADD COLUMN     "machineId" TEXT,
ADD COLUMN     "machineNameSnapshot" TEXT,
ADD COLUMN     "operatorSnapshot" TEXT;

-- AlterTable
ALTER TABLE "Payment" ADD COLUMN     "machineId" TEXT,
ADD COLUMN     "machineNameSnapshot" TEXT,
ADD COLUMN     "operatorSnapshot" TEXT;

-- CreateIndex
CREATE INDEX "FinancialTransaction_storeId_machineId_idx" ON "FinancialTransaction"("storeId", "machineId");

-- CreateIndex
CREATE INDEX "Payment_machineId_idx" ON "Payment"("machineId");

-- AddForeignKey
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_machineId_fkey" FOREIGN KEY ("machineId") REFERENCES "CardMachine"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinancialTransaction" ADD CONSTRAINT "FinancialTransaction_machineId_fkey" FOREIGN KEY ("machineId") REFERENCES "CardMachine"("id") ON DELETE SET NULL ON UPDATE CASCADE;
