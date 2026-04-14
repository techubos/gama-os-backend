import { prisma } from '../../config/database.js';
import { logger } from '../../config/logger.js';
import { Prisma } from '@prisma/client';
import { AppError } from '../../utils/errors.js';
import { AuditService } from '../../services/audit-service.js';
import { PayCommissionsInput, CancelCommissionsInput } from './finance.schemas.js';
import { UserCommissionSummary, CommissionsReportResult } from './finance.types.js';

// ==========================================
// HELPERS
// ==========================================

function monthRange(month: string): [Date, Date] {
    if (!month || !/^\d{4}-\d{2}$/.test(month)) {
        throw new Error('Formato de mês inválido. Use YYYY-MM');
    }
    const [year, mon] = month.split('-').map(Number);
    const start = new Date(Date.UTC(year, mon - 1, 1, 0, 0, 0, 0));
    const end = new Date(Date.UTC(year, mon, 0, 23, 59, 59, 999));
    return [start, end];
}

// ==========================================
// FINANCE COMMISSION SERVICE
// ==========================================

export class FinanceCommissionService {
    // ==========================================
    // COMISSÕES — agrupadas por usuário no mês
    // ==========================================
    static async getCommissions(storeId: string, month: string) {
        const [start, end] = monthRange(month);

        type CommissionWithUser = {
            id: string;
            userId: string;
            amount: number;
            status: string;
            goalId: string | null;
            saleId: string | null;
            period: string | null;
            referenceId: string | null;
            user: { name: string };
        };

        const [commissions, auditAlerts]: [CommissionWithUser[], Array<{ recordId: string; metadata: Record<string, unknown> | null }>] = await Promise.all([
            prisma.commission.findMany({
                where: { storeId, createdAt: { gte: start, lte: end } },
                take: 500,
                include: { user: { select: { id: true, name: true } } },
                orderBy: { createdAt: 'desc' },
            }),
            // Buscar alertas críticos de estorno de comissão paga no período
            prisma.auditLog.findMany({
                where: {
                    storeId,
                    action: 'CRITICAL_COMMISSION_REFUND_REQUIRED',
                    createdAt: { gte: start, lte: end }
                },
                select: { recordId: true, userId: true, metadata: true },
                take: 500, // SECURITY: hard limit to prevent unbounded query DoS
            })
        ]);

        // Agrupar por usuário
        const byUser: Record<string, any> = {};

        for (const c of commissions) {
            const uid = c.userId;
            if (!byUser[uid]) {
                byUser[uid] = {
                    userName: c.user.name,
                    userId: uid,
                    total: 0, paid: 0, pending: 0, count: 0,
                    bonusesTotal: 0,
                    bonuses: [],
                    requiresReview: false,
                };
            }

            // Se ainda não estiver marcado para revisão, verificar se esta comissão específica tem alerta
            if (!byUser[uid].requiresReview) {
                const hasCriticalAlert = auditAlerts.some((a) => {
                    const meta = a.metadata as { reference?: { saleId?: string | null } } | null;
                    return a.recordId === c.id || (meta?.reference?.saleId === c.saleId && c.saleId !== null);
                });
                if (hasCriticalAlert) byUser[uid].requiresReview = true;
            }

            if (c.goalId) {
                byUser[uid].bonusesTotal += c.amount;
                byUser[uid].bonuses.push({
                    id: c.id,
                    amount: c.amount,
                    status: c.status,
                    goalType: 'META', // Commission.goalId refers to CommissionRule, not Goal
                    period: c.period || month
                });
            } else {
                byUser[uid].total += c.amount;
                byUser[uid].count += 1;
                if (c.status === 'PAID') byUser[uid].paid += c.amount;
                else byUser[uid].pending += c.amount;
            }
        }

        const items = Object.values(byUser);
        const totalPaid = items.reduce((s, e) => s + e.paid, 0);
        const totalPending = items.reduce((s, e) => s + e.pending, 0);
        const totalAmt = totalPaid + totalPending;
        const totalCount = items.reduce((s, e) => s + e.count, 0);

        const totalBonusesAmt = items.reduce((s, e) => s + e.bonusesTotal, 0);
        const totalBonusesCount = items.reduce((s, e) => s + e.bonuses.length, 0);

        // Ajuste Fase 4X P2: Lista operacional de pendências (flat list)
        const pendingList = commissions
            .filter((c) => c.status === 'PENDING')
            .map((c) => ({
                id: c.id,
                userId: c.userId,
                userName: c.user.name,
                amount: c.amount,
                status: c.status,
                period: c.period || month,
                goalId: c.goalId,
                isGoalBonus: !!c.goalId,
                description: c.goalId
                    ? `Bônus: Meta`
                    : `Comissão: ${c.referenceId || 'Venda/OS'}`
            }));

        return {
            month,
            items,
            totalPaid,
            totalPending,
            totalAmt,
            totalCount,
            totalBonusesAmt,
            totalBonusesCount,
            pendingList
        };
    }

    // ==========================================
    // PAGAMENTO DE COMISSÕES
    // ==========================================
    static async payCommissions(storeId: string, userId: string, data: PayCommissionsInput) {
        // ✅ LOG MVP: Pagar comissão
        logger.info('COMISSAO_PAGA', {
            storeId,
            paidBy: userId,
            accountId: data.accountId,
            employeeIds: data.commissionIds,
            timestamp: new Date().toISOString()
        });

        // Validação da Conta Bancária (Ownership)
        const account = await prisma.bankAccount.findFirst({
            where: { id: data.accountId, storeId, isActive: true }
        });
        if (!account) throw new AppError('Conta bancária inválida ou inativa. Verifique os dados.', 400);

        return prisma.$transaction(async (ptx: Prisma.TransactionClient) => {
            // 1. Lock e Buscar comissões PENDING
            const commissions = await ptx.commission.findMany({
                where: {
                    id: { in: data.commissionIds },
                    storeId,
                    status: 'PENDING'
                }
            });

            if (commissions.length === 0) {
                throw new AppError('Nenhuma comissão VÁLIDA ou PENDENTE encontrada para pagamento.', 400);
            }

            const totalAmount = commissions.reduce((sum: number, c: Prisma.CommissionGetPayload<object>) => sum + c.amount, 0);

            // 2. Criar a Saída Financeira (FinancialTransaction)
            const transaction = await ptx.financialTransaction.create({
                data: {
                    storeId,
                    accountId: data.accountId,
                    categoryId: data.categoryId || null,
                    costCenterId: data.costCenterId || null,
                    type: 'OUT',
                    status: 'PAID',
                    amount: totalAmount,
                    originalAmount: totalAmount,
                    description: `Pagamento de Lote (Comissões/Bônus) - ${commissions.length} registros`,
                    notes: `Comissões integradas: ${commissions.map((c: Prisma.CommissionGetPayload<object>) => c.id).join(', ')}`,
                    dueDate: data.paymentDate ? new Date(data.paymentDate) : new Date(),
                    paidDate: data.paymentDate ? new Date(data.paymentDate) : new Date(),
                }
            });

            // 3. Atualizar Status do Lote (Evita Duplicidade via transação atômica PENDING -> PAID)
            await ptx.commission.updateMany({
                where: { id: { in: commissions.map((c: Prisma.CommissionGetPayload<object>) => c.id) } },
                data: {
                    status: 'PAID',
                    paidAt: new Date()
                }
            });

            // 4. Auditoria de Alta Critícidade
            await AuditService.log({
                storeId,
                userId,
                module: 'FINANCES',
                action: 'COMMISSIONS_PAID',
                recordId: transaction.id,
                recordType: 'CommissionBatch',
                newData: {
                    totalPaid: totalAmount,
                    commissionCount: commissions.length,
                    financialTransactionId: transaction.id
                },
                financialImpactCents: totalAmount,
                riskLevel: 'HIGH'
            });

            return { paidCount: commissions.length, totalAmount, transactionId: transaction.id };
        });
    }

    // ==========================================
    // CANCELAMENTO DE COMISSÕES
    // ==========================================
    static async cancelCommissions(storeId: string, userId: string, data: CancelCommissionsInput) {
        if (!data.reason || data.reason.trim().length < 5) {
            throw new AppError('Justificativa de cancelamento obrigatória (mínimo 5 caracteres).', 400);
        }

        return prisma.$transaction(async (ptx: Prisma.TransactionClient) => {
            // Regra de Negócio: Limitar a estorno de PENDING (Nunca reverter contabilidade PAID na P1)
            const commissions = await ptx.commission.findMany({
                where: {
                    id: { in: data.commissionIds },
                    storeId,
                    status: 'PENDING'
                }
            });

            if (commissions.length === 0) {
                throw new AppError('Nenhuma comissão PENDENTE habilitada para cancelamento foi encontrada.', 400);
            }

            const totalCanceled = commissions.reduce((sum: number, c: Prisma.CommissionGetPayload<object>) => sum + c.amount, 0);

            // Mudança amena de status contábil (Sem deleção física)
            await ptx.commission.updateMany({
                where: { id: { in: commissions.map((c: Prisma.CommissionGetPayload<object>) => c.id) } },
                data: { status: 'CANCELLED' }
            });

            await AuditService.log({
                storeId,
                userId,
                module: 'FINANCES',
                action: 'COMMISSIONS_CANCELED',
                recordId: 'BATCH',
                recordType: 'CommissionBatch',
                newData: {
                    totalCanceled,
                    commissionCount: commissions.length,
                    reason: data.reason
                },
                financialImpactCents: 0,
                riskLevel: 'MEDIUM'
            });

            return { canceledCount: commissions.length, totalAmountCanceled: totalCanceled };
        });
    }

    // ==========================================
    // COMMISSION ADJUSTMENTS (PENDÊNCIAS)
    // ==========================================
    static async getCommissionAdjustments(storeId: string, filters?: { status?: string; userId?: string }) {
        const where: Prisma.CommissionAdjustmentWhereInput = { storeId };

        if (filters?.status) {
            where.status = filters.status as Prisma.EnumCommissionAdjustmentStatusFilter;
        }
        if (filters?.userId) {
            where.userId = filters.userId;
        }

        const adjustments = await prisma.commissionAdjustment.findMany({
            where,
            include: {
                user: { select: { id: true, name: true } },
                commission: { select: { id: true, saleId: true, serviceOrderId: true } },
            },
            orderBy: { createdAt: 'desc' },
            take: 500, // SECURITY: hard limit to prevent unbounded query DoS
        }) as Array<{
            id: string;
            storeId: string;
            commissionId: string;
            userId: string;
            originalAmount: number;
            reason: string;
            referenceId: string | null;
            referenceType: string | null;
            status: string;
            resolutionNote: string | null;
            createdAt: Date;
            createdBy: string | null;
            resolvedAt: Date | null;
            resolvedBy: string | null;
            user: { name: string };
            commission: { saleId: string | null; serviceOrderId: string | null } | null;
        }>;

        // Group by status for summary
        const summary = await prisma.commissionAdjustment.groupBy({
            by: ['status'],
            where: { storeId },
            _count: true,
            _sum: { originalAmount: true },
        });

        return {
            adjustments: adjustments.map((adj) => ({
                id: adj.id,
                storeId: adj.storeId,
                commissionId: adj.commissionId,
                userId: adj.userId,
                userName: adj.user.name,
                originalAmount: adj.originalAmount,
                reason: adj.reason,
                referenceId: adj.referenceId,
                referenceType: adj.referenceType,
                status: adj.status,
                resolutionNote: adj.resolutionNote,
                createdAt: adj.createdAt,
                createdBy: adj.createdBy,
                resolvedAt: adj.resolvedAt,
                resolvedBy: adj.resolvedBy,
                // Include reference details
                saleId: adj.commission?.saleId,
                serviceOrderId: adj.commission?.serviceOrderId,
            })),
            summary: summary.map((s: Prisma.CommissionAdjustmentGroupByOutputType) => ({
                status: s.status,
                count: s._count,
                totalAmount: s._sum?.originalAmount ?? 0,
            })),
        };
    }

    // ==========================================
    // RESOLVE COMMISSION ADJUSTMENT
    // ==========================================
    static async resolveCommissionAdjustment(
        storeId: string,
        userId: string,
        adjustmentId: string,
        resolution: { action: 'ADJUST' | 'DISMISS'; note?: string }) {
        // ✅ LOG MVP: Resolver ajuste de comissão
        logger.info('COMISSAO_AJUSTE_RESOLVIDO', {
            storeId,
            resolvedBy: userId,
            adjustmentId,
            action: resolution.action,
            timestamp: new Date().toISOString()
        });

        return await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
            // SECURITY: Read inside transaction to prevent TOCTOU race
            const adjustment = await tx.commissionAdjustment.findFirst({
                where: { id: adjustmentId, storeId, status: 'PENDING_ADJUSTMENT' },
            });

            if (!adjustment) {
                throw new AppError('Pendente de ajuste não encontrada ou já resolvida', 404, 'ADJUSTMENT_NOT_FOUND');
            }

            const newStatus = resolution.action === 'ADJUST' ? 'ADJUSTED' : 'DISMISSED';

            // Update the adjustment
            const updated = await tx.commissionAdjustment.update({
                where: { id: adjustmentId },
                data: {
                    status: newStatus,
                    resolutionNote: resolution.note || null,
                    resolvedAt: new Date(),
                    resolvedBy: userId,
                },
            });

            // If ADJUST action, cancel the original commission
            if (resolution.action === 'ADJUST') {
                await tx.commission.update({
                    where: { id: adjustment.commissionId },
                    data: { status: 'CANCELLED' },
                });
            } else {
                // If DISMISS action, restore commission to PENDING (adjustment was invalid — commission resumes workflow)
                await tx.commission.update({
                    where: { id: adjustment.commissionId },
                    data: { status: 'PENDING' },
                });
            }

            // Log the action to audit
            const { AuditService } = await import('../../services/audit-service.js');
            await AuditService.log({
                storeId,
                userId,
                action: resolution.action === 'ADJUST'
                    ? 'COMMISSION_ADJUSTMENT_EXECUTED'
                    : 'COMMISSION_ADJUSTMENT_DISMISSED',
                module: 'commissions',
                recordId: adjustmentId,
                previousData: { status: 'PENDING_ADJUSTMENT' },
                newData: {
                    status: newStatus,
                    note: resolution.note,
                    originalAmount: adjustment.originalAmount,
                    commissionId: adjustment.commissionId,
                },
                riskLevel: 'MEDIUM',
            });

            return updated;
        });
    }
}
