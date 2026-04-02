-- AlterTable
ALTER TABLE "Client" ADD COLUMN     "healthScore" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "healthStatus" TEXT NOT NULL DEFAULT 'new',
ADD COLUMN     "inactiveLevel" TEXT NOT NULL DEFAULT 'none',
ADD COLUMN     "inactiveSince" TIMESTAMP(3),
ADD COLUMN     "lastActivityAt" TIMESTAMP(3),
ADD COLUMN     "reactivatedAt" TIMESTAMP(3),
ADD COLUMN     "reactivatedBy" TEXT,
ADD COLUMN     "reactivationNote" TEXT;
