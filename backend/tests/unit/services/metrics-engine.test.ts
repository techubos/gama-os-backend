/**
 * Unit tests for MetricsEngine
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const mockPrisma = vi.hoisted(() => ({
    quote: {
        groupBy: vi.fn(),
        findMany: vi.fn(),
    },
    quoteScenario: {
        aggregate: vi.fn(),
    },
}));

vi.mock('../../../src/config/database.js', () => ({
    prisma: mockPrisma,
}));

import { MetricsEngine } from '../../../src/modules/quotes_engine/engines/metrics.engine.js';

describe('MetricsEngine', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    describe('getDashboardStats', () => {
        it('should return dashboard stats with all aggregations', async () => {
            const startDate = new Date('2026-01-01');
            const endDate = new Date('2026-01-31');

            mockPrisma.quote.groupBy.mockResolvedValue([
                { status: 'DRAFT', _count: { _all: 5 } },
                { status: 'SENT', _count: { _all: 3 } },
                { status: 'APPROVED', _count: { _all: 2 } },
                { status: 'CONVERTED', _count: { _all: 1 } },
                { status: 'REJECTED', _count: { _all: 4 } }
            ]);

            mockPrisma.quoteScenario.aggregate
                .mockResolvedValueOnce({
                    _sum: { netAmount: 15000, grossAmount: 18000 },
                    _avg: { netAmount: 1500 }
                })
                .mockResolvedValueOnce({
                    _sum: { netAmount: 8000 }
                });

            const result = await MetricsEngine.getDashboardStats('store-1', startDate, endDate);

            expect(result.period.start).toEqual(startDate);
            expect(result.period.end).toEqual(endDate);
            expect(result.totals.quotes).toBe(15);
            expect(result.totals.approved).toBe(2); // APPROVED + CONVERTED
            expect(result.totals.lost).toBe(4);
            expect(result.totals.pending).toBe(8);
            expect(result.values.totalQuoted).toBe(15000);
            expect(result.values.totalApproved).toBe(8000);
            expect(result.values.avgTicket).toBe(1500);
        });

        it('should return zeros when no quotes', async () => {
            mockPrisma.quote.groupBy.mockResolvedValue([]);
            mockPrisma.quoteScenario.aggregate
                .mockResolvedValueOnce({ _sum: { netAmount: null, grossAmount: null }, _avg: { netAmount: null } })
                .mockResolvedValueOnce({ _sum: { netAmount: null } });

            const result = await MetricsEngine.getDashboardStats('store-1', new Date(), new Date());

            expect(result.totals.quotes).toBe(0);
            expect(result.totals.approved).toBe(0);
            expect(result.totals.lost).toBe(0);
            expect(result.totals.pending).toBe(0);
            expect(result.values.totalQuoted).toBe(0);
            expect(result.values.totalApproved).toBe(0);
            expect(result.values.avgTicket).toBe(0);
        });

        it('should calculate conversion rate correctly', async () => {
            mockPrisma.quote.groupBy.mockResolvedValue([
                { status: 'DRAFT', _count: { _all: 5 } },
                { status: 'APPROVED', _count: { _all: 5 } }
            ]);
            mockPrisma.quoteScenario.aggregate
                .mockResolvedValueOnce({ _sum: { netAmount: 10000, grossAmount: 12000 }, _avg: { netAmount: 1000 } })
                .mockResolvedValueOnce({ _sum: { netAmount: 5000 } });

            const result = await MetricsEngine.getDashboardStats('store-1', new Date(), new Date());

            expect(result.rates.conversion).toBe(50); // 5 approved / 10 total * 100
        });

        it('should return 0% conversion when no quotes', async () => {
            mockPrisma.quote.groupBy.mockResolvedValue([]);
            mockPrisma.quoteScenario.aggregate
                .mockResolvedValueOnce({ _sum: { netAmount: null, grossAmount: null }, _avg: { netAmount: null } })
                .mockResolvedValueOnce({ _sum: { netAmount: null } });

            const result = await MetricsEngine.getDashboardStats('store-1', new Date(), new Date());

            expect(result.rates.conversion).toBe(0);
        });
    });

    describe('getPipelineData', () => {
        it('should return pipeline data organized by status', async () => {
            const mockQuotes = [
                { id: 'q-1', number: 1, status: 'DRAFT', client: { name: 'Client 1' }, deviceModel: 'iPhone', scenarios: [{ netAmount: 500 }], updatedAt: new Date() },
                { id: 'q-2', number: 2, status: 'SENT', client: { name: 'Client 2' }, deviceModel: 'Samsung', scenarios: [{ netAmount: 300 }], updatedAt: new Date() },
                { id: 'q-3', number: 3, status: 'APPROVED', client: { name: 'Client 3' }, deviceModel: null, scenarios: [{ netAmount: 1000 }], updatedAt: new Date() }
            ];

            mockPrisma.quote.findMany.mockResolvedValue(mockQuotes);

            const result = await MetricsEngine.getPipelineData('store-1');

            expect(result).toHaveLength(4);
            expect(result.find((c: any) => c.id === 'DRAFT')?.quotes).toHaveLength(1);
            expect(result.find((c: any) => c.id === 'SENT')?.quotes).toHaveLength(1);
            expect(result.find((c: any) => c.id === 'APPROVED')?.quotes).toHaveLength(1);
        });

        it('should use "Cliente avulso" when no client name', async () => {
            const mockQuotes = [
                { id: 'q-1', number: 1, status: 'DRAFT', client: null, deviceModel: 'iPhone', scenarios: [{ netAmount: 500 }], updatedAt: new Date() }
            ];

            mockPrisma.quote.findMany.mockResolvedValue(mockQuotes);

            const result = await MetricsEngine.getPipelineData('store-1');

            expect(result[0].quotes[0].clientName).toBe('Cliente avulso');
        });

        it('should use "Não informado" when no device model', async () => {
            const mockQuotes = [
                { id: 'q-1', number: 1, status: 'DRAFT', client: { name: 'Client 1' }, deviceModel: null, scenarios: [{ netAmount: 500 }], updatedAt: new Date() }
            ];

            mockPrisma.quote.findMany.mockResolvedValue(mockQuotes);

            const result = await MetricsEngine.getPipelineData('store-1');

            expect(result[0].quotes[0].device).toBe('Não informado');
        });

        it('should return 0 value when no scenarios', async () => {
            const mockQuotes = [
                { id: 'q-1', number: 1, status: 'DRAFT', client: { name: 'Client 1' }, deviceModel: 'iPhone', scenarios: [], updatedAt: new Date() }
            ];

            mockPrisma.quote.findMany.mockResolvedValue(mockQuotes);

            const result = await MetricsEngine.getPipelineData('store-1');

            expect(result[0].quotes[0].value).toBe(0);
        });

        it('should return all columns even when empty', async () => {
            mockPrisma.quote.findMany.mockResolvedValue([]);

            const result = await MetricsEngine.getPipelineData('store-1');

            expect(result).toHaveLength(4);
            expect(result.find((c: any) => c.id === 'DRAFT')?.quotes).toHaveLength(0);
            expect(result.find((c: any) => c.id === 'SENT')?.quotes).toHaveLength(0);
            expect(result.find((c: any) => c.id === 'APPROVED')?.quotes).toHaveLength(0);
            expect(result.find((c: any) => c.id === 'REJECTED')?.quotes).toHaveLength(0);
        });
    });
});
