/**
 * Unit tests for GoalService
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const mockPrisma = vi.hoisted(() => ({
    goal: {
        findMany: vi.fn(),
        findUnique: vi.fn(),
        create: vi.fn(),
        update: vi.fn(),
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
    user: {
        findMany: vi.fn(),
    },
    team: {
        findMany: vi.fn(),
    },
    teamMember: {
        findMany: vi.fn(),
    },
    monthlySnapshot: {
        findMany: vi.fn(),
    },
    $transaction: vi.fn(),
}));

vi.mock('../../../src/config/database.js', () => ({
    prisma: mockPrisma,
}));

vi.mock('../../../src/services/audit-service.js', () => ({
    AuditService: {
        log: vi.fn().mockResolvedValue(undefined),
    },
}));

vi.mock('../../../src/modules/finances/period.service.js', () => ({
    PeriodService: {
        validatePeriodOpen: vi.fn().mockResolvedValue(undefined),
        isPeriodClosed: vi.fn().mockResolvedValue(false),
        getPeriodsStatus: vi.fn().mockResolvedValue([]),
    },
}));

vi.mock('../../../src/services/cache.service.js', () => ({
    cacheService: {
        getCache: vi.fn().mockResolvedValue(null),
        setCache: vi.fn().mockResolvedValue(undefined),
        buildCacheKey: vi.fn().mockImplementation((...args) => args.join(':')),
    },
}));

vi.mock('../../../src/modules/finances/snapshot.service.js', () => ({
    SnapshotService: {
        getRequiredSnapshot: vi.fn().mockResolvedValue({
            data: {
                individualRanking: [{ id: 'user-1', name: 'Test', revenue: 5000 }],
                teamRanking: [{ id: 'team-1', name: 'Team 1', revenue: 5000 }],
            },
        }),
    },
}));

import { GoalService } from '../../../src/modules/goals/goal.service.js';

describe('GoalService', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    describe('list', () => {
        it('should list goals with default limit', async () => {
            const mockGoals = [
                { id: 'goal-1', type: 'REVENUE', target: 10000, isActive: true },
                { id: 'goal-2', type: 'OS_COUNT', target: 50, isActive: true },
            ];
            mockPrisma.goal.findMany.mockResolvedValue(mockGoals);

            const result = await GoalService.list('store-1');

            expect(result).toHaveLength(2);
            expect(mockPrisma.goal.findMany).toHaveBeenCalledWith(
                expect.objectContaining({
                    take: 100
                })
            );
        });

        it('should filter by userId when provided', async () => {
            mockPrisma.goal.findMany.mockResolvedValue([]);

            await GoalService.list('store-1', 'user-1');

            expect(mockPrisma.goal.findMany).toHaveBeenCalledWith(
                expect.objectContaining({
                    where: expect.objectContaining({
                        userId: 'user-1'
                    })
                })
            );
        });

        it('should not filter by userId when not provided', async () => {
            mockPrisma.goal.findMany.mockResolvedValue([]);

            await GoalService.list('store-1');

            expect(mockPrisma.goal.findMany).toHaveBeenCalledWith(
                expect.objectContaining({
                    where: expect.not.objectContaining({ userId: expect.anything() })
                })
            );
        });

        it('should only return active goals', async () => {
            mockPrisma.goal.findMany.mockResolvedValue([]);

            await GoalService.list('store-1');

            expect(mockPrisma.goal.findMany).toHaveBeenCalledWith(
                expect.objectContaining({
                    where: expect.objectContaining({
                        isActive: true
                    })
                })
            );
        });

        it('should include user data', async () => {
            mockPrisma.goal.findMany.mockResolvedValue([]);

            await GoalService.list('store-1');

            expect(mockPrisma.goal.findMany).toHaveBeenCalledWith(
                expect.objectContaining({
                    include: { user: { select: { name: true, role: true } } }
                })
            );
        });

        it('should order by endDate descending', async () => {
            mockPrisma.goal.findMany.mockResolvedValue([]);

            await GoalService.list('store-1');

            expect(mockPrisma.goal.findMany).toHaveBeenCalledWith(
                expect.objectContaining({
                    orderBy: { endDate: 'desc' }
                })
            );
        });
    });

    describe('getById', () => {
        it('should return goal when found', async () => {
            const mockGoal = { id: 'goal-1', type: 'REVENUE', target: 10000 };
            mockPrisma.goal.findUnique.mockResolvedValue(mockGoal);

            const result = await GoalService.getById('store-1', 'goal-1');

            expect(result).toEqual(mockGoal);
            expect(mockPrisma.goal.findUnique).toHaveBeenCalledWith({
                where: { id: 'goal-1', storeId: 'store-1' },
                include: { user: { select: { name: true } } }
            });
        });

        it('should throw NotFoundError when goal not found', async () => {
            mockPrisma.goal.findUnique.mockResolvedValue(null);

            await expect(GoalService.getById('store-1', 'nonexistent'))
                .rejects.toThrow('Meta não encontrada');
        });
    });

    describe('create', () => {
        it('should create a goal', async () => {
            const mockGoal = {
                id: 'goal-1',
                storeId: 'store-1',
                userId: 'user-1',
                type: 'REVENUE',
                period: 'MONTHLY',
                target: 10000,
                rewardAmount: 100,
            };
            mockPrisma.goal.create.mockResolvedValue(mockGoal);

            const result = await GoalService.create('store-1', {
                userId: 'user-1',
                type: 'REVENUE',
                period: 'MONTHLY',
                target: 10000,
                startDate: '2026-01-01',
                endDate: '2026-01-31',
                rewardAmount: 100,
            }, 'admin-1');

            expect(result).toEqual(mockGoal);
            expect(mockPrisma.goal.create).toHaveBeenCalledWith({
                data: expect.objectContaining({
                    storeId: 'store-1',
                    userId: 'user-1',
                    type: 'REVENUE',
                    period: 'MONTHLY',
                    target: 10000,
                })
            });
        });

        it('should throw error when both userId and teamId provided', async () => {
            await expect(GoalService.create('store-1', {
                userId: 'user-1',
                teamId: 'team-1',
                type: 'REVENUE',
                period: 'MONTHLY',
                target: 10000,
                startDate: '2026-01-01',
                endDate: '2026-01-31',
            }, 'admin-1')).rejects.toThrow('Uma meta não pode pertencer a um usuário e a um time simultaneamente');
        });
    });

    describe('update', () => {
        it('should update a goal', async () => {
            const existingGoal = { id: 'goal-1', storeId: 'store-1', target: 10000 };
            const updatedGoal = { ...existingGoal, target: 15000 };
            mockPrisma.goal.findUnique.mockResolvedValue(existingGoal);
            mockPrisma.goal.update.mockResolvedValue(updatedGoal);

            const result = await GoalService.update('store-1', 'goal-1', { target: 15000 }, 'admin-1');

            expect(result.target).toBe(15000);
            expect(mockPrisma.goal.update).toHaveBeenCalledWith({
                where: { id: 'goal-1', storeId: 'store-1' },
                data: expect.objectContaining({ target: 15000 }),
            });
        });

        it('should throw NotFoundError when goal not found', async () => {
            mockPrisma.goal.findUnique.mockResolvedValue(null);

            await expect(GoalService.update('store-1', 'nonexistent', { target: 15000 }, 'admin-1'))
                .rejects.toThrow('Meta não encontrada');
        });
    });

    describe('getRawPerformanceData', () => {
        it('should aggregate sales and service orders data', async () => {
            mockPrisma.sale.aggregate.mockResolvedValue({
                _sum: { netAmount: 5000, costAmount: 3000 },
                _count: { id: 10 }
            });
            mockPrisma.serviceOrder.aggregate
                .mockResolvedValueOnce({
                    _sum: { paidAmount: 2000, partsCost: 500, laborCost: 300 },
                    _count: { id: 5 }
                })
                .mockResolvedValueOnce({
                    _sum: { totalAmount: 1000 },
                });
            mockPrisma.serviceOrder.count.mockResolvedValue(3);

            const result = await GoalService.getRawPerformanceData('store-1', {
                startDate: new Date('2026-01-01'),
                endDate: new Date('2026-01-31')
            });

            expect(result.revenue).toBe(7000);
            expect(result.profit).toBe(3200);
            expect(result.count).toBe(15);
        });

        it('should filter by userId', async () => {
            mockPrisma.sale.aggregate.mockResolvedValue({
                _sum: { netAmount: 0, costAmount: 0 },
                _count: { id: 0 }
            });
            mockPrisma.serviceOrder.aggregate.mockResolvedValue({
                _sum: { paidAmount: 0, partsCost: 0, laborCost: 0 },
                _count: { id: 0 }
            });
            mockPrisma.serviceOrder.count.mockResolvedValue(0);

            await GoalService.getRawPerformanceData('store-1', {
                userId: 'user-1',
                startDate: new Date('2026-01-01'),
                endDate: new Date('2026-01-31')
            });

            expect(mockPrisma.sale.aggregate).toHaveBeenCalledWith(
                expect.objectContaining({
                    where: expect.objectContaining({ sellerId: 'user-1' })
                })
            );
        });

        it('should return zeros on error', async () => {
            mockPrisma.sale.aggregate.mockRejectedValue(new Error('DB error'));

            const result = await GoalService.getRawPerformanceData('store-1', {
                startDate: new Date('2026-01-01'),
                endDate: new Date('2026-01-31')
            });

            expect(result).toEqual({
                revenue: 0, pipeline: 0, count: 0, profit: 0,
                salesCount: 0, osCount: 0, deliveredCount: 0
            });
        });
    });

    describe('simulate', () => {
        it('should calculate simulation correctly', async () => {
            const result = await GoalService.simulate({
                lucro: 1000,
                margem: 20,
                ticket: 100,
                dias: 30
            });

            expect(result.fat).toBe(5000);
            expect(result.os).toBe(50);
            expect(result.suggestedTarget).toBe(4750);
        });
    });

    describe('getStorePerformance', () => {
        it('should return performance data', async () => {
            mockPrisma.sale.aggregate.mockResolvedValue({
                _sum: { netAmount: 5000, costAmount: 3000 },
                _count: { id: 10 }
            });
            mockPrisma.serviceOrder.aggregate.mockResolvedValue({
                _sum: { paidAmount: 2000, partsCost: 500, laborCost: 300 },
                _count: { id: 5 }
            });
            mockPrisma.serviceOrder.count.mockResolvedValue(3);

            const result = await GoalService.getStorePerformance('store-1', '2026-01');

            expect(result.currentMonth.revenue).toBe(7000);
        });

        it('should handle errors gracefully', async () => {
            mockPrisma.sale.aggregate.mockRejectedValue(new Error('DB error'));
            mockPrisma.serviceOrder.aggregate.mockRejectedValue(new Error('DB error'));
            mockPrisma.serviceOrder.count.mockRejectedValue(new Error('DB error'));

            const result = await GoalService.getStorePerformance('store-1', '2026-01');

            expect(result.currentMonth.revenue).toBe(0);
            expect(result.deltaRevenue).toBe(0);
        });
    });

    describe('calculateProgress', () => {
        it('should calculate progress for revenue goal', async () => {
            const mockGoal = {
                id: 'goal-1',
                storeId: 'store-1',
                type: 'REVENUE',
                target: 10000,
                achieved: 0,
                startDate: new Date('2026-01-01'),
                endDate: new Date('2026-01-31'),
                userId: null,
                teamId: null,
            };
            mockPrisma.goal.findUnique.mockResolvedValue(mockGoal);
            mockPrisma.sale.aggregate.mockResolvedValue({
                _sum: { netAmount: 5000, costAmount: 3000 },
                _count: { id: 10 }
            });
            mockPrisma.serviceOrder.aggregate
                .mockResolvedValueOnce({
                    _sum: { paidAmount: 2000, partsCost: 500, laborCost: 300 },
                    _count: { id: 5 }
                })
                .mockResolvedValueOnce({
                    _sum: { totalAmount: 1000 },
                });
            mockPrisma.serviceOrder.count.mockResolvedValue(3);

            const result = await GoalService.calculateProgress('store-1', 'goal-1');

            expect(result.target).toBe(10000);
            expect(result.percentage).toBe(70); // 7000/10000 * 100
        });

        it('should throw NotFoundError when goal not found', async () => {
            mockPrisma.goal.findUnique.mockResolvedValue(null);

            await expect(GoalService.calculateProgress('store-1', 'nonexistent'))
                .rejects.toThrow('Meta não encontrada');
        });

        it('should calculate progress for profit goal', async () => {
            const mockGoal = {
                id: 'goal-1',
                storeId: 'store-1',
                type: 'PROFIT',
                target: 5000,
                achieved: 0,
                startDate: new Date('2026-01-01'),
                endDate: new Date('2026-01-31'),
                userId: null,
                teamId: null,
            };
            mockPrisma.goal.findUnique.mockResolvedValue(mockGoal);
            mockPrisma.goal.update.mockResolvedValue({ ...mockGoal, achieved: 3200 });
            mockPrisma.sale.aggregate.mockResolvedValue({
                _sum: { netAmount: 5000, costAmount: 3000 },
                _count: { id: 10 }
            });
            mockPrisma.serviceOrder.aggregate
                .mockResolvedValueOnce({
                    _sum: { paidAmount: 2000, partsCost: 500, laborCost: 300 },
                    _count: { id: 5 }
                })
                .mockResolvedValueOnce({
                    _sum: { totalAmount: 1000 },
                });
            mockPrisma.serviceOrder.count.mockResolvedValue(3);

            const result = await GoalService.calculateProgress('store-1', 'goal-1');

            expect(result.type).toBe('PROFIT');
            expect(result.achieved).toBe(3200);
        });

        it('should calculate progress for margin goal', async () => {
            const mockGoal = {
                id: 'goal-1',
                storeId: 'store-1',
                type: 'MARGIN',
                target: 50,
                achieved: 0,
                startDate: new Date('2026-01-01'),
                endDate: new Date('2026-01-31'),
                userId: null,
                teamId: null,
            };
            mockPrisma.goal.findUnique.mockResolvedValue(mockGoal);
            mockPrisma.goal.update.mockResolvedValue({ ...mockGoal, achieved: 45 });
            mockPrisma.sale.aggregate.mockResolvedValue({
                _sum: { netAmount: 5000, costAmount: 3000 },
                _count: { id: 10 }
            });
            mockPrisma.serviceOrder.aggregate
                .mockResolvedValueOnce({
                    _sum: { paidAmount: 2000, partsCost: 500, laborCost: 300 },
                    _count: { id: 5 }
                })
                .mockResolvedValueOnce({
                    _sum: { totalAmount: 1000 },
                });
            mockPrisma.serviceOrder.count.mockResolvedValue(3);

            const result = await GoalService.calculateProgress('store-1', 'goal-1');

            expect(result.type).toBe('MARGIN');
            expect(result.achieved).toBeCloseTo(45.71, 1); // profit/revenue * 100
        });

        it('should handle team goals with memberIds', async () => {
            const mockGoal = {
                id: 'goal-1',
                storeId: 'store-1',
                type: 'REVENUE',
                target: 10000,
                achieved: 0,
                startDate: new Date('2026-01-01'),
                endDate: new Date('2026-01-31'),
                userId: null,
                teamId: 'team-1',
            };
            mockPrisma.goal.findUnique.mockResolvedValue(mockGoal);
            mockPrisma.teamMember.findMany.mockResolvedValue([
                { userId: 'user-1' },
                { userId: 'user-2' },
            ]);
            mockPrisma.goal.update.mockResolvedValue({ ...mockGoal, achieved: 5000 });
            mockPrisma.sale.aggregate.mockResolvedValue({
                _sum: { netAmount: 3000, costAmount: 1000 },
                _count: { id: 5 }
            });
            mockPrisma.serviceOrder.aggregate
                .mockResolvedValueOnce({
                    _sum: { paidAmount: 2000, partsCost: 500, laborCost: 300 },
                    _count: { id: 3 }
                })
                .mockResolvedValueOnce({
                    _sum: { totalAmount: 1000 },
                });
            mockPrisma.serviceOrder.count.mockResolvedValue(2);

            const result = await GoalService.calculateProgress('store-1', 'goal-1');

            expect(result.achieved).toBe(5000);
        });
    });

    describe('getRanking', () => {
        it('should return ranking from snapshot when period is closed', async () => {
            const { PeriodService } = await import('../../../src/modules/finances/period.service.js');
            PeriodService.isPeriodClosed.mockResolvedValue(true);

            const result = await GoalService.getRanking('store-1', '2026-01');

            expect(result).toEqual([{ id: 'user-1', name: 'Test', revenue: 5000 }]);
        });

        it('should return core ranking when period is open', async () => {
            const { PeriodService } = await import('../../../src/modules/finances/period.service.js');
            PeriodService.isPeriodClosed.mockResolvedValue(false);
            mockPrisma.user.findMany.mockResolvedValue([
                { id: 'user-1', name: 'John', role: 'TECHNICIAN' },
                { id: 'user-2', name: 'Jane', role: 'SELLER' },
            ]);
            mockPrisma.sale.aggregate.mockResolvedValue({
                _sum: { netAmount: 5000, costAmount: 3000 },
                _count: { id: 10 }
            });
            mockPrisma.serviceOrder.aggregate
                .mockResolvedValueOnce({
                    _sum: { paidAmount: 2000, partsCost: 500, laborCost: 300 },
                    _count: { id: 5 }
                })
                .mockResolvedValueOnce({
                    _sum: { totalAmount: 1000 },
                });
            mockPrisma.serviceOrder.count.mockResolvedValue(3);

            const result = await GoalService.getRanking('store-1', '2026-01');

            expect(result).toHaveLength(2);
            expect(result[0].revenue).toBe(7000);
        });

        it('should return empty array when no users', async () => {
            const { PeriodService } = await import('../../../src/modules/finances/period.service.js');
            PeriodService.isPeriodClosed.mockResolvedValue(false);
            mockPrisma.user.findMany.mockResolvedValue([]);

            const result = await GoalService.getRanking('store-1', '2026-01');

            expect(result).toEqual([]);
        });
    });

    describe('coreGetRanking', () => {
        it('should return cached ranking if available', async () => {
            const { cacheService } = await import('../../../src/services/cache.service.js');
            cacheService.getCache.mockResolvedValue([{ id: 'user-1', name: 'Cached', revenue: 5000 }]);

            const result = await GoalService.coreGetRanking('store-1', '2026-01');

            expect(result).toEqual([{ id: 'user-1', name: 'Cached', revenue: 5000 }]);
            expect(mockPrisma.user.findMany).not.toHaveBeenCalled();
        });

        it('should calculate ranking when not cached', async () => {
            const { cacheService } = await import('../../../src/services/cache.service.js');
            cacheService.getCache.mockResolvedValue(null); // Reset cache

            mockPrisma.user.findMany.mockResolvedValue([
                { id: 'user-1', name: 'John', role: 'TECHNICIAN' },
            ]);
            mockPrisma.sale.aggregate.mockResolvedValue({
                _sum: { netAmount: 5000, costAmount: 3000 },
                _count: { id: 10 }
            });
            mockPrisma.serviceOrder.aggregate
                .mockResolvedValueOnce({
                    _sum: { paidAmount: 2000, partsCost: 500, laborCost: 300 },
                    _count: { id: 5 }
                })
                .mockResolvedValueOnce({
                    _sum: { totalAmount: 1000 },
                });
            mockPrisma.serviceOrder.count.mockResolvedValue(3);

            const result = await GoalService.coreGetRanking('store-1', '2026-01');

            expect(result).toHaveLength(1);
            expect(result[0].name).toBe('John');
            expect(mockPrisma.user.findMany).toHaveBeenCalled();
        });
    });

    describe('getTeamRanking', () => {
        it('should return team ranking from snapshot when period is closed', async () => {
            const { PeriodService } = await import('../../../src/modules/finances/period.service.js');
            PeriodService.isPeriodClosed.mockResolvedValue(true);

            const result = await GoalService.getTeamRanking('store-1', '2026-01');

            expect(result).toEqual([{ id: 'team-1', name: 'Team 1', revenue: 5000 }]);
        });

        it('should return core team ranking when period is open', async () => {
            const { PeriodService } = await import('../../../src/modules/finances/period.service.js');
            PeriodService.isPeriodClosed.mockResolvedValue(false);
            mockPrisma.team.findMany.mockResolvedValue([
                { id: 'team-1', name: 'Team Alpha', isActive: true },
            ]);
            mockPrisma.teamMember.findMany.mockResolvedValue([
                { userId: 'user-1' },
            ]);
            mockPrisma.sale.aggregate.mockResolvedValue({
                _sum: { netAmount: 3000, costAmount: 1000 },
                _count: { id: 5 }
            });
            mockPrisma.serviceOrder.aggregate
                .mockResolvedValueOnce({
                    _sum: { paidAmount: 2000, partsCost: 500, laborCost: 300 },
                    _count: { id: 3 }
                })
                .mockResolvedValueOnce({
                    _sum: { totalAmount: 1000 },
                });
            mockPrisma.serviceOrder.count.mockResolvedValue(2);

            const result = await GoalService.getTeamRanking('store-1', '2026-01');

            expect(result).toHaveLength(1);
            expect(result[0].revenue).toBe(5000);
        });
    });

    describe('coreGetTeamRanking', () => {
        it('should return cached team ranking if available', async () => {
            const { cacheService } = await import('../../../src/services/cache.service.js');
            cacheService.getCache.mockResolvedValue([{ id: 'team-1', name: 'Cached Team', revenue: 5000 }]);

            const result = await GoalService.coreGetTeamRanking('store-1', '2026-01');

            expect(result).toEqual([{ id: 'team-1', name: 'Cached Team', revenue: 5000 }]);
            expect(mockPrisma.team.findMany).not.toHaveBeenCalled();
        });

        it('should calculate team ranking when not cached', async () => {
            mockPrisma.team.findMany.mockResolvedValue([
                { id: 'team-1', name: 'Team Alpha', isActive: true },
            ]);
            mockPrisma.teamMember.findMany.mockResolvedValue([
                { userId: 'user-1' },
            ]);
            mockPrisma.sale.aggregate.mockResolvedValue({
                _sum: { netAmount: 3000, costAmount: 1000 },
                _count: { id: 5 }
            });
            mockPrisma.serviceOrder.aggregate
                .mockResolvedValueOnce({
                    _sum: { paidAmount: 2000, partsCost: 500, laborCost: 300 },
                    _count: { id: 3 }
                })
                .mockResolvedValueOnce({
                    _sum: { totalAmount: 1000 },
                });
            mockPrisma.serviceOrder.count.mockResolvedValue(2);

            const result = await GoalService.coreGetTeamRanking('store-1', '2026-01');

            expect(result).toHaveLength(1);
            expect(result[0].revenue).toBe(5000);
        });
    });

    describe('listWithProgress', () => {
        it('should list goals with progress', async () => {
            const { PeriodService } = await import('../../../src/modules/finances/period.service.js');

            const mockGoals = [
                { id: 'goal-1', type: 'REVENUE', target: 10000, isActive: true, startDate: new Date('2026-01-01'), endDate: new Date('2026-01-31'), userId: null, teamId: null, achieved: 0 },
            ];
            mockPrisma.goal.findMany.mockResolvedValue(mockGoals);
            mockPrisma.goal.findUnique.mockResolvedValue(mockGoals[0]);
            mockPrisma.goal.update.mockResolvedValue({ ...mockGoals[0], achieved: 5000 });
            mockPrisma.sale.aggregate.mockResolvedValue({
                _sum: { netAmount: 5000, costAmount: 3000 },
                _count: { id: 10 }
            });
            mockPrisma.serviceOrder.aggregate
                .mockResolvedValueOnce({
                    _sum: { paidAmount: 0, partsCost: 0, laborCost: 0 },
                    _count: { id: 0 }
                })
                .mockResolvedValueOnce({
                    _sum: { totalAmount: 0 },
                });
            mockPrisma.serviceOrder.count.mockResolvedValue(0);
            PeriodService.isPeriodClosed.mockResolvedValue(false);

            const result = await GoalService.listWithProgress('store-1');

            expect(result).toHaveLength(1);
            expect(result[0].progress).toBeDefined();
            expect(result[0].progress.target).toBe(10000);
        });
    });

    describe('coreListWithProgress', () => {
        it('should list goals with core progress calculation', async () => {
            const mockGoals = [
                { id: 'goal-1', type: 'REVENUE', target: 10000, achieved: 0, isActive: true, startDate: new Date('2026-01-01'), endDate: new Date('2026-01-31'), userId: null, teamId: null },
            ];
            mockPrisma.goal.findMany.mockResolvedValue(mockGoals);
            mockPrisma.goal.update.mockResolvedValue({ ...mockGoals[0], achieved: 5000 });
            mockPrisma.sale.aggregate.mockResolvedValue({
                _sum: { netAmount: 5000, costAmount: 3000 },
                _count: { id: 10 }
            });
            mockPrisma.serviceOrder.aggregate
                .mockResolvedValueOnce({
                    _sum: { paidAmount: 0, partsCost: 0, laborCost: 0 },
                    _count: { id: 0 }
                })
                .mockResolvedValueOnce({
                    _sum: { totalAmount: 0 },
                });
            mockPrisma.serviceOrder.count.mockResolvedValue(0);

            const result = await GoalService.coreListWithProgress('store-1');

            expect(result).toHaveLength(1);
            expect(result[0].progress).toBeDefined();
        });
    });

    describe('coreGetRanking error handling', () => {
        it('should return empty array when buildCacheKey throws', async () => {
            const { cacheService } = await import('../../../src/services/cache.service.js');
            cacheService.buildCacheKey = vi.fn().mockImplementation(() => {
                throw new Error('Cache key error');
            });

            const result = await GoalService.coreGetRanking('store-1', '2026-01');

            expect(result).toEqual([]);
        });
    });

    describe('getStorePerformance delta calculation', () => {
        it('should return 0 delta when previous revenue is 0', async () => {
            // Current month has revenue
            mockPrisma.sale.aggregate.mockResolvedValue({
                _sum: { netAmount: 5000, costAmount: 3000 },
                _count: { id: 10 }
            });
            mockPrisma.serviceOrder.aggregate.mockResolvedValue({
                _sum: { paidAmount: 2000, partsCost: 500, laborCost: 300 },
                _count: { id: 5 }
            });
            mockPrisma.serviceOrder.count.mockResolvedValue(3);

            // Force first call (current month) to return 5000, subsequent calls to return 0
            mockPrisma.sale.aggregate = vi.fn()
                .mockResolvedValueOnce({ _sum: { netAmount: 5000, costAmount: 3000 }, _count: { id: 10 } })
                .mockResolvedValueOnce({ _sum: { netAmount: 0, costAmount: 0 }, _count: { id: 0 } });
            mockPrisma.serviceOrder.aggregate = vi.fn()
                .mockResolvedValueOnce({ _sum: { paidAmount: 2000, partsCost: 500, laborCost: 300 }, _count: { id: 5 } })
                .mockResolvedValueOnce({ _sum: { paidAmount: 0, partsCost: 0, laborCost: 0 }, _count: { id: 0 } })
                .mockResolvedValueOnce({ _sum: { totalAmount: 0 } })
                .mockResolvedValueOnce({ _sum: { totalAmount: 0 } });

            const result = await GoalService.getStorePerformance('store-1', '2026-01');

            expect(result.deltaRevenue).toBe(0);
        });
    });
});
