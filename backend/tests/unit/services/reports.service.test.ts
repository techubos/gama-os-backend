/**
 * Unit tests for ReportsService
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const mockPrisma = vi.hoisted(() => ({
    client: {
        count: vi.fn(),
    },
    serviceOrder: {
        count: vi.fn(),
    },
}));

const mockCacheService = vi.hoisted(() => ({
    buildCacheKey: vi.fn().mockReturnValue('test-cache-key'),
    getCache: vi.fn().mockResolvedValue(null),
    setCache: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../../../src/config/database.js', () => ({
    prisma: mockPrisma,
}));

vi.mock('../../../src/services/cache.service.js', () => ({
    cacheService: mockCacheService,
    default: mockCacheService,
}));

vi.mock('../../../src/modules/reports_engine/engines/sales.engine.js', () => ({
    SalesEngine: {
        getSalesOverview: vi.fn().mockResolvedValue({
            totalRevenue: 100000,
            totalOrders: 50,
            averageTicket: 2000,
        }),
    },
}));

vi.mock('../../../src/modules/reports_engine/engines/finances.engine.js', () => ({
    FinancesEngine: {
        getFinancesOverview: vi.fn().mockResolvedValue({
            totalIncome: 80000,
            totalExpense: 30000,
            netBalance: 50000,
        }),
    },
}));

vi.mock('../../../src/modules/reports_engine/engines/os.engine.js', () => ({
    OSEngine: {
        getOSStats: vi.fn().mockResolvedValue({
            totalOs: 45,
            completedOs: 40,
            inProgressOs: 5,
        }),
    },
}));

vi.mock('../../../src/modules/reports_engine/engines/inventory.engine.js', () => ({
    InventoryEngine: {
        getInventoryOverview: vi.fn().mockResolvedValue({
            totalProducts: 100,
            lowStockProducts: 10,
            outOfStockProducts: 5,
        }),
    },
}));

vi.mock('../../../src/modules/reports_engine/engines/team.engine.js', () => ({
    TeamEngine: {
        getTeamPerformance: vi.fn().mockResolvedValue({
            totalMembers: 5,
            activeMembers: 4,
        }),
    },
}));

vi.mock('../../../src/modules/reports_engine/engines/health.engine.js', () => ({
    HealthEngine: {
        getBusinessHealth: vi.fn().mockResolvedValue({
            score: 85,
            issues: [],
        }),
    },
}));

vi.mock('../../../src/modules/reports_engine/engines/devices.engine.js', () => ({
    DevicesEngine: {
        getDevicesReport: vi.fn().mockResolvedValue([]),
    },
}));

import { ReportsService } from '../../../src/modules/reports_engine/services/reports.service.js';

describe('ReportsService', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    describe('getSalesOverview', () => {
        it('should return cached result if available', async () => {
            const cachedResult = { totalRevenue: 50000, totalOrders: 25 };
            mockCacheService.getCache.mockResolvedValueOnce(cachedResult);

            const result = await ReportsService.getSalesOverview('store-1');

            expect(result).toEqual(cachedResult);
        });

        it('should fetch from SalesEngine when not cached', async () => {
            mockCacheService.getCache.mockResolvedValueOnce(null);
            const { SalesEngine } = await import('../../../src/modules/reports_engine/engines/sales.engine.js');

            const result = await ReportsService.getSalesOverview('store-1', '2026-01-01', '2026-01-31');

            expect(SalesEngine.getSalesOverview).toHaveBeenCalledWith('store-1', '2026-01-01', '2026-01-31');
            expect(result.totalRevenue).toBe(100000);
        });

        it('should cache result after fetching', async () => {
            mockCacheService.getCache.mockResolvedValueOnce(null);

            await ReportsService.getSalesOverview('store-1');

            expect(mockCacheService.setCache).toHaveBeenCalledWith(
                'test-cache-key',
                expect.any(Object),
                60
            );
        });
    });

    describe('getFinancesOverview', () => {
        it('should return cached result if available', async () => {
            const cachedResult = { totalIncome: 40000 };
            mockCacheService.getCache.mockResolvedValueOnce(cachedResult);

            const result = await ReportsService.getFinancesOverview('store-1');

            expect(result).toEqual(cachedResult);
        });

        it('should fetch from FinancesEngine when not cached', async () => {
            mockCacheService.getCache.mockResolvedValueOnce(null);
            const { FinancesEngine } = await import('../../../src/modules/reports_engine/engines/finances.engine.js');

            const result = await ReportsService.getFinancesOverview('store-1');

            expect(FinancesEngine.getFinancesOverview).toHaveBeenCalledWith('store-1', undefined, undefined);
            expect(result.netBalance).toBe(50000);
        });
    });

    describe('getFinances (alias)', () => {
        it('should be an alias for getFinancesOverview', async () => {
            mockCacheService.getCache.mockResolvedValueOnce(null);

            const result = await ReportsService.getFinances('store-1');

            expect(result.netBalance).toBe(50000);
        });
    });

    describe('getOSStats', () => {
        it('should return OS stats from OSEngine', async () => {
            const { OSEngine } = await import('../../../src/modules/reports_engine/engines/os.engine.js');

            const result = await ReportsService.getOSStats('store-1', '2026-01-01', '2026-01-31');

            expect(OSEngine.getOSStats).toHaveBeenCalledWith('store-1', '2026-01-01', '2026-01-31');
            expect(result.totalOs).toBe(45);
        });
    });

    describe('getInventoryOverview', () => {
        it('should return inventory from InventoryEngine', async () => {
            const { InventoryEngine } = await import('../../../src/modules/reports_engine/engines/inventory.engine.js');

            const result = await ReportsService.getInventoryOverview('store-1');

            expect(InventoryEngine.getInventoryOverview).toHaveBeenCalledWith('store-1');
            expect(result.totalProducts).toBe(100);
        });
    });

    describe('getInventory (alias)', () => {
        it('should be an alias for getInventoryOverview', async () => {
            const { InventoryEngine } = await import('../../../src/modules/reports_engine/engines/inventory.engine.js');

            const result = await ReportsService.getInventory('store-1');

            expect(InventoryEngine.getInventoryOverview).toHaveBeenCalled();
            expect(result.totalProducts).toBe(100);
        });
    });

    describe('getDevices', () => {
        it('should return devices from DevicesEngine', async () => {
            const { DevicesEngine } = await import('../../../src/modules/reports_engine/engines/devices.engine.js');

            const result = await ReportsService.getDevices('store-1', '2026-01-01', '2026-01-31');

            expect(DevicesEngine.getDevicesReport).toHaveBeenCalledWith('store-1', '2026-01-01', '2026-01-31');
            expect(result).toEqual([]);
        });
    });

    describe('getTeamPerformance', () => {
        it('should return team performance from TeamEngine', async () => {
            const { TeamEngine } = await import('../../../src/modules/reports_engine/engines/team.engine.js');

            const result = await ReportsService.getTeamPerformance('store-1', '2026-01-01', '2026-01-31');

            expect(TeamEngine.getTeamPerformance).toHaveBeenCalledWith('store-1', '2026-01-01', '2026-01-31');
            expect(result.totalMembers).toBe(5);
        });
    });

    describe('getBusinessHealth', () => {
        it('should return cached health when available', async () => {
            const cachedHealth = { score: 90, issues: [] };
            mockCacheService.getCache.mockResolvedValueOnce(cachedHealth);

            const result = await ReportsService.getBusinessHealth('store-1');

            expect(result).toEqual(cachedHealth);
        });

        it('should fetch from HealthEngine when not cached', async () => {
            mockCacheService.getCache.mockResolvedValueOnce(null);
            const { HealthEngine } = await import('../../../src/modules/reports_engine/engines/health.engine.js');

            const result = await ReportsService.getBusinessHealth('store-1');

            expect(HealthEngine.getBusinessHealth).toHaveBeenCalledWith('store-1');
            expect(result.score).toBe(85);
        });

        it('should cache health result with 30 second TTL', async () => {
            mockCacheService.getCache.mockResolvedValueOnce(null);

            await ReportsService.getBusinessHealth('store-1');

            expect(mockCacheService.setCache).toHaveBeenCalledWith(
                'test-cache-key',
                expect.any(Object),
                30
            );
        });
    });
});
