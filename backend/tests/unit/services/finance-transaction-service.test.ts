/**
 * Unit tests for FinanceTransactionService
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const mockPrisma = vi.hoisted(() => ({
    financialTransaction: {
        findMany: vi.fn(),
        findFirst: vi.fn(),
        count: vi.fn(),
        aggregate: vi.fn(),
        create: vi.fn(),
    },
    $transaction: vi.fn(),
}));

vi.mock('../../../src/config/database.js', () => ({
    prisma: mockPrisma,
}));

vi.mock('../../../src/utils/tenant.utils.js', () => ({
    TenantUtils: {
        validateSafeFields: vi.fn(),
    },
}));

vi.mock('../../../src/utils/ownership.utils.js', () => ({
    OwnershipHelper: {
        validate: vi.fn().mockResolvedValue(undefined),
    },
}));

vi.mock('../../../src/modules/finances/finance.service.js', () => ({
    FinanceService: {
        validatePeriodOpen: vi.fn().mockResolvedValue(undefined),
    },
}));

vi.mock('../../../src/services/store-daily-metric.service.js', () => ({
    StoreDailyMetricService: {
        recordTransaction: vi.fn(),
    },
}));

vi.mock('../../../src/services/audit-service.js', () => ({
    AuditService: {
        log: vi.fn().mockResolvedValue(undefined),
    },
}));

vi.mock('../../../src/events/event-bus.js', () => ({
    EventBus: {
        emit: vi.fn(),
    },
    SystemEvents: {
        FINANCIAL_TRANSACTION_CREATED: 'FINANCIAL_TRANSACTION_CREATED',
    },
}));

vi.mock('../../../src/modules/dashboard/dashboard.service.js', () => ({
    DashboardService: {
        invalidateCache: vi.fn().mockResolvedValue(undefined),
    },
}));

import { FinanceTransactionService } from '../../../src/modules/finances/finance-transaction.service.js';

describe('FinanceTransactionService', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    describe('listTransactions', () => {
        it('should list transactions with pagination', async () => {
            const mockTransactions = [
                { id: 'tx-1', description: 'Sale', amount: 100, status: 'PAID' },
                { id: 'tx-2', description: 'Expense', amount: 50, status: 'PENDING' },
            ];

            mockPrisma.financialTransaction.findMany.mockResolvedValue(mockTransactions);
            mockPrisma.financialTransaction.count.mockResolvedValue(2);
            mockPrisma.financialTransaction.aggregate.mockResolvedValue({ _sum: { amount: 100 }, _count: 1 });

            const result = await FinanceTransactionService.listTransactions('store-1', { page: '1', limit: '50' });

            expect(result.data).toHaveLength(2);
            expect(result.pagination.total).toBe(2);
        });

        it('should filter by status', async () => {
            mockPrisma.financialTransaction.findMany.mockResolvedValue([]);
            mockPrisma.financialTransaction.count.mockResolvedValue(0);
            mockPrisma.financialTransaction.aggregate.mockResolvedValue({ _sum: { amount: 0 }, _count: 0 });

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
            mockPrisma.financialTransaction.aggregate.mockResolvedValue({ _sum: { amount: 0 }, _count: 0 });

            await FinanceTransactionService.listTransactions('store-1', { type: 'IN' });

            expect(mockPrisma.financialTransaction.findMany).toHaveBeenCalledWith(
                expect.objectContaining({
                    where: expect.objectContaining({ type: 'IN' })
                })
            );
        });

        it('should search by description', async () => {
            mockPrisma.financialTransaction.findMany.mockResolvedValue([]);
            mockPrisma.financialTransaction.count.mockResolvedValue(0);
            mockPrisma.financialTransaction.aggregate.mockResolvedValue({ _sum: { amount: 0 }, _count: 0 });

            await FinanceTransactionService.listTransactions('store-1', { search: 'venda' });

            expect(mockPrisma.financialTransaction.findMany).toHaveBeenCalledWith(
                expect.objectContaining({
                    where: expect.objectContaining({
                        OR: expect.arrayContaining([
                            { description: { contains: 'venda', mode: 'insensitive' } }
                        ])
                    })
                })
            );
        });

        it('should enforce max limit of 100', async () => {
            mockPrisma.financialTransaction.findMany.mockResolvedValue([]);
            mockPrisma.financialTransaction.count.mockResolvedValue(0);
            mockPrisma.financialTransaction.aggregate.mockResolvedValue({ _sum: { amount: 0 }, _count: 0 });

            await FinanceTransactionService.listTransactions('store-1', { limit: '200' });

            expect(mockPrisma.financialTransaction.findMany).toHaveBeenCalledWith(
                expect.objectContaining({ take: 100 })
            );
        });
    });

    describe('getTransactionById', () => {
        it('should return transaction when found', async () => {
            const mockTx = { id: 'tx-1', description: 'Sale', amount: 100 };
            mockPrisma.financialTransaction.findFirst.mockResolvedValue(mockTx);

            const result = await FinanceTransactionService.getTransactionById('store-1', 'tx-1');

            expect(result).toEqual(mockTx);
        });

        it('should throw NotFoundError when not found', async () => {
            mockPrisma.financialTransaction.findFirst.mockResolvedValue(null);

            await expect(FinanceTransactionService.getTransactionById('store-1', 'nonexistent'))
                .rejects.toThrow('Transaction not found');
        });
    });

    describe('createTransaction', () => {
        beforeEach(() => {
            mockPrisma.$transaction.mockImplementation(async (callback) => {
                return callback(mockPrisma);
            });
        });

        it('should create a transaction', async () => {
            const mockTx = { id: 'tx-1', amount: 100, status: 'PENDING' };
            mockPrisma.financialTransaction.create.mockResolvedValue(mockTx);

            const result = await FinanceTransactionService.createTransaction('store-1', {
                accountId: 'acc-1',
                categoryId: 'cat-1',
                type: 'IN',
                status: 'PENDING',
                amount: 100,
                dueDate: '2026-01-15',
                description: 'Test',
            });

            expect(result).toEqual(mockTx);
        });

        it('should set originalAmount equal to amount if not provided', async () => {
            const mockTx = { id: 'tx-1', amount: 100, originalAmount: 100 };
            mockPrisma.financialTransaction.create.mockResolvedValue(mockTx);

            await FinanceTransactionService.createTransaction('store-1', {
                accountId: 'acc-1',
                categoryId: 'cat-1',
                type: 'IN',
                status: 'PENDING',
                amount: 100,
                dueDate: '2026-01-15',
                description: 'Test',
            });

            expect(mockPrisma.financialTransaction.create).toHaveBeenCalledWith(
                expect.objectContaining({
                    data: expect.objectContaining({
                        originalAmount: 100
                    })
                })
            );
        });

        it('should emit event when creating PAID transaction', async () => {
            const mockTx = { id: 'tx-1', amount: 100, status: 'PAID', type: 'IN' };
            mockPrisma.financialTransaction.create.mockResolvedValue(mockTx);

            await FinanceTransactionService.createTransaction('store-1', {
                accountId: 'acc-1',
                categoryId: 'cat-1',
                type: 'IN',
                status: 'PAID',
                amount: 100,
                dueDate: '2026-01-15',
                description: 'Test',
            }, 'user-1');

            const { EventBus, SystemEvents } = await import('../../../src/events/event-bus.js');
            expect(EventBus.emit).toHaveBeenCalledWith(
                SystemEvents.FINANCIAL_TRANSACTION_CREATED,
                expect.objectContaining({
                    storeId: 'store-1',
                    transactionId: 'tx-1',
                    type: 'IN',
                    amount: 100,
                    userId: 'user-1'
                })
            );
        });
    });

    describe('updateTransaction', () => {
        beforeEach(() => {
            mockPrisma.$transaction.mockImplementation(async (callback) => {
                return callback(mockPrisma);
            });
        });

        it('should throw error when trying to change amount', async () => {
            const existingTx = { id: 'tx-1', amount: 100, type: 'IN', status: 'PENDING' };
            mockPrisma.financialTransaction.findFirst.mockResolvedValue(existingTx);

            await expect(FinanceTransactionService.updateTransaction(
                'store-1',
                'tx-1',
                { amount: 200 },
                'user-1'
            )).rejects.toThrow('IMUTABLE');
        });

        it('should throw error when trying to change type', async () => {
            const existingTx = { id: 'tx-1', amount: 100, type: 'IN', status: 'PENDING' };
            mockPrisma.financialTransaction.findFirst.mockResolvedValue(existingTx);

            await expect(FinanceTransactionService.updateTransaction(
                'store-1',
                'tx-1',
                { type: 'OUT' },
                'user-1'
            )).rejects.toThrow('IMUTABLE');
        });

        it('should create reversal and corrected transaction', async () => {
            const existingTx = {
                id: 'tx-1',
                amount: 100,
                type: 'IN',
                status: 'PENDING',
                accountId: 'acc-1',
                categoryId: 'cat-1',
                costCenterId: 'cc-1',
                description: 'Original',
                dueDate: new Date('2026-01-15'),
            };
            mockPrisma.financialTransaction.findFirst.mockResolvedValue(existingTx);

            mockPrisma.financialTransaction.create
                .mockResolvedValueOnce({ id: 'rev-1', amount: -100, type: 'OUT' })
                .mockResolvedValueOnce({ id: 'tx-2', amount: 100, type: 'IN', description: 'Corrected' });

            const result = await FinanceTransactionService.updateTransaction(
                'store-1',
                'tx-1',
                { description: 'Corrected' },
                'user-1'
            );

            expect(result).toHaveProperty('reversal');
            expect(result).toHaveProperty('corrected');
            expect(mockPrisma.financialTransaction.create).toHaveBeenCalledTimes(2);
        });

        it('should invalidate dashboard cache after update', async () => {
            const existingTx = {
                id: 'tx-1',
                amount: 100,
                type: 'IN',
                status: 'PENDING',
                accountId: 'acc-1',
                categoryId: 'cat-1',
                costCenterId: 'cc-1',
                description: 'Original',
                dueDate: new Date('2026-01-15'),
            };
            mockPrisma.financialTransaction.findFirst.mockResolvedValue(existingTx);

            mockPrisma.financialTransaction.create
                .mockResolvedValueOnce({ id: 'rev-1', amount: -100, type: 'OUT' })
                .mockResolvedValueOnce({ id: 'tx-2', amount: 100, type: 'IN' });

            await FinanceTransactionService.updateTransaction(
                'store-1',
                'tx-1',
                { description: 'Corrected' },
                'user-1'
            );

            const { DashboardService } = await import('../../../src/modules/dashboard/dashboard.service.js');
            expect(DashboardService.invalidateCache).toHaveBeenCalledWith('store-1');
        });
    });

    describe('deleteTransaction', () => {
        beforeEach(() => {
            mockPrisma.$transaction.mockImplementation(async (callback) => {
                return callback(mockPrisma);
            });
        });

        it('should create reversal transaction instead of deleting', async () => {
            const existingTx = {
                id: 'tx-1',
                amount: 100,
                type: 'IN',
                status: 'PENDING',
                accountId: 'acc-1',
                categoryId: 'cat-1',
                costCenterId: 'cc-1',
                description: 'To delete',
                dueDate: new Date('2026-01-15'),
            };
            mockPrisma.financialTransaction.findFirst.mockResolvedValue(existingTx);
            mockPrisma.financialTransaction.create.mockResolvedValue({ id: 'rev-1', amount: -100, type: 'OUT' });

            const result = await FinanceTransactionService.deleteTransaction('store-1', 'tx-1', 'user-1');

            expect(result).toEqual({ success: true, reversalId: 'rev-1' });
            expect(mockPrisma.financialTransaction.create).toHaveBeenCalledTimes(1);
        });

        it('should record reversal metrics when deleting PAID transaction', async () => {
            const existingTx = {
                id: 'tx-1',
                amount: 100,
                type: 'IN',
                status: 'PAID',
                accountId: 'acc-1',
                categoryId: 'cat-1',
                costCenterId: 'cc-1',
                description: 'Paid to delete',
                dueDate: new Date('2026-01-15'),
                paidDate: new Date('2026-01-10'),
            };
            mockPrisma.financialTransaction.findFirst.mockResolvedValue(existingTx);
            mockPrisma.financialTransaction.create.mockResolvedValue({ id: 'rev-1', amount: -100, type: 'OUT' });

            await FinanceTransactionService.deleteTransaction('store-1', 'tx-1', 'user-1');

            const { StoreDailyMetricService } = await import('../../../src/services/store-daily-metric.service.js');
            expect(StoreDailyMetricService.recordTransaction).toHaveBeenCalled();
        });

        it('should log audit when deleting transaction', async () => {
            const existingTx = {
                id: 'tx-1',
                amount: 100,
                type: 'IN',
                status: 'PENDING',
                accountId: 'acc-1',
                categoryId: 'cat-1',
                costCenterId: 'cc-1',
                description: 'To delete',
                dueDate: new Date('2026-01-15'),
            };
            mockPrisma.financialTransaction.findFirst.mockResolvedValue(existingTx);
            mockPrisma.financialTransaction.create.mockResolvedValue({ id: 'rev-1', amount: -100, type: 'OUT' });

            await FinanceTransactionService.deleteTransaction('store-1', 'tx-1', 'user-1');

            const { AuditService } = await import('../../../src/services/audit-service.js');
            expect(AuditService.log).toHaveBeenCalledWith(
                expect.objectContaining({
                    storeId: 'store-1',
                    userId: 'user-1',
                    module: 'finances',
                    action: 'TRANSACTION_DELETED_VIA_REVERSAL',
                    riskLevel: 'HIGH',
                })
            );
        });
    });

    describe('createAdjustment', () => {
        beforeEach(() => {
            mockPrisma.$transaction.mockImplementation(async (callback) => {
                return callback(mockPrisma);
            });
        });

        it('should create an adjustment transaction', async () => {
            const mockTx = {
                id: 'adj-1',
                amount: 50,
                type: 'OUT',
                status: 'PAID',
                description: 'Adjustment',
            };
            mockPrisma.financialTransaction.create.mockResolvedValue(mockTx);

            const result = await FinanceTransactionService.createAdjustment(
                'store-1',
                'user-1',
                {
                    description: 'Correction',
                    amount: 50,
                    type: 'OUT',
                    reason: 'Customer refund',
                    accountId: 'acc-1',
                }
            );

            expect(result).toEqual(mockTx);
            expect(mockPrisma.financialTransaction.create).toHaveBeenCalledWith(
                expect.objectContaining({
                    data: expect.objectContaining({
                        storeId: 'store-1',
                        type: 'OUT',
                        description: 'Correction',
                        amount: 50,
                        originalAmount: 50,
                        status: 'PAID',
                        notes: 'AJUSTE: Customer refund',
                    })
                })
            );
        });

        it('should emit event after creating adjustment', async () => {
            const mockTx = {
                id: 'adj-1',
                amount: 50,
                type: 'OUT',
                status: 'PAID',
                description: 'Adjustment',
            };
            mockPrisma.financialTransaction.create.mockResolvedValue(mockTx);

            await FinanceTransactionService.createAdjustment(
                'store-1',
                'user-1',
                {
                    description: 'Correction',
                    amount: 50,
                    type: 'OUT',
                    reason: 'Customer refund',
                }
            );

            const { EventBus, SystemEvents } = await import('../../../src/events/event-bus.js');
            expect(EventBus.emit).toHaveBeenCalledWith(
                SystemEvents.FINANCIAL_TRANSACTION_CREATED,
                expect.objectContaining({
                    storeId: 'store-1',
                    transactionId: 'adj-1',
                    type: 'OUT',
                    amount: 50,
                    userId: 'user-1'
                })
            );
        });

        it('should invalidate dashboard cache after adjustment', async () => {
            const mockTx = {
                id: 'adj-1',
                amount: 50,
                type: 'OUT',
                status: 'PAID',
            };
            mockPrisma.financialTransaction.create.mockResolvedValue(mockTx);

            await FinanceTransactionService.createAdjustment(
                'store-1',
                'user-1',
                {
                    description: 'Correction',
                    amount: 50,
                    type: 'OUT',
                    reason: 'Customer refund',
                }
            );

            const { DashboardService } = await import('../../../src/modules/dashboard/dashboard.service.js');
            expect(DashboardService.invalidateCache).toHaveBeenCalledWith('store-1');
        });
    });
});
