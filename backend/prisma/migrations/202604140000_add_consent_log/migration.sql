BEGIN;

-- Create ConsentLog table for LGPD consent tracking
CREATE TABLE "consent_log" (
  "id" Text NOT NULL,
  "userId" Text NOT NULL,
  "consentType" Text NOT NULL,
  "grantedAt" Timestamp(6) NOT NULL DEFAULT now(),
  "ipAddress" Text,
  "userAgent" Text,
  "version" Text NOT NULL,
  CONSTRAINT "ConsentLog_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "consent_log" ADD CONSTRAINT "consent_log_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE INDEX "consent_log_userId_idx" ON "consent_log" ("userId");

COMMIT;