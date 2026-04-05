/**
 * Unit tests for FinanceCommissionService
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const mockPrisma = vi.hoisted(() => ({
    commission: {
        findMany: vi.fn(),
        update: vi.fn(),
        updateMany: vi.fn(),
    },
    commissionAdjustment: {
        findMany: vi.fn(),
        findFirst: vi.fn(),
        update: vi.fn(),
        groupBy: vi.fn().mockResolvedValue([]),
    },
    auditLog: {
        findMany: vi.fn(),
    },
    bankAccount: {
        findFirst: vi.fn(),
    },
    financialTransaction: {
        create: vi.fn(),
    },
    $transaction: vi.fn((callback) => callback(mockPrisma)),
}));

vi.mock('../../../src/config/database.js', () => ({
    prisma: mockPrisma,
}));

vi.mock('../../../src/services/audit-service.js', () => ({
    AuditService: {
        log: vi.fn().mockResolvedValue(undefined),
    },
}));

vi.mock('../../../src/config/logger.js', () => ({
    logger: {
        info: vi.fn(),
        error: vi.fn(),
    },
}));

import { FinanceCommissionService } from '../../../src/modules/finances/finance-commission.service.js';

describe('FinanceCommissionService', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    describe('getCommissions', () => {
        it('should return commissions grouped by user', async () => {
            const mockCommissions = [
                { id: 'c-1', userId: 'user-1', amount: 1000, status: 'PENDING', user: { name: 'John' } },
                { id: 'c-2', userId: 'user-1', amount: 2000, status: 'PAID', user: { name: 'John' } },
            ];
            mockPrisma.commission.findMany.mockResolvedValue(mockCommissions);
            mockPrisma.auditLog.findMany.mockResolvedValue([]);

            const result = await FinanceCommissionService.getCommissions('store-1', '2026-01');

            expect(result.items).toBeDefined();
            expect(result.items).toHaveLength(1);
            expect(result.items[0].total).toBe(3000);
            expect(result.items[0].paid).toBe(2000);
            expect(result.items[0].pending).toBe(1000);
        });

        it('should throw error for invalid month format', async () => {
            await expect(FinanceCommissionService.getCommissions('store-1', '2026-1'))
                .rejects.toThrow('Formato de mês inválido');

            await expect(FinanceCommissionService.getCommissions('store-1', '01-2026'))
                .rejects.toThrow('Formato de mês inválido');

            await expect(FinanceCommissionService.getCommissions('store-1', 'invalid'))
                .rejects.toThrow('Formato de mês inválido');
        });

        it('should return empty items when no commissions', async () => {
            mockPrisma.commission.findMany.mockResolvedValue([]);
            mockPrisma.auditLog.findMany.mockResolvedValue([]);

            const result = await FinanceCommissionService.getCommissions('store-1', '2026-01');

            expect(result.items).toHaveLength(0);
            expect(result.totalPaid).toBe(0);
            expect(result.totalPending).toBe(0);
        });

        it('should include pendingList for pending commissions', async () => {
            const mockCommissions = [
                { id: 'c-1', userId: 'user-1', amount: 1000, status: 'PENDING', user: { name: 'John' } },
            ];
            mockPrisma.commission.findMany.mockResolvedValue(mockCommissions);
            mockPrisma.auditLog.findMany.mockResolvedValue([]);

            const result = await FinanceCommissionService.getCommissions('store-1', '2026-01');

            expect(result.pendingList).toHaveLength(1);
            expect(result.pendingList[0].amount).toBe(1000);
            expect(result.pendingList[0].status).toBe('PENDING');
        });

        it('should calculate bonuses separately', async () => {
            const mockCommissions = [
                { id: 'c-1', userId: 'user-1', amount: 500, status: 'PENDING', goalId: 'goal-1', user: { name: 'John' } },
            ];
            mockPrisma.commission.findMany.mockResolvedValue(mockCommissions);
            mockPrisma.auditLog.findMany.mockResolvedValue([]);

            const result = await FinanceCommissionService.getCommissions('store-1', '2026-01');

            expect(result.items[0].bonusesTotal).toBe(500);
            expect(result.items[0].bonuses).toHaveLength(1);
            expect(result.items[0].total).toBe(0);
        });
    });

    describe('payCommissions', () => {
        it('should throw error when bank account not found', async () => {
            mockPrisma.bankAccount.findFirst.mockResolvedValue(null);

            await expect(FinanceCommissionService.payCommissions('store-1', 'user-1', {
                commissionIds: ['c-1'],
                accountId: 'account-1',
            })).rejects.toThrow('Conta bancária inválida');
        });

        it('should throw error when no pending commissions found', async () => {
            mockPrisma.bankAccount.findFirst.mockResolvedValue({ id: 'account-1' });
            mockPrisma.commission.findMany.mockResolvedValue([]);

            await expect(FinanceCommissionService.payCommissions('store-1', 'user-1', {
                commissionIds: ['c-1'],
                accountId: 'account-1',
            })).rejects.toThrow('Nenhuma comissão');
        });

        it('should pay commissions successfully', async () => {
            const mockCommissions = [
                { id: 'c-1', userId: 'user-1', amount: 1000, status: 'PENDING' },
                { id: 'c-2', userId: 'user-1', amount: 2000, status: 'PENDING' },
            ];
            mockPrisma.bankAccount.findFirst.mockResolvedValue({ id: 'account-1', isActive: true });
            mockPrisma.commission.findMany.mockResolvedValue(mockCommissions);
            mockPrisma.financialTransaction.create.mockResolvedValue({ id: 'tx-1' });
            mockPrisma.commission.updateMany.mockResolvedValue({ count: 2 });

            const result = await FinanceCommissionService.payCommissions('store-1', 'admin-1', {
                commissionIds: ['c-1', 'c-2'],
                accountId: 'account-1',
            });

            expect(result.paidCount).toBe(2);
            expect(result.totalAmount).toBe(3000);
            expect(result.transactionId).toBe('tx-1');
        });
    });

    describe('cancelCommissions', () => {
        it('should throw error when reason is too short', async () => {
            await expect(FinanceCommissionService.cancelCommissions('store-1', 'user-1', {
                commissionIds: ['c-1'],
                reason: 'abc',
            })).rejects.toThrow('mínimo 5 caracteres');
        });

        it('should throw error when no pending commissions to cancel', async () => {
            mockPrisma.commission.findMany.mockResolvedValue([]);

            await expect(FinanceCommissionService.cancelCommissions('store-1', 'user-1', {
                commissionIds: ['c-1'],
                reason: 'Customer requested refund',
            })).rejects.toThrow('Nenhuma comissão PENDENTE');
        });

        it('should cancel commissions successfully', async () => {
            const mockCommissions = [
                { id: 'c-1', userId: 'user-1', amount: 1000, status: 'PENDING' },
            ];
            mockPrisma.commission.findMany.mockResolvedValue(mockCommissions);
            mockPrisma.commission.updateMany.mockResolvedValue({ count: 1 });

            const result = await FinanceCommissionService.cancelCommissions('store-1', 'admin-1', {
                commissionIds: ['c-1'],
                reason: 'Customer requested refund',
            });

            expect(result.canceledCount).toBe(1);
            expect(result.totalAmountCanceled).toBe(1000);
        });
    });

    describe('getCommissionAdjustments', () => {
        it('should return adjustments for store', async () => {
            const mockAdjustments = [
                { id: 'adj-1', userId: 'user-1', amount: 500, status: 'PENDING', user: { name: 'John' } },
            ];
            mockPrisma.commissionAdjustment.findMany.mockResolvedValue(mockAdjustments);

            const result = await FinanceCommissionService.getCommissionAdjustments('store-1');

            expect(result.adjustments).toHaveLength(1);
        });

        it('should filter by status', async () => {
            mockPrisma.commissionAdjustment.findMany.mockResolvedValue([]);

            await FinanceCommissionService.getCommissionAdjustments('store-1', { status: 'PENDING' });

            expect(mockPrisma.commissionAdjustment.findMany).toHaveBeenCalledWith(
                expect.objectContaining({
                    where: expect.objectContaining({ status: 'PENDING' })
                })
            );
        });

        it('should filter by userId', async () => {
            mockPrisma.commissionAdjustment.findMany.mockResolvedValue([]);

            await FinanceCommissionService.getCommissionAdjustments('store-1', { userId: 'user-1' });

            expect(mockPrisma.commissionAdjustment.findMany).toHaveBeenCalledWith(
                expect.objectContaining({
                    where: expect.objectContaining({ userId: 'user-1' })
                })
            );
        });
    });

    describe('resolveCommissionAdjustment', () => {
        it('should throw error when adjustment not found', async () => {
            mockPrisma.commissionAdjustment.findFirst.mockResolvedValue(null);

            await expect(FinanceCommissionService.resolveCommissionAdjustment('store-1', 'adj-1', 'admin-1', {
                status: 'APPROVED',
            })).rejects.toThrow();
        });
    });
});
