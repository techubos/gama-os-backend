/*
  Warnings:

  - You are about to drop the column `warrantyExpiry` on the `ServiceOrder` table. All the data in the column will be lost.

*/
-- AlterTable
ALTER TABLE "ServiceOrder" DROP COLUMN "warrantyExpiry";

-- AlterTable
ALTER TABLE "Warranty" ADD COLUMN     "sellerId" TEXT;

-- AddForeignKey
ALTER TABLE "Sale" ADD CONSTRAINT "Sale_sellerId_fkey" FOREIGN KEY ("sellerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Commission" ADD CONSTRAINT "Commission_goalId_fkey" FOREIGN KEY ("goalId") REFERENCES "Goal"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Warranty" ADD CONSTRAINT "Warranty_sellerId_fkey" FOREIGN KEY ("sellerId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
