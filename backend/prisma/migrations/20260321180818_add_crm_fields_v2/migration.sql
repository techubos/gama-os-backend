-- AlterTable
ALTER TABLE "ServiceOrder" ADD COLUMN     "approvedAt" TIMESTAMP(3),
ADD COLUMN     "lastContactAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "lostAt" TIMESTAMP(3),
ADD COLUMN     "rejectionReason" TEXT;
