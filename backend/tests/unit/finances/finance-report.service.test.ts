/**
 * Unit tests for FinanceReportService
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const mockPrisma = vi.hoisted(() => ({
    financialTransaction: {
        groupBy: vi.fn(),
        findMany: vi.fn(),
    },
    cashMovement: {
        groupBy: vi.fn(),
    },
    sale: {
        aggregate: vi.fn(),
    },
    payment: {
        aggregate: vi.fn(),
        findMany: vi.fn(),
    },
    transactionCategory: {
        findMany: vi.fn(),
    },
}));

vi.mock('../../../src/config/database.js', () => ({ prisma: mockPrisma }));

vi.mock('../../../src/config/logger.js', () => ({
    logger: {
        info: vi.fn(),
        warn: vi.fn(),
        error: vi.fn(),
    },
}));

const mockPeriodService = vi.hoisted(() => ({
    PeriodService: {
        isPeriodClosed: vi.fn().mockResolvedValue(false),
    },
}));
vi.mock('../../../src/modules/finances/period.service.js', () => mockPeriodService);

const mockSnapshotService = vi.hoisted(() => ({
    SnapshotService: {
        getRequiredSnapshot: vi.fn().mockResolvedValue({
            data: {
                finance: {
                    grossRevenue: 100000,
                    cardFees: 5000,
                    netRevenue: 95000,
                    totalExpenses: 30000,
                    netProfit: 65000,
                    margin: 6500,
                    pendingReceivables: 10000,
                    pendingPayables: 5000,
                    cashIn: 80000,
                    cashOut: 20000,
                }
            }
        }),
    },
}));
vi.mock('../../../src/modules/finances/snapshot.service.js', () => mockSnapshotService);

vi.mock('../../../src/modules/dashboard/dashboard.service.js', () => ({
    DashboardService: { invalidateCache: vi.fn() },
}));

import { FinanceReportService } from '../../../src/modules/finances/finance-report.service.js';

describe('FinanceReportService', () => {
    beforeEach(() => vi.clearAllMocks());
    afterEach(() => vi.restoreAllMocks());

    describe('monthRange', () => {
        it('should parse valid month string', async () => {
            // Access the private monthRange function indirectly through getDashboardMetrics
            mockPrisma.financialTransaction.groupBy.mockResolvedValue([]);
            mockPrisma.cashMovement.groupBy.mockResolvedValue([]);
            mockPrisma.sale.aggregate.mockResolvedValue({ _sum: { costAmount: null, netAmount: null } });
            mockPrisma.transactionCategory.findMany.mockResolvedValue([]);
            mockPrisma.payment.aggregate.mockResolvedValue({ _sum: { amount: null, feeAmount: null } });
            mockPrisma.financialTransaction.findMany.mockResolvedValue([]);

            await FinanceReportService.getDashboardMetrics('store-1', '2026-01');

            // If it didn't throw, the monthRange parsing worked
            expect(mockPeriodService.PeriodService.isPeriodClosed).toHaveBeenCalled();
        });

        it('should throw error for invalid month format', async () => {
            await expect(FinanceReportService.getDashboardMetrics('store-1', '2026-1'))
                .rejects.toThrow('Formato de mês inválido');
        });

        it('should throw error for invalid month format (MM-YYYY)', async () => {
            await expect(FinanceReportService.getDashboardMetrics('store-1', '01-2026'))
                .rejects.toThrow('Formato de mês inválido');
        });

        it('should throw error for invalid month format (invalid)', async () => {
            await expect(FinanceReportService.getDashboardMetrics('store-1', 'invalid'))
                .rejects.toThrow('Formato de mês inválido');
        });
    });

    describe('getDashboardMetrics', () => {
        it('should return snapshot data when period is closed', async () => {
            mockPeriodService.PeriodService.isPeriodClosed.mockResolvedValue(true);

            const result = await FinanceReportService.getDashboardMetrics('store-1', '2026-01');

            expect(result.month).toBe('2026-01');
            expect(result.grossRevenue).toBe(100000);
        });

        it('should calculate raw data when period is open', async () => {
            mockPeriodService.PeriodService.isPeriodClosed.mockResolvedValue(false);
            mockPrisma.financialTransaction.groupBy.mockResolvedValue([
                { type: 'IN', status: 'PAID', _sum: { amount: 50000, originalAmount: 55000 }, _count: { _all: 5 } },
                { type: 'IN', status: 'PENDING', _sum: { amount: 10000, originalAmount: 10000 }, _count: { _all: 2 } },
                { type: 'OUT', status: 'PAID', _sum: { amount: 20000, originalAmount: 20000 }, _count: { _all: 3 } },
            ]);
            mockPrisma.cashMovement.groupBy.mockResolvedValue([
                { type: 'IN', _sum: { amount: 45000 } },
                { type: 'OUT', _sum: { amount: 15000 } },
            ]);
            mockPrisma.sale.aggregate.mockResolvedValue({ _sum: { costAmount: 20000, netAmount: 50000 } });
            mockPrisma.financialTransaction.groupBy.mockResolvedValue([]);
            mockPrisma.transactionCategory.findMany.mockResolvedValue([]);
            mockPrisma.payment.aggregate.mockResolvedValue({ _sum: { amount: null, feeAmount: null } });
            mockPrisma.financialTransaction.findMany.mockResolvedValue([]);

            const result = await FinanceReportService.getDashboardMetrics('store-1', '2026-01');

            expect(result.month).toBe('2026-01');
            expect(result.grossRevenue).toBeDefined();
        });
    });

    describe('getDreReport', () => {
        it('should return snapshot data when period is closed', async () => {
            mockPeriodService.PeriodService.isPeriodClosed.mockResolvedValue(true);

            const result = await FinanceReportService.getDreReport('store-1', '2026-01');

            expect(result.month).toBe('2026-01');
            expect(result.grossRevenue).toBe(100000);
            expect(result.suggestedReserve).toBeDefined();
        });

        it('should calculate raw data when period is open', async () => {
            mockPeriodService.PeriodService.isPeriodClosed.mockResolvedValue(false);
            mockPrisma.financialTransaction.groupBy.mockResolvedValue([
                { type: 'IN', status: 'PAID', _sum: { amount: 50000, originalAmount: 55000 }, _count: { _all: 5 } },
            ]);
            mockPrisma.cashMovement.groupBy.mockResolvedValue([
                { type: 'IN', _sum: { amount: 50000 } },
            ]);
            mockPrisma.sale.aggregate.mockResolvedValue({ _sum: { costAmount: 20000, netAmount: 50000 } });
            mockPrisma.financialTransaction.groupBy.mockResolvedValue([]);
            mockPrisma.transactionCategory.findMany.mockResolvedValue([]);
            mockPrisma.payment.aggregate.mockResolvedValue({ _sum: { amount: null, feeAmount: null } });
            mockPrisma.financialTransaction.findMany.mockResolvedValue([]);

            const result = await FinanceReportService.getDreReport('store-1', '2026-01');

            expect(result.month).toBe('2026-01');
            expect(result.cmv).toBeDefined();
            expect(result.grossProfit).toBeDefined();
        });
    });

    describe('getReconciliation', () => {
        it('should return card payments reconciliation', async () => {
            mockPrisma.payment.findMany.mockResolvedValue([
                {
                    id: 'p-1',
                    createdAt: new Date('2026-01-15'),
                    method: 'CREDIT_CARD',
                    installments: 3,
                    amount: 10000,
                    feeAmount: 500,
                    netAmount: 9500,
                    serviceOrder: {
                        osNumber: 101,
                        client: { name: 'João' }
                    }
                },
                {
                    id: 'p-2',
                    createdAt: new Date('2026-01-20'),
                    method: 'DEBIT_CARD',
                    installments: 1,
                    amount: 5000,
                    feeAmount: 200,
                    netAmount: 4800,
                    serviceOrder: {
                        osNumber: 102,
                        client: { name: 'Maria' }
                    }
                },
            ]);

            const result = await FinanceReportService.getReconciliation('store-1', '2026-01');

            expect(result.month).toBe('2026-01');
            expect(result.items).toHaveLength(2);
            expect(result.summary.totalGross).toBe(15000);
            expect(result.summary.totalFees).toBe(700);
            expect(result.summary.totalNet).toBe(14300);
            expect(result.items[0].reference).toBe('OS #101 — João');
        });

        it('should handle empty card payments', async () => {
            mockPrisma.payment.findMany.mockResolvedValue([]);

            const result = await FinanceReportService.getReconciliation('store-1', '2026-01');

            expect(result.items).toHaveLength(0);
            expect(result.summary.totalGross).toBe(0);
            expect(result.summary.totalFees).toBe(0);
            expect(result.summary.totalNet).toBe(0);
        });

        it('should handle null feeAmount and netAmount', async () => {
            mockPrisma.payment.findMany.mockResolvedValue([
                {
                    id: 'p-1',
                    createdAt: new Date('2026-01-15'),
                    method: 'CREDIT_CARD',
                    installments: 1,
                    amount: 10000,
                    feeAmount: null,
                    netAmount: null,
                    serviceOrder: null
                },
            ]);

            const result = await FinanceReportService.getReconciliation('store-1', '2026-01');

            expect(result.items[0].feeAmount).toBe(0);
            expect(result.items[0].netAmount).toBe(10000);
            expect(result.items[0].reference).toBe('Outros');
        });
    });

    describe('getRawConsolidatedData', () => {
        it('should aggregate transactions correctly', async () => {
            mockPrisma.financialTransaction.groupBy
                .mockResolvedValueOnce([
                    { type: 'IN', status: 'PAID', _sum: { amount: 100000, originalAmount: 110000 }, _count: { _all: 10 } },
                    { type: 'IN', status: 'PENDING', _sum: { amount: 20000, originalAmount: 20000 }, _count: { _all: 2 } },
                    { type: 'OUT', status: 'PAID', _sum: { amount: 30000, originalAmount: 30000 }, _count: { _all: 5 } },
                    { type: 'OUT', status: 'PENDING', _sum: { amount: 5000, originalAmount: 5000 }, _count: { _all: 1 } },
                ])
                .mockResolvedValueOnce([]); // expenseByCategoryAggs
            mockPrisma.cashMovement.groupBy.mockResolvedValue([
                { type: 'IN', _sum: { amount: 80000 } },
                { type: 'OUT', _sum: { amount: 25000 } },
            ]);
            mockPrisma.sale.aggregate.mockResolvedValue({ _sum: { costAmount: 40000, netAmount: 100000 } });
            mockPrisma.transactionCategory.findMany.mockResolvedValue([]);
            mockPrisma.payment.aggregate.mockResolvedValue({ _sum: { amount: null, feeAmount: null } });
            mockPrisma.financialTransaction.findMany.mockResolvedValue([]);

            const start = new Date('2026-01-01');
            const end = new Date('2026-01-31');
            const result = await FinanceReportService.getRawConsolidatedData('store-1', start, end);

            expect(result.grossRevenue).toBe(110000);
            expect(result.pendingReceivables).toBe(20000);
            expect(result.totalExpenses).toBe(30000);
            expect(result.pendingPayables).toBe(5000);
            expect(result.cashIn).toBe(80000);
            expect(result.cashOut).toBe(25000);
        });

        it('should calculate card fees correctly', async () => {
            mockPrisma.financialTransaction.groupBy
                .mockResolvedValueOnce([
                    { type: 'IN', status: 'PAID', _sum: { amount: 95000, originalAmount: 100000 }, _count: { _all: 5 } },
                ])
                .mockResolvedValueOnce([]);
            mockPrisma.cashMovement.groupBy.mockResolvedValue([]);
            mockPrisma.sale.aggregate.mockResolvedValue({ _sum: { costAmount: 30000, netAmount: 95000 } });
            mockPrisma.transactionCategory.findMany.mockResolvedValue([]);
            mockPrisma.payment.aggregate.mockResolvedValue({ _sum: { amount: null, feeAmount: null } });
            mockPrisma.financialTransaction.findMany.mockResolvedValue([]);

            const start = new Date('2026-01-01');
            const end = new Date('2026-01-31');
            const result = await FinanceReportService.getRawConsolidatedData('store-1', start, end);

            // Card fees = grossRevenue - ledgerNetRevenue = 100000 - 95000 = 5000
            expect(result.cardFees).toBe(5000);
        });

        it('should handle expense categories', async () => {
            mockPrisma.financialTransaction.groupBy
                .mockResolvedValueOnce([
                    { type: 'OUT', status: 'PAID', _sum: { amount: 10000, originalAmount: 10000 }, _count: { _all: 3 } },
                ])
                .mockResolvedValueOnce([
                    { categoryId: 'cat-1', _sum: { amount: 5000 } },
                    { categoryId: 'cat-2', _sum: { amount: 3000 } },
                ]);
            mockPrisma.cashMovement.groupBy.mockResolvedValue([]);
            mockPrisma.sale.aggregate.mockResolvedValue({ _sum: { costAmount: 0, netAmount: 0 } });
            mockPrisma.transactionCategory.findMany.mockResolvedValue([
                { id: 'cat-1', name: 'Comissão' },  // Singular matches the code check
                { id: 'cat-2', name: 'Aluguel' },
            ]);
            mockPrisma.payment.aggregate.mockResolvedValue({ _sum: { amount: null, feeAmount: null } });
            mockPrisma.financialTransaction.findMany.mockResolvedValue([]);

            const start = new Date('2026-01-01');
            const end = new Date('2026-01-31');
            const result = await FinanceReportService.getRawConsolidatedData('store-1', start, end);

            expect(result.commissions).toBe(5000);
            expect(result.operationalExpenses).toBe(3000); // Aluguel is operational
        });
    });
});
