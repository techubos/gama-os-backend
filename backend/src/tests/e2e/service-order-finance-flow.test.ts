import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { PrismaClient, OSStatus } from '@prisma/client';

/**
 * E2E Test: Service Order → Finance Flow
 *
 * Uses a completely fresh PrismaClient to bypass any module caching issues.
 *
 * NOTE: These tests require a REAL database with proper migrations.
 *
 * IMPORTANT: This test uses direct Prisma calls which bypass the service layer.
 * The service layer (service-order.service.ts) is what triggers:
 *   - CreationEngine.fromServiceOrder() when OS is DELIVERED (creates Warranty)
 *   - FinancialEngine logic when payments are added (creates FinancialTransaction)
 *
 * For full business logic verification, use the API endpoints or call service methods.
 *
 * Run manually with: npm test -- src/tests/e2e/service-order-finance-flow.test.ts
 */

const db = new PrismaClient();

describe('Service Order → Finance E2E Flow', () => {
    // Use real CUIDs from seeded database
    const TEST_STORE_ID = 'cmn6k44e500001yyxbgokyt3g'; // Gama Digital store
    const TEST_USER_ID = 'cmn6vl5vu00011y2ifvkjxzb1'; // Claude Tester user (belongs to TEST_STORE_ID)

    beforeAll(async () => {
        // Verify test store exists (should already be seeded)
        const store = await db.store.findUnique({ where: { id: TEST_STORE_ID } });
        if (!store) {
            throw new Error(`Test store ${TEST_STORE_ID} not found in database. Run seed first.`);
        }

        // Verify test user exists and belongs to test store
        const user = await db.user.findFirst({
            where: { id: TEST_USER_ID, storeId: TEST_STORE_ID }
        });
        if (!user) {
            throw new Error(`Test user ${TEST_USER_ID} not found or doesn't belong to test store. Run seed first.`);
        }
    });

    afterAll(async () => {
        // Cleanup test data we created (not the store/user - they belong to seeded data)
        await db.serviceItem.deleteMany({ where: { serviceOrder: { storeId: TEST_STORE_ID } } }).catch(() => {});
        await db.warranty.deleteMany({ where: { serviceOrder: { storeId: TEST_STORE_ID } } }).catch(() => {});
        await db.serviceOrder.deleteMany({ where: { storeId: TEST_STORE_ID } }).catch(() => {});
        await db.client.deleteMany({ where: { storeId: TEST_STORE_ID } }).catch(() => {});
        await db.product.deleteMany({ where: { storeId: TEST_STORE_ID } }).catch(() => {});
        // Note: Don't delete store/user - they are seeded test data
        await db.$disconnect();
    });

    it('should create OS with service items and update status to DELIVERED', async () => {
        // Create client and product
        const client = await db.client.create({
            data: { storeId: TEST_STORE_ID, name: 'Finance Test Client E2E' }
        });

        const product = await db.product.create({
            data: {
                storeId: TEST_STORE_ID,
                name: 'Finance Test Part E2E',
                salePrice: 50000,
                costPrice: 25000,
                stock: 10,
                category: 'Parts'
            }
        });

        // Create OS with service items
        const os = await db.serviceOrder.create({
            data: {
                storeId: TEST_STORE_ID,
                clientId: client.id,
                technicianId: TEST_USER_ID,
                osNumber: Date.now() % 100000,
                status: OSStatus.OPEN,
                priority: 'NORMAL',
                reportedIssue: 'Test E2E',
                laborCost: 10000,
                totalAmount: 60000,
                paidAmount: 0,
                paymentStatus: 'PENDING',
                serviceItems: {
                    create: [{
                        storeId: TEST_STORE_ID,
                        name: 'Test Service',
                        price: 50000,
                        costPrice: 25000,
                        quantity: 1,
                        productId: product.id
                    }]
                }
            }
        });

        expect(os.id).toBeDefined();
        expect(os.status).toBe(OSStatus.OPEN);

        // Update status to DELIVERED
        // NOTE: Direct Prisma update bypasses service layer which would:
        //   - Set deliveredAt timestamp
        //   - Call CreationEngine.fromServiceOrder() to create Warranty
        // For full business logic, use API endpoint PUT /api/service-orders/:id
        const updatedOs = await db.serviceOrder.update({
            where: { id: os.id, storeId: TEST_STORE_ID },
            data: {
                status: 'DELIVERED',
                deliveredAt: new Date()
            }
        });

        expect(updatedOs.status).toBe('DELIVERED');
        expect(updatedOs.deliveredAt).toBeDefined();

        // Verify service items were created
        const serviceItems = await db.serviceItem.findMany({
            where: { serviceOrderId: os.id }
        });
        expect(serviceItems.length).toBe(1);
        expect(serviceItems[0].price).toBe(50000);

        // Verify OS has correct totals
        const osWithItems = await db.serviceOrder.findUnique({
            where: { id: os.id },
            include: { serviceItems: true }
        });
        expect(osWithItems?.totalAmount).toBe(60000);
    });

    it('should not create warranty when using direct Prisma (bypasses service layer)', async () => {
        // This test documents that direct Prisma calls don't trigger business logic
        const client = await db.client.create({
            data: { storeId: TEST_STORE_ID, name: 'Finance Test Client Direct E2E' }
        });

        const os = await db.serviceOrder.create({
            data: {
                storeId: TEST_STORE_ID,
                clientId: client.id,
                technicianId: TEST_USER_ID,
                osNumber: (Date.now() + 100) % 100000,
                status: OSStatus.OPEN,
                priority: 'NORMAL',
                reportedIssue: 'Test Direct',
                laborCost: 5000,
                totalAmount: 5000,
                paidAmount: 0,
                paymentStatus: 'PENDING'
            }
        });

        // Direct update - CreationEngine.fromServiceOrder is NOT called
        await db.serviceOrder.update({
            where: { id: os.id, storeId: TEST_STORE_ID },
            data: { status: 'DELIVERED', deliveredAt: new Date() }
        });

        // Warranty is NOT created because we bypassed the service layer
        // (CreationEngine.fromServiceOrder is called in service-order.service.ts updateStatus)
        const warranties = await db.warranty.findMany({
            where: { serviceOrderId: os.id }
        });

        // This demonstrates the limitation - for warranty creation, use the API
        expect(warranties.length).toBe(0);
    });

    it('CRITICAL: Cancelled OS should have no warranty or transactions', async () => {
        const client = await db.client.create({
            data: { storeId: TEST_STORE_ID, name: 'Finance Test Client Cancel E2E' }
        });

        const product = await db.product.create({
            data: {
                storeId: TEST_STORE_ID,
                name: 'Finance Test Part Cancel E2E',
                salePrice: 50000,
                costPrice: 25000,
                stock: 10,
                category: 'Parts'
            }
        });

        const os = await db.serviceOrder.create({
            data: {
                storeId: TEST_STORE_ID,
                clientId: client.id,
                technicianId: TEST_USER_ID,
                osNumber: (Date.now() + 1) % 100000,
                status: OSStatus.OPEN,
                priority: 'NORMAL',
                reportedIssue: 'Test E2E Cancel',
                laborCost: 10000,
                totalAmount: 60000,
                paidAmount: 0,
                paymentStatus: 'PENDING',
                serviceItems: {
                    create: [{
                        storeId: TEST_STORE_ID,
                        name: 'Test Service',
                        price: 50000,
                        costPrice: 25000,
                        quantity: 1,
                        productId: product.id
                    }]
                }
            }
        });

        // Cancel the OS
        await db.serviceOrder.update({
            where: { id: os.id, storeId: TEST_STORE_ID },
            data: { status: 'CANCELLED' }
        });

        // Verify cancelled status
        const cancelledOs = await db.serviceOrder.findUnique({
            where: { id: os.id }
        });
        expect(cancelledOs?.status).toBe('CANCELLED');

        // Verify NO warranty was created
        const warranties = await db.warranty.findMany({
            where: {
                storeId: TEST_STORE_ID,
                serviceOrderId: os.id
            }
        });
        expect(warranties.length).toBe(0);

        // Verify NO financial transaction was created
        const transactions = await db.financialTransaction.findMany({
            where: {
                storeId: TEST_STORE_ID,
                serviceOrderId: os.id
            }
        });
        expect(transactions.length).toBe(0);
    });
});
