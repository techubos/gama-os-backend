import { prisma } from '../../config/database.js';
import { logger } from '../../config/logger.js';
import { AuditService } from '../../services/audit-service.js';
import { AppError } from '../../utils/errors.js';
import { Prisma } from '@prisma/client';

export class PeriodService {
    /**
     * Verifica se um período específico está fechado.
     * Método enxuto para evitar carregar toda a lógica financeira.
     */
    static async isPeriodClosed(storeId: string, month: number, year: number): Promise<boolean> {
        const period = await prisma.financialPeriod.findUnique({
            where: {
                storeId_month_year: { storeId, month, year }
            },
            select: { status: true }
        });
        return period?.status === 'CLOSED';
    }

    /**
     * Busca múltiplos períodos de uma vez (Batch query para otimização de dashboard)
     */
    static async getPeriodsStatus(storeId: string, periods: { month: number; year: number }[]) {
        if (periods.length === 0) return [];
        
        return await prisma.financialPeriod.findMany({
            where: {
                storeId,
                OR: periods.map(p => ({ month: p.month, year: p.year }))
            },
            select: {
                month: true,
                year: true,
                status: true
            }
        });
    }

    /**
     * Valida se um período está aberto para operações.
     * @throws AppError 403 se o período estiver fechado.
     */
    static async validatePeriodOpen(storeId: string, date: Date | string) {
        const d = new Date(date);
        const month = d.getUTCMonth() + 1;
        const year = d.getUTCFullYear();

        const period = await prisma.financialPeriod.findUnique({
            where: {
                storeId_month_year: { storeId, month, year }
            },
            select: { status: true }
        });

        if (period && period.status === 'CLOSED') {
            throw new AppError(
                `O período financeiro ${month}/${year} está fechado. Operação não permitida.`,
                403,
                'FINANCIAL_PERIOD_CLOSED'
            );
        }

        if (!period) {
            logger.warn('FINANCIAL_PERIOD_MISSING', {
                storeId,
                month,
                year,
                message: `Operação realizada em período ${month}/${year} que nunca foi aberto`
            });
        }
    }

    // ==========================================
    // PERIOD MANAGEMENT (moved from finance.service.ts)
    // ==========================================

    static async listFinancialPeriods(storeId: string) {
        const [periods, snapshots, bonusAgg] = await Promise.all([
            prisma.financialPeriod.findMany({
                where: { storeId },
                orderBy: [{ year: 'desc' }, { month: 'desc' }],
                take: 24
            }),
            prisma.monthlySnapshot.findMany({
                where: { storeId },
                select: { month: true, year: true },
                orderBy: [{ year: 'desc' }, { month: 'desc' }],
                take: 24
            }),
            prisma.commission.groupBy({
                by: ['period'],
                where: { storeId, goalId: { not: null } },
                _sum: { amount: true },
                _count: true
            })
        ]);

        return periods.map((p: Prisma.FinancialPeriodGetPayload<object>) => {
            const pStr = `${p.year}-${String(p.month).padStart(2, '0')}`;
            const bStats = bonusAgg.find((b: { period: string }) => b.period === pStr);
            return {
                ...p,
                hasSnapshot: snapshots.some((s: { month: number; year: number }) => s.month === p.month && s.year === p.year),
                totalBonuses: bStats?._sum.amount || 0,
                bonusesCount: bStats?._count || 0
            };
        });
    }

    static async closeMonth(storeId: string, month: number, year: number, userId: string) {
        // SECURITY: Role check must be inside transaction to prevent privilege escalation
        return await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
            // Verify role inside transaction
            const user = await tx.user.findUnique({ where: { id: userId, storeId } });
            if (!user || !['SUPER_ADMIN', 'OWNER'].includes(user.role)) {
                throw new AppError('Apenas proprietários ou administradores podem fechar períodos.', 403, 'CLOSE_FORBIDDEN_ROLE');
            }

            // ─────────────────────────────────────────────────────────────
            // BLINDAGEM: Verificar se já está fechado (idempotência)
            // ─────────────────────────────────────────────────────────────
            const existing = await tx.financialPeriod.findUnique({
                where: { storeId_month_year: { storeId, month, year } }
            });
            if (existing?.status === 'CLOSED') {
                throw new AppError(`O período ${month}/${year} já está fechado.`, 409, 'PERIOD_ALREADY_CLOSED');
            }

            logger.info('CAIXA_FECHADO', {
                storeId, month, year, closedBy: userId, timestamp: new Date().toISOString()
            });

            const result = await tx.financialPeriod.upsert({
                where: { storeId_month_year: { storeId, month, year } },
                update: { status: 'CLOSED', closedAt: new Date(), closedBy: userId },
                create: { storeId, month, year, status: 'CLOSED', closedAt: new Date(), closedBy: userId }
            });

            const { SnapshotService } = await import('./snapshot.service.js');
            const snapshot = await SnapshotService.capture(storeId, month, year);

            const { GoalRewardEngine } = await import('../goals/goal-reward.engine.js');
            await GoalRewardEngine.evaluateAndPayGoals(tx, storeId, month, year, snapshot.data);

            await AuditService.log({
                storeId, userId, module: 'FINANCES', action: 'FINANCE_PERIOD_CLOSED',
                recordType: 'FinancialPeriod', recordId: result.id,
                metadata: { month, year, message: `Fechamento do mês ${month}/${year}` },
                riskLevel: 'MEDIUM'
            });

            return result;
        });
    }

    static async openMonth(storeId: string, month: number, year: number, userId: string, reason: string) {
        return await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
            // SECURITY: Role check inside transaction to prevent privilege escalation
            const user = await tx.user.findUnique({ where: { id: userId, storeId } });
            if (!user || !['SUPER_ADMIN', 'OWNER'].includes(user.role)) {
                throw new AppError('Reabertura restrita: Apenas proprietários ou administradores-mor podem reabrir períodos.', 403, 'REOPEN_FORBIDDEN_ROLE');
            }

            // ─────────────────────────────────────────────────────────────
            // BLINDAGEM: Verificar se já está aberto (idempotência)
            // ─────────────────────────────────────────────────────────────
            const existing = await tx.financialPeriod.findUnique({
                where: { storeId_month_year: { storeId, month, year } }
            });
            if (existing?.status === 'OPEN') {
                throw new AppError(`O período ${month}/${year} já está aberto.`, 409, 'PERIOD_ALREADY_OPEN');
            }

            const periodStr = `${year}-${String(month).padStart(2, '0')}`;
            const paidBonuses = await tx.commission.count({
                where: { storeId, period: periodStr, goalId: { not: null }, status: 'PAID' }
            });

            if (paidBonuses > 0) {
                throw new AppError(
                    `Reabertura Bloqueada: O período ${month}/${year} possui pagamentos de comissões/bônus de meta que já foram liquidados.`,
                    422, 'REOPEN_BLOCKED_PAID_BONUSES'
                );
            }

            logger.info('CAIXA_ABERTO', {
                storeId, month, year, openedBy: userId, reason, timestamp: new Date().toISOString()
            });

            const result = await tx.financialPeriod.upsert({
                where: { storeId_month_year: { storeId, month, year } },
                update: { status: 'OPEN', closedAt: null, closedBy: null },
                create: { storeId, month, year, status: 'OPEN', closedAt: null, closedBy: null }
            });

            await tx.monthlySnapshot.deleteMany({ where: { storeId, month, year } });

            const canceledTag = `-CANCELED-${Date.now()}`;
            await tx.commission.updateMany({
                where: { storeId, period: periodStr, goalId: { not: null }, status: 'PENDING' },
                data: { status: 'CANCELLED', period: periodStr + canceledTag }
            });

            await tx.auditLog.create({
                data: {
                    storeId, userId, module: 'FINANCES', action: 'FINANCE_PERIOD_REOPENED',
                    recordType: 'FinancialPeriod', recordId: result.id,
                    metadata: { month, year, reason }
                }
            });

            return result;
        });
    }

    // ==========================================
    // COST CENTER SUMMARY (moved from finance.service.ts)
    // ==========================================
    static async getCostCenterSummary(storeId: string, filters: { startDate?: string; endDate?: string } = {}) {
        const dueDateFilter: { gte?: Date; lte?: Date } = {};
        if (filters.startDate) dueDateFilter.gte = new Date(filters.startDate);
        if (filters.endDate) dueDateFilter.lte = new Date(filters.endDate);

        const [costCenters, centerAggs] = await Promise.all([
            prisma.costCenter.findMany({
                where: { storeId, isActive: true },
                take: 100,
                select: { id: true, name: true, description: true },
                orderBy: { name: 'asc' },
            }),
            prisma.financialTransaction.groupBy({
                by: ['costCenterId'],
                where: {
                    storeId,
                    type: 'OUT',
                    status: 'PAID',
                    ...(Object.keys(dueDateFilter).length > 0 ? { dueDate: dueDateFilter } : {}),
                },
                _sum: { amount: true },
            }),
        ]);

        const totalMap = new Map<string | null, number>();
        let uncategorized = 0;

        for (const row of centerAggs) {
            if (row.costCenterId === null) {
                uncategorized = Number(row._sum.amount || 0);
            } else {
                totalMap.set(row.costCenterId, Number(row._sum.amount || 0));
            }
        }

        const centers = costCenters
            .map((cc: typeof costCenters[number]) => ({
                id: cc.id,
                name: cc.name,
                description: cc.description,
                total: totalMap.get(cc.id) ?? 0,
            }))
            .filter((cc: { total: number }) => cc.total > 0)
            .sort((a: { total: number }, b: { total: number }) => b.total - a.total);

        const grandTotal = centers.reduce((sum: number, c: { total: number }) => sum + c.total, 0);
        const biggest = centers[0] ?? null;

        const centersWithPct = centers.map((c: typeof centers[number]) => ({
            ...c,
            percentage: grandTotal + uncategorized > 0
                ? Math.round(c.total / (grandTotal + uncategorized) * 100)
                : 0,
        }));

        return {
            centers: centersWithPct,
            grandTotal,
            uncategorized,
            totalExpenses: grandTotal + uncategorized,
            biggest: biggest ? {
                ...biggest,
                percentage: grandTotal > 0 ? Math.round(biggest.total / grandTotal * 100) : 0,
            } : null,
            activeCentersCount: costCenters.length,
        };
    }
}
