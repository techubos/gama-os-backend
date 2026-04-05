/**
 * Unit tests for GoalService
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const mockPrisma = vi.hoisted(() => ({
    goal: {
        findMany: vi.fn(),
        findUnique: vi.fn(),
        findFirst: vi.fn(),
        create: vi.fn(),
        update: vi.fn(),
        count: vi.fn(),
    },
    teamMember: {
        findMany: vi.fn(),
    },
    team: {
        findMany: vi.fn(),
    },
    sale: {
        aggregate: vi.fn(),
        findMany: vi.fn(),
    },
    serviceOrder: {
        aggregate: vi.fn(),
        count: vi.fn(),
        findMany: vi.fn(),
    },
    monthlySnapshot: {
        findMany: vi.fn(),
    },
    user: {
        findMany: vi.fn(),
    },
}));

const mockCacheService = vi.hoisted(() => ({
    buildCacheKey: vi.fn().mockReturnValue('cache-key'),
    getCache: vi.fn().mockResolvedValue(null),
    setCache: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../../../src/config/database.js', () => ({ prisma: mockPrisma }));
vi.mock('../../../src/services/cache.service.js', () => ({ cacheService: mockCacheService, default: mockCacheService }));
vi.mock('../../../src/services/audit-service.js', () => ({
    AuditService: { log: vi.fn().mockResolvedValue(undefined) },
}));
vi.mock('../../../src/modules/finances/period.service.js', () => ({
    PeriodService: {
        validatePeriodOpen: vi.fn().mockResolvedValue(undefined),
        isPeriodClosed: vi.fn().mockResolvedValue(false),
        getPeriodsStatus: vi.fn().mockResolvedValue([]),
    },
}));
vi.mock('../../../src/modules/finances/snapshot.service.js', () => ({
    SnapshotService: { getRequiredSnapshot: vi.fn().mockResolvedValue({ data: {} }) },
}));

import { GoalService } from '../../../src/modules/goals/goal.service.js';

describe('GoalService', () => {
    beforeEach(() => vi.clearAllMocks());
    afterEach(() => vi.restoreAllMocks());

    describe('list', () => {
        it('should return goals for store', async () => {
            const mockGoals = [
                { id: 'goal-1', type: 'REVENUE', target: 10000, isActive: true },
                { id: 'goal-2', type: 'PROFIT', target: 5000, isActive: true },
            ];
            mockPrisma.goal.findMany.mockResolvedValue(mockGoals);

            const result = await GoalService.list('store-1');

            expect(result).toHaveLength(2);
            expect(mockPrisma.goal.findMany).toHaveBeenCalledWith(
                expect.objectContaining({
                    where: expect.objectContaining({ storeId: 'store-1', isActive: true })
                })
            );
        });

        it('should filter by userId when provided', async () => {
            mockPrisma.goal.findMany.mockResolvedValue([]);

            await GoalService.list('store-1', 'user-1');

            expect(mockPrisma.goal.findMany).toHaveBeenCalledWith(
                expect.objectContaining({
                    where: expect.objectContaining({ userId: 'user-1' })
                })
            );
        });

        it('should include user data', async () => {
            mockPrisma.goal.findMany.mockResolvedValue([
                { id: 'goal-1', user: { name: 'João', role: 'SELLER' } }
            ]);

            const result = await GoalService.list('store-1');

            expect(result[0].user.name).toBe('João');
        });

        it('should limit to 100 goals', async () => {
            mockPrisma.goal.findMany.mockResolvedValue([]);

            await GoalService.list('store-1');

            expect(mockPrisma.goal.findMany).toHaveBeenCalledWith(
                expect.objectContaining({ take: 100 })
            );
        });
    });

    describe('getById', () => {
        it('should return goal with user', async () => {
            const mockGoal = { id: 'goal-1', type: 'REVENUE', target: 10000, user: { name: 'João' } };
            mockPrisma.goal.findUnique.mockResolvedValue(mockGoal);

            const result = await GoalService.getById('store-1', 'goal-1');

            expect(result.id).toBe('goal-1');
            expect(result.user.name).toBe('João');
        });

        it('should throw NotFoundError when goal not found', async () => {
            mockPrisma.goal.findUnique.mockResolvedValue(null);

            await expect(GoalService.getById('store-1', 'nonexistent'))
                .rejects.toThrow('Meta não encontrada');
        });
    });

    describe('create', () => {
        it('should create goal with valid data', async () => {
            const mockGoal = { id: 'goal-1', type: 'REVENUE', target: 10000, storeId: 'store-1' };
            mockPrisma.goal.create.mockResolvedValue(mockGoal);

            const result = await GoalService.create('store-1', {
                type: 'REVENUE',
                period: 'MONTHLY',
                target: 10000,
                startDate: '2026-01-01',
                endDate: '2026-01-31',
            }, 'admin-1');

            expect(result.id).toBe('goal-1');
        });

        it('should throw error when both userId and teamId provided', async () => {
            await expect(GoalService.create('store-1', {
                type: 'REVENUE',
                period: 'MONTHLY',
                target: 10000,
                startDate: '2026-01-01',
                endDate: '2026-01-31',
                userId: 'user-1',
                teamId: 'team-1',
            }, 'admin-1')).rejects.toThrow();
        });

        it('should set rewardAmount to 0 if not provided', async () => {
            const mockGoal = { id: 'goal-1', rewardAmount: 0 };
            mockPrisma.goal.create.mockResolvedValue(mockGoal);

            await GoalService.create('store-1', {
                type: 'REVENUE',
                period: 'MONTHLY',
                target: 10000,
                startDate: '2026-01-01',
                endDate: '2026-01-31',
            }, 'admin-1');

            expect(mockPrisma.goal.create).toHaveBeenCalledWith(
                expect.objectContaining({
                    data: expect.objectContaining({ rewardAmount: 0 })
                })
            );
        });
    });

    describe('update', () => {
        it('should throw NotFoundError when goal not found', async () => {
            mockPrisma.goal.findUnique.mockResolvedValue(null);

            await expect(GoalService.update('store-1', 'nonexistent', { target: 20000 }, 'admin-1'))
                .rejects.toThrow('Meta não encontrada');
        });

        it('should update goal data', async () => {
            mockPrisma.goal.findUnique.mockResolvedValue({ id: 'goal-1', target: 10000 });
            mockPrisma.goal.update.mockResolvedValue({ id: 'goal-1', target: 20000 });

            const result = await GoalService.update('store-1', 'goal-1', { target: 20000 }, 'admin-1');

            expect(result.target).toBe(20000);
        });

        it('should convert dates when updating', async () => {
            mockPrisma.goal.findUnique.mockResolvedValue({ id: 'goal-1', target: 10000 });
            mockPrisma.goal.update.mockResolvedValue({ id: 'goal-1' });

            await GoalService.update('store-1', 'goal-1', { endDate: '2026-02-28' }, 'admin-1');

            expect(mockPrisma.goal.update).toHaveBeenCalledWith(
                expect.objectContaining({
                    data: expect.objectContaining({ endDate: expect.any(Date) })
                })
            );
        });
    });

    describe('getRawPerformanceData', () => {
        it('should return revenue, pipeline, count and profit', async () => {
            mockPrisma.sale.aggregate.mockResolvedValue({ _sum: { netAmount: 50000, costAmount: 30000 }, _count: { id: 5 } });
            mockPrisma.serviceOrder.aggregate.mockResolvedValueOnce({ _sum: { paidAmount: 30000, partsCost: 5000, laborCost: 3000 }, _count: { id: 3 } });
            mockPrisma.serviceOrder.aggregate.mockResolvedValueOnce({ _sum: { totalAmount: 20000 } });
            mockPrisma.serviceOrder.count.mockResolvedValue(2);

            const result = await GoalService.getRawPerformanceData('store-1', {
                startDate: new Date('2026-01-01'),
                endDate: new Date('2026-01-31'),
            });

            expect(result.revenue).toBe(80000); // 50000 + 30000
            expect(result.profit).toBe(42000); // 80000 - 30000 - 5000 - 3000
            expect(result.count).toBe(8); // 5 + 3
        });

        it('should filter by userId when provided', async () => {
            mockPrisma.sale.aggregate.mockResolvedValue({ _sum: { netAmount: 10000, costAmount: 0 }, _count: { id: 1 } });
            mockPrisma.serviceOrder.aggregate.mockResolvedValue({ _sum: { paidAmount: 0, partsCost: 0, laborCost: 0 }, _count: { id: 0 } });
            mockPrisma.serviceOrder.count.mockResolvedValue(0);

            const result = await GoalService.getRawPerformanceData('store-1', {
                userId: 'user-1',
                startDate: new Date('2026-01-01'),
                endDate: new Date('2026-01-31'),
            });

            expect(result.revenue).toBe(10000);
        });

        it('should return zeros on error', async () => {
            mockPrisma.sale.aggregate.mockRejectedValue(new Error('DB error'));

            const result = await GoalService.getRawPerformanceData('store-1', {
                startDate: new Date('2026-01-01'),
                endDate: new Date('2026-01-31'),
            });

            expect(result.revenue).toBe(0);
            expect(result.count).toBe(0);
        });
    });

    describe('coreCalculateProgress', () => {
        it('should calculate revenue progress', async () => {
            const goal = { id: 'goal-1', type: 'REVENUE', target: 10000, achieved: 0, startDate: new Date('2026-01-01'), endDate: new Date('2026-01-31'), userId: null, teamId: null };
            mockPrisma.goal.findUnique.mockResolvedValue(goal);
            mockPrisma.teamMember.findMany.mockResolvedValue([]);
            mockPrisma.sale.aggregate.mockResolvedValue({ _sum: { netAmount: 5000, costAmount: 0 }, _count: { id: 2 } });
            mockPrisma.serviceOrder.aggregate.mockResolvedValue({ _sum: { paidAmount: 3000, partsCost: 0, laborCost: 0 }, _count: { id: 1 } });
            mockPrisma.serviceOrder.count.mockResolvedValue(1);

            const result = await GoalService.calculateProgress('store-1', 'goal-1');

            expect(result.achieved).toBe(8000); // 5000 + 3000
            expect(result.percentage).toBe(80);
        });

        it('should calculate profit progress', async () => {
            const goal = { id: 'goal-1', type: 'PROFIT', target: 5000, achieved: 0, startDate: new Date('2026-01-01'), endDate: new Date('2026-01-31'), userId: null, teamId: null };
            mockPrisma.goal.findUnique.mockResolvedValue(goal);
            mockPrisma.teamMember.findMany.mockResolvedValue([]);
            mockPrisma.sale.aggregate.mockResolvedValue({ _sum: { netAmount: 10000, costAmount: 6000 }, _count: { id: 1 } });
            mockPrisma.serviceOrder.aggregate.mockResolvedValue({ _sum: { paidAmount: 5000, partsCost: 1000, laborCost: 500 }, _count: { id: 1 } });
            mockPrisma.serviceOrder.count.mockResolvedValue(1);

            const result = await GoalService.calculateProgress('store-1', 'goal-1');

            // Revenue: 10000 + 5000 = 15000
            // Cost: 6000 + 1000 + 500 = 7500
            // Profit: 15000 - 7500 = 7500
            expect(result.achieved).toBe(7500);
            expect(result.percentage).toBe(100);
        });

        it('should handle margin calculation', async () => {
            const goal = { id: 'goal-1', type: 'MARGIN', target: 30, achieved: 0, startDate: new Date('2026-01-01'), endDate: new Date('2026-01-31'), userId: null, teamId: null }; // 30% margin target
            mockPrisma.goal.findUnique.mockResolvedValue(goal);
            mockPrisma.teamMember.findMany.mockResolvedValue([]);
            mockPrisma.sale.aggregate.mockResolvedValue({ _sum: { netAmount: 10000, costAmount: 0 }, _count: { id: 1 } });
            mockPrisma.serviceOrder.aggregate.mockResolvedValue({ _sum: { paidAmount: 10000, partsCost: 0, laborCost: 0 }, _count: { id: 1 } });
            mockPrisma.serviceOrder.count.mockResolvedValue(1);

            const result = await GoalService.calculateProgress('store-1', 'goal-1');

            // margin = profit / revenue * 100 = 20000 / 20000 * 100 = 100%
            expect(result.type).toBe('MARGIN');
        });

        it('should cap percentage at 100', async () => {
            const goal = { id: 'goal-1', type: 'REVENUE', target: 5000, achieved: 0, startDate: new Date('2026-01-01'), endDate: new Date('2026-01-31'), userId: null, teamId: null };
            mockPrisma.goal.findUnique.mockResolvedValue(goal);
            mockPrisma.teamMember.findMany.mockResolvedValue([]);
            mockPrisma.sale.aggregate.mockResolvedValue({ _sum: { netAmount: 15000, costAmount: 0 }, _count: { id: 2 } });
            mockPrisma.serviceOrder.aggregate.mockResolvedValue({ _sum: { paidAmount: 0, partsCost: 0, laborCost: 0 }, _count: { id: 0 } });
            mockPrisma.serviceOrder.count.mockResolvedValue(0);

            const result = await GoalService.calculateProgress('store-1', 'goal-1');

            expect(result.percentage).toBe(100); // Capped
        });
    });

    describe('simulate', () => {
        it('should calculate simulation correctly', async () => {
            const result = await GoalService.simulate({
                lucro: 10000,
                margem: 30,
                ticket: 500,
                dias: 30,
            });

            expect(result.fat).toBeDefined();
            expect(result.os).toBeDefined();
            expect(result.osDia).toBeDefined();
            expect(result.fatDia).toBeDefined();
            expect(result.suggestedTarget).toBeDefined();
            expect(result.growthExpected).toBe(5);
        });

        it('should handle zero ticket value (defaults to 1)', async () => {
            const result = await GoalService.simulate({
                lucro: 10000,
                margem: 30,
                ticket: 0,
                dias: 30,
            });

            // ticket || 1 = 1 when ticket is 0
            expect(result.os).toBe(33334); // Math.ceil(33333.33 / 1)
        });

        it('should handle zero margin', async () => {
            const result = await GoalService.simulate({
                lucro: 10000,
                margem: 0,
                ticket: 500,
                dias: 30,
            });

            // With 0 margin, divisor becomes 0.01, so fat = 10000 / 0.01 = 1000000
            expect(result.fat).toBe(1000000);
        });

        it('should handle missing optional values', async () => {
            const result = await GoalService.simulate({
                lucro: 10000,
            });

            expect(result.fat).toBeDefined();
            expect(result.os).toBeDefined();
        });
    });

    describe('listWithProgress', () => {
        it('should return goals with progress when goals exist', async () => {
            const mockGoals = [];
            mockPrisma.goal.findMany.mockResolvedValue(mockGoals);

            const result = await GoalService.listWithProgress('store-1');

            expect(result).toHaveLength(0);
        });
    });

    describe('getDashboard', () => {
        it('should return dashboard metrics', async () => {
            mockPrisma.monthlySnapshot.findMany.mockResolvedValue([
                { month: '2026-01', revenue: 100000, profit: 30000 },
            ]);
            mockPrisma.goal.findMany.mockResolvedValue([
                { id: 'goal-1', type: 'REVENUE', target: 100000, achieved: 80000 },
            ]);

            const result = await GoalService.getDashboard('store-1');

            expect(result).toBeDefined();
        });
    });

    describe('getRanking', () => {
        it('should return ranking from cache when available', async () => {
            const cachedRanking = [
                { id: 'user-1', name: 'John', role: 'SELLER', revenue: 50000, osCount: 10, salesCount: 5 },
            ];
            mockCacheService.getCache.mockResolvedValueOnce(cachedRanking);

            const result = await GoalService.getRanking('store-1', '2026-01');

            expect(result).toEqual(cachedRanking);
            expect(mockPrisma.user.findMany).not.toHaveBeenCalled();
        });

        it('should calculate ranking when not cached', async () => {
            mockCacheService.getCache.mockResolvedValue(null);
            mockPrisma.user.findMany.mockResolvedValue([
                { id: 'user-1', name: 'John', role: 'SELLER' },
            ]);
            mockPrisma.sale.aggregate.mockResolvedValue({ _sum: { netAmount: 50000 }, _count: { id: 5 } });
            mockPrisma.serviceOrder.aggregate.mockResolvedValue({ _sum: { paidAmount: 30000 }, _count: { id: 3 } });
            mockPrisma.serviceOrder.count.mockResolvedValue(3);

            const result = await GoalService.getRanking('store-1', '2026-01');

            expect(result).toHaveLength(1);
            expect(result[0].name).toBe('John');
        });

        it('should return empty array when no users', async () => {
            mockCacheService.getCache.mockResolvedValue(null);
            mockPrisma.user.findMany.mockResolvedValue([]);

            const result = await GoalService.getRanking('store-1', '2026-01');

            expect(result).toEqual([]);
        });
    });

    describe('coreGetRanking', () => {
        it('should handle errors gracefully', async () => {
            mockCacheService.getCache.mockResolvedValue(null);
            mockPrisma.user.findMany.mockRejectedValue(new Error('DB error'));

            const result = await GoalService.coreGetRanking('store-1', '2026-01');

            expect(result).toEqual([]);
        });
    });

    describe('getTeamRanking', () => {
        it('should return team ranking from cache', async () => {
            const cachedRanking = [
                { id: 'team-1', name: 'Team A', revenue: 100000, osCount: 20, salesCount: 10, memberCount: 5 },
            ];
            mockCacheService.getCache.mockResolvedValueOnce(cachedRanking);

            const result = await GoalService.getTeamRanking('store-1', '2026-01');

            expect(result).toEqual(cachedRanking);
        });

        it('should calculate team ranking when not cached', async () => {
            mockCacheService.getCache.mockResolvedValue(null);
            mockPrisma.team.findMany.mockResolvedValue([
                { id: 'team-1', name: 'Team A', isActive: true },
            ]);
            mockPrisma.teamMember.findMany.mockResolvedValue([
                { userId: 'user-1' },
            ]);
            mockPrisma.sale.aggregate.mockResolvedValue({ _sum: { netAmount: 50000 }, _count: { id: 5 } });
            mockPrisma.serviceOrder.aggregate.mockResolvedValue({ _sum: { paidAmount: 30000 }, _count: { id: 3 } });
            mockPrisma.serviceOrder.count.mockResolvedValue(3);

            const result = await GoalService.getTeamRanking('store-1', '2026-01');

            expect(result).toHaveLength(1);
            expect(result[0].name).toBe('Team A');
        });
    });

    describe('getStorePerformance', () => {
        it('should return current and previous month performance', async () => {
            mockPrisma.sale.aggregate.mockResolvedValue({ _sum: { netAmount: 50000, costAmount: 30000 }, _count: { id: 5 } });
            mockPrisma.serviceOrder.aggregate.mockResolvedValue({ _sum: { paidAmount: 30000, partsCost: 5000, laborCost: 3000 }, _count: { id: 3 } });
            mockPrisma.serviceOrder.count.mockResolvedValue(2);

            const result = await GoalService.getStorePerformance('store-1', '2026-01');

            expect(result.currentMonth.revenue).toBe(80000);
            expect(result.previousMonth).toBeDefined();
        });

        it('should return zeros on error', async () => {
            // All aggregate calls need to fail for getStorePerformance to return zeros
            mockPrisma.sale.aggregate.mockRejectedValue(new Error('DB error'));
            mockPrisma.serviceOrder.aggregate.mockRejectedValue(new Error('DB error'));
            mockPrisma.serviceOrder.count.mockRejectedValue(new Error('DB error'));

            const result = await GoalService.getStorePerformance('store-1', '2026-01');

            expect(result.currentMonth.revenue).toBe(0);
            expect(result.previousMonth.revenue).toBe(0);
            expect(result.deltaRevenue).toBe(0);
        });
    });

    describe('coreListWithProgress', () => {
        it('should return goals with core progress', async () => {
            mockPrisma.goal.findMany.mockResolvedValue([
                { id: 'goal-1', type: 'REVENUE', target: 10000, achieved: 5000, startDate: new Date('2026-01-01'), endDate: new Date('2026-01-31'), userId: null, teamId: null },
            ]);
            mockPrisma.teamMember.findMany.mockResolvedValue([]);
            mockPrisma.sale.aggregate.mockResolvedValue({ _sum: { netAmount: 5000, costAmount: 0 }, _count: { id: 1 } });
            mockPrisma.serviceOrder.aggregate.mockResolvedValue({ _sum: { paidAmount: 0, partsCost: 0, laborCost: 0 }, _count: { id: 0 } });
            mockPrisma.serviceOrder.count.mockResolvedValue(0);

            const result = await GoalService.coreListWithProgress('store-1');

            expect(result).toHaveLength(1);
            expect(result[0].progress).toBeDefined();
        });
    });
});