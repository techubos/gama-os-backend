-- =====================================================
-- ADD: MovementStatus enum (ACTIVE, CANCELLED)
-- =====================================================
DO $$ BEGIN
    CREATE TYPE "MovementStatus" AS ENUM ('ACTIVE', 'CANCELLED');
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

-- =====================================================
-- ADD: status field to CashMovement
-- =====================================================
ALTER TABLE "CashMovement" ADD COLUMN "status" "MovementStatus" NOT NULL DEFAULT 'ACTIVE';

-- =====================================================
-- ADD: idempotencyKey field to Payment
-- =====================================================
ALTER TABLE "Payment" ADD COLUMN "idempotencyKey" TEXT;

-- =====================================================
-- ADD: unique constraint on Payment(storeId, idempotencyKey)
-- Only applies when idempotencyKey is not null
-- =====================================================
CREATE UNIQUE INDEX "Payment_storeId_idempotencyKey_unique"
    ON "Payment"("storeId", "idempotencyKey")
    WHERE "idempotencyKey" IS NOT NULL;
