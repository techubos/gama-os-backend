-- DropIndex
DROP INDEX "TeamMember_teamId_userId_key";

-- AlterTable
ALTER TABLE "TeamMember" ADD COLUMN     "leftAt" TIMESTAMP(3);

-- CreateIndex
CREATE INDEX "TeamMember_createdAt_leftAt_idx" ON "TeamMember"("createdAt", "leftAt");
