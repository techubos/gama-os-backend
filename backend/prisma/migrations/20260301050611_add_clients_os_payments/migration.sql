-- CreateEnum
CREATE TYPE "OSStatus" AS ENUM ('OPEN', 'IN_ANALYSIS', 'WAITING_APPROVAL', 'IN_REPAIR', 'WAITING_PART', 'QUALITY_CHECK', 'WAITING_PICKUP', 'DELIVERED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "OSPriority" AS ENUM ('NORMAL', 'URGENT', 'EXPRESS');

-- CreateEnum
CREATE TYPE "PaymentMethod" AS ENUM ('CASH', 'PIX', 'CREDIT_CARD', 'DEBIT_CARD', 'BANK_TRANSFER', 'INSTALLMENT', 'OTHER');

-- CreateEnum
CREATE TYPE "PaymentStatus" AS ENUM ('PENDING', 'PAID', 'PARTIAL', 'REFUNDED', 'CANCELLED');

-- CreateTable
CREATE TABLE "Client" (
    "id" TEXT NOT NULL,
    "storeId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT,
    "phone" TEXT,
    "phone2" TEXT,
    "cpfCnpj" TEXT,
    "birthDate" TIMESTAMP(3),
    "zipCode" TEXT,
    "street" TEXT,
    "number" TEXT,
    "complement" TEXT,
    "neighborhood" TEXT,
    "city" TEXT,
    "state" TEXT,
    "notes" TEXT,
    "source" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Client_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OSSequence" (
    "id" TEXT NOT NULL,
    "storeId" TEXT NOT NULL,
    "lastNumber" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "OSSequence_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ServiceOrder" (
    "id" TEXT NOT NULL,
    "storeId" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "technicianId" TEXT,
    "osNumber" INTEGER NOT NULL,
    "status" "OSStatus" NOT NULL DEFAULT 'OPEN',
    "priority" "OSPriority" NOT NULL DEFAULT 'NORMAL',
    "deviceBrand" TEXT,
    "deviceModel" TEXT,
    "deviceImei" TEXT,
    "deviceColor" TEXT,
    "deviceStorage" TEXT,
    "devicePassword" BOOLEAN NOT NULL DEFAULT false,
    "deviceCondition" TEXT,
    "reportedIssue" TEXT,
    "diagnosis" TEXT,
    "solution" TEXT,
    "checklist" JSONB DEFAULT '[]',
    "laborCost" INTEGER NOT NULL DEFAULT 0,
    "partsCost" INTEGER NOT NULL DEFAULT 0,
    "discount" INTEGER NOT NULL DEFAULT 0,
    "additionalCost" INTEGER NOT NULL DEFAULT 0,
    "totalAmount" INTEGER NOT NULL DEFAULT 0,
    "paidAmount" INTEGER NOT NULL DEFAULT 0,
    "paymentStatus" "PaymentStatus" NOT NULL DEFAULT 'PENDING',
    "warrantyDays" INTEGER NOT NULL DEFAULT 90,
    "warrantyExpiry" TIMESTAMP(3),
    "publicToken" TEXT,
    "internalNotes" TEXT,
    "estimatedDate" TIMESTAMP(3),
    "startedAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "deliveredAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ServiceOrder_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StatusHistory" (
    "id" TEXT NOT NULL,
    "serviceOrderId" TEXT NOT NULL,
    "fromStatus" "OSStatus",
    "toStatus" "OSStatus" NOT NULL,
    "changedBy" TEXT,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StatusHistory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Payment" (
    "id" TEXT NOT NULL,
    "serviceOrderId" TEXT NOT NULL,
    "amount" INTEGER NOT NULL,
    "method" "PaymentMethod" NOT NULL,
    "feePercentage" DECIMAL(5,4),
    "feeAmount" INTEGER,
    "netAmount" INTEGER,
    "installments" INTEGER NOT NULL DEFAULT 1,
    "reference" TEXT,
    "notes" TEXT,
    "receivedBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Payment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Client_storeId_idx" ON "Client"("storeId");

-- CreateIndex
CREATE INDEX "Client_storeId_name_idx" ON "Client"("storeId", "name");

-- CreateIndex
CREATE INDEX "Client_storeId_phone_idx" ON "Client"("storeId", "phone");

-- CreateIndex
CREATE INDEX "Client_storeId_cpfCnpj_idx" ON "Client"("storeId", "cpfCnpj");

-- CreateIndex
CREATE INDEX "Client_storeId_email_idx" ON "Client"("storeId", "email");

-- CreateIndex
CREATE UNIQUE INDEX "OSSequence_storeId_key" ON "OSSequence"("storeId");

-- CreateIndex
CREATE UNIQUE INDEX "ServiceOrder_publicToken_key" ON "ServiceOrder"("publicToken");

-- CreateIndex
CREATE INDEX "ServiceOrder_storeId_idx" ON "ServiceOrder"("storeId");

-- CreateIndex
CREATE INDEX "ServiceOrder_storeId_status_idx" ON "ServiceOrder"("storeId", "status");

-- CreateIndex
CREATE INDEX "ServiceOrder_storeId_clientId_idx" ON "ServiceOrder"("storeId", "clientId");

-- CreateIndex
CREATE INDEX "ServiceOrder_storeId_technicianId_idx" ON "ServiceOrder"("storeId", "technicianId");

-- CreateIndex
CREATE INDEX "ServiceOrder_storeId_createdAt_idx" ON "ServiceOrder"("storeId", "createdAt");

-- CreateIndex
CREATE INDEX "ServiceOrder_storeId_paymentStatus_idx" ON "ServiceOrder"("storeId", "paymentStatus");

-- CreateIndex
CREATE INDEX "ServiceOrder_publicToken_idx" ON "ServiceOrder"("publicToken");

-- CreateIndex
CREATE UNIQUE INDEX "ServiceOrder_storeId_osNumber_key" ON "ServiceOrder"("storeId", "osNumber");

-- CreateIndex
CREATE INDEX "StatusHistory_serviceOrderId_idx" ON "StatusHistory"("serviceOrderId");

-- CreateIndex
CREATE INDEX "Payment_serviceOrderId_idx" ON "Payment"("serviceOrderId");

-- AddForeignKey
ALTER TABLE "Client" ADD CONSTRAINT "Client_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "Store"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OSSequence" ADD CONSTRAINT "OSSequence_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "Store"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ServiceOrder" ADD CONSTRAINT "ServiceOrder_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "Store"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ServiceOrder" ADD CONSTRAINT "ServiceOrder_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ServiceOrder" ADD CONSTRAINT "ServiceOrder_technicianId_fkey" FOREIGN KEY ("technicianId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StatusHistory" ADD CONSTRAINT "StatusHistory_serviceOrderId_fkey" FOREIGN KEY ("serviceOrderId") REFERENCES "ServiceOrder"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_serviceOrderId_fkey" FOREIGN KEY ("serviceOrderId") REFERENCES "ServiceOrder"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
