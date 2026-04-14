import { prisma } from '../../config/database.js';
import { AppError, NotFoundError } from '../../utils/errors.js';
import { CreateGoalInput, UpdateGoalInput, SimulateGoalInput } from './goal.schemas.js';
import { AuditService } from '../../services/audit-service.js';
import { Prisma, GoalType } from '@prisma/client';
import { PeriodService } from '../finances/period.service.js';
import { DashboardMetrics, MonthlyHistory, RawPerformanceData, SimulateGoalOutput } from './goal.types.js';
import { cacheService } from '../../services/cache.service.js';
import { logger } from '../../config/logger.js';

export class GoalService {
    static async list(storeId: string, userId?: string) {
        return await prisma.goal.findMany({
            where: {
                storeId,
                isActive: true,
                ...(userId ? { userId } : {})
            },
            take: 100,
            include: { user: { select: { name: true, role: true } } },
            orderBy: { endDate: 'desc' }
        });
    }

    static async getById(storeId: string, id: string) {
        const goal = await prisma.goal.findUnique({
            where: { id, storeId },
            include: { user: { select: { name: true } } }
        });
        if (!goal) throw new NotFoundError('Meta não encontrada');
        return goal;
    }

    static async create(storeId: string, input: CreateGoalInput & { teamId?: string }, adminId: string) {
        if (input.userId && input.teamId) throw new AppError('Uma meta não pode pertencer a um usuário e a um time simultaneamente.', 400);
        
        await PeriodService.validatePeriodOpen(storeId, new Date(input.endDate));

        const goal = await prisma.goal.create({
            data: {
                storeId,
                userId: input.userId || null,
                teamId: input.teamId || null,
                type: input.type,
                period: input.period,
                target: input.target,
                startDate: new Date(input.startDate),
                endDate: new Date(input.endDate),
                rewardAmount: input.rewardAmount || 0,
                rewardTiers: input.rewardTiers ? (input.rewardTiers as any) : Prisma.DbNull,
            }
        });

        await AuditService.log({ storeId, userId: adminId, action: 'CREATE_GOAL', module: 'goals', recordId: goal.id, newData: goal, riskLevel: 'LOW' });
        return goal;
    }

    static async update(storeId: string, id: string, input: UpdateGoalInput, adminId: string) {
        return await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
            // SECURITY: Read inside transaction to prevent TOCTOU race
            const existing = await tx.goal.findUnique({ where: { id, storeId } });
            if (!existing) throw new NotFoundError('Meta não encontrada');

            await PeriodService.validatePeriodOpen(storeId, existing.endDate);
            if (input.endDate) await PeriodService.validatePeriodOpen(storeId, new Date(input.endDate));

            const updateData: any = { ...input };
            if (input.startDate) updateData.startDate = new Date(input.startDate);
            if (input.endDate) updateData.endDate = new Date(input.endDate);

            const goal = await tx.goal.update({
                where: { id, storeId },
                data: updateData
            });
            await AuditService.log({ storeId, userId: adminId, action: 'UPDATE_GOAL', module: 'goals', recordId: goal.id, previousData: existing, newData: goal, riskLevel: 'LOW' });
            return goal;
        });
    }

    public static async getRawPerformanceData(storeId: string, filters: { userId?: string, memberIds?: string[], startDate: Date, endDate: Date }): Promise<RawPerformanceData> {
        try {
            const { userId, memberIds, startDate, endDate } = filters;
            
            // Filtro base para Vendas (sempre COMPLETED)
            const whereSale: any = { storeId, status: 'COMPLETED', createdAt: { gte: startDate, lte: endDate } };
            
            // Filtro para OS Realizado (Pagas - faturamento real confirmando entrada financeira)
            // OBS: Status PAID não existe. Status DELIVERED indica OS concluída e paga.
            const whereOSRealized: any = { 
                storeId, 
                status: 'DELIVERED', // Only count delivered OS as realized (paid)
                paidAmount: { gt: 0 },
                OR: [
                    { deliveredAt: { gte: startDate, lte: endDate } },
                    { updatedAt: { gte: startDate, lte: endDate } } // Fallback para capturar pagamento Recente
                ]
            };

            // Filtro para OS Pipeline (Em andamento, sem pagamento total ainda)
            // Use valid OSStatus values: IN_REPAIR, WAITING_PICKUP, QUALITY_CHECK
            const whereOSPipeline: any = {
                storeId,
                status: { in: ['IN_REPAIR', 'WAITING_PICKUP', 'QUALITY_CHECK'] },
                paidAmount: { lt: 1 }, // Less than 1 means not fully paid
                createdAt: { gte: startDate, lte: endDate }
            };

            // Filtro para Métrica Operacional (Entregue fisicamente)
            const whereOSDelivered: any = {
                storeId,
                status: 'DELIVERED',
                deliveredAt: { gte: startDate, lte: endDate }
            };

            if (userId) { 
                whereSale.sellerId = userId; 
                whereOSRealized.technicianId = userId;
                whereOSPipeline.technicianId = userId;
                whereOSDelivered.technicianId = userId;
            } else if (memberIds && memberIds.length > 0) { 
                whereSale.sellerId = { in: memberIds }; 
                whereOSRealized.technicianId = { in: memberIds };
                whereOSPipeline.technicianId = { in: memberIds };
                whereOSDelivered.technicianId = { in: memberIds };
            }

            const [salesAgg, osRealizedAgg, osPipelineAgg, osDeliveredCount] = await Promise.all([
                prisma.sale.aggregate({ _sum: { netAmount: true, costAmount: true }, _count: { id: true }, where: whereSale }),
                prisma.serviceOrder.aggregate({ _sum: { paidAmount: true, partsCost: true, laborCost: true }, _count: { id: true }, where: whereOSRealized }),
                prisma.serviceOrder.aggregate({ _sum: { totalAmount: true }, where: whereOSPipeline }),
                prisma.serviceOrder.count({ where: whereOSDelivered })
            ]);

            const revenue = Number(salesAgg._sum?.netAmount || 0) + Number(osRealizedAgg._sum?.paidAmount || 0);
            const pipeline = Number(osPipelineAgg._sum?.totalAmount || 0);
            const profit = revenue - (Number(salesAgg._sum?.costAmount || 0) + Number(osRealizedAgg._sum?.partsCost || 0) + Number(osRealizedAgg._sum?.laborCost || 0));
            
            return { 
                revenue, 
                pipeline,
                count: (salesAgg._count?.id || 0) + (osRealizedAgg._count?.id || 0), 
                profit, 
                salesCount: salesAgg._count?.id || 0, 
                osCount: osRealizedAgg._count?.id || 0,
                deliveredCount: osDeliveredCount || 0
            };
        } catch (error) {
            logger.error('[GoalService.getRawPerformanceData] Erro:', error);
            return { revenue: 0, pipeline: 0, count: 0, profit: 0, salesCount: 0, osCount: 0, deliveredCount: 0 };
        }
    }

    static async calculateProgress(storeId: string, id: string) {
        return await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
            const goal = await tx.goal.findUnique({ where: { id, storeId } });
            if (!goal) throw new NotFoundError('Meta não encontrada');
            return await this.coreCalculateProgressWithTx(tx, storeId, goal);
        });
    }

    static async coreCalculateProgressWithTx(tx: Prisma.TransactionClient, storeId: string, goal: any) {
        let memberIds: string[] | undefined = undefined;
        if (goal.teamId) {
            const history = await tx.teamMember.findMany({
                // CORRIGIDO: leftAt deve ser > endDate (saiu depois do fim) para ser elegível no período
                // Original usava gte:start que estava errado — incluía membros que saíram durante o período
                where: { teamId: goal.teamId, createdAt: { lte: goal.endDate }, OR: [{ leftAt: null }, { leftAt: { gt: goal.endDate } }] },
                select: { userId: true },
                take: 500, // SECURITY: hard limit to prevent unbounded query DoS
            });
            memberIds = history.map((m: any) => m.userId);
        }

        const data = await this.getRawPerformanceData(storeId, { userId: goal.userId || undefined, memberIds, startDate: goal.startDate, endDate: goal.endDate });
        let achieved = 0;
        switch (goal.type) {
            case GoalType.REVENUE: achieved = data.revenue; break;
            case GoalType.PROFIT: achieved = data.profit; break;
            case GoalType.SALES_COUNT: achieved = data.count; break;
            case GoalType.MARGIN: achieved = data.revenue > 0 && data.profit > 0 ? (data.profit / data.revenue) * 100 : 0; break;
            case GoalType.TICKET: achieved = data.count > 0 ? data.revenue / data.count : 0; break;
            default: achieved = data.revenue;
        }

        if (Math.round(achieved) !== Math.round(Number(goal.achieved))) {
            const isClosed = await PeriodService.isPeriodClosed(storeId, goal.endDate.getUTCMonth() + 1, goal.endDate.getUTCFullYear());
            if (!isClosed) await tx.goal.update({
                where: { id: goal.id, storeId },
                data: { achieved: Math.round(achieved) }
            });
        }

        const target = Number(goal.target);
        return { 
            goalId: goal.id, 
            type: goal.type, 
            target, 
            achieved, 
            pipeline: data.pipeline,
            deliveredCount: data.deliveredCount,
            percentage: Math.min(target > 0 ? (achieved / target) * 100 : 0, 100), 
            realPercentage: target > 0 ? (achieved / target) * 100 : 0 
        };
    }

    private static parseMonth(monthStr: string) {
        const [year, month] = monthStr.split('-').map(Number);
        return { year, month };
    }

    static async getDashboard(storeId: string): Promise<DashboardMetrics> {
        try {
            const now = new Date();
            const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1, 0, 0, 0, 0));
            const monthEnd = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 0, 23, 59, 59, 999));
            const daysInMonth = monthEnd.getUTCDate();
            const currentDay = now.getUTCDate();

            // PERFORMANCE FIX: Use SQL aggregation instead of loading 5000 records and filtering in JS
            // Batch load all needed data in single query per entity type
            const [salesAgg, osPaidAgg, osDeliveredCount, activeMainGoal] = await Promise.all([
                // Sales aggregation by day using SQL
                prisma.$queryRaw<Array<{ day: number; total: bigint }>>`
                    SELECT EXTRACT(DAY FROM "createdAt") as day, SUM("netAmount") as total
                    FROM "Sale"
                    WHERE "storeId" = ${storeId}
                      AND status = 'COMPLETED'
                      AND "createdAt" >= ${monthStart}
                      AND "createdAt" <= ${monthEnd}
                    GROUP BY EXTRACT(DAY FROM "createdAt")
                `,
                // OS Paid aggregation by day using SQL
                prisma.$queryRaw<Array<{ day: number; total: bigint }>>`
                    SELECT EXTRACT(DAY FROM COALESCE("deliveredAt", "updatedAt")) as day, SUM("paidAmount") as total
                    FROM "ServiceOrder"
                    WHERE "storeId" = ${storeId}
                      AND status = 'DELIVERED'
                      AND "paidAmount" > 0
                      AND ("deliveredAt" >= ${monthStart} AND "deliveredAt" <= ${monthEnd}
                           OR "updatedAt" >= ${monthStart} AND "updatedAt" <= ${monthEnd})
                    GROUP BY EXTRACT(DAY FROM COALESCE("deliveredAt", "updatedAt"))
                `,
                prisma.serviceOrder.count({ where: { storeId, status: 'DELIVERED', deliveredAt: { gte: monthStart, lte: monthEnd } } }),
                prisma.goal.findFirst({ where: { storeId, isActive: true, userId: null, type: 'REVENUE' }, orderBy: { createdAt: 'desc' } })
            ]);

            // Build lookup maps for O(1) access
            const salesMap = new Map(salesAgg.map((s: any) => [Number(s.day), Number(s.total)]));
            const osPaidMap = new Map(osPaidAgg.map((o: any) => [Number(o.day), Number(o.total)]));

            const dailyEvolution = Array.from({ length: daysInMonth }).map((_, i) => {
                const day = i + 1;
                const daySales = Number(salesMap.get(day) ?? 0);
                const dayOs = Number(osPaidMap.get(day) ?? 0);
                return { day, realized: day <= currentDay ? daySales + dayOs : 0, expected: activeMainGoal ? Math.round(Number(activeMainGoal.target) / daysInMonth) : 0 };
            });

            const monthNames = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
            const intervals = [];
            for (let i = 11; i >= 0; i--) {
                const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1));
                intervals.push({ month: d.getUTCMonth() + 1, year: d.getUTCFullYear(), date: d });
            }

            // Use try-catch for PeriodService to prevent cascading failures
            let periodsStatus: any[] = [];
            let snapshots: any[] = [];
            try {
                [periodsStatus, snapshots] = await Promise.all([
                    PeriodService.getPeriodsStatus(storeId, intervals),
                    prisma.monthlySnapshot.findMany({ where: { storeId, OR: intervals.map(i => ({ month: i.month, year: i.year })) }, take: 12 })
                ]);
            } catch (e) {
                logger.error('[GoalService.getDashboard] Erro ao buscar períodos:', e);
            }

            const periodMap = new Map(periodsStatus.map((p: any) => [`${p.year}-${p.month}`, p.status]));
            const snapshotMap = new Map(snapshots.map((s: any) => [`${s.year}-${s.month}`, s]));
            const history12Months: MonthlyHistory[] = [];

            // PERFORMANCE FIX: Batch load 12-month revenue data with single SQL query instead of N+1 queries
            const performanceData = await prisma.$queryRaw<Array<{ month: Date; total: bigint }>>`
                SELECT DATE_TRUNC('month', "createdAt") as month, SUM("netAmount") as total
                FROM "Sale"
                WHERE "storeId" = ${storeId}
                  AND status = 'COMPLETED'
                  AND "createdAt" >= ${new Date(Date.UTC(now.getUTCFullYear() - 1, now.getUTCMonth(), 1))}
                  AND "createdAt" <= ${monthEnd}
                GROUP BY DATE_TRUNC('month', "createdAt")
            `;
            const performanceMap = new Map(performanceData.map((p: any) => [`${new Date(p.month).getUTCFullYear()}-${new Date(p.month).getUTCMonth() + 1}`, Number(p.total)]));

            for (const interval of intervals) {
                const mKey = `${interval.year}-${interval.month}`;
                const isClosed = periodMap.get(mKey) === 'CLOSED';
                const snapshot = snapshotMap.get(mKey);
                let revenue = 0, target = 0;

                if (isClosed && snapshot) {
                    const sData = (snapshot as any).data;
                    revenue = sData?.revenue || 0;
                    const storeGoal = sData?.goalsSummary?.find((g: any) => g.type === 'REVENUE' && !g.userId && !g.teamId);
                    target = storeGoal ? storeGoal.target : 0;
                } else {
                    const isCurrentMonth = interval.month === (now.getUTCMonth() + 1) && interval.year === now.getUTCFullYear();
                    if (isCurrentMonth || !isClosed) {
                        // PERFORMANCE FIX: Use pre-loaded performance map instead of individual query per month
                        revenue = Number(performanceMap.get(mKey) ?? 0) || 0;
                        // Also batch load all goals for this store in the date range to avoid N+1
                        try {
                            const goalsInRange = await prisma.goal.findMany({
                                where: {
                                    storeId,
                                    userId: null,
                                    type: 'REVENUE',
                                    startDate: { lte: new Date(Date.UTC(interval.year, interval.month, 0)) },
                                    endDate: { gte: new Date(Date.UTC(interval.year, interval.month - 1, 1)) }
                                },
                                orderBy: { createdAt: 'desc' },
                                take: 1
                            }).catch(() => []);
                            const oldGoal = goalsInRange[0];
                            target = oldGoal ? Number(oldGoal.target) : (revenue > 0 ? revenue * 1.05 : 10000);
                        } catch (e) {
                            logger.error('[GoalService.getDashboard] Erro ao buscar dados do mês:', { month: interval.month, error: e });
                            revenue = 0;
                            target = 10000;
                        }
                    }
                }
                history12Months.push({ month: monthNames[interval.date.getUTCMonth()], year: interval.year, percentage: Math.round(target > 0 ? (revenue / target) * 100 : 0), fat: revenue, target: Math.round(target) });
            }

            return { monthInfo: { daysInMonth, currentDay, daysLeft: Math.max(0, daysInMonth - currentDay), monthName: monthNames[now.getUTCMonth()], year: now.getUTCFullYear() }, dailyEvolution, history12Months };
        } catch (error) {
            logger.error('[GoalService.getDashboard] Erro crítico:', error);
            // Return safe default to prevent 500
            const now = new Date();
            const daysInMonth = new Date(now.getUTCFullYear(), now.getUTCMonth() + 1, 0).getUTCDate();
            return { 
                monthInfo: { daysInMonth, currentDay: now.getUTCDate(), daysLeft: 0, monthName: 'Erro', year: now.getUTCFullYear() }, 
                dailyEvolution: [], 
                history12Months: [] 
            };
        }
    }

    static async getRanking(storeId: string, month: string) {
        const { year, month: mInt } = this.parseMonth(month);
        if (await PeriodService.isPeriodClosed(storeId, mInt, year)) {
            const { SnapshotService } = await import('../finances/snapshot.service.js');
            const snapshot = await SnapshotService.getRequiredSnapshot(storeId, mInt, year);
            return (snapshot.data as any).individualRanking;
        }
        return await this.coreGetRanking(storeId, month);
    }

    static async coreGetRanking(storeId: string, month: string) {
        try {
            const cacheKey = cacheService.buildCacheKey('goal-ranking', storeId, { month });
            
            const cached = await cacheService.getCache(cacheKey);
            if (cached && Array.isArray(cached)) return cached;

            const start = new Date(month + '-01T00:00:00Z');
            const end = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 0, 23, 59, 59, 999));

            // Limit users to prevent N+1 issues
            const users = await prisma.user.findMany({ 
                where: { storeId, isActive: true, role: { in: ['TECHNICIAN', 'SELLER', 'TECHNICIAN_SELLER', 'MANAGER', 'OWNER'] } }, 
                select: { id: true, name: true, role: true }, 
                take: 50  // Limit to 50 users to prevent performance issues
            });

            if (users.length === 0) return [];

            // PERFORMANCE FIX: Batch load ALL performance data for all users in ONE query
            // Instead of N+1 queries (4 queries per user = 200 queries for 50 users)
            const allUserIds = users.map((u: any) => u.id);

            const [salesData, osRealizedData, osPipelineData, osDeliveredData] = await Promise.all([
                // Sales revenue and count per user (alias sellerId as userId for consistent mapping)
                prisma.$queryRaw<Array<{ userId: string; revenue: bigint; salesCount: bigint }>>`
                    SELECT "sellerId" as "userId",
                        COALESCE(SUM("netAmount"), 0) as revenue,
                        COUNT(*) as "salesCount"
                    FROM "Sale"
                    WHERE "storeId" = ${storeId}
                      AND status = 'COMPLETED'
                      AND "sellerId" IN (${allUserIds})
                      AND "createdAt" >= ${start} AND "createdAt" <= ${end}
                    GROUP BY "sellerId"
                `,
                // OS paid revenue and count per user (technician) - alias to userId for consistent mapping
                prisma.$queryRaw<Array<{ userId: string; revenue: bigint; osCount: bigint }>>`
                    SELECT "technicianId" as "userId",
                        COALESCE(SUM("paidAmount"), 0) as revenue,
                        COUNT(*) as "osCount"
                    FROM "ServiceOrder"
                    WHERE "storeId" = ${storeId}
                      AND status = 'DELIVERED'
                      AND "paidAmount" > 0
                      AND "technicianId" IN (${allUserIds})
                      AND ("deliveredAt" >= ${start} AND "deliveredAt" <= ${end}
                           OR "updatedAt" >= ${start} AND "updatedAt" <= ${end})
                    GROUP BY "technicianId"
                `,
                // OS pipeline total per user (technician) - alias to userId
                prisma.$queryRaw<Array<{ userId: string; pipeline: bigint }>>`
                    SELECT "technicianId" as "userId",
                        COALESCE(SUM("totalAmount"), 0) as pipeline
                    FROM "ServiceOrder"
                    WHERE "storeId" = ${storeId}
                      AND status IN ('IN_REPAIR', 'WAITING_PICKUP', 'QUALITY_CHECK')
                      AND "paidAmount" < 1
                      AND "technicianId" IN (${allUserIds})
                      AND "createdAt" >= ${start} AND "createdAt" <= ${end}
                    GROUP BY "technicianId"
                `,
                // OS delivered count per user (technician) - alias to userId
                prisma.$queryRaw<Array<{ userId: string; deliveredCount: bigint }>>`
                    SELECT "technicianId" as "userId",
                        COUNT(*) as "deliveredCount"
                    FROM "ServiceOrder"
                    WHERE "storeId" = ${storeId}
                      AND status = 'DELIVERED'
                      AND "technicianId" IN (${allUserIds})
                      AND "deliveredAt" >= ${start} AND "deliveredAt" <= ${end}
                    GROUP BY "technicianId"
                `
            ]);

            // Build lookup maps for O(1) access
            const salesMap = new Map(salesData.map((s: any) => [s.userId, { revenue: Number(s.revenue), salesCount: Number(s.salesCount) }]));
            const osRevenueMap = new Map(osRealizedData.map((o: any) => [o.userId, { revenue: Number(o.revenue), osCount: Number(o.osCount) }]));
            const osPipelineMap = new Map(osPipelineData.map((p: any) => [p.userId, { pipeline: Number(p.pipeline) }]));
            const osDeliveredMap = new Map(osDeliveredData.map((d: any) => [d.userId, { deliveredCount: Number(d.deliveredCount) }]));

            // Map all data in memory - O(n) instead of O(n*4 queries)
            const ranking = users.map((user: any) => {
                const salesInfo = salesMap.get(user.id) as { revenue: number; salesCount: number } || { revenue: 0, salesCount: 0 };
                const osInfo = osRevenueMap.get(user.id) as { revenue: number; osCount: number } || { revenue: 0, osCount: 0 };
                const pipelineInfo = osPipelineMap.get(user.id) as { pipeline: number } || { pipeline: 0 };
                const deliveredInfo = osDeliveredMap.get(user.id) as { deliveredCount: number } || { deliveredCount: 0 };

                const revenue = salesInfo.revenue + osInfo.revenue;
                const osCount = osInfo.osCount;
                const salesCount = salesInfo.salesCount;

                return { id: user.id, name: user.name, role: user.role, revenue, osCount, salesCount };
            });
            
            const result = ranking.sort((a: any, b: any) => b.revenue - a.revenue);
            
            // Cache por 60 segundos (dados mudam poco durante o dia)
            // Non-critical: cache failures don't affect user-facing results, only performance
            await cacheService.setCache(cacheKey, result, 60).catch((e: any) => {
                logger.warn('[GoalService] Cache set failed, non-critical', { error: e?.message });
            });
            
            return result;
        } catch (error) {
            logger.error('[GoalService.coreGetRanking] Erro crítico:', error);
            return [];
        }
    }

    static async getTeamRanking(storeId: string, month: string) {
        const { year, month: mInt } = this.parseMonth(month);
        if (await PeriodService.isPeriodClosed(storeId, mInt, year)) {
            const { SnapshotService } = await import('../finances/snapshot.service.js');
            const snapshot = await SnapshotService.getRequiredSnapshot(storeId, mInt, year);
            return (snapshot.data as any).teamRanking;
        }
        return await this.coreGetTeamRanking(storeId, month);
    }

    static async coreGetTeamRanking(storeId: string, month: string) {
        const cacheKey = cacheService.buildCacheKey('goal-team-ranking', storeId, { month });
        
        const cached = await cacheService.getCache(cacheKey);
        if (cached) return cached;

        const start = new Date(month + '-01T00:00:00Z');
        const end = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 0, 23, 59, 59, 999));
        const teams = await prisma.team.findMany({ where: { storeId, isActive: true }, take: 100 });
        const ranking = await Promise.all(teams.map(async (team: any) => {
            const history = await prisma.teamMember.findMany({ where: { teamId: team.id, createdAt: { lte: end }, OR: [{ leftAt: null }, { leftAt: { gt: end } }] }, select: { userId: true }, take: 500 });
            const data = await this.getRawPerformanceData(storeId, { memberIds: history.map((m: any) => m.userId), startDate: start, endDate: end });
            return { id: team.id, name: team.name, revenue: data.revenue, osCount: data.osCount, salesCount: data.salesCount, memberCount: history.length };
        }));
        
        const result = ranking.sort((a: any, b: any) => b.revenue - a.revenue);
        
        // Cache por 60 segundos
        await cacheService.setCache(cacheKey, result, 60);
        
        return result;
    }

    static async getStorePerformance(storeId: string, month: string) {
        try {
            const [year, mon] = month.split('-').map(Number);
            const start = new Date(Date.UTC(year, mon - 1, 1, 0, 0, 0, 0));
            const end = new Date(Date.UTC(year, mon, 0, 23, 59, 59, 999));
            const prevStart = new Date(Date.UTC(year, mon - 2, 1, 0, 0, 0, 0));
            const prevEnd = new Date(Date.UTC(year, mon - 1, 0, 23, 59, 59, 999));
            const [current, previous] = await Promise.all([
                this.getRawPerformanceData(storeId, { startDate: start, endDate: end }),
                this.getRawPerformanceData(storeId, { startDate: prevStart, endDate: prevEnd })
            ]);
            return { currentMonth: current, previousMonth: previous, deltaRevenue: previous.revenue > 0 ? ((current.revenue - previous.revenue) / previous.revenue) * 100 : 0 };
        } catch (error) {
            logger.error('[GoalService.getStorePerformance] Erro:', error);
            return { 
                currentMonth: { revenue: 0, pipeline: 0, count: 0, profit: 0, salesCount: 0, osCount: 0, deliveredCount: 0 },
                previousMonth: { revenue: 0, pipeline: 0, count: 0, profit: 0, salesCount: 0, osCount: 0, deliveredCount: 0 },
                deltaRevenue: 0
            };
        }
    }

    static async simulate(input: SimulateGoalInput): Promise<SimulateGoalOutput> {
        const { lucro, margem, ticket, dias } = input;
        const fat = lucro / ((margem || 1) / 100);
        const os = Math.ceil(fat / (ticket || 1));
        return { fat: Math.round(fat), os, osDia: parseFloat((os / (dias || 1)).toFixed(1)), fatDia: parseFloat((fat / (dias || 1)).toFixed(2)), suggestedTarget: Math.round(fat * 0.95), growthExpected: 5 };
    }

    static async listWithProgress(storeId: string, userId?: string) {
        const goals = await this.list(storeId, userId);
        return this._computeGoalsProgress(storeId, goals);
    }

    static async coreListWithProgress(storeId: string, userId?: string) {
        const goals = await this.list(storeId, userId);
        return this._computeGoalsProgress(storeId, goals);
    }

    /**
     * PERFORMANCE FIX: Batch compute progress for all goals in single pass
     * Previously: N goals = N × (teamMember query + 4× getRawPerformanceData + period query)
     * Now: N goals = 1× batch teamMember query + N× parallel getRawPerformanceData + N× period queries
     * Team member lookups are batched via a pre-built Map (O(1) lookup vs N queries)
     */
    private static async _computeGoalsProgress(storeId: string, goals: any[]) {
        // Step 1: Batch fetch ALL team memberships in single query
        const teamIds = [...new Set(goals.filter((g: any) => g.teamId).map((g: any) => g.teamId))];
        const teamMembersMap = new Map<string, string[]>();

        if (teamIds.length > 0) {
            const allTeamMembers = await prisma.teamMember.findMany({
                where: {
                    teamId: { in: teamIds },
                    createdAt: { lte: new Date() },
                    OR: [{ leftAt: null }, { leftAt: { gt: new Date() } }],
                },
                select: { teamId: true, userId: true },
                take: 1000, // SECURITY: hard limit to prevent unbounded query DoS
            });
            for (const tm of allTeamMembers) {
                if (!teamMembersMap.has(tm.teamId)) teamMembersMap.set(tm.teamId, []);
                teamMembersMap.get(tm.teamId)!.push(tm.userId);
            }
        }

        // Step 2: Build memberIds map for each goal (O(1) lookup)
        const goalMemberIdsMap = new Map<string, string[] | undefined>();
        for (const goal of goals) {
            if (goal.teamId) {
                goalMemberIdsMap.set(goal.id, teamMembersMap.get(goal.teamId) || []);
            } else {
                goalMemberIdsMap.set(goal.id, undefined);
            }
        }

        // Step 3: Batch check all periods (parallel but limited to N queries)
        const uniquePeriods = [...new Set(
            goals.map((g: any) => `${g.endDate.getUTCMonth() + 1}-${g.endDate.getUTCFullYear()}`)
        )];
        const periodClosedMap = new Map<string, boolean>();
        await Promise.all(
            uniquePeriods.map(async (period) => {
                const [month, year] = period.split('-').map(Number);
                const isClosed = await PeriodService.isPeriodClosed(storeId, month, year);
                periodClosedMap.set(period, isClosed);
            })
        );

        // Step 4: Run ALL getRawPerformanceData calls in parallel
        const rawDataPromises = goals.map((goal: any) =>
            this.getRawPerformanceData(storeId, {
                userId: goal.userId || undefined,
                memberIds: goalMemberIdsMap.get(goal.id),
                startDate: goal.startDate,
                endDate: goal.endDate,
            })
        );
        const allRawData = await Promise.all(rawDataPromises);

        // Step 5: Build results without additional DB writes (read-only mode)
        return goals.map((goal: any, idx: number) => {
            const data = allRawData[idx];
            let achieved = 0;
            switch (goal.type) {
                case GoalType.REVENUE: achieved = data.revenue; break;
                case GoalType.PROFIT: achieved = data.profit; break;
                case GoalType.SALES_COUNT: achieved = data.count; break;
                case GoalType.MARGIN: achieved = data.revenue > 0 && data.profit > 0 ? (data.profit / data.revenue) * 100 : 0; break;
                case GoalType.TICKET: achieved = data.count > 0 ? data.revenue / data.count : 0; break;
                default: achieved = data.revenue;
            }

            const target = Number(goal.target);
            return {
                ...goal,
                progress: {
                    goalId: goal.id,
                    type: goal.type,
                    target,
                    achieved,
                    pipeline: data.pipeline,
                    deliveredCount: data.deliveredCount,
                    percentage: Math.min(target > 0 ? (achieved / target) * 100 : 0, 100),
                    realPercentage: target > 0 ? (achieved / target) * 100 : 0,
                },
            };
        });
    }
}
