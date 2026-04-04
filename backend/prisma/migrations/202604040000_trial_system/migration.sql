-- 1. Criar enum TrialStatus
CREATE TYPE "TrialStatus" AS ENUM ('PENDING', 'ACTIVE', 'EXPIRED', 'CONVERTED', 'CANCELLED');

-- 2. Adicionar campos em Store
ALTER TABLE "Store" ADD COLUMN "utmSource" TEXT;
ALTER TABLE "Store" ADD COLUMN "utmMedium" TEXT;
ALTER TABLE "Store" ADD COLUMN "utmCampaign" TEXT;
ALTER TABLE "Store" ADD COLUMN "utmContent" TEXT;
ALTER TABLE "Store" ADD COLUMN "trialStatus" "TrialStatus" NOT NULL DEFAULT 'PENDING';
ALTER TABLE "Store" ADD COLUMN "trialStartedAt" TIMESTAMP;
ALTER TABLE "Store" ADD COLUMN "trialEndsAt" TIMESTAMP;

-- 3. Criar tabela TrialLead
CREATE TABLE "TrialLead" (
  "id" TEXT NOT NULL DEFAULT gen_random_uuid()::text,
  "storeId" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "whatsapp" TEXT NOT NULL,
  "email" TEXT NOT NULL,
  "storeName" TEXT NOT NULL,
  "city" TEXT NOT NULL,
  "state" TEXT NOT NULL,
  "howFound" TEXT NOT NULL,
  "businessType" TEXT NOT NULL,
  "technicianCount" TEXT,
  "couponCode" TEXT,
  "couponId" TEXT,
  "affiliateId" TEXT,
  "utmSource" TEXT,
  "utmMedium" TEXT,
  "utmCampaign" TEXT,
  "utmContent" TEXT,
  "ipAddress" TEXT,
  "userAgent" TEXT,
  "confirmationToken" TEXT,
  "tokenExpiresAt" TIMESTAMP,
  "trialStartedAt" TIMESTAMP NOT NULL DEFAULT NOW(),
  "trialEndsAt" TIMESTAMP NOT NULL,
  "trialStatus" "TrialStatus" NOT NULL DEFAULT 'PENDING',
  "emailConfirmedAt" TIMESTAMP,
  "onboardingCompleted" BOOLEAN NOT NULL DEFAULT false,
  "osCreatedCount" INTEGER NOT NULL DEFAULT 0,
  "productsCreated" INTEGER NOT NULL DEFAULT 0,
  "notes" TEXT,
  "isVip" BOOLEAN NOT NULL DEFAULT false,
  "createdAt" TIMESTAMP NOT NULL DEFAULT NOW(),
  "updatedAt" TIMESTAMP NOT NULL DEFAULT NOW(),
  CONSTRAINT "TrialLead_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "TrialLead_storeId_key" UNIQUE ("storeId"),
  CONSTRAINT "TrialLead_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "Store"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- 4. Índices
CREATE INDEX "TrialLead_email_idx" ON "TrialLead"("email");
CREATE INDEX "TrialLead_trialStatus_idx" ON "TrialLead"("trialStatus");
CREATE INDEX "TrialLead_couponCode_idx" ON "TrialLead"("couponCode");
CREATE INDEX "TrialLead_affiliateId_idx" ON "TrialLead"("affiliateId");
CREATE INDEX "TrialLead_createdAt_idx" ON "TrialLead"("createdAt");