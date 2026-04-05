/**
 * Unit tests for LifecycleEngine
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const mockPrisma = vi.hoisted(() => ({
    warranty: {
        updateMany: vi.fn(),
    },
}));

vi.mock('../../../src/config/database.js', () => ({
    prisma: mockPrisma,
}));

import { LifecycleEngine } from '../../../src/modules/warranty_engine/engines/lifecycle.engine.js';

describe('LifecycleEngine', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    describe('voidByServiceOrder', () => {
        it('should void warranties linked to cancelled service order', async () => {
            mockPrisma.warranty.updateMany.mockResolvedValue({ count: 2 });

            const result = await LifecycleEngine.voidByServiceOrder('store-1', 'so-1');

            expect(result.count).toBe(2);
            expect(mockPrisma.warranty.updateMany).toHaveBeenCalledWith({
                where: {
                    serviceOrderId: 'so-1',
                    storeId: 'store-1',
                    status: 'ACTIVE'
                },
                data: {
                    status: 'VOIDED',
                    notes: '[VOID] OS Cancelada'
                }
            });
        });

        it('should return zero count when no warranties to void', async () => {
            mockPrisma.warranty.updateMany.mockResolvedValue({ count: 0 });

            const result = await LifecycleEngine.voidByServiceOrder('store-1', 'so-1');

            expect(result.count).toBe(0);
        });
    });

    describe('voidBySale', () => {
        it('should void warranties linked to cancelled sale', async () => {
            mockPrisma.warranty.updateMany.mockResolvedValue({ count: 1 });

            const result = await LifecycleEngine.voidBySale('store-1', 'sale-1');

            expect(result.count).toBe(1);
            expect(mockPrisma.warranty.updateMany).toHaveBeenCalledWith({
                where: {
                    saleId: 'sale-1',
                    storeId: 'store-1',
                    status: 'ACTIVE'
                },
                data: {
                    status: 'VOIDED',
                    notes: '[VOID] Venda Cancelada'
                }
            });
        });

        it('should return zero count when no warranties to void', async () => {
            mockPrisma.warranty.updateMany.mockResolvedValue({ count: 0 });

            const result = await LifecycleEngine.voidBySale('store-1', 'sale-1');

            expect(result.count).toBe(0);
        });
    });
});
