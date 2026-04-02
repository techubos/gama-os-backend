/*
  Warnings:

  - You are about to alter the column `profitMargin` on the `DashboardSnapshot` table. The data in that column could be lost. The data in that column will be cast from `DoublePrecision` to `Decimal(5,2)`.

*/
-- AlterTable
ALTER TABLE "DashboardSnapshot" ALTER COLUMN "profitMargin" SET DATA TYPE DECIMAL(5,2);
