-- AlterTable
ALTER TABLE "AuditLog" ADD COLUMN     "financialImpactCents" INTEGER;

-- Data migration: Convert Decimal to Cents (Int)
UPDATE "AuditLog" 
SET "financialImpactCents" = CAST(ROUND("financialImpact" * 100) AS INTEGER) 
WHERE "financialImpact" IS NOT NULL;
