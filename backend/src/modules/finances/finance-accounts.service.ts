import { prisma } from '../../config/database.js';
import { TenantUtils } from '../../utils/tenant.utils.js';
import { CreateBankAccountInput, CreateCostCenterInput, CreateTransactionCategoryInput } from './finance.schemas.js';
import { Prisma, TransactionType } from '@prisma/client';

export class FinanceAccountsService {
    // ==========================================
    // BANK ACCOUNTS
    // ==========================================
    static async listBankAccounts(storeId: string) {
        // ─────────────────────────────────────────────────────────────
        // OTIMIZADO: Uma única query com GROUP BY em vez de N+1
        // Antes: 2N queries (2 aggregates por conta)
        // Depois: 2 queries fixas (accounts + balances agrupados)
        // ─────────────────────────────────────────────────────────────
        const [accounts, balanceRows] = await Promise.all([
            prisma.bankAccount.findMany({
                where: { storeId, isActive: true },
                take: 100,
                orderBy: { name: 'asc' },
            }),
            prisma.financialTransaction.groupBy({
                by: ['accountId', 'type'],
                where: {
                    storeId,
                    status: 'PAID',
                    accountId: { not: null },
                },
                _sum: {
                    amount: true,
                },
            }),
        ]);

        // Mapear saldos por conta
        const balanceMap = new Map<string, number>();
        for (const row of balanceRows) {
            const accountId = row.accountId!;
            const current = balanceMap.get(accountId) ?? 0;
            const delta = row.type === 'IN' ? Number(row._sum.amount || 0) : -Number(row._sum.amount || 0);
            balanceMap.set(accountId, current + delta);
        }

        // Combinar contas com saldos calculados
        const accountsWithBalance = accounts.map((account: typeof accounts[number]) => ({
            ...account,
            balance: balanceMap.get(account.id) ?? 0
        }));

        const totalBalance = accountsWithBalance.reduce((acc: number, b: typeof accountsWithBalance[number]) => acc + b.balance, 0);

        return { accounts: accountsWithBalance, totalBalance };
    }

    static async createBankAccount(storeId: string, data: CreateBankAccountInput) {
        TenantUtils.validateSafeFields(data);
        return prisma.bankAccount.create({ data: { ...data, storeId } });
    }

    // ==========================================
    // COST CENTERS
    // ==========================================
    static async listCostCenters(storeId: string) {
        return prisma.costCenter.findMany({
            where: { storeId, isActive: true },
            take: 100,
            orderBy: { name: 'asc' },
        });
    }

    static async createCostCenter(storeId: string, data: CreateCostCenterInput) {
        TenantUtils.validateSafeFields(data);
        return prisma.costCenter.create({ data: { ...data, storeId } });
    }

    // ==========================================
    // TRANSACTION CATEGORIES
    // ==========================================
    static async listCategories(storeId: string, type?: string) {
        const where: Prisma.TransactionCategoryWhereInput = { storeId, isActive: true };
        if (type) where.type = type as TransactionType;
        return prisma.transactionCategory.findMany({ where: { storeId, ...where }, take: 100, orderBy: { name: 'asc' } });
    }

    static async createCategory(storeId: string, data: CreateTransactionCategoryInput) {
        TenantUtils.validateSafeFields(data);
        return prisma.transactionCategory.create({ data: { ...data, storeId } });
    }
}
