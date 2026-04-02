import { describe, it, expect, beforeEach, vi } from 'vitest';
import { ServiceOrderService } from '../modules/service-orders/service-order.service.js';
import { prisma } from '../config/database.js';

describe('ServiceOrder Stock Reconciliation', () => {
    const storeId = 'test-store-id';
    const userId = 'test-user-id';
    let clientId: string;
    let productId1: string;
    let productId2: string;

    beforeEach(async () => {
        // Setup initial data for each test
        // Caution: This hits the DB

        // Ensure user exists (Fix for Tenant Guard in tests)
        const existingUser = await prisma.user.findUnique({
            where: { id: userId, storeId }
        });

        if (!existingUser) {
            await prisma.user.create({
                data: { id: userId, storeId, name: 'Tester', email: 'test@example.com', passwordHash: 'hash', role: 'DEV' }
            });
        }

        // Create client
        const client = await prisma.client.create({
            data: { storeId, name: 'Test Client' }
        });
        clientId = client.id;

        // Create products with stock
        const p1 = await prisma.product.create({
            data: { storeId, name: 'Screen iPhone 13', salePrice: 100000, costPrice: 50000, stock: 10, category: 'Parts' }
        });
        productId1 = p1.id;

        const p2 = await prisma.product.create({
            data: { storeId, name: 'Battery iPhone 13', salePrice: 50000, costPrice: 20000, stock: 10, category: 'Parts' }
        });
        productId2 = p2.id;
    });

    it('Scenario 1: Creating OS should decrement stock', async () => {
        const os = await ServiceOrderService.create(storeId, userId, {
            clientId,
            priority: 'NORMAL',
            reportedIssue: 'Broken screen',
            laborCost: 10000,
            partsCost: 0,
            discount: 0,
            additionalCost: 0,
            warrantyDays: 90,
            serviceItems: [
                { name: 'Screen Replacement', price: 100000, costPrice: 50000, productId: productId1, quantity: 1 }
            ]
        } as any);

        const product = await prisma.product.findUnique({ where: { id: productId1, storeId } });
        expect(product?.stock).toBe(9);

        const movement = await prisma.stockMovement.findFirst({
            where: { storeId, referenceId: os.id, type: 'OS', productId: productId1 }
        });
        expect(movement).toBeDefined();
        expect(movement?.quantity).toBe(1);
    });

    it('Scenario 2: Removing item from OS should increment stock back', async () => {
        // 1. Create OS with item
        const os = await ServiceOrderService.create(storeId, userId, {
            clientId,
            priority: 'NORMAL',
            reportedIssue: 'Broken screen',
            laborCost: 10000,
            partsCost: 0,
            discount: 0,
            additionalCost: 0,
            warrantyDays: 90,
            serviceItems: [
                { name: 'Screen Replacement', price: 100000, costPrice: 50000, productId: productId1, quantity: 1 }
            ]
        } as any);

        // 2. Update OS removing items
        await ServiceOrderService.update(storeId, os.id, userId, {
            serviceItems: []
        } as any);

        const product = await prisma.product.findUnique({ where: { id: productId1, storeId } });
        expect(product?.stock).toBe(10); // Back to 10

        const movement = await prisma.stockMovement.findFirst({
            where: { storeId, referenceId: os.id, type: 'ENTRY' }
        });
        expect(movement?.reason).toContain('Restauro de Peça');
    });

    it('Scenario 3: Replacing product in OS item', async () => {
        // 1. Create with P1
        const os = await ServiceOrderService.create(storeId, userId, {
            clientId,
            priority: 'NORMAL',
            reportedIssue: 'Issue',
            laborCost: 0,
            partsCost: 0,
            discount: 0,
            additionalCost: 0,
            warrantyDays: 90,
            serviceItems: [
                { name: 'Item 1', price: 10000, costPrice: 5000, productId: productId1, quantity: 1 }
            ]
        } as any);

        // 2. Update to P2
        await ServiceOrderService.update(storeId, os.id, userId, {
            serviceItems: [
                { name: 'Item 1 Updated', price: 10000, costPrice: 5000, productId: productId2, quantity: 1 }
            ]
        } as any);

        const p1 = await prisma.product.findUnique({ where: { id: productId1, storeId } });
        const p2 = await prisma.product.findUnique({ where: { id: productId2, storeId } });

        expect(p1?.stock).toBe(10); // Restored
        expect(p2?.stock).toBe(9);  // Used
    });

    it('Scenario 4: Changing item quantity', async () => {
        // 1. Create with 1
        const os = await ServiceOrderService.create(storeId, userId, {
            clientId,
            priority: 'NORMAL',
            reportedIssue: 'Issue',
            laborCost: 0,
            partsCost: 0,
            discount: 0,
            additionalCost: 0,
            warrantyDays: 90,
            serviceItems: [
                { name: 'Item 1', price: 10000, costPrice: 5000, productId: productId1, quantity: 1 }
            ]
        } as any);

        // 2. Update to 3
        await ServiceOrderService.update(storeId, os.id, userId, {
            serviceItems: [
                { name: 'Item 1', price: 10000, costPrice: 5000, productId: productId1, quantity: 3 }
            ]
        } as any);

        const p1 = await prisma.product.findUnique({ where: { id: productId1, storeId } });
        expect(p1?.stock).toBe(7); // 10 - 3 = 7
    });

    it('Scenario 5: Cancelling OS should rollback stock', async () => {
        const os = await ServiceOrderService.create(storeId, userId, {
            clientId,
            priority: 'NORMAL',
            reportedIssue: 'Issue',
            laborCost: 0,
            partsCost: 0,
            discount: 0,
            additionalCost: 0,
            warrantyDays: 90,
            serviceItems: [
                { name: 'Item 1', price: 10000, costPrice: 5000, productId: productId1, quantity: 1 }
            ]
        } as any);

        // Cancel OS
        await ServiceOrderService.updateStatus(storeId, os.id, userId, {
            status: 'CANCELLED',
            notes: 'Test cancel'
        });

        const p1 = await prisma.product.findUnique({ where: { id: productId1, storeId } });
        expect(p1?.stock).toBe(10);
    });
});
