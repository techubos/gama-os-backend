import { prisma } from '../../config/database.js';
import { Prisma, TransactionType, TransactionStatus } from '@prisma/client';
import { AppError, NotFoundError } from '../../utils/errors.js';
import { TenantUtils } from '../../utils/tenant.utils.js';
import { EventBus, SystemEvents } from '../../events/event-bus.js';
import { DashboardService } from '../dashboard/dashboard.service.js';
import { AuditService } from '../../services/audit-service.js';
import { StoreDailyMetricService } from '../../services/store-daily-metric.service.js';
import { OwnershipHelper } from '../../utils/ownership.utils.js';
import {
    CreateFinancialTransactionInput,
    UpdateFinancialTransactionInput,
} from './finance.schemas.js';
import { FinanceService } from './finance.service.js';

// ==========================================
// TYPE DEFINITIONS (substituem `any`)
// ==========================================

type TransactionFilters = {
    status?: TransactionStatus | string;
    type?: TransactionType | string;
    accountId?: string;
    categoryId?: string;
    costCenterId?: string;
    startDate?: string;
    endDate?: string;
    search?: string;
    page?: string;
    limit?: string;
};

// Helper: parse YYYY-MM into [startDate, endDate] — 100% UTC, sem drift de timezone
function monthRange(month: string): [Date, Date] {
    if (!month || !/^\d{4}-\d{2}$/.test(month)) {
        throw new Error('Formato de mês inválido. Use YYYY-MM');
    }
    const [year, mon] = month.split('-').map(Number);
    const start = new Date(Date.UTC(year, mon - 1, 1, 0, 0, 0, 0));
    const end = new Date(Date.UTC(year, mon, 0, 23, 59, 59, 999));
    return [start, end];
}

export class FinanceTransactionService {
    // ==========================================
    // FINANCIAL TRANSACTIONS
    // ==========================================
    static async listTransactions(storeId: string, filters: TransactionFilters = {}) {
        const where: Prisma.FinancialTransactionWhereInput = { storeId };

        if (filters.status) where.status = filters.status as TransactionStatus;
        if (filters.type) where.type = filters.type as TransactionType;
        if (filters.accountId) where.accountId = filters.accountId;
        if (filters.categoryId) where.categoryId = filters.categoryId;
        if (filters.costCenterId) where.costCenterId = filters.costCenterId;

        if (filters.startDate || filters.endDate) {
            where.dueDate = {};
            if (filters.startDate) where.dueDate.gte = new Date(filters.startDate);
            if (filters.endDate) where.dueDate.lte = new Date(filters.endDate);
        }

        if (filters.search) {
            where.OR = [
                { description: { contains: filters.search, mode: 'insensitive' } },
                { notes: { contains: filters.search, mode: 'insensitive' } },
            ];
        }

        // ✅ Paginação com limite padrão para evitar OOM
        const page = Math.max(1, parseInt(filters.page || '') || 1);
        const limit = Math.min(200, Math.max(1, parseInt(filters.limit || '') || 50)); // Max 200 por página
        const skip = (page - 1) * limit;

        // ✅ Calcular sumários no banco via aggregate — zero cálculos no frontend
        const now = new Date();
        const nextWeek = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);

        const [transactions, totalCount, pendingAgg, paidAgg, dueWeekAgg, overdueAgg] = await Promise.all([
            prisma.financialTransaction.findMany({
                where: { storeId, ...where },
                orderBy: { dueDate: 'asc' },
                include: { account: true, category: true, costCenter: true },
                skip,
                take: limit,
            }),
            prisma.financialTransaction.count({ where: { storeId, ...where } }),
            prisma.financialTransaction.aggregate({
                where: { storeId, ...where, status: { not: 'PAID' } },
                _sum: { amount: true },
                _count: true,
            }),
            prisma.financialTransaction.aggregate({
                where: { storeId, ...where, status: 'PAID' },
                _sum: { amount: true },
                _count: true,
            }),
            prisma.financialTransaction.aggregate({
                where: {
                    storeId,
                    ...where,
                    status: { not: 'PAID' },
                    dueDate: { gte: now, lte: nextWeek }
                },
                _sum: { amount: true },
                _count: true,
            }),
            // Vencidos: não pagos com data de vencimento no passado
            prisma.financialTransaction.aggregate({
                where: {
                    storeId,
                    ...where,
                    status: { not: 'PAID' },
                    dueDate: { lt: now }
                },
                _sum: { amount: true },
                _count: true,
            }),
        ]);

        const summary = {
            totalPending: pendingAgg._sum.amount ?? 0,
            pendingCount: pendingAgg._count,
            totalPaid: paidAgg._sum.amount ?? 0,
            paidCount: paidAgg._count,
            dueThisWeekTotal: dueWeekAgg._sum.amount ?? 0,
            dueThisWeekCount: dueWeekAgg._count,
            // Vencidos (não pagos com data no passado)
            overdueTotal: overdueAgg._sum.amount ?? 0,
            overdueCount: overdueAgg._count,
        };

        // Metadados de paginação
        const pagination = {
            page,
            limit,
            total: totalCount,
            totalPages: Math.ceil(totalCount / limit),
        };

        return { data: transactions, summary, pagination };
    }

    static async getTransactionById(storeId: string, id: string) {
        const tx = await prisma.financialTransaction.findFirst({
            where: { id, storeId },
            include: { account: true, category: true, costCenter: true }
        });
        if (!tx) throw new NotFoundError('Transaction not found');
        return tx;
    }

    static async createTransaction(storeId: string, data: CreateFinancialTransactionInput, userId?: string) {
        TenantUtils.validateSafeFields(data);

        // --- FIX: Garantir originalAmount sempre preenchido (anti-bug cardFees) ---
        // Para transações manuais, originalAmountDefaults to amount (sem taxa)
        //系统会自动补齐此字段 (fee-bearing transactions são criadas pelo sistema com valores corretos)
        if (!data.originalAmount) {
            data.originalAmount = data.amount;
        }

        // --- BLINDAGEM DE INTEGRIDADE RELACIONAL (FORENSIC HARDENING) ---
        const { OwnershipHelper } = await import('../../utils/ownership.utils.js');
        await Promise.all([
            OwnershipHelper.validate('bankAccount', data.accountId, storeId),
            OwnershipHelper.validate('transactionCategory', data.categoryId, storeId),
            OwnershipHelper.validate('costCenter', data.costCenterId, storeId),
            OwnershipHelper.validate('sale', data.saleId, storeId),
            OwnershipHelper.validate('serviceOrder', data.serviceOrderId, storeId),
        ]);

        await FinanceService.validatePeriodOpen(storeId, data.dueDate);
        const tx = await prisma.$transaction(async (ptx: Prisma.TransactionClient) => {
            const created = await ptx.financialTransaction.create({
                data: {
                    ...data,
                    storeId,
                    dueDate: new Date(data.dueDate),
                    paidDate: data.paidDate ? new Date(data.paidDate) : null,
                },
            });
            return created;
        });
        if (tx.status === 'PAID') {
            EventBus.emit(SystemEvents.FINANCIAL_TRANSACTION_CREATED, {
                storeId,
                transactionId: tx.id,
                type: tx.type,
                amount: tx.amount,
                userId
            });
        }

        await DashboardService.invalidateCache(storeId);

        return tx;
    }

    static async updateTransaction(storeId: string, id: string, data: UpdateFinancialTransactionInput, userId?: string) {
        const existing = await FinanceTransactionService.getTransactionById(storeId, id);

        // ============================================================
        // ⚠️ BLINDAGEM FINANCEIRA CRÍTICA — FBI LEVEL
        // FinancialTransaction é INSERT-ONLY por segurança forense.
        // Nunca alteramos ou deletamos — sempre criamos reversão.
        // ============================================================

        // 1. IMPUTABILIDADE: amount e type são IMUTÁVEIS — nunca permitem alteração
        //    Qualquer tentativa de mudar valores financeiros é rejeitada
        if (data.amount !== undefined && data.amount !== existing.amount) {
            throw new AppError('IMUTABLE: Não é permitido alterar o valor de uma transação financeira. Crie uma transação de correção.', 403);
        }
        if (data.type !== undefined && data.type !== existing.type) {
            throw new AppError('IMUTABLE: Não é permitido alterar o tipo de uma transação financeira. Crie uma transação de correção.', 403);
        }

        // 2. Validação de período fechado
        await FinanceService.validatePeriodOpen(storeId, existing.dueDate);

        // 3. Criar transação de REVERSÃO (nunca update direto)
        const reversalType = existing.type === 'IN' ? 'OUT' : 'IN';
        const reversalAmount = -existing.amount;
        const isOriginalPaid = existing.status === 'PAID';

        const reversed = await prisma.$transaction(async (ptx: Prisma.TransactionClient) => {
            // Criar transação de reversão
            const rev = await ptx.financialTransaction.create({
                data: {
                    storeId,
                    accountId: existing.accountId,
                    categoryId: existing.categoryId,
                    costCenterId: existing.costCenterId,
                    type: reversalType,
                    status: isOriginalPaid ? 'PAID' : 'PENDING',
                    description: `[REVERSÃO] ${existing.description}`,
                    amount: reversalAmount,
                    originalAmount: reversalAmount,
                    dueDate: existing.dueDate,
                    paidDate: isOriginalPaid ? new Date() : null,
                    paymentMethod: existing.paymentMethod,
                    serviceOrderId: existing.serviceOrderId,
                    saleId: existing.saleId,
                    notes: `Reverte transação ${existing.id}`,
                },
            });

            // Reverter metrics se a original estava paga
            if (isOriginalPaid) {
                const { StoreDailyMetricService } = await import('../../services/store-daily-metric.service.js');
                await StoreDailyMetricService.recordTransaction(ptx, storeId, reversalType as 'IN' | 'OUT', reversalAmount);
            }

            return rev;
        });

        // 4. Criar NOVA transação com valores corrigidos (mantendo amount e type originais)
        const correctedData = {
            storeId,
            accountId: data.accountId !== undefined ? data.accountId : existing.accountId,
            categoryId: data.categoryId !== undefined ? data.categoryId : existing.categoryId,
            costCenterId: data.costCenterId !== undefined ? data.costCenterId : existing.costCenterId,
            type: existing.type, // Sempre preservado do original
            status: data.status !== undefined ? data.status : existing.status,
            description: data.description !== undefined ? data.description : existing.description,
            amount: existing.amount, // Sempre preservado do original
            originalAmount: data.originalAmount !== undefined ? data.originalAmount : existing.originalAmount,
            dueDate: data.dueDate !== undefined ? new Date(data.dueDate) : existing.dueDate,
            paidDate: data.paidDate !== undefined ? (data.paidDate ? new Date(data.paidDate) : null) : existing.paidDate,
            paymentMethod: data.paymentMethod !== undefined ? data.paymentMethod : existing.paymentMethod,
            serviceOrderId: data.serviceOrderId !== undefined ? data.serviceOrderId : existing.serviceOrderId,
            saleId: data.saleId !== undefined ? data.saleId : existing.saleId,
            notes: data.notes !== undefined ? data.notes : existing.notes,
        };

        TenantUtils.validateSafeFields(correctedData as unknown as Prisma.FinancialTransactionCreateInput);

        const corrected = await prisma.$transaction(async (ptx: Prisma.TransactionClient) => {
            const result = await ptx.financialTransaction.create({ data: correctedData });

            // Atualizar metrics se a nova transação está paga
            if (result.status === 'PAID') {
                const { StoreDailyMetricService } = await import('../../services/store-daily-metric.service.js');
                await StoreDailyMetricService.recordTransaction(ptx, storeId, result.type as 'IN' | 'OUT', result.amount);
            }

            return result;
        });

        // 5. Audit log
        if (userId) {
            await AuditService.log({
                storeId,
                userId,
                module: 'FINANCES',
                action: 'CORRECT_FINANCIAL_TRANSACTION',
                recordId: corrected.id,
                recordType: 'FinancialTransaction',
                previousData: existing,
                newData: corrected,
                financialImpactCents: Math.abs(Number(reversalAmount)),
                riskLevel: 'HIGH',
                metadata: { reversedTransactionId: reversed.id, originalTransactionId: existing.id },
            });
        }

        await DashboardService.invalidateCache(storeId);

        return { reversal: reversed, corrected };
    }

    /**
     * ⚠️ BLINDAGEM FINANCEIRA CRÍTICA — DELETE É PROIBIDO
     * Transações financeiras NUNCA são deletadas — apenas revertidas.
     * Para "deletar", crie uma transação de reversão (valor negativo).
     */
    static async deleteTransaction(storeId: string, id: string, userId?: string) {
        const existing = await FinanceTransactionService.getTransactionById(storeId, id);

        // Validação de período fechado
        await FinanceService.validatePeriodOpen(storeId, existing.dueDate);

        // Criar transação de REVERSÃO ao invés de deletar
        const reversalType = existing.type === 'IN' ? 'OUT' : 'IN';
        const reversalAmount = -existing.amount;
        const isOriginalPaid = existing.status === 'PAID';

        const reversed = await prisma.$transaction(async (ptx: Prisma.TransactionClient) => {
            // Criar transação de reversão
            const rev = await ptx.financialTransaction.create({
                data: {
                    storeId,
                    accountId: existing.accountId,
                    categoryId: existing.categoryId,
                    costCenterId: existing.costCenterId,
                    type: reversalType,
                    status: isOriginalPaid ? 'PAID' : 'PENDING',
                    description: `[REVERSÃO] ${existing.description}`,
                    amount: reversalAmount,
                    originalAmount: reversalAmount,
                    dueDate: existing.dueDate,
                    paidDate: isOriginalPaid ? new Date() : null,
                    paymentMethod: existing.paymentMethod,
                    serviceOrderId: existing.serviceOrderId,
                    saleId: existing.saleId,
                    notes: `Reverte e cancela transação ${existing.id}`,
                },
            });

            // Reverter metrics se a original estava paga
            if (isOriginalPaid) {
                const { StoreDailyMetricService } = await import('../../services/store-daily-metric.service.js');
                await StoreDailyMetricService.recordTransaction(ptx, storeId, reversalType as 'IN' | 'OUT', reversalAmount);
            }

            return rev;
        });

        // Audit log — registrado como DELETED para rastreabilidade forense
        if (userId) {
            await AuditService.log({
                storeId,
                userId: userId || 'system',
                module: 'finances',
                action: 'TRANSACTION_DELETED_VIA_REVERSAL',
                recordId: reversed.id,
                recordType: 'FinancialTransaction',
                previousData: existing,
                newData: reversed,
                riskLevel: 'HIGH',
                financialImpactCents: Math.abs(Number(reversalAmount)),
                metadata: { reversedTransactionId: reversed.id, originalTransactionId: existing.id },
            });
        }

        await DashboardService.invalidateCache(storeId);

        return { success: true, reversalId: reversed.id };
    }

    // ==========================================
    // FINANCIAL ADJUSTMENT (audit mandatory)
    // ==========================================
    static async createAdjustment(storeId: string, userId: string, data: {
        description: string;
        amount: number;
        type: string;
        reason: string;
        accountId?: string;
    }) {
        const tx = await prisma.$transaction(async (ptx: Prisma.TransactionClient) => {
            const created = await ptx.financialTransaction.create({
                data: {
                    storeId,
                    type: data.type as TransactionType,
                    description: data.description,
                    amount: data.amount,
                    originalAmount: data.amount, // Ajustes não têm taxa - valor real = valor registrado
                    dueDate: new Date(),
                    paidDate: new Date(),
                    status: 'PAID',
                    notes: `AJUSTE: ${data.reason}`,
                    accountId: data.accountId ?? null,
                },
            });

            return created;
        });

        EventBus.emit(SystemEvents.FINANCIAL_TRANSACTION_CREATED, {
            storeId,
            transactionId: tx.id,
            type: tx.type,
            amount: tx.amount,
            userId
        });

        await DashboardService.invalidateCache(storeId);

        return tx;
    }
}
