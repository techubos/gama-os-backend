/**
 * Unit tests for DashboardService
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const mockPrisma = vi.hoisted(() => ({
    dashboardSnapshot: {
        findFirst: vi.fn(),
    },
    storeDailyMetric: {
        findUnique: vi.fn(),
    },
    client: {
        count: vi.fn(),
    },
}));

const mockRedis = vi.hoisted(() => ({
    get: vi.fn(),
    setex: vi.fn(),
}));

const mockCacheService = vi.hoisted(() => ({
    buildCacheKey: vi.fn().mockReturnValue('test-cache-key'),
    invalidateCache: vi.fn(),
}));

vi.mock('../../../src/config/database.js', () => ({
    prisma: mockPrisma,
}));

vi.mock('../../../src/config/redis.js', () => ({
    redis: mockRedis,
}));

vi.mock('../../../src/services/cache.service.js', () => ({
    cacheService: mockCacheService,
}));

import { DashboardService } from '../../../src/modules/dashboard/dashboard.service.js';

describe('DashboardService', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    describe('getSummary', () => {
        it('should return cached data when available', async () => {
            const cachedData = {
                monthlyRevenue: 10000,
                monthlyProfit: 5000,
                osOpenedCount: 10,
                newClientsCount: 5,
            };
            mockRedis.get.mockResolvedValue(JSON.stringify(cachedData));

            const result = await DashboardService.getSummary('store-1');

            expect(result).toEqual(cachedData);
            expect(mockPrisma.dashboardSnapshot.findFirst).not.toHaveBeenCalled();
        });

        it('should fetch from database when cache is empty', async () => {
            mockRedis.get.mockResolvedValue(null);
            mockPrisma.dashboardSnapshot.findFirst.mockResolvedValue({
                revenue: 5000,
                profit: 2500,
                osOpened: 5,
            });
            mockPrisma.storeDailyMetric.findUnique.mockResolvedValue({
                salesRevenue: 1000,
                salesProfit: 500,
                osOpened: 2,
            });
            mockPrisma.client.count.mockResolvedValue(3);

            const result = await DashboardService.getSummary('store-1');

            expect(result.monthlyRevenue).toBe(6000);
            expect(result.monthlyProfit).toBe(3000);
            expect(result.osOpenedCount).toBe(7);
            expect(result.newClientsCount).toBe(3);
        });

        it('should return zeros when no data exists', async () => {
            mockRedis.get.mockResolvedValue(null);
            mockPrisma.dashboardSnapshot.findFirst.mockResolvedValue(null);
            mockPrisma.storeDailyMetric.findUnique.mockResolvedValue(null);
            mockPrisma.client.count.mockResolvedValue(0);

            const result = await DashboardService.getSummary('store-1');

            expect(result.monthlyRevenue).toBe(0);
            expect(result.monthlyProfit).toBe(0);
            expect(result.osOpenedCount).toBe(0);
            expect(result.newClientsCount).toBe(0);
        });

        it('should cache the result', async () => {
            mockRedis.get.mockResolvedValue(null);
            mockPrisma.dashboardSnapshot.findFirst.mockResolvedValue(null);
            mockPrisma.storeDailyMetric.findUnique.mockResolvedValue(null);
            mockPrisma.client.count.mockResolvedValue(0);

            await DashboardService.getSummary('store-1');

            expect(mockRedis.setex).toHaveBeenCalledWith(
                'test-cache-key',
                60,
                expect.any(String)
            );
        });

        it('should handle redis errors gracefully', async () => {
            mockRedis.get.mockRejectedValue(new Error('Redis error'));
            mockPrisma.dashboardSnapshot.findFirst.mockResolvedValue(null);
            mockPrisma.storeDailyMetric.findUnique.mockResolvedValue(null);
            mockPrisma.client.count.mockResolvedValue(0);

            const result = await DashboardService.getSummary('store-1');

            expect(result).toBeDefined();
            expect(result.monthlyRevenue).toBe(0);
        });
    });

    describe('invalidateCache', () => {
        it('should call cacheService.invalidateCache', async () => {
            await DashboardService.invalidateCache('store-1');

            expect(mockCacheService.buildCacheKey).toHaveBeenCalledWith('dashboard-summary', 'store-1');
            expect(mockCacheService.invalidateCache).toHaveBeenCalledWith('test-cache-key');
        });
    });
});
