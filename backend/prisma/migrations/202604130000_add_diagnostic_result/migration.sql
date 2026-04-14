BEGIN;

-- Add DIAGNOSIS_PENDING to enum (PostgreSQL syntax - no IF NOT EXISTS support)
ALTER TYPE "OSStatus" ADD VALUE 'DIAGNOSIS_PENDING';

-- Add portalDiagnosticVisibility to ServiceOrder
ALTER TABLE "ServiceOrder" ADD COLUMN IF NOT EXISTS "portalDiagnosticVisibility" Boolean NOT NULL DEFAULT false;

-- Create DiagnosticResult table
CREATE TABLE "DiagnosticResult" (
  "id" Text NOT NULL,
  "serviceOrderId" Text NOT NULL,
  "token" Text NOT NULL,
  "status" Text NOT NULL DEFAULT 'PENDING',
  "results" Json NOT NULL DEFAULT '{}',
  "technicianId" Text,
  "startedAt" Timestamp(6),
  "completedAt" Timestamp(6),
  "createdAt" Timestamp(6) NOT NULL DEFAULT now(),
  "updatedAt" Timestamp(6) NOT NULL DEFAULT now(),
  CONSTRAINT "DiagnosticResult_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "DiagnosticResult_serviceOrderId_key" UNIQUE ("serviceOrderId"),
  CONSTRAINT "DiagnosticResult_token_key" UNIQUE ("token")
);

ALTER TABLE "DiagnosticResult" ADD CONSTRAINT "DiagnosticResult_serviceOrderId_fkey"
  FOREIGN KEY ("serviceOrderId") REFERENCES "ServiceOrder" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE INDEX "DiagnosticResult_serviceOrderId_idx" ON "DiagnosticResult" ("serviceOrderId");
CREATE INDEX "DiagnosticResult_token_idx" ON "DiagnosticResult" ("token");

COMMIT;