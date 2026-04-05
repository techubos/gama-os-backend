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
    costCenter: {
        findMany: vi.fn(),
    },
    financialTransaction: {
        groupBy: vi.fn(),
    },
    $transaction: vi.fn(),
    user: {
        findUnique: vi.fn(),
    },
    auditLog: {
        create: vi.fn(),
    },
}));

const mockLogger = vi.hoisted(() => ({
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
}));

vi.mock('../../../src/config/database.js', () => ({
    prisma: mockPrisma,
}));

vi.mock('../../../src/config/logger.js', () => ({
    logger: mockLogger,
}));

vi.mock('../../../src/services/audit-service.js', () => ({
    AuditService: {
        log: vi.fn().mockResolvedValue(undefined),
    },
}));

import { PeriodService } from '../../../src/modules/finances/period.service.js';

describe('PeriodService', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    describe('isPeriodClosed', () => {
        it('should return true when period status is CLOSED', async () => {
            mockPrisma.financialPeriod.findUnique.mockResolvedValue({ status: 'CLOSED' });

            const result = await PeriodService.isPeriodClosed('store-1', 3, 2024);

            expect(result).toBe(true);
            expect(mockPrisma.financialPeriod.findUnique).toHaveBeenCalledWith({
                where: { storeId_month_year: { storeId: 'store-1', month: 3, year: 2024 } },
                select: { status: true },
            });
        });

        it('should return false when period status is OPEN', async () => {
            mockPrisma.financialPeriod.findUnique.mockResolvedValue({ status: 'OPEN' });

            const result = await PeriodService.isPeriodClosed('store-1', 3, 2024);

            expect(result).toBe(false);
        });

        it('should return false when period does not exist', async () => {
            mockPrisma.financialPeriod.findUnique.mockResolvedValue(null);

            const result = await PeriodService.isPeriodClosed('store-1', 3, 2024);

            expect(result).toBe(false);
        });
    });

    describe('getPeriodsStatus', () => {
        it('should return empty array when periods is empty', async () => {
            const result = await PeriodService.getPeriodsStatus('store-1', []);

            expect(result).toEqual([]);
            expect(mockPrisma.financialPeriod.findMany).not.toHaveBeenCalled();
        });

        it('should return periods status for given periods', async () => {
            const mockPeriods = [
                { month: 1, year: 2024, status: 'OPEN' },
                { month: 2, year: 2024, status: 'CLOSED' },
            ];
            mockPrisma.financialPeriod.findMany.mockResolvedValue(mockPeriods);

            const result = await PeriodService.getPeriodsStatus('store-1', [
                { month: 1, year: 2024 },
                { month: 2, year: 2024 },
            ]);

            expect(result).toEqual(mockPeriods);
            expect(mockPrisma.financialPeriod.findMany).toHaveBeenCalledWith({
                where: {
                    storeId: 'store-1',
                    OR: [
                        { month: 1, year: 2024 },
                        { month: 2, year: 2024 },
                    ],
                },
                select: { month: true, year: true, status: true },
            });
        });
    });

    describe('validatePeriodOpen', () => {
        it('should not throw when period is OPEN', async () => {
            mockPrisma.financialPeriod.findUnique.mockResolvedValue({ status: 'OPEN' });

            await expect(PeriodService.validatePeriodOpen('store-1', new Date('2024-03-15')))
                .resolves.not.toThrow();
        });

        it('should throw AppError when period is CLOSED', async () => {
            mockPrisma.financialPeriod.findUnique.mockResolvedValue({ status: 'CLOSED' });

            await expect(PeriodService.validatePeriodOpen('store-1', new Date('2024-03-15')))
                .rejects.toThrow('fechado');
        });

        it('should not throw when period does not exist (warns only)', async () => {
            mockPrisma.financialPeriod.findUnique.mockResolvedValue(null);
            mockLogger.warn.mockReturnValue(undefined);

            await expect(PeriodService.validatePeriodOpen('store-1', new Date('2024-03-15')))
                .resolves.not.toThrow();

            expect(mockLogger.warn).toHaveBeenCalledWith('FINANCIAL_PERIOD_MISSING', expect.any(Object));
        });

        it('should extract month and year correctly from Date', async () => {
            mockPrisma.financialPeriod.findUnique.mockResolvedValue({ status: 'OPEN' });

            await PeriodService.validatePeriodOpen('store-1', new Date('2024-06-20'));

            expect(mockPrisma.financialPeriod.findUnique).toHaveBeenCalledWith({
                where: { storeId_month_year: { storeId: 'store-1', month: 6, year: 2024 } },
                select: { status: true },
            });
        });

        it('should handle date string input', async () => {
            mockPrisma.financialPeriod.findUnique.mockResolvedValue({ status: 'OPEN' });

            await PeriodService.validatePeriodOpen('store-1', '2024-07-15');

            expect(mockPrisma.financialPeriod.findUnique).toHaveBeenCalledWith({
                where: { storeId_month_year: { storeId: 'store-1', month: 7, year: 2024 } },
                select: { status: true },
            });
        });
    });

    describe('listFinancialPeriods', () => {
        it('should return periods with snapshot and bonus info', async () => {
            const mockPeriods = [
                { id: 'p1', storeId: 'store-1', month: 1, year: 2024, status: 'OPEN' },
                { id: 'p2', storeId: 'store-1', month: 2, year: 2024, status: 'CLOSED' },
            ];
            const mockSnapshots = [
                { month: 1, year: 2024 },
            ];
            const mockBonusAgg = [
                { period: '2024-01', _sum: { amount: 5000 }, _count: 2 },
            ];

            mockPrisma.financialPeriod.findMany.mockResolvedValue(mockPeriods);
            mockPrisma.monthlySnapshot.findMany.mockResolvedValue(mockSnapshots);
            mockPrisma.commission.groupBy.mockResolvedValue(mockBonusAgg);

            const result = await PeriodService.listFinancialPeriods('store-1');

            expect(result).toHaveLength(2);
            expect(result[0].hasSnapshot).toBe(true);
            expect(result[0].totalBonuses).toBe(5000);
            expect(result[1].hasSnapshot).toBe(false);
        });

        it('should handle empty periods', async () => {
            mockPrisma.financialPeriod.findMany.mockResolvedValue([]);
            mockPrisma.monthlySnapshot.findMany.mockResolvedValue([]);
            mockPrisma.commission.groupBy.mockResolvedValue([]);

            const result = await PeriodService.listFinancialPeriods('store-1');

            expect(result).toEqual([]);
        });
    });
});
