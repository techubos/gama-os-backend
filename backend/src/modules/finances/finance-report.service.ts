import { prisma } from '../../config/database.js';
import { logger } from '../../config/logger.js';
import { Prisma } from '@prisma/client';
import { MonetaryUtil } from '../../utils/monetary.js';
import { PeriodService } from './period.service.js';
import { SnapshotService, SnapshotData } from './snapshot.service.js';
import { DashboardService } from '../dashboard/dashboard.service.js';

// ==========================================
// TYPE DEFINITIONS
// ==========================================

type SnapshotFinanceData = {
    grossRevenue: number;
    cardFees: number;
    netRevenue: number;
    totalExpenses: number;
    netProfit: number;
    margin: number;
    pendingReceivables: number;
    pendingPayables: number;
    cashIn: number;
    cashOut: number;
    cmv: number;
    grossProfit: number;
    operationalExpenses: number;
    operationalProfit: number;
    commissions: number;
    guarantees: number;
    others: number;
    otherExpenses: number;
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

export class FinanceReportService {
    // ==========================================
    // MÉTODO PRIVADO: Agrega dados consolidados (multi-origem)
    // OTIMIZADO: Usa aggregates no banco em vez de carregar tudo em memória
    // ==========================================
    public static async getRawConsolidatedData(storeId: string, start: Date, end: Date) {
        // ─────────────────────────────────────────────────────────────
        // FASE 1: Aggregates principais no banco (sem carregar registros)
        // ─────────────────────────────────────────────────────────────
        type AggRow = { type: string; status: string; total: bigint; original_total: bigint; count: bigint };
        type CashAggRow = { type: string; total: bigint };
        type CategoryAggRow = { category_name: string | null; total: bigint };

        const [
            transactionAggs,
            cashAggs,
            salesAgg,
            expenseByCategoryAggs,
            legacyPaymentAgg,
        ] = await Promise.all([
            // A) Transações financeiras - aggregates por tipo e status
            prisma.financialTransaction.groupBy({
                by: ['type', 'status'],
                where: {
                    storeId,
                    dueDate: { gte: start, lte: end },
                },
                _sum: {
                    amount: true,
                    originalAmount: true,
                },
                _count: {
                    _all: true,
                },
            }),
            // B) Cash movements aggregates
            prisma.cashMovement.groupBy({
                by: ['type'],
                where: {
                    storeId,
                    createdAt: { gte: start, lte: end },
                },
                _sum: {
                    amount: true,
                },
            }),
            // C) Sales aggregate (CMV)
            prisma.sale.aggregate({
                where: { storeId, createdAt: { gte: start, lte: end }, status: 'COMPLETED' },
                _sum: { costAmount: true, netAmount: true },
            }),
            // D) Despesas por categoria (para classificação)
            prisma.financialTransaction.groupBy({
                by: ['categoryId'],
                where: {
                    storeId,
                    dueDate: { gte: start, lte: end },
                    type: 'OUT',
                    status: 'PAID',
                },
                _sum: {
                    amount: true,
                },
            }),
            // E) Pagamentos legados (OS sem vinculação no ledger)
            prisma.payment.aggregate({
                where: {
                    serviceOrder: { storeId },
                    createdAt: { gte: start, lte: end },
                },
                _sum: { amount: true, feeAmount: true },
            }),
        ]);

        // F) IDs de OS já cobertos pelo ledger (deduplicação via batch fetch)
        const coveredOsIds: { serviceOrderId: string | null }[] = [];
        let cursorOs: string | undefined = undefined;
        while (true) {
            const batch: { id: string, serviceOrderId: string | null }[] = await prisma.financialTransaction.findMany({
                where: { storeId, dueDate: { gte: start, lte: end }, serviceOrderId: { not: null } },
                take: 1000,
                cursor: cursorOs ? { id: cursorOs } : undefined,
                skip: cursorOs ? 1 : 0,
                orderBy: { id: 'asc' },
                select: { id: true, serviceOrderId: true },
            });
            coveredOsIds.push(...batch);
            if (batch.length < 1000) break;
            cursorOs = batch[batch.length - 1].id;
        }

        // ─────────────────────────────────────────────────────────────
        // FASE 2: Processar aggregates (sem loops em registros individuais)
        // ─────────────────────────────────────────────────────────────

        // Totais do Ledger
        let grossRevenue = 0;
        let ledgerNetRevenue = 0;
        let totalExpenses = 0;
        let pendingReceivables = 0;
        let pendingPayables = 0;

        for (const row of transactionAggs) {
            const total = Number(row._sum.amount || 0);
            const originalTotal = Number(row._sum.originalAmount || row._sum.amount || 0);

            if (row.type === 'IN') {
                if (row.status === 'PAID') {
                    grossRevenue += originalTotal;
                    ledgerNetRevenue += total;
                }
                else if (row.status === 'PENDING') pendingReceivables += total;
            } else if (row.type === 'OUT') {
                if (row.status === 'PAID') totalExpenses += total;
                else if (row.status === 'PENDING') pendingPayables += total;
            }
        }

        // Cash movements
        let cashIn = 0;
        let cashOut = 0;
        for (const row of cashAggs) {
            if (row.type === 'IN') cashIn += Number(row._sum.amount || 0);
            else if (row.type === 'OUT') cashOut += Number(row._sum.amount || 0);
        }

        // Despesas por categoria - buscar nomes das categorias
        const categoryIds = expenseByCategoryAggs
            .map((row: typeof expenseByCategoryAggs[number]) => row.categoryId)
            .filter((id: string | null): id is string => id !== null);

        const categoriesData = await prisma.transactionCategory.findMany({
            where: { id: { in: categoryIds }, storeId },
            select: { id: true, classification: true },
            take: 1000,
        });

        const categoryMap = new Map(categoriesData.map((c: typeof categoriesData[number]) => [c.id, c.classification]));

        // Filtro de classificações — usa campo estruturado, não string matching
        let commissions = 0;
        let guarantees = 0;
        let operationalExpenses = 0;
        let otherExpenses = 0;

        for (const row of expenseByCategoryAggs) {
            const classification = row.categoryId
                ? (categoryMap.get(row.categoryId) ?? 'OTHER')
                : 'OTHER';
            const amount = Number(row._sum.amount || 0);

            switch (classification) {
                case 'COMMISSION':
                    commissions += amount;
                    break;
                case 'GUARANTEE':
                    guarantees += amount;
                    operationalExpenses += amount;
                    break;
                case 'RENT':
                case 'SALARY':
                case 'OPERATIONAL':
                    operationalExpenses += amount;
                    break;
                case 'FINANCIAL':
                case 'TAX':
                    operationalExpenses += amount;
                    break;
                default:
                    otherExpenses += amount;
            }
        }

        // ─────────────────────────────────────────────────────────────
        // FASE 3: Ajuste para legados não cobertos (deduplicação leve)
        // ─────────────────────────────────────────────────────────────
        const coveredOS = new Set(coveredOsIds.map(r => r.serviceOrderId).filter(Boolean));

        // Se há pagamentos legados não cobertos, precisamos buscar apenas os não cobertos
        if (legacyPaymentAgg._sum.amount && coveredOS.size > 0) {
            // Buscar apenas pagamentos não cobertos
            const uncoveredPaymentsAgg = await prisma.payment.aggregate({
                where: {
                    serviceOrder: { storeId },
                    createdAt: { gte: start, lte: end },
                    serviceOrderId: { notIn: Array.from(coveredOS) as string[] },
                },
                _sum: { amount: true, feeAmount: true },
            });
            grossRevenue += uncoveredPaymentsAgg._sum.amount ?? 0;
        } else if (legacyPaymentAgg._sum.amount) {
            // Nenhuma OS coberta pelo ledger - usar total
            grossRevenue += legacyPaymentAgg._sum.amount ?? 0;
        }

        // CMV e cálculos finais
        const cmv = salesAgg._sum.costAmount ?? 0;
        // Taxas de cartão: diferença acumulada no ledger
        const cardFees = grossRevenue - ledgerNetRevenue;
        const netRevenue = grossRevenue - cardFees;
        const grossProfit = netRevenue - cmv;
        // netProfit = lucro bruto - todas despesas (totalExpenses já inclui operacional)
        // operationalExpenses é apenas para classificação DRE, não deve ser subtraído novamente
        const netProfit = grossProfit - totalExpenses;
        const operationalProfit = grossProfit - operationalExpenses;
        // ⚠️ Segurança Financeira: Usar aritmética de inteiros para margem
        // MonetaryUtil.calculateMargin retorna valor * 100 (ex: 2550 = 25.50%)
        const margin = MonetaryUtil.calculateMargin(netProfit, grossRevenue);
        const others = otherExpenses;

        return {
            grossRevenue, cardFees, netRevenue, totalExpenses, netProfit, margin,
            pendingReceivables, pendingPayables, cashIn, cashOut,
            cmv, grossProfit, operationalExpenses, operationalProfit, commissions,
            guarantees, others, otherExpenses,
        };
    }

    // ==========================================
    // DASHBOARD — dados reais de OS + transações + caixa
    // ==========================================
    static async getDashboardMetrics(storeId: string, month: string) {
        const [year, monthInt] = month.split('-').map(Number);

        const isClosed = await PeriodService.isPeriodClosed(storeId, monthInt, year);

        if (isClosed) {
            const snapshot = await SnapshotService.getRequiredSnapshot(storeId, monthInt, year);
            const sData = snapshot.data as SnapshotData;
            return {
                month,
                ...sData.finance
            };
        }

        const [start, end] = monthRange(month);
        const raw = await FinanceReportService.getRawConsolidatedData(storeId, start, end);
        return {
            month,
            grossRevenue: raw.grossRevenue,
            cardFees: raw.cardFees,
            netRevenue: raw.netRevenue,
            totalExpenses: raw.totalExpenses,
            netProfit: raw.netProfit,
            margin: raw.margin,
            pendingReceivables: raw.pendingReceivables,
            pendingPayables: raw.pendingPayables,
            cashIn: raw.cashIn,
            cashOut: raw.cashOut,
            cmv: raw.cmv,
            grossProfit: raw.grossProfit,
            operationalExpenses: raw.operationalExpenses,
            operationalProfit: raw.operationalProfit,
        };
    }

    // ==========================================
    // DRE — Demonstrativo de Resultado do Exercício
    // ==========================================
    static async getDreReport(storeId: string, month: string) {
        const [year, monthInt] = month.split('-').map(Number);

        const isClosed = await PeriodService.isPeriodClosed(storeId, monthInt, year);

        if (isClosed) {
            const snapshot = await SnapshotService.getRequiredSnapshot(storeId, monthInt, year);
            const sData = snapshot.data as SnapshotData;
            const raw = sData.finance;

            const composition = [
                { label: 'Fluxo Consolidado', pct: 100, value: raw.grossRevenue, color: 'blue' }
            ];

            return {
                month,
                ...raw,
                // ⚠️ Segurança Financeira: Usar divisão inteira para reserva
                suggestedReserve: MonetaryUtil.calculateSuggestedReserve(raw.netProfit),
                composition,
            };
        }

        const [start, end] = monthRange(month);
        const raw = await FinanceReportService.getRawConsolidatedData(storeId, start, end);

        const composition = [
            { label: 'Fluxo Consolidado', pct: 100, value: raw.grossRevenue, color: 'blue' }
        ];

        return {
            month,
            grossRevenue: raw.grossRevenue,
            cardFees: raw.cardFees,
            cmv: raw.cmv,
            grossProfit: raw.grossProfit,
            operationalExpenses: raw.operationalExpenses,
            operationalProfit: raw.operationalProfit,
            commissions: raw.commissions,
            otherExpenses: raw.otherExpenses,
            guarantees: raw.guarantees,
            others: raw.others,
            netProfit: raw.netProfit,
            margin: raw.margin,
            // ⚠️ Segurança Financeira: Usar divisão inteira para reserva
            suggestedReserve: MonetaryUtil.calculateSuggestedReserve(raw.netProfit),
            composition,
        };
    }


    // ==========================================
    // RECONCILIAÇÃO — pagamentos por cartão
    // ==========================================
    static async getReconciliation(storeId: string, month: string, options: { page?: number; limit?: number } = {}) {
        const page = Math.max(1, options.page || 1);
        const limit = Math.min(200, Math.max(1, options.limit || 50));
        const skip = (page - 1) * limit;
        const [start, end] = monthRange(month);

        const [cardPayments, total] = await Promise.all([
            prisma.payment.findMany({
                where: {
                    serviceOrder: { storeId },
                    createdAt: { gte: start, lte: end },
                    method: { in: ['DEBIT_CARD', 'CREDIT_CARD'] },
                },
                skip,
                take: limit,
                include: {
                    serviceOrder: {
                        where: { storeId },
                        select: {
                            osNumber: true,
                            client: { where: { storeId }, select: { name: true } },
                        },
                    },
                },
                orderBy: { createdAt: 'asc' },
            }),
            prisma.payment.count({
                where: {
                    serviceOrder: { storeId },
                    createdAt: { gte: start, lte: end },
                    method: { in: ['DEBIT_CARD', 'CREDIT_CARD'] },
                },
            }),
        ]);

        const totalGross = cardPayments.reduce((s: number, p: typeof cardPayments[number]) => s + p.amount, 0);
        const totalFees = cardPayments.reduce((s: number, p: typeof cardPayments[number]) => s + (p.feeAmount ?? 0), 0);
        const totalNet = cardPayments.reduce((s: number, p: typeof cardPayments[number]) => s + (p.netAmount ?? p.amount), 0);

        return {
            month,
            items: cardPayments.map((p: typeof cardPayments[number]) => ({
                id: p.id,
                createdAt: p.createdAt,
                method: p.method,
                installments: p.installments,
                grossAmount: p.amount,
                feeAmount: p.feeAmount ?? 0,
                netAmount: p.netAmount ?? p.amount,
                reference: p.serviceOrder
                    ? `OS #${p.serviceOrder.osNumber} — ${p.serviceOrder.client.name}`
                    : 'Outros',
            })),
            summary: { totalGross, totalFees, totalNet, count: cardPayments.length },
            pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
        };
    }
}
