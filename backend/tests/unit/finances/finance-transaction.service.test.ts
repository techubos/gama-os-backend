/**
 * Unit tests for FinanceTransactionService
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const mockPrisma = vi.hoisted(() => ({
    financialTransaction: {
        findMany: vi.fn(),
        count: vi.fn(),
        findFirst: vi.fn(),
        create: vi.fn(),
        aggregate: vi.fn(),
    },
    $transaction: vi.fn((cb) => cb(mockPrisma)),
}));

const mockDashboardService = vi.hoisted(() => ({
    DashboardService: {
        invalidateCache: vi.fn().mockResolvedValue(undefined),
    },
}));

const mockEventBus = vi.hoisted(() => ({
    EventBus: {
        emit: vi.fn().mockResolvedValue(undefined),
    },
    SystemEvents: {
        FINANCIAL_TRANSACTION_CREATED: 'FINANCIAL_TRANSACTION_CREATED',
    },
}));

vi.mock('../../../src/config/database.js', () => ({ prisma: mockPrisma }));
vi.mock('../../../src/modules/dashboard/dashboard.service.js', () => mockDashboardService);
vi.mock('../../../src/events/event-bus.js', () => mockEventBus);
vi.mock('../../../src/services/audit-service.js', () => ({
    AuditService: { log: vi.fn().mockResolvedValue(undefined) },
}));
vi.mock('../../../src/services/store-daily-metric.service.js', () => ({
    StoreDailyMetricService: { recordTransaction: vi.fn().mockResolvedValue(undefined) },
}));
vi.mock('../../../src/utils/tenant.utils.js', () => ({
    TenantUtils: { validateSafeFields: vi.fn() },
}));
vi.mock('../../../src/utils/ownership.utils.js', () => ({
    OwnershipHelper: { validate: vi.fn().mockResolvedValue(undefined) },
}));
vi.mock('../../../src/modules/finances/finance.service.js', () => ({
    FinanceService: { validatePeriodOpen: vi.fn().mockResolvedValue(undefined) },
}));

import { FinanceTransactionService } from '../../../src/modules/finances/finance-transaction.service.js';

describe('FinanceTransactionService', () => {
    beforeEach(() => vi.clearAllMocks());
    afterEach(() => vi.restoreAllMocks());

    describe('listTransactions', () => {
        it('should return paginated transactions with summary', async () => {
            const mockTransactions = [
                { id: 'tx-1', description: 'Sale', amount: 10000, status: 'PENDING', type: 'IN' },
                { id: 'tx-2', description: 'Expense', amount: 5000, status: 'PAID', type: 'OUT' },
            ];
            mockPrisma.financialTransaction.findMany.mockResolvedValue(mockTransactions);
            mockPrisma.financialTransaction.count.mockResolvedValue(2);
            mockPrisma.financialTransaction.aggregate.mockResolvedValue({ _sum: { amount: 10000 }, _count: 1 });

            const result = await FinanceTransactionService.listTransactions('store-1');

            expect(result.data).toHaveLength(2);
            expect(result.pagination.total).toBe(2);
        });

        it('should filter by status', async () => {
            mockPrisma.financialTransaction.findMany.mockResolvedValue([]);
            mockPrisma.financialTransaction.count.mockResolvedValue(0);
            mockPrisma.financialTransaction.aggregate.mockResolvedValue({ _sum: { amount: null }, _count: 0 });

            await FinanceTransactionService.listTransactions('store-1', { status: 'PAID' });

            expect(mockPrisma.financialTransaction.findMany).toHaveBeenCalledWith(
                expect.objectContaining({
                    where: expect.objectContaining({ status: 'PAID' })
                })
            );
        });

        it('should filter by type', async () => {
            mockPrisma.financialTransaction.findMany.mockResolvedValue([]);
            mockPrisma.financialTransaction.count.mockResolvedValue(0);
            mockPrisma.financialTransaction.aggregate.mockResolvedValue({ _sum: { amount: null }, _count: 0 });

            await FinanceTransactionService.listTransactions('store-1', { type: 'IN' });

            expect(mockPrisma.financialTransaction.findMany).toHaveBeenCalledWith(
                expect.objectContaining({
                    where: expect.objectContaining({ type: 'IN' })
                })
            );
        });

        it('should filter by date range', async () => {
            mockPrisma.financialTransaction.findMany.mockResolvedValue([]);
            mockPrisma.financialTransaction.count.mockResolvedValue(0);
            mockPrisma.financialTransaction.aggregate.mockResolvedValue({ _sum: { amount: null }, _count: 0 });

            await FinanceTransactionService.listTransactions('store-1', { startDate: '2026-01-01', endDate: '2026-01-31' });

            expect(mockPrisma.financialTransaction.findMany).toHaveBeenCalledWith(
                expect.objectContaining({
                    where: expect.objectContaining({ dueDate: expect.any(Object) })
                })
            );
        });

        it('should search by description', async () => {
            mockPrisma.financialTransaction.findMany.mockResolvedValue([]);
            mockPrisma.financialTransaction.count.mockResolvedValue(0);
            mockPrisma.financialTransaction.aggregate.mockResolvedValue({ _sum: { amount: null }, _count: 0 });

            await FinanceTransactionService.listTransactions('store-1', { search: 'sale' });

            expect(mockPrisma.financialTransaction.findMany).toHaveBeenCalledWith(
                expect.objectContaining({
                    where: expect.objectContaining({
                        OR: expect.any(Array)
                    })
                })
            );
        });

        it('should limit to max 100 per page', async () => {
            mockPrisma.financialTransaction.findMany.mockResolvedValue([]);
            mockPrisma.financialTransaction.count.mockResolvedValue(0);
            mockPrisma.financialTransaction.aggregate.mockResolvedValue({ _sum: { amount: null }, _count: 0 });

            await FinanceTransactionService.listTransactions('store-1', { limit: '200' });

            expect(mockPrisma.financialTransaction.findMany).toHaveBeenCalledWith(
                expect.objectContaining({ take: 100 })
            );
        });

        it('should calculate overdue summary', async () => {
            mockPrisma.financialTransaction.findMany.mockResolvedValue([]);
            mockPrisma.financialTransaction.count.mockResolvedValue(0);
            mockPrisma.financialTransaction.aggregate.mockResolvedValue({ _sum: { amount: null }, _count: 0 });

            const result = await FinanceTransactionService.listTransactions('store-1');

            expect(result.summary).toBeDefined();
            expect(result.summary.overdueTotal).toBeDefined();
            expect(result.summary.overdueCount).toBeDefined();
        });
    });

    describe('getTransactionById', () => {
        it('should return transaction with relations', async () => {
            const mockTx = {
                id: 'tx-1',
                description: 'Test',
                amount: 10000,
                account: { id: 'acc-1', name: 'Bank' },
                category: { id: 'cat-1', name: 'Sales' },
                costCenter: { id: 'cc-1', name: 'Operations' },
            };
            mockPrisma.financialTransaction.findFirst.mockResolvedValue(mockTx);

            const result = await FinanceTransactionService.getTransactionById('store-1', 'tx-1');

            expect(result.id).toBe('tx-1');
            expect(result.account.name).toBe('Bank');
        });

        it('should throw NotFoundError when not found', async () => {
            mockPrisma.financialTransaction.findFirst.mockResolvedValue(null);

            await expect(FinanceTransactionService.getTransactionById('store-1', 'nonexistent'))
                .rejects.toThrow('Transaction not found');
        });
    });

    describe('createTransaction', () => {
        it('should create transaction with default originalAmount', async () => {
            const mockTx = { id: 'tx-1', amount: 10000, originalAmount: 10000 };
            mockPrisma.financialTransaction.create.mockResolvedValue(mockTx);

            const result = await FinanceTransactionService.createTransaction('store-1', {
                description: 'Test',
                amount: 10000,
                type: 'IN',
                status: 'PENDING',
                dueDate: '2026-01-15',
            });

            expect(result.originalAmount).toBe(10000);
        });

        it('should preserve provided originalAmount', async () => {
            const mockTx = { id: 'tx-1', amount: 10000, originalAmount: 10500 };
            mockPrisma.financialTransaction.create.mockResolvedValue(mockTx);

            const result = await FinanceTransactionService.createTransaction('store-1', {
                description: 'Test',
                amount: 10000,
                originalAmount: 10500,
                type: 'IN',
                status: 'PENDING',
                dueDate: '2026-01-15',
            });

            expect(result.originalAmount).toBe(10500);
        });

        it('should emit event when status is PAID', async () => {
            const mockTx = { id: 'tx-1', status: 'PAID', type: 'IN', amount: 10000 };
            mockPrisma.financialTransaction.create.mockResolvedValue(mockTx);

            await FinanceTransactionService.createTransaction('store-1', {
                description: 'Test',
                amount: 10000,
                type: 'IN',
                status: 'PAID',
                dueDate: '2026-01-15',
            });

            expect(mockEventBus.EventBus.emit).toHaveBeenCalled();
        });

        it('should not emit event when status is PENDING', async () => {
            const mockTx = { id: 'tx-1', status: 'PENDING', type: 'IN', amount: 10000 };
            mockPrisma.financialTransaction.create.mockResolvedValue(mockTx);

            await FinanceTransactionService.createTransaction('store-1', {
                description: 'Test',
                amount: 10000,
                type: 'IN',
                status: 'PENDING',
                dueDate: '2026-01-15',
            });

            expect(mockEventBus.EventBus.emit).not.toHaveBeenCalled();
        });

        it('should invalidate dashboard cache', async () => {
            mockPrisma.financialTransaction.create.mockResolvedValue({ id: 'tx-1' });

            await FinanceTransactionService.createTransaction('store-1', {
                description: 'Test',
                amount: 10000,
                type: 'IN',
                status: 'PENDING',
                dueDate: '2026-01-15',
            });

            expect(mockDashboardService.DashboardService.invalidateCache).toHaveBeenCalledWith('store-1');
        });
    });

    describe('updateTransaction', () => {
        it('should throw error when trying to change amount', async () => {
            mockPrisma.financialTransaction.findFirst.mockResolvedValue({
                id: 'tx-1', amount: 10000, type: 'IN', status: 'PENDING', description: 'Original'
            });

            await expect(FinanceTransactionService.updateTransaction('store-1', 'tx-1', { amount: 20000 }))
                .rejects.toThrow('IMUTABLE');
        });

        it('should throw error when trying to change type', async () => {
            mockPrisma.financialTransaction.findFirst.mockResolvedValue({
                id: 'tx-1', amount: 10000, type: 'IN', status: 'PENDING', description: 'Original'
            });

            await expect(FinanceTransactionService.updateTransaction('store-1', 'tx-1', { type: 'OUT' }))
                .rejects.toThrow('IMUTABLE');
        });

        it('should create reversal and corrected transaction', async () => {
            mockPrisma.financialTransaction.findFirst.mockResolvedValue({
                id: 'tx-1', amount: 10000, type: 'IN', status: 'PENDING',
                description: 'Original', accountId: 'acc-1', categoryId: 'cat-1', dueDate: new Date()
            });
            mockPrisma.financialTransaction.create.mockResolvedValue({ id: 'rev-1' });

            const result = await FinanceTransactionService.updateTransaction('store-1', 'tx-1', {
                description: 'Updated'
            });

            expect(result.reversal).toBeDefined();
            expect(result.corrected).toBeDefined();
        });

        it('should preserve original amount and type in corrected transaction', async () => {
            mockPrisma.financialTransaction.findFirst.mockResolvedValue({
                id: 'tx-1', amount: 10000, type: 'IN', status: 'PENDING',
                description: 'Original', accountId: 'acc-1', categoryId: 'cat-1', dueDate: new Date()
            });
            mockPrisma.financialTransaction.create.mockResolvedValue({ id: 'corr-1' });

            const result = await FinanceTransactionService.updateTransaction('store-1', 'tx-1', {
                description: 'Updated'
            });

            // Amount should be preserved
            expect(mockPrisma.financialTransaction.create).toHaveBeenCalledWith(
                expect.objectContaining({
                    data: expect.objectContaining({
                        amount: 10000,
                        type: 'IN'
                    })
                })
            );
        });
    });

    describe('deleteTransaction', () => {
        it('should create reversal instead of deleting', async () => {
            mockPrisma.financialTransaction.findFirst.mockResolvedValue({
                id: 'tx-1', amount: 10000, type: 'IN', status: 'PAID',
                description: 'To delete', accountId: 'acc-1', categoryId: 'cat-1', dueDate: new Date()
            });
            mockPrisma.financialTransaction.create.mockResolvedValue({ id: 'rev-1' });

            const result = await FinanceTransactionService.deleteTransaction('store-1', 'tx-1');

            expect(result.success).toBe(true);
            expect(result.reversalId).toBe('rev-1');
        });

        it('should set reversal amount negative', async () => {
            mockPrisma.financialTransaction.findFirst.mockResolvedValue({
                id: 'tx-1', amount: 10000, type: 'IN', status: 'PAID',
                description: 'To delete', accountId: 'acc-1', categoryId: 'cat-1', dueDate: new Date()
            });
            mockPrisma.financialTransaction.create.mockResolvedValue({ id: 'rev-1' });

            await FinanceTransactionService.deleteTransaction('store-1', 'tx-1');

            expect(mockPrisma.financialTransaction.create).toHaveBeenCalledWith(
                expect.objectContaining({
                    data: expect.objectContaining({
                        amount: -10000,
                        type: 'OUT'
                    })
                })
            );
        });

        it('should throw NotFoundError when transaction not found', async () => {
            mockPrisma.financialTransaction.findFirst.mockResolvedValue(null);

            await expect(FinanceTransactionService.deleteTransaction('store-1', 'nonexistent'))
                .rejects.toThrow('Transaction not found');
        });
    });

    describe('createAdjustment', () => {
        it('should create adjustment transaction', async () => {
            const mockTx = {
                id: 'tx-1',
                type: 'IN',
                amount: 10000,
                description: 'Adjustment',
            };
            mockPrisma.financialTransaction.create.mockResolvedValue(mockTx);

            const result = await FinanceTransactionService.createAdjustment('store-1', 'admin-1', {
                description: 'Adjustment',
                amount: 10000,
                type: 'IN',
                reason: 'Correção de lançamento',
            });

            expect(result.id).toBe('tx-1');
            expect(mockPrisma.financialTransaction.create).toHaveBeenCalledWith(
                expect.objectContaining({
                    data: expect.objectContaining({
                        storeId: 'store-1',
                        type: 'IN',
                        description: 'Adjustment',
                        amount: 10000,
                        status: 'PAID',
                        notes: expect.stringContaining('AJUSTE:'),
                    })
                })
            );
        });

        it('should use provided accountId when specified', async () => {
            const mockTx = { id: 'tx-1', type: 'OUT', amount: 5000 };
            mockPrisma.financialTransaction.create.mockResolvedValue(mockTx);

            await FinanceTransactionService.createAdjustment('store-1', 'admin-1', {
                description: 'Adjustment',
                amount: 5000,
                type: 'OUT',
                reason: 'Estorno',
                accountId: 'account-1',
            });

            expect(mockPrisma.financialTransaction.create).toHaveBeenCalledWith(
                expect.objectContaining({
                    data: expect.objectContaining({
                        accountId: 'account-1',
                    })
                })
            );
        });

        it('should emit event after creation', async () => {
            const mockTx = { id: 'tx-1', type: 'IN', amount: 10000 };
            mockPrisma.financialTransaction.create.mockResolvedValue(mockTx);

            await FinanceTransactionService.createAdjustment('store-1', 'admin-1', {
                description: 'Adjustment',
                amount: 10000,
                type: 'IN',
                reason: 'Correção',
            });

            expect(mockEventBus.EventBus.emit).toHaveBeenCalledWith(
                'FINANCIAL_TRANSACTION_CREATED',
                expect.objectContaining({
                    storeId: 'store-1',
                    transactionId: 'tx-1',
                })
            );
        });

        it('should invalidate dashboard cache after creation', async () => {
            const mockTx = { id: 'tx-1', type: 'IN', amount: 10000 };
            mockPrisma.financialTransaction.create.mockResolvedValue(mockTx);

            await FinanceTransactionService.createAdjustment('store-1', 'admin-1', {
                description: 'Adjustment',
                amount: 10000,
                type: 'IN',
                reason: 'Correção',
            });

            expect(mockDashboardService.DashboardService.invalidateCache).toHaveBeenCalledWith('store-1');
        });
    });
});