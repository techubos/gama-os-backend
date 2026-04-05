/**
 * Unit tests for InventoryEngine (reports_engine)
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const mockPrisma = vi.hoisted(() => ({
    $queryRaw: vi.fn(),
    product: {
        count: vi.fn(),
    },
}));

vi.mock('../../../src/config/database.js', () => ({
    prisma: mockPrisma,
}));

import { InventoryEngine } from '../../../src/modules/reports_engine/engines/inventory.engine.js';

describe('InventoryEngine', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    describe('getInventoryOverview', () => {
        it('should calculate inventory overview correctly', async () => {
            mockPrisma.$queryRaw.mockResolvedValue([
                { totalCost: 10000000, expectedRevenue: 15000000 }
            ]);

            mockPrisma.product.count
                .mockResolvedValueOnce(5)  // lowStockCount
                .mockResolvedValueOnce(2)  // outOfStockCount
                .mockResolvedValueOnce(100); // totalProducts

            const result = await InventoryEngine.getInventoryOverview('store-1');

            expect(result.totalCost).toBe(100000);
            expect(result.expectedRevenue).toBe(150000);
            expect(result.lowStockCount).toBe(5);
            expect(result.outOfStockCount).toBe(2);
            expect(result.totalProducts).toBe(100);
            // margin = (150000 - 100000) / 150000 * 100 = 33.33
            expect(result.estimatedMargin).toBeCloseTo(33.33, 1);
        });

        it('should return zeros when no inventory', async () => {
            mockPrisma.$queryRaw.mockResolvedValue([
                { totalCost: null, expectedRevenue: null }
            ]);

            mockPrisma.product.count
                .mockResolvedValueOnce(0)
                .mockResolvedValueOnce(0)
                .mockResolvedValueOnce(0);

            const result = await InventoryEngine.getInventoryOverview('store-1');

            expect(result.totalCost).toBe(0);
            expect(result.expectedRevenue).toBe(0);
            expect(result.lowStockCount).toBe(0);
            expect(result.outOfStockCount).toBe(0);
            expect(result.totalProducts).toBe(0);
            expect(result.estimatedMargin).toBe(0);
        });

        it('should return 0 margin when expectedRevenue is zero', async () => {
            mockPrisma.$queryRaw.mockResolvedValue([
                { totalCost: 10000000, expectedRevenue: 0 }
            ]);

            mockPrisma.product.count
                .mockResolvedValueOnce(0)
                .mockResolvedValueOnce(0)
                .mockResolvedValueOnce(0);

            const result = await InventoryEngine.getInventoryOverview('store-1');

            expect(result.estimatedMargin).toBe(0);
        });

        it('should handle null values from query', async () => {
            mockPrisma.$queryRaw.mockResolvedValue([]);

            mockPrisma.product.count
                .mockResolvedValueOnce(0)
                .mockResolvedValueOnce(0)
                .mockResolvedValueOnce(0);

            const result = await InventoryEngine.getInventoryOverview('store-1');

            expect(result.totalCost).toBe(0);
            expect(result.expectedRevenue).toBe(0);
        });
    });
});
