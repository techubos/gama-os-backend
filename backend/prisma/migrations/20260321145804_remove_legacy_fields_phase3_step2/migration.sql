/*
  Warnings:

  - The values [DEVICE_SALES,CONVERSION,WARRANTY_REDUCTION] on the enum `GoalType` will be removed. If these variants are still used in the database, this will fail.
  - You are about to drop the column `canCancelSales` on the `User` table. All the data in the column will be lost.
  - You are about to drop the column `canEditPrices` on the `User` table. All the data in the column will be lost.
  - You are about to drop the column `commissionBase` on the `User` table. All the data in the column will be lost.
  - You are about to drop the column `commissionType` on the `User` table. All the data in the column will be lost.
  - You are about to drop the column `commissionValue` on the `User` table. All the data in the column will be lost.
  - A unique constraint covering the columns `[goalId,userId,period]` on the table `Commission` will be added. If there are existing duplicate values, this will fail.

*/
-- AlterEnum
BEGIN;
CREATE TYPE "GoalType_new" AS ENUM ('REVENUE', 'PROFIT', 'SALES_COUNT', 'MARGIN', 'TICKET');
ALTER TABLE "public"."Goal" ALTER COLUMN "type" DROP DEFAULT;
ALTER TABLE "Goal" ALTER COLUMN "type" TYPE "GoalType_new" USING ("type"::text::"GoalType_new");
ALTER TYPE "GoalType" RENAME TO "GoalType_old";
ALTER TYPE "GoalType_new" RENAME TO "GoalType";
DROP TYPE "public"."GoalType_old";
ALTER TABLE "Goal" ALTER COLUMN "type" SET DEFAULT 'REVENUE';
COMMIT;

-- AlterTable
ALTER TABLE "Commission" ADD COLUMN     "goalId" TEXT,
ADD COLUMN     "period" TEXT;

-- AlterTable
ALTER TABLE "Goal" ADD COLUMN     "rewardAmount" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "rewardTiers" JSONB;

-- AlterTable
ALTER TABLE "User" DROP COLUMN "canCancelSales",
DROP COLUMN "canEditPrices",
DROP COLUMN "commissionBase",
DROP COLUMN "commissionType",
DROP COLUMN "commissionValue";

-- CreateIndex
CREATE UNIQUE INDEX "Commission_goalId_userId_period_key" ON "Commission"("goalId", "userId", "period");
