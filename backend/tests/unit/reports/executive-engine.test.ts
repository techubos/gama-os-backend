/**
 * Unit tests for ExecutiveEngine (reports_engine)
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const mockPrisma = vi.hoisted(() => ({
    sale: { aggregate: vi.fn() },
    serviceOrder: { aggregate: vi.fn() },
    user: { findMany: vi.fn() },
    commission: { aggregate: vi.fn() },
    financialTransaction: { aggregate: vi.fn() },
    goal: { findMany: vi.fn() },
}));

vi.mock('../../../src/config/database.js', () => ({
    prisma: mockPrisma,
}));

vi.mock('../../../src/modules/finances/period.service.js', () => ({
    PeriodService: {
        isPeriodClosed: vi.fn().mockResolvedValue(false),
    },
}));

vi.mock('../../../src/modules/goals/goal.service.js', () => ({
    GoalService: {
        calculateProgress: vi.fn().mockResolvedValue({ percentage: 100, achieved: 50000 }),
    },
}));

import { ExecutiveEngine } from '../../../src/modules/reports_engine/engines/executive.engine.js';

describe('ExecutiveEngine', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    describe('getExecutiveSummary', () => {
        it('should return executive summary with all metrics', async () => {
            mockPrisma.sale.aggregate.mockResolvedValue({
                _sum: { netAmount: 5000000, costAmount: 2000000 }
            });

            mockPrisma.serviceOrder.aggregate.mockResolvedValue({
                _sum: { paidAmount: 3000000, partsCost: 1000000 }
            });

            mockPrisma.user.findMany.mockResolvedValue([
                { baseSalary: 5000 },
                { baseSalary: 4000 },
            ]);

            mockPrisma.commission.aggregate.mockResolvedValue({
                _sum: { amount: 1000000 }
            });

            mockPrisma.financialTransaction.aggregate.mockResolvedValue({
                _sum: { amount: 2000000 }
            });

            mockPrisma.goal.findMany.mockResolvedValue([
                {
                    id: 'goal-1',
                    target: 10000000,
                    rewardAmount: 5000,
                    startDate: new Date('2026-01-01'),
                    endDate: new Date('2026-01-31')
                }
            ]);

            const result = await ExecutiveEngine.getExecutiveSummary('store-1', 1, 2026);

            expect(result.period.month).toBe(1);
            expect(result.period.year).toBe(2026);
            expect(result.dre.revenue.value).toBe(8000000);
            expect(result.dre.cogs.value).toBe(3000000);
            expect(result.dre.grossMargin.value).toBe(5000000);
            // 5000 + 4000 + 1000000 + 5000 (bonus) = 1014000
            expect(result.dre.laborAndBonus.total).toBe(1014000);
            expect(result.goalsImpact.hasGlobalGoal).toBe(true);
        });

        it('should handle period closed', async () => {
            const { PeriodService } = await import('../../../src/modules/finances/period.service.js');
            PeriodService.isPeriodClosed.mockResolvedValue(true);

            mockPrisma.sale.aggregate.mockResolvedValue({
                _sum: { netAmount: 5000000, costAmount: 2000000 }
            });

            mockPrisma.serviceOrder.aggregate.mockResolvedValue({
                _sum: { paidAmount: 3000000, partsCost: 1000000 }
            });

            mockPrisma.user.findMany.mockResolvedValue([
                { baseSalary: 5000 },
            ]);

            mockPrisma.commission.aggregate.mockResolvedValue({
                _sum: { amount: 1000000 }
            });

            mockPrisma.financialTransaction.aggregate.mockResolvedValue({
                _sum: { amount: 2000000 }
            });

            mockPrisma.goal.findMany.mockResolvedValue([
                {
                    id: 'goal-1',
                    target: 10000000,
                    rewardAmount: 5000,
                    startDate: new Date('2026-01-01'),
                    endDate: new Date('2026-01-31')
                }
            ]);

            const result = await ExecutiveEngine.getExecutiveSummary('store-1', 1, 2026);

            expect(result.isClosed).toBe(true);
            expect(result.dre.revenue.type).toBe('closed');
        });

        it('should return zeros when no data', async () => {
            mockPrisma.sale.aggregate.mockResolvedValue({
                _sum: { netAmount: null, costAmount: null }
            });

            mockPrisma.serviceOrder.aggregate.mockResolvedValue({
                _sum: { paidAmount: null, partsCost: null }
            });

            mockPrisma.user.findMany.mockResolvedValue([]);

            mockPrisma.commission.aggregate.mockResolvedValue({
                _sum: { amount: null }
            });

            mockPrisma.financialTransaction.aggregate.mockResolvedValue({
                _sum: { amount: null }
            });

            mockPrisma.goal.findMany.mockResolvedValue([]);

            const result = await ExecutiveEngine.getExecutiveSummary('store-1', 1, 2026);

            expect(result.dre.revenue.value).toBe(0);
            expect(result.dre.cogs.value).toBe(0);
            expect(result.dre.grossMargin.value).toBe(0);
            expect(result.goalsImpact.hasGlobalGoal).toBe(false);
        });

        it('should handle period service error gracefully', async () => {
            const { PeriodService } = await import('../../../src/modules/finances/period.service.js');
            PeriodService.isPeriodClosed.mockRejectedValue(new Error('Service error'));

            mockPrisma.sale.aggregate.mockResolvedValue({
                _sum: { netAmount: 5000000, costAmount: 2000000 }
            });

            mockPrisma.serviceOrder.aggregate.mockResolvedValue({
                _sum: { paidAmount: 3000000, partsCost: 1000000 }
            });

            mockPrisma.user.findMany.mockResolvedValue([]);

            mockPrisma.commission.aggregate.mockResolvedValue({
                _sum: { amount: null }
            });

            mockPrisma.financialTransaction.aggregate.mockResolvedValue({
                _sum: { amount: null }
            });

            mockPrisma.goal.findMany.mockResolvedValue([]);

            const result = await ExecutiveEngine.getExecutiveSummary('store-1', 1, 2026);

            expect(result.isClosed).toBe(false); // Should default to false
            expect(result.period.month).toBe(1);
        });

        it('should calculate net operational profit correctly', async () => {
            mockPrisma.sale.aggregate.mockResolvedValue({
                _sum: { netAmount: 10000000, costAmount: 4000000 }
            });

            mockPrisma.serviceOrder.aggregate.mockResolvedValue({
                _sum: { paidAmount: 5000000, partsCost: 2000000 }
            });

            mockPrisma.user.findMany.mockResolvedValue([
                { baseSalary: 10000 },
            ]);

            mockPrisma.commission.aggregate.mockResolvedValue({
                _sum: { amount: 2000000 }
            });

            mockPrisma.financialTransaction.aggregate.mockResolvedValue({
                _sum: { amount: 3000000 }
            });

            mockPrisma.goal.findMany.mockResolvedValue([]);

            const result = await ExecutiveEngine.getExecutiveSummary('store-1', 1, 2026);

            // revenue = 10000000 + 5000000 = 15000000
            // cogs = 4000000 + 2000000 = 6000000
            // grossMargin = 15000000 - 6000000 = 9000000
            // laborAndBonus = 10000 + 2000000 + 0 = 2010000
            // fixedExpenses = 3000000
            // netOperationalProfit = 9000000 - 2010000 - 3000000 = 3990000
            expect(result.dre.netOperationalProfit.value).toBe(3990000);
        });
    });
});
