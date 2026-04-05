/**
 * Unit tests for SnapshotService
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const mockPrisma = vi.hoisted(() => ({
    monthlySnapshot: {
        findUnique: vi.fn(),
        upsert: vi.fn(),
    },
}));

vi.mock('../../../src/config/database.js', () => ({
    prisma: mockPrisma,
}));

vi.mock('../../../src/modules/finances/finance-report.service.js', () => ({
    FinanceReportService: {
        getRawConsolidatedData: vi.fn().mockResolvedValue({
            grossRevenue: 100000,
            netProfit: 30000,
        }),
    },
}));

vi.mock('../../../src/modules/goals/goal.service.js', () => ({
    GoalService: {
        getRawPerformanceData: vi.fn().mockResolvedValue([]),
        coreGetRanking: vi.fn().mockResolvedValue([
            { id: 'user-1', name: 'John', revenue: 50000 },
        ]),
        coreGetTeamRanking: vi.fn().mockResolvedValue([
            { id: 'team-1', name: 'Team Alpha', revenue: 50000, progress: 100 },
        ]),
        coreListWithProgress: vi.fn().mockResolvedValue([
            {
                id: 'goal-1',
                type: 'REVENUE',
                userId: 'user-1',
                teamId: null,
                target: 100000,
                achieved: 50000,
                progress: { percentage: 50 },
                endDate: new Date('2026-01-31'),
            },
        ]),
    },
}));

import { SnapshotService } from '../../../src/modules/finances/snapshot.service.js';

describe('SnapshotService', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    describe('capture', () => {
        it('should capture a snapshot with all data', async () => {
            const mockSnapshot = {
                id: 'snap-1',
                storeId: 'store-1',
                month: 1,
                year: 2026,
                data: {},
            };
            mockPrisma.monthlySnapshot.upsert.mockResolvedValue(mockSnapshot);

            const result = await SnapshotService.capture('store-1', 1, 2026);

            expect(result).toEqual(mockSnapshot);
            expect(mockPrisma.monthlySnapshot.upsert).toHaveBeenCalledWith({
                where: {
                    storeId_month_year: { storeId: 'store-1', month: 1, year: 2026 }
                },
                update: expect.objectContaining({
                    data: expect.objectContaining({
                        revenue: 100000,
                        profit: 30000,
                    })
                }),
                create: expect.objectContaining({
                    storeId: 'store-1',
                    month: 1,
                    year: 2026,
                    data: expect.objectContaining({
                        revenue: 100000,
                        profit: 30000,
                    })
                })
            });
        });

        it('should filter goals that end in the specified month', async () => {
            mockPrisma.monthlySnapshot.upsert.mockResolvedValue({ id: 'snap-1' });

            await SnapshotService.capture('store-1', 1, 2026);

            const upsertCall = mockPrisma.monthlySnapshot.upsert.mock.calls[0][0];
            const goalsSummary = upsertCall.update.data.goalsSummary;
            // Goal ends 2026-01-31 which is month 1, so it should be included
            expect(goalsSummary).toHaveLength(1);
        });

        it('should not include goals ending in different months', async () => {
            const { GoalService } = await import('../../../src/modules/goals/goal.service.js');
            GoalService.coreListWithProgress.mockResolvedValue([
                {
                    id: 'goal-1',
                    type: 'REVENUE',
                    userId: 'user-1',
                    teamId: null,
                    target: 100000,
                    achieved: 50000,
                    progress: { percentage: 50 },
                    endDate: new Date('2026-02-28'), // February, not January
                },
            ]);
            mockPrisma.monthlySnapshot.upsert.mockResolvedValue({ id: 'snap-1' });

            await SnapshotService.capture('store-1', 1, 2026);

            const upsertCall = mockPrisma.monthlySnapshot.upsert.mock.calls[0][0];
            const goalsSummary = upsertCall.update.data.goalsSummary;
            // Goal ends in February, not January
            expect(goalsSummary).toHaveLength(0);
        });

        it('should map individual ranking correctly', async () => {
            mockPrisma.monthlySnapshot.upsert.mockResolvedValue({ id: 'snap-1' });

            await SnapshotService.capture('store-1', 1, 2026);

            const upsertCall = mockPrisma.monthlySnapshot.upsert.mock.calls[0][0];
            const individualRanking = upsertCall.update.data.individualRanking;
            expect(individualRanking).toHaveLength(1);
            expect(individualRanking[0]).toEqual({
                userId: 'user-1',
                name: 'John',
                revenue: 50000,
                rank: 1,
            });
        });

        it('should map team ranking correctly', async () => {
            mockPrisma.monthlySnapshot.upsert.mockResolvedValue({ id: 'snap-1' });

            await SnapshotService.capture('store-1', 1, 2026);

            const upsertCall = mockPrisma.monthlySnapshot.upsert.mock.calls[0][0];
            const teamRanking = upsertCall.update.data.teamRanking;
            expect(teamRanking).toHaveLength(1);
            expect(teamRanking[0]).toEqual({
                teamId: 'team-1',
                name: 'Team Alpha',
                revenue: 50000,
                progress: 100,
                rank: 1,
            });
        });

        it('should include source period in snapshot', async () => {
            mockPrisma.monthlySnapshot.upsert.mockResolvedValue({ id: 'snap-1' });

            await SnapshotService.capture('store-1', 1, 2026);

            const upsertCall = mockPrisma.monthlySnapshot.upsert.mock.calls[0][0];
            expect(upsertCall.update.data.sourcePeriod).toEqual({
                month: 1,
                year: 2026,
            });
        });
    });

    describe('getSnapshot', () => {
        it('should return snapshot when found', async () => {
            const mockSnapshot = { id: 'snap-1', storeId: 'store-1', month: 1, year: 2026 };
            mockPrisma.monthlySnapshot.findUnique.mockResolvedValue(mockSnapshot);

            const result = await SnapshotService.getSnapshot('store-1', 1, 2026);

            expect(result).toEqual(mockSnapshot);
            expect(mockPrisma.monthlySnapshot.findUnique).toHaveBeenCalledWith({
                where: {
                    storeId_month_year: { storeId: 'store-1', month: 1, year: 2026 }
                }
            });
        });

        it('should return null when snapshot not found', async () => {
            mockPrisma.monthlySnapshot.findUnique.mockResolvedValue(null);

            const result = await SnapshotService.getSnapshot('store-1', 1, 2026);

            expect(result).toBeNull();
        });
    });

    describe('getRequiredSnapshot', () => {
        it('should return snapshot when found', async () => {
            const mockSnapshot = { id: 'snap-1', storeId: 'store-1', month: 1, year: 2026 };
            mockPrisma.monthlySnapshot.findUnique.mockResolvedValue(mockSnapshot);

            const result = await SnapshotService.getRequiredSnapshot('store-1', 1, 2026);

            expect(result).toEqual(mockSnapshot);
        });

        it('should throw AppError when snapshot not found', async () => {
            mockPrisma.monthlySnapshot.findUnique.mockResolvedValue(null);

            await expect(SnapshotService.getRequiredSnapshot('store-1', 1, 2026))
                .rejects.toThrow('Atenção: O mês 1/2026 está fechado');
        });
    });
});
