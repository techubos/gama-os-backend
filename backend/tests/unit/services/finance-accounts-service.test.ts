/**
 * Unit tests for FinanceAccountsService
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const mockPrisma = vi.hoisted(() => ({
    bankAccount: {
        findMany: vi.fn(),
        create: vi.fn(),
    },
    costCenter: {
        findMany: vi.fn(),
        create: vi.fn(),
    },
    transactionCategory: {
        findMany: vi.fn(),
        create: vi.fn(),
    },
    financialTransaction: {
        groupBy: vi.fn(),
    },
}));

vi.mock('../../../src/config/database.js', () => ({
    prisma: mockPrisma,
}));

vi.mock('../../../src/utils/tenant.utils.js', () => ({
    TenantUtils: {
        validateSafeFields: vi.fn(),
    },
}));

import { FinanceAccountsService } from '../../../src/modules/finances/finance-accounts.service.js';

describe('FinanceAccountsService', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    describe('listBankAccounts', () => {
        it('should list bank accounts with calculated balances', async () => {
            const mockAccounts = [
                { id: 'acc-1', name: 'Conta Principal', type: 'CHECKING', balance: 0 },
                { id: 'acc-2', name: 'Poupança', type: 'SAVINGS', balance: 0 },
            ];
            const mockBalances = [
                { accountId: 'acc-1', type: 'IN', _sum: { amount: 1000 } },
                { accountId: 'acc-1', type: 'OUT', _sum: { amount: 200 } },
            ];

            mockPrisma.bankAccount.findMany.mockResolvedValue(mockAccounts);
            mockPrisma.financialTransaction.groupBy.mockResolvedValue(mockBalances);

            const result = await FinanceAccountsService.listBankAccounts('store-1');

            expect(result.accounts).toHaveLength(2);
            expect(result.accounts[0].balance).toBe(800);
            expect(result.totalBalance).toBe(800);
        });

        it('should return empty when no accounts exist', async () => {
            mockPrisma.bankAccount.findMany.mockResolvedValue([]);
            mockPrisma.financialTransaction.groupBy.mockResolvedValue([]);

            const result = await FinanceAccountsService.listBankAccounts('store-1');

            expect(result.accounts).toHaveLength(0);
            expect(result.totalBalance).toBe(0);
        });

        it('should order accounts by name ascending', async () => {
            mockPrisma.bankAccount.findMany.mockResolvedValue([]);
            mockPrisma.financialTransaction.groupBy.mockResolvedValue([]);

            await FinanceAccountsService.listBankAccounts('store-1');

            expect(mockPrisma.bankAccount.findMany).toHaveBeenCalledWith({
                where: { storeId: 'store-1', isActive: true },
                take: 100,
                orderBy: { name: 'asc' },
            });
        });
    });

    describe('createBankAccount', () => {
        it('should create a bank account', async () => {
            const mockAccount = { id: 'acc-1', name: 'Nova Conta', storeId: 'store-1' };
            mockPrisma.bankAccount.create.mockResolvedValue(mockAccount);

            const result = await FinanceAccountsService.createBankAccount('store-1', {
                name: 'Nova Conta',
                type: 'CHECKING',
            });

            expect(result).toEqual(mockAccount);
        });
    });

    describe('listCostCenters', () => {
        it('should list cost centers', async () => {
            const mockCenters = [
                { id: 'cc-1', name: 'Marketing', isActive: true },
                { id: 'cc-2', name: 'Vendas', isActive: true },
            ];
            mockPrisma.costCenter.findMany.mockResolvedValue(mockCenters);

            const result = await FinanceAccountsService.listCostCenters('store-1');

            expect(result).toHaveLength(2);
        });

        it('should order by name ascending', async () => {
            mockPrisma.costCenter.findMany.mockResolvedValue([]);

            await FinanceAccountsService.listCostCenters('store-1');

            expect(mockPrisma.costCenter.findMany).toHaveBeenCalledWith({
                where: { storeId: 'store-1', isActive: true },
                take: 100,
                orderBy: { name: 'asc' },
            });
        });
    });

    describe('createCostCenter', () => {
        it('should create a cost center', async () => {
            const mockCenter = { id: 'cc-1', name: 'Novo Centro', storeId: 'store-1' };
            mockPrisma.costCenter.create.mockResolvedValue(mockCenter);

            const result = await FinanceAccountsService.createCostCenter('store-1', {
                name: 'Novo Centro',
            });

            expect(result).toEqual(mockCenter);
        });
    });

    describe('listCategories', () => {
        it('should list categories', async () => {
            const mockCategories = [
                { id: 'cat-1', name: 'Receita', type: 'IN', isActive: true },
                { id: 'cat-2', name: 'Despesa', type: 'OUT', isActive: true },
            ];
            mockPrisma.transactionCategory.findMany.mockResolvedValue(mockCategories);

            const result = await FinanceAccountsService.listCategories('store-1');

            expect(result).toHaveLength(2);
        });

        it('should filter by type when provided', async () => {
            mockPrisma.transactionCategory.findMany.mockResolvedValue([]);

            await FinanceAccountsService.listCategories('store-1', 'IN');

            expect(mockPrisma.transactionCategory.findMany).toHaveBeenCalledWith(
                expect.objectContaining({
                    where: expect.objectContaining({ type: 'IN' })
                })
            );
        });
    });

    describe('createCategory', () => {
        it('should create a category', async () => {
            const mockCategory = { id: 'cat-1', name: 'Nova Categoria', storeId: 'store-1' };
            mockPrisma.transactionCategory.create.mockResolvedValue(mockCategory);

            const result = await FinanceAccountsService.createCategory('store-1', {
                name: 'Nova Categoria',
                type: 'IN',
            });

            expect(result).toEqual(mockCategory);
        });
    });
});
