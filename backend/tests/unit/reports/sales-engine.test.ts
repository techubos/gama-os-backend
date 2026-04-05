/**
 * Unit tests for SalesEngine (reports_engine)
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const mockPrisma = vi.hoisted(() => ({
    sale: {
        aggregate: vi.fn(),
    },
    $queryRaw: vi.fn(),
}));

vi.mock('../../../src/config/database.js', () => ({
    prisma: mockPrisma,
}));

import { SalesEngine } from '../../../src/modules/reports_engine/engines/sales.engine.js';

describe('SalesEngine', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    describe('getSalesOverview', () => {
        it('should calculate sales overview correctly', async () => {
            mockPrisma.sale.aggregate
                .mockResolvedValueOnce({
                    _sum: { netAmount: 10000000, grossAmount: 12000000, costAmount: 4000000 },
                    _count: { id: 10 }
                })
                .mockResolvedValueOnce({
                    _sum: { netAmount: 8000000 }
                });

            mockPrisma.$queryRaw.mockResolvedValue([
                { date: new Date('2026-01-15'), revenue: 5000000 },
                { date: new Date('2026-01-16'), revenue: 5000000 },
            ]);

            const result = await SalesEngine.getSalesOverview('store-1', '2026-01-01', '2026-01-31');

            expect(result.totalRevenue).toBe(100000);
            expect(result.totalSales).toBe(10);
            expect(result.ticketMedio).toBe(10000);
            expect(result.growth).toBe(25); // (100000 - 80000) / 80000 * 100
            expect(result.taxProjection).toBe(6000);
            expect(result.dailyAverage).toBe(50000);
        });

        it('should return zeros when no sales', async () => {
            mockPrisma.sale.aggregate
                .mockResolvedValueOnce({
                    _sum: { netAmount: null, grossAmount: null, costAmount: null },
                    _count: { id: 0 }
                })
                .mockResolvedValueOnce({
                    _sum: { netAmount: null }
                });

            mockPrisma.$queryRaw.mockResolvedValue([]);

            const result = await SalesEngine.getSalesOverview('store-1', '2026-01-01', '2026-01-31');

            expect(result.totalRevenue).toBe(0);
            expect(result.totalSales).toBe(0);
            expect(result.ticketMedio).toBe(0);
            expect(result.growth).toBe(0);
            expect(result.taxProjection).toBe(0);
            expect(result.dailyAverage).toBe(0);
        });

        it('should return 0% growth when previous revenue is zero', async () => {
            mockPrisma.sale.aggregate
                .mockResolvedValueOnce({
                    _sum: { netAmount: 10000000, grossAmount: 12000000, costAmount: 4000000 },
                    _count: { id: 10 }
                })
                .mockResolvedValueOnce({
                    _sum: { netAmount: null }
                });

            mockPrisma.$queryRaw.mockResolvedValue([
                { date: new Date('2026-01-15'), revenue: 10000000 },
            ]);

            const result = await SalesEngine.getSalesOverview('store-1', '2026-01-01', '2026-01-31');

            expect(result.growth).toBe(0);
        });

        it('should handle negative growth', async () => {
            mockPrisma.sale.aggregate
                .mockResolvedValueOnce({
                    _sum: { netAmount: 5000000, grossAmount: 6000000, costAmount: 2000000 },
                    _count: { id: 5 }
                })
                .mockResolvedValueOnce({
                    _sum: { netAmount: 10000000 }
                });

            mockPrisma.$queryRaw.mockResolvedValue([
                { date: new Date('2026-01-15'), revenue: 5000000 },
            ]);

            const result = await SalesEngine.getSalesOverview('store-1', '2026-01-01', '2026-01-31');

            expect(result.growth).toBe(-50);
        });

        it('should map daily data correctly', async () => {
            mockPrisma.sale.aggregate
                .mockResolvedValueOnce({
                    _sum: { netAmount: 10000000, grossAmount: 12000000, costAmount: 4000000 },
                    _count: { id: 10 }
                })
                .mockResolvedValueOnce({
                    _sum: { netAmount: 8000000 }
                });

            mockPrisma.$queryRaw.mockResolvedValue([
                { date: new Date('2026-01-15'), revenue: 3000000 },
                { date: new Date('2026-01-16'), revenue: 7000000 },
            ]);

            const result = await SalesEngine.getSalesOverview('store-1', '2026-01-01', '2026-01-31');

            expect(result.chartData).toHaveLength(2);
            expect(result.chartData[0].date).toBe('2026-01-15');
            expect(result.chartData[0].revenue).toBe(30000);
        });

        it('should use default date range when no dates provided', async () => {
            mockPrisma.sale.aggregate
                .mockResolvedValueOnce({
                    _sum: { netAmount: null, grossAmount: null, costAmount: null },
                    _count: { id: 0 }
                })
                .mockResolvedValueOnce({
                    _sum: { netAmount: null }
                });

            mockPrisma.$queryRaw.mockResolvedValue([]);

            await SalesEngine.getSalesOverview('store-1');

            expect(mockPrisma.sale.aggregate).toHaveBeenCalledTimes(2);
            expect(mockPrisma.$queryRaw).toHaveBeenCalledTimes(1);
        });
    });
});
