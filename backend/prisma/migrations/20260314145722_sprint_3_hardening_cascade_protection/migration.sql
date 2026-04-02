/*
  Warnings:

  - The values [REJECTED] on the enum `SuggestionStatus` will be removed. If these variants are still used in the database, this will fail.
  - You are about to drop the column `updatedAt` on the `SuggestionComment` table. All the data in the column will be lost.

*/
-- AlterEnum
BEGIN;
CREATE TYPE "SuggestionStatus_new" AS ENUM ('OPEN', 'PLANNED', 'IN_PROGRESS', 'DONE', 'CANCELLED');
ALTER TABLE "public"."Suggestion" ALTER COLUMN "status" DROP DEFAULT;
ALTER TABLE "Suggestion" ALTER COLUMN "status" TYPE "SuggestionStatus_new" USING ("status"::text::"SuggestionStatus_new");
ALTER TYPE "SuggestionStatus" RENAME TO "SuggestionStatus_old";
ALTER TYPE "SuggestionStatus_new" RENAME TO "SuggestionStatus";
DROP TYPE "public"."SuggestionStatus_old";
ALTER TABLE "Suggestion" ALTER COLUMN "status" SET DEFAULT 'OPEN';
COMMIT;

-- DropForeignKey
ALTER TABLE "QuoteItem" DROP CONSTRAINT "QuoteItem_scenarioId_fkey";

-- DropForeignKey
ALTER TABLE "QuoteScenario" DROP CONSTRAINT "QuoteScenario_quoteId_fkey";

-- DropForeignKey
ALTER TABLE "Suggestion" DROP CONSTRAINT "Suggestion_storeId_fkey";

-- DropForeignKey
ALTER TABLE "SuggestionComment" DROP CONSTRAINT "SuggestionComment_storeId_fkey";

-- DropForeignKey
ALTER TABLE "SuggestionVote" DROP CONSTRAINT "SuggestionVote_userId_fkey";

-- DropIndex
DROP INDEX "Suggestion_storeId_createdAt_idx";

-- DropIndex
DROP INDEX "Suggestion_storeId_status_idx";

-- DropIndex
DROP INDEX "Suggestion_storeId_voteCount_idx";

-- DropIndex
DROP INDEX "SuggestionVote_suggestionId_idx";

-- DropIndex
DROP INDEX "SuggestionVote_userId_idx";

-- AlterTable
ALTER TABLE "Suggestion" ALTER COLUMN "priority" DROP NOT NULL,
ALTER COLUMN "priority" SET DEFAULT 'MEDIUM';

-- AlterTable
ALTER TABLE "SuggestionComment" DROP COLUMN "updatedAt";

-- CreateIndex
CREATE INDEX "Suggestion_authorId_idx" ON "Suggestion"("authorId");

-- CreateIndex
CREATE INDEX "Suggestion_status_idx" ON "Suggestion"("status");

-- AddForeignKey
ALTER TABLE "QuoteScenario" ADD CONSTRAINT "QuoteScenario_quoteId_fkey" FOREIGN KEY ("quoteId") REFERENCES "Quote"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuoteItem" ADD CONSTRAINT "QuoteItem_scenarioId_fkey" FOREIGN KEY ("scenarioId") REFERENCES "QuoteScenario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
