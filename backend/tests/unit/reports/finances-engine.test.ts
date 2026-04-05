/**
 * Unit tests for FinancesEngine (reports_engine)
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const mockPrisma = vi.hoisted(() => ({
    financialTransaction: {
        aggregate: vi.fn(),
    },
}));

vi.mock('../../../src/config/database.js', () => ({
    prisma: mockPrisma,
}));

import { FinancesEngine } from '../../../src/modules/reports_engine/engines/finances.engine.js';

describe('FinancesEngine', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    describe('getFinancesOverview', () => {
        it('should calculate finances overview correctly', async () => {
            mockPrisma.financialTransaction.aggregate
                .mockResolvedValueOnce({ _sum: { amount: 5000000 } }) // inflow (50000 in cents = 50000/100)
                .mockResolvedValueOnce({ _sum: { amount: 2000000 } }) // outflow
                .mockResolvedValueOnce({ _sum: { amount: 4000000 } }); // prev inflow

            const result = await FinancesEngine.getFinancesOverview('store-1', '2026-01-01', '2026-01-31');

            expect(result.totalIn).toBe(50000);
            expect(result.totalOut).toBe(20000);
            expect(result.netBalance).toBe(30000);
        });

        it('should return zero when no transactions', async () => {
            mockPrisma.financialTransaction.aggregate
                .mockResolvedValueOnce({ _sum: { amount: null } })
                .mockResolvedValueOnce({ _sum: { amount: null } })
                .mockResolvedValueOnce({ _sum: { amount: null } });

            const result = await FinancesEngine.getFinancesOverview('store-1', '2026-01-01', '2026-01-31');

            expect(result.totalIn).toBe(0);
            expect(result.totalOut).toBe(0);
            expect(result.netBalance).toBe(0);
            expect(result.growth).toBe(0);
        });

        it('should calculate growth correctly when previous period has data', async () => {
            mockPrisma.financialTransaction.aggregate
                .mockResolvedValueOnce({ _sum: { amount: 1000000 } }) // current inflow (10000)
                .mockResolvedValueOnce({ _sum: { amount: 500000 } }) // current outflow (5000)
                .mockResolvedValueOnce({ _sum: { amount: 800000 } }); // previous inflow (8000)

            const result = await FinancesEngine.getFinancesOverview('store-1', '2026-01-01', '2026-01-31');

            // Growth = ((10000 - 8000) / 8000) * 100 = 25%
            expect(result.growth).toBe(25);
        });

        it('should return 0% growth when previous inflow is zero', async () => {
            mockPrisma.financialTransaction.aggregate
                .mockResolvedValueOnce({ _sum: { amount: 1000000 } })
                .mockResolvedValueOnce({ _sum: { amount: 500000 } })
                .mockResolvedValueOnce({ _sum: { amount: null } });

            const result = await FinancesEngine.getFinancesOverview('store-1', '2026-01-01', '2026-01-31');

            expect(result.growth).toBe(0);
        });

        it('should use default date range when no dates provided', async () => {
            mockPrisma.financialTransaction.aggregate
                .mockResolvedValueOnce({ _sum: { amount: null } })
                .mockResolvedValueOnce({ _sum: { amount: null } })
                .mockResolvedValueOnce({ _sum: { amount: null } });

            await FinancesEngine.getFinancesOverview('store-1');

            // Should call aggregate at least 3 times (current inflow, current outflow, previous inflow)
            expect(mockPrisma.financialTransaction.aggregate).toHaveBeenCalledTimes(3);
        });

        it('should handle negative net balance', async () => {
            mockPrisma.financialTransaction.aggregate
                .mockResolvedValueOnce({ _sum: { amount: 2000000 } }) // inflow (20000)
                .mockResolvedValueOnce({ _sum: { amount: 5000000 } }) // outflow (50000)
                .mockResolvedValueOnce({ _sum: { amount: 2000000 } }); // prev inflow

            const result = await FinancesEngine.getFinancesOverview('store-1', '2026-01-01', '2026-01-31');

            expect(result.totalIn).toBe(20000);
            expect(result.totalOut).toBe(50000);
            expect(result.netBalance).toBe(-30000);
        });
    });
});
