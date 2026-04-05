/**
 * Unit tests for OSEngine (reports_engine)
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const mockPrisma = vi.hoisted(() => ({
    serviceOrder: {
        count: vi.fn(),
        aggregate: vi.fn(),
        findMany: vi.fn(),
        groupBy: vi.fn(),
    },
}));

vi.mock('../../../src/config/database.js', () => ({
    prisma: mockPrisma,
}));

import { OSEngine } from '../../../src/modules/reports_engine/engines/os.engine.js';

describe('OSEngine', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    describe('getOSStats', () => {
        it('should return OS stats with all metrics', async () => {
            mockPrisma.serviceOrder.count
                .mockResolvedValueOnce(10)  // total count
                .mockResolvedValueOnce(6)   // delivered count
                .mockResolvedValueOnce(4); // pending count

            mockPrisma.serviceOrder.aggregate.mockResolvedValue({
                _sum: { totalAmount: 6000000 }, // 60000 in cents
                _avg: { totalAmount: 1000000 }  // 10000 average
            });

            mockPrisma.serviceOrder.findMany.mockResolvedValue([
                { createdAt: new Date('2026-01-10'), deliveredAt: new Date('2026-01-12') }, // 48 hours
                { createdAt: new Date('2026-01-15'), deliveredAt: new Date('2026-01-17') }, // 48 hours
            ]);

            const result = await OSEngine.getOSStats('store-1', '2026-01-01', '2026-01-31');

            expect(result.total).toBe(10);
            expect(result.completedCount).toBe(6);
            expect(result.pending).toBe(4);
            expect(result.avgRevenue).toBe(10000);
            expect(result.completionRate).toBe(60);
            expect(result.averageTurnaroundHours).toBe(48);
        });

        it('should return zeros when no orders', async () => {
            mockPrisma.serviceOrder.count
                .mockResolvedValueOnce(0)
                .mockResolvedValueOnce(0)
                .mockResolvedValueOnce(0);

            mockPrisma.serviceOrder.aggregate.mockResolvedValue({
                _sum: { totalAmount: null },
                _avg: { totalAmount: null }
            });

            mockPrisma.serviceOrder.findMany.mockResolvedValue([]);

            const result = await OSEngine.getOSStats('store-1', '2026-01-01', '2026-01-31');

            expect(result.total).toBe(0);
            expect(result.completedCount).toBe(0);
            expect(result.pending).toBe(0);
            expect(result.avgRevenue).toBe(0);
            expect(result.completionRate).toBe(0);
            expect(result.averageTurnaroundHours).toBe(0);
        });

        it('should handle null deliveredAt in turnaround calculation', async () => {
            mockPrisma.serviceOrder.count
                .mockResolvedValueOnce(2)
                .mockResolvedValueOnce(1)
                .mockResolvedValueOnce(1);

            mockPrisma.serviceOrder.aggregate.mockResolvedValue({
                _sum: { totalAmount: 1000000 },
                _avg: { totalAmount: 1000000 }
            });

            mockPrisma.serviceOrder.findMany.mockResolvedValue([
                { createdAt: new Date('2026-01-10'), deliveredAt: null },
                { createdAt: new Date('2026-01-15'), deliveredAt: new Date('2026-01-17') },
            ]);

            const result = await OSEngine.getOSStats('store-1', '2026-01-01', '2026-01-31');

            // 48 hours total / 2 items in sample = 24 hours average
            expect(result.averageTurnaroundHours).toBe(24);
        });
    });

    describe('getDevicesReport', () => {
        it('should return devices grouped by brand and model', async () => {
            mockPrisma.serviceOrder.groupBy.mockResolvedValue([
                { deviceBrand: 'Apple', deviceModel: 'iPhone 14', _count: { id: 5 }, _sum: { totalAmount: 2500000 } },
                { deviceBrand: 'Samsung', deviceModel: 'Galaxy S23', _count: { id: 3 }, _sum: { totalAmount: 1500000 } },
            ]);

            const result = await OSEngine.getDevicesReport('store-1', '2026-01-01', '2026-01-31');

            expect(result).toHaveLength(2);
            expect(result[0].brand).toBe('Apple');
            expect(result[0].model).toBe('iPhone 14');
            expect(result[0].count).toBe(5);
            expect(result[0].revenue).toBe(25000);
        });

        it('should use "Outros" when brand or model is null', async () => {
            mockPrisma.serviceOrder.groupBy.mockResolvedValue([
                { deviceBrand: null, deviceModel: null, _count: { id: 2 }, _sum: { totalAmount: 500000 } },
            ]);

            const result = await OSEngine.getDevicesReport('store-1', '2026-01-01', '2026-01-31');

            expect(result[0].brand).toBe('Outros');
            expect(result[0].model).toBe('Outros');
        });

        it('should sort by count descending', async () => {
            mockPrisma.serviceOrder.groupBy.mockResolvedValue([
                { deviceBrand: 'Apple', deviceModel: 'iPhone', _count: { id: 2 }, _sum: { totalAmount: 1000000 } },
                { deviceBrand: 'Samsung', deviceModel: 'Galaxy', _count: { id: 10 }, _sum: { totalAmount: 5000000 } },
            ]);

            const result = await OSEngine.getDevicesReport('store-1', '2026-01-01', '2026-01-31');

            expect(result[0].count).toBe(10);
            expect(result[1].count).toBe(2);
        });

        it('should return empty array when no devices', async () => {
            mockPrisma.serviceOrder.groupBy.mockResolvedValue([]);

            const result = await OSEngine.getDevicesReport('store-1', '2026-01-01', '2026-01-31');

            expect(result).toHaveLength(0);
        });
    });
});
