import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { PrismaClient } from '@prisma/client';

const db = new PrismaClient();

describe('addPayment Idempotency Race Condition', () => {
    const TEST_STORE_ID = 'cmn6k44e500001yyxbgokyt3g';
    const TEST_USER_ID = 'cmn6vl5vu00011y2ifvkjxzb1';

    afterAll(async () => {
        await db.$disconnect();
    });

    it('should find existing payment by idempotencyKey', async () => {
        // Create a client and OS
        const client = await db.client.create({
            data: { storeId: TEST_STORE_ID, name: 'Idempotency Test Client' }
        });

        const os = await db.serviceOrder.create({
            data: {
                storeId: TEST_STORE_ID,
                clientId: client.id,
                technicianId: TEST_USER_ID,
                osNumber: Date.now() % 100000,
                status: 'OPEN',
                priority: 'NORMAL',
                laborCost: 0,
                partsCost: 0,
                discount: 0,
                additionalCost: 0,
                totalAmount: 50000,
                paidAmount: 0,
                paymentStatus: 'PENDING',
                warrantyDays: 90
            }
        });

        const idempotencyKey = `test-idempotency-${Date.now()}`;

        // Create first payment
        const payment1 = await db.payment.create({
            data: {
                storeId: TEST_STORE_ID,
                serviceOrderId: os.id,
                amount: 25000,
                method: 'CASH',
                installments: 1,
                receivedBy: TEST_USER_ID,
                idempotencyKey
            }
        });

        // Try to find by idempotencyKey - should find existing
        const existingPayment = await db.payment.findFirst({
            where: { storeId: TEST_STORE_ID, idempotencyKey }
        });

        expect(existingPayment).not.toBeNull();
        expect(existingPayment!.id).toBe(payment1.id);
        expect(existingPayment!.amount).toBe(25000);

        // Clean up
        await db.payment.deleteMany({ where: { serviceOrderId: os.id } }).catch(() => {});
        await db.serviceOrder.delete({ where: { id: os.id } }).catch(() => {});
        await db.client.delete({ where: { id: client.id } }).catch(() => {});
    });

    it('should handle unique constraint by returning existing payment on P2002', async () => {
        // This test verifies the behavior we want to implement
        // Create a client and OS
        const client = await db.client.create({
            data: { storeId: TEST_STORE_ID, name: 'Idempotency P2002 Test' }
        });

        const os = await db.serviceOrder.create({
            data: {
                storeId: TEST_STORE_ID,
                clientId: client.id,
                technicianId: TEST_USER_ID,
                osNumber: (Date.now() + 1) % 100000,
                status: 'OPEN',
                priority: 'NORMAL',
                laborCost: 0,
                partsCost: 0,
                discount: 0,
                additionalCost: 0,
                totalAmount: 50000,
                paidAmount: 0,
                paymentStatus: 'PENDING',
                warrantyDays: 90
            }
        });

        const idempotencyKey = `test-idempotency-p2002-${Date.now()}`;

        // Create first payment
        const payment1 = await db.payment.create({
            data: {
                storeId: TEST_STORE_ID,
                serviceOrderId: os.id,
                amount: 25000,
                method: 'PIX',
                installments: 1,
                receivedBy: TEST_USER_ID,
                idempotencyKey
            }
        });

        // Simulate what the fix will do: catch P2002 and return existing
        // In the actual code, this will be inside the catch block
        let caughtP2002 = false;
        let recoveredPayment = null;

        try {
            // Try to create duplicate - should throw P2002
            await db.payment.create({
                data: {
                    storeId: TEST_STORE_ID,
                    serviceOrderId: os.id,
                    amount: 25000,
                    method: 'PIX',
                    installments: 1,
                    receivedBy: TEST_USER_ID,
                    idempotencyKey // Same key = P2002
                }
            });
        } catch (error: any) {
            if (error?.code === 'P2002') {
                caughtP2002 = true;
                // This is what the fix will do - query existing
                recoveredPayment = await db.payment.findFirst({
                    where: { storeId: TEST_STORE_ID, idempotencyKey }
                });
            }
        }

        expect(caughtP2002).toBe(true);
        expect(recoveredPayment).not.toBeNull();
        expect(recoveredPayment!.id).toBe(payment1.id);

        // Clean up
        await db.payment.deleteMany({ where: { serviceOrderId: os.id } }).catch(() => {});
        await db.serviceOrder.delete({ where: { id: os.id } }).catch(() => {});
        await db.client.delete({ where: { id: client.id } }).catch(() => {});
    });

    it('should return null for non-existent idempotencyKey', async () => {
        const nonExistent = await db.payment.findFirst({
            where: { storeId: TEST_STORE_ID, idempotencyKey: 'non-existent-key-12345' }
        });

        expect(nonExistent).toBeNull();
    });
});
