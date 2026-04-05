/**
 * Unit tests for PeriodService
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const mockPrisma = vi.hoisted(() => ({
    financialPeriod: {
        findUnique: vi.fn(),
        findMany: vi.fn(),
        upsert: vi.fn(),
    },
    monthlySnapshot: {
        findMany: vi.fn(),
        deleteMany: vi.fn(),
    },
    commission: {
        groupBy: vi.fn(),
        count: vi.fn(),
        updateMany: vi.fn(),
    },
    user: {
        findUnique: vi.fn(),
    },
    costCenter: {
        findMany: vi.fn(),
    },
    financialTransaction: {
        groupBy: vi.fn(),
    },
    auditLog: {
        create: vi.fn(),
    },
    $transaction: vi.fn((cb) => cb(mockPrisma)),
}));

vi.mock('../../../src/config/database.js', () => ({ prisma: mockPrisma }));
vi.mock('../../../src/config/logger.js', () => ({
    logger: {
        info: vi.fn(),
        warn: vi.fn(),
        error: vi.fn(),
    },
}));
vi.mock('../../../src/services/audit-service.js', () => ({
    AuditService: { log: vi.fn().mockResolvedValue(undefined) },
}));

const mockSnapshotService = vi.hoisted(() => ({
    SnapshotService: {
        capture: vi.fn().mockResolvedValue({ data: { revenue: 10000 } }),
    },
}));
vi.mock('../../../src/modules/finances/snapshot.service.js', () => mockSnapshotService);

const mockGoalRewardEngine = vi.hoisted(() => ({
    GoalRewardEngine: {
        evaluateAndPayGoals: vi.fn().mockResolvedValue(undefined),
    },
}));
vi.mock('../../../src/modules/goals/goal-reward.engine.js', () => mockGoalRewardEngine);

import { PeriodService } from '../../../src/modules/finances/period.service.js';

describe('PeriodService', () => {
    beforeEach(() => vi.clearAllMocks());
    afterEach(() => vi.restoreAllMocks());

    describe('isPeriodClosed', () => {
        it('should return true when period is CLOSED', async () => {
            mockPrisma.financialPeriod.findUnique.mockResolvedValue({ status: 'CLOSED' });

            const result = await PeriodService.isPeriodClosed('store-1', 1, 2026);

            expect(result).toBe(true);
        });

        it('should return false when period is OPEN', async () => {
            mockPrisma.financialPeriod.findUnique.mockResolvedValue({ status: 'OPEN' });

            const result = await PeriodService.isPeriodClosed('store-1', 1, 2026);

            expect(result).toBe(false);
        });

        it('should return false when period not found', async () => {
            mockPrisma.financialPeriod.findUnique.mockResolvedValue(null);

            const result = await PeriodService.isPeriodClosed('store-1', 1, 2026);

            expect(result).toBe(false);
        });
    });

    describe('getPeriodsStatus', () => {
        it('should return empty array when periods is empty', async () => {
            const result = await PeriodService.getPeriodsStatus('store-1', []);

            expect(result).toEqual([]);
            expect(mockPrisma.financialPeriod.findMany).not.toHaveBeenCalled();
        });

        it('should return periods status', async () => {
            mockPrisma.financialPeriod.findMany.mockResolvedValue([
                { month: 1, year: 2026, status: 'OPEN' },
                { month: 2, year: 2026, status: 'CLOSED' },
            ]);

            const result = await PeriodService.getPeriodsStatus('store-1', [
                { month: 1, year: 2026 },
                { month: 2, year: 2026 },
            ]);

            expect(result).toHaveLength(2);
        });
    });

    describe('validatePeriodOpen', () => {
        it('should not throw when period is OPEN', async () => {
            mockPrisma.financialPeriod.findUnique.mockResolvedValue({ status: 'OPEN' });

            await expect(PeriodService.validatePeriodOpen('store-1', '2026-01-15')).resolves.not.toThrow();
        });

        it('should throw when period is CLOSED', async () => {
            mockPrisma.financialPeriod.findUnique.mockResolvedValue({ status: 'CLOSED' });

            await expect(PeriodService.validatePeriodOpen('store-1', '2026-01-15'))
                .rejects.toThrow('O período financeiro');
        });

        it('should warn when period not found', async () => {
            mockPrisma.financialPeriod.findUnique.mockResolvedValue(null);

            await expect(PeriodService.validatePeriodOpen('store-1', '2026-01-15')).resolves.not.toThrow();
        });
    });

    describe('listFinancialPeriods', () => {
        it('should return periods with snapshot and bonus info', async () => {
            mockPrisma.financialPeriod.findMany.mockResolvedValue([
                { id: 'p-1', storeId: 'store-1', month: 1, year: 2026, status: 'OPEN' },
            ]);
            mockPrisma.monthlySnapshot.findMany.mockResolvedValue([
                { month: 1, year: 2026 },
            ]);
            mockPrisma.commission.groupBy.mockResolvedValue([
                { period: '2026-01', _sum: { amount: 5000 }, _count: 2 },
            ]);

            const result = await PeriodService.listFinancialPeriods('store-1');

            expect(result).toHaveLength(1);
            expect(result[0].hasSnapshot).toBe(true);
            expect(result[0].totalBonuses).toBe(5000);
            expect(result[0].bonusesCount).toBe(2);
        });

        it('should return periods without snapshots', async () => {
            mockPrisma.financialPeriod.findMany.mockResolvedValue([
                { id: 'p-1', storeId: 'store-1', month: 1, year: 2026, status: 'OPEN' },
            ]);
            mockPrisma.monthlySnapshot.findMany.mockResolvedValue([]);
            mockPrisma.commission.groupBy.mockResolvedValue([]);

            const result = await PeriodService.listFinancialPeriods('store-1');

            expect(result).toHaveLength(1);
            expect(result[0].hasSnapshot).toBe(false);
            expect(result[0].totalBonuses).toBe(0);
        });
    });

    describe('closeMonth', () => {
        it('should close month and capture snapshot', async () => {
            mockPrisma.financialPeriod.upsert.mockResolvedValue({ id: 'p-1', status: 'CLOSED' });

            const result = await PeriodService.closeMonth('store-1', 1, 2026, 'user-1');

            expect(result.status).toBe('CLOSED');
            expect(mockSnapshotService.SnapshotService.capture).toHaveBeenCalledWith('store-1', 1, 2026);
        });

        it('should upsert period to CLOSED', async () => {
            mockPrisma.financialPeriod.upsert.mockResolvedValue({ id: 'p-1', status: 'CLOSED' });

            await PeriodService.closeMonth('store-1', 1, 2026, 'user-1');

            expect(mockPrisma.financialPeriod.upsert).toHaveBeenCalledWith({
                where: { storeId_month_year: { storeId: 'store-1', month: 1, year: 2026 } },
                update: expect.objectContaining({ status: 'CLOSED' }),
                create: expect.objectContaining({ storeId: 'store-1', month: 1, year: 2026, status: 'CLOSED' }),
            });
        });
    });

    describe('openMonth', () => {
        it('should throw error when user is not SUPER_ADMIN or OWNER', async () => {
            mockPrisma.user.findUnique.mockResolvedValue({ id: 'user-1', role: 'SELLER' });

            await expect(PeriodService.openMonth('store-1', 1, 2026, 'user-1', 'Reason'))
                .rejects.toThrow('Reabertura restrita');
        });

        it('should throw error when period has paid bonuses', async () => {
            mockPrisma.user.findUnique.mockResolvedValue({ id: 'user-1', role: 'SUPER_ADMIN' });
            mockPrisma.commission.count.mockResolvedValue(5);

            await expect(PeriodService.openMonth('store-1', 1, 2026, 'user-1', 'Reason'))
                .rejects.toThrow('Reabertura Bloqueada');
        });

        it('should open month successfully when user is SUPER_ADMIN', async () => {
            mockPrisma.user.findUnique.mockResolvedValue({ id: 'user-1', role: 'SUPER_ADMIN' });
            mockPrisma.commission.count.mockResolvedValue(0);
            mockPrisma.financialPeriod.upsert.mockResolvedValue({ id: 'p-1', status: 'OPEN' });
            mockPrisma.monthlySnapshot.deleteMany.mockResolvedValue({ count: 1 });
            mockPrisma.commission.updateMany.mockResolvedValue({ count: 2 });
            mockPrisma.auditLog.create.mockResolvedValue({ id: 'audit-1' });

            const result = await PeriodService.openMonth('store-1', 1, 2026, 'user-1', 'Test reason');

            expect(result.status).toBe('OPEN');
        });

        it('should open month successfully when user is OWNER', async () => {
            mockPrisma.user.findUnique.mockResolvedValue({ id: 'user-1', role: 'OWNER' });
            mockPrisma.commission.count.mockResolvedValue(0);
            mockPrisma.financialPeriod.upsert.mockResolvedValue({ id: 'p-1', status: 'OPEN' });
            mockPrisma.monthlySnapshot.deleteMany.mockResolvedValue({ count: 1 });
            mockPrisma.commission.updateMany.mockResolvedValue({ count: 2 });
            mockPrisma.auditLog.create.mockResolvedValue({ id: 'audit-1' });

            const result = await PeriodService.openMonth('store-1', 1, 2026, 'user-1', 'Test reason');

            expect(result.status).toBe('OPEN');
        });
    });

    describe('getCostCenterSummary', () => {
        it('should return empty when no cost centers', async () => {
            mockPrisma.costCenter.findMany.mockResolvedValue([]);
            mockPrisma.financialTransaction.groupBy.mockResolvedValue([]);

            const result = await PeriodService.getCostCenterSummary('store-1');

            expect(result.centers).toEqual([]);
            expect(result.grandTotal).toBe(0);
            expect(result.totalExpenses).toBe(0);
        });

        it('should calculate cost center totals', async () => {
            mockPrisma.costCenter.findMany.mockResolvedValue([
                { id: 'cc-1', name: 'Marketing', description: 'Marketing costs' },
                { id: 'cc-2', name: 'Operations', description: 'Ops costs' },
            ]);
            mockPrisma.financialTransaction.groupBy.mockResolvedValue([
                { costCenterId: 'cc-1', _sum: { amount: 5000 } },
                { costCenterId: 'cc-2', _sum: { amount: 3000 } },
            ]);

            const result = await PeriodService.getCostCenterSummary('store-1');

            expect(result.grandTotal).toBe(8000);
            expect(result.centers).toHaveLength(2);
        });

        it('should handle uncategorized expenses', async () => {
            mockPrisma.costCenter.findMany.mockResolvedValue([
                { id: 'cc-1', name: 'Marketing', description: 'Marketing' },
            ]);
            mockPrisma.financialTransaction.groupBy.mockResolvedValue([
                { costCenterId: 'cc-1', _sum: { amount: 5000 } },
                { costCenterId: null, _sum: { amount: 1000 } },
            ]);

            const result = await PeriodService.getCostCenterSummary('store-1');

            expect(result.uncategorized).toBe(1000);
            expect(result.totalExpenses).toBe(6000);
        });

        it('should filter by date range', async () => {
            mockPrisma.costCenter.findMany.mockResolvedValue([]);
            mockPrisma.financialTransaction.groupBy.mockResolvedValue([]);

            await PeriodService.getCostCenterSummary('store-1', {
                startDate: '2026-01-01',
                endDate: '2026-01-31'
            });

            expect(mockPrisma.financialTransaction.groupBy).toHaveBeenCalledWith(
                expect.objectContaining({
                    where: expect.objectContaining({
                        dueDate: expect.objectContaining({ gte: expect.any(Date), lte: expect.any(Date) })
                    })
                })
            );
        });

        it('should sort centers by total descending', async () => {
            mockPrisma.costCenter.findMany.mockResolvedValue([
                { id: 'cc-1', name: 'Low', description: '' },
                { id: 'cc-2', name: 'High', description: '' },
                { id: 'cc-3', name: 'Medium', description: '' },
            ]);
            mockPrisma.financialTransaction.groupBy.mockResolvedValue([
                { costCenterId: 'cc-1', _sum: { amount: 1000 } },
                { costCenterId: 'cc-2', _sum: { amount: 5000 } },
                { costCenterId: 'cc-3', _sum: { amount: 3000 } },
            ]);

            const result = await PeriodService.getCostCenterSummary('store-1');

            expect(result.centers[0].name).toBe('High');
            expect(result.centers[1].name).toBe('Medium');
            expect(result.centers[2].name).toBe('Low');
        });

        it('should exclude centers with zero total', async () => {
            mockPrisma.costCenter.findMany.mockResolvedValue([
                { id: 'cc-1', name: 'Active', description: '' },
                { id: 'cc-2', name: 'Inactive', description: '' },
            ]);
            mockPrisma.financialTransaction.groupBy.mockResolvedValue([
                { costCenterId: 'cc-1', _sum: { amount: 5000 } },
                { costCenterId: 'cc-2', _sum: { amount: 0 } },
            ]);

            const result = await PeriodService.getCostCenterSummary('store-1');

            expect(result.centers).toHaveLength(1);
            expect(result.centers[0].name).toBe('Active');
        });

        it('should calculate percentages correctly', async () => {
            mockPrisma.costCenter.findMany.mockResolvedValue([
                { id: 'cc-1', name: 'Half', description: '' },
                { id: 'cc-2', name: 'OtherHalf', description: '' },
            ]);
            mockPrisma.financialTransaction.groupBy.mockResolvedValue([
                { costCenterId: 'cc-1', _sum: { amount: 5000 } },
                { costCenterId: 'cc-2', _sum: { amount: 5000 } },
            ]);

            const result = await PeriodService.getCostCenterSummary('store-1');

            expect(result.centers[0].percentage).toBe(50);
            expect(result.centers[1].percentage).toBe(50);
        });
    });
});
