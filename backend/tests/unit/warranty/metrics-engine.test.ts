/**
 * Unit tests for MetricsEngine (warranty_engine)
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const mockPrisma = vi.hoisted(() => ({
    warranty: {
        count: vi.fn(),
    },
    warrantyClaim: {
        count: vi.fn(),
        aggregate: vi.fn(),
        groupBy: vi.fn(),
    },
    user: {
        findMany: vi.fn(),
    },
}));

vi.mock('../../../src/config/database.js', () => ({
    prisma: mockPrisma,
}));

import { MetricsEngine } from '../../../src/modules/warranty_engine/engines/metrics.engine.js';

describe('MetricsEngine', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    describe('getDashboardMetrics', () => {
        it('should return all metrics', async () => {
            mockPrisma.warranty.count
                .mockResolvedValueOnce(10)  // activeCount
                .mockResolvedValueOnce(2);  // expiringSoonCount

            mockPrisma.warrantyClaim.count.mockResolvedValue(5);

            mockPrisma.warrantyClaim.aggregate.mockResolvedValue({
                _sum: { cost: 5000 }
            });

            mockPrisma.warrantyClaim.groupBy.mockResolvedValue([
                { technicianId: 'tech-1', _count: { id: 3 } },
                { technicianId: 'tech-2', _count: { id: 2 } },
            ]);

            mockPrisma.user.findMany.mockResolvedValue([
                { id: 'tech-1', name: 'John' },
                { id: 'tech-2', name: 'Jane' },
            ]);

            const result = await MetricsEngine.getDashboardMetrics('store-1');

            expect(result.totalActive).toBe(10);
            expect(result.expiringSoon).toBe(2);
            expect(result.monthlyClaims).toBe(5);
            expect(result.monthlyCost).toBe(5000);
            expect(result.techReturnRate).toHaveLength(2);
        });

        it('should handle zero active warranties', async () => {
            mockPrisma.warranty.count
                .mockResolvedValueOnce(0)
                .mockResolvedValueOnce(0);

            mockPrisma.warrantyClaim.count.mockResolvedValue(0);

            mockPrisma.warrantyClaim.aggregate.mockResolvedValue({
                _sum: { cost: null }
            });

            mockPrisma.warrantyClaim.groupBy.mockResolvedValue([]);

            mockPrisma.user.findMany.mockResolvedValue([]);

            const result = await MetricsEngine.getDashboardMetrics('store-1');

            expect(result.totalActive).toBe(0);
            expect(result.healthScore).toBe(100); // Zero active = perfect health
        });

        it('should handle null technician names', async () => {
            mockPrisma.warranty.count
                .mockResolvedValueOnce(10)
                .mockResolvedValueOnce(0);

            mockPrisma.warrantyClaim.count.mockResolvedValue(1);

            mockPrisma.warrantyClaim.aggregate.mockResolvedValue({
                _sum: { cost: 1000 }
            });

            mockPrisma.warrantyClaim.groupBy.mockResolvedValue([
                { technicianId: 'unknown-tech', _count: { id: 1 } },
            ]);

            mockPrisma.user.findMany.mockResolvedValue([]);

            const result = await MetricsEngine.getDashboardMetrics('store-1');

            expect(result.techReturnRate[0].name).toBe('Desconhecido');
        });

        it('should calculate health score correctly', async () => {
            mockPrisma.warranty.count
                .mockResolvedValueOnce(100)
                .mockResolvedValueOnce(0);

            mockPrisma.warrantyClaim.count.mockResolvedValue(5);

            mockPrisma.warrantyClaim.aggregate.mockResolvedValue({
                _sum: { cost: 500 }
            });

            mockPrisma.warrantyClaim.groupBy.mockResolvedValue([]);

            mockPrisma.user.findMany.mockResolvedValue([]);

            const result = await MetricsEngine.getDashboardMetrics('store-1');

            // 5 claims / 100 active = 5% claim rate
            // 100 - (5 * 5) = 75
            expect(result.healthScore).toBe(75);
        });

        it('should cap health score at 0', async () => {
            mockPrisma.warranty.count
                .mockResolvedValueOnce(10)
                .mockResolvedValueOnce(0);

            mockPrisma.warrantyClaim.count.mockResolvedValue(30);

            mockPrisma.warrantyClaim.aggregate.mockResolvedValue({
                _sum: { cost: 5000 }
            });

            mockPrisma.warrantyClaim.groupBy.mockResolvedValue([]);

            mockPrisma.user.findMany.mockResolvedValue([]);

            const result = await MetricsEngine.getDashboardMetrics('store-1');

            // 30 claims / 10 active = 300% claim rate
            // 100 - (300 * 5) = -1400, capped at 0
            expect(result.healthScore).toBe(0);
        });
    });
});
