import { prisma } from '../../../config/database.js';
import { PeriodService } from '../../finances/period.service.js';
import { GoalService } from '../../goals/goal.service.js';
import { logger } from '../../../config/logger.js';

export class ExecutiveEngine {
    static async getExecutiveSummary(storeId: string, month: number, year: number) {
        // 1. Determinar Regra de Período (Fechado vs Aberto) - com fallback seguro
        let isClosed = false;
        try {
            isClosed = await PeriodService.isPeriodClosed(storeId, month, year);
        } catch (e) {
            logger.error('Erro ao verificar período fechado, usando padrão ABERTO:', e);
        }

        // 2. Extrair Datas do Mês exato para Filtragem
        const startDate = new Date(year, month - 1, 1);
        const endDate = new Date(year, month, 0, 23, 59, 59, 999);

        // 3. Executar agregações com error handling defensivo
        let salesAgg = { _sum: { netAmount: null, costAmount: null } };
        let osAgg = { _sum: { paidAmount: null, partsCost: null } };
        let activeUsersData: Array<{ baseSalary: number | null }> = [];
        let commissionsAgg = { _sum: { amount: null } };
        let ledgerExpensesAgg = { _sum: { amount: null } };

        try {
            const results = await Promise.all([
                // Vendas (PDV)
                prisma.sale.aggregate({
                    where: { storeId, status: 'COMPLETED', createdAt: { gte: startDate, lte: endDate } },
                    _sum: { netAmount: true, costAmount: true }
                }).catch((e: any) => { logger.error('Erro consulta vendas:', e); return { _sum: { netAmount: null, costAmount: null } }; }),
                // O.S.
                prisma.serviceOrder.aggregate({
                    where: { storeId, status: 'DELIVERED', deliveredAt: { gte: startDate, lte: endDate } },
                    _sum: { paidAmount: true, partsCost: true }
                }).catch((e: any) => { logger.error('Erro consulta OS:', e); return { _sum: { paidAmount: null, partsCost: null } }; }),
                // Salário Fixo Mensal
                prisma.user.findMany({
                    where: { storeId, isActive: true },
                    select: { baseSalary: true }
                }).catch((e: any) => { logger.error('Erro consulta usuários:', e); return []; }),
                // Comissões
                prisma.commission.aggregate({
                    where: { storeId, status: isClosed ? 'PAID' : { in: ['PENDING', 'APPROVED', 'PAID'] }, createdAt: { gte: startDate, lte: endDate } },
                    _sum: { amount: true }
                }).catch((e: any) => { logger.error('Erro consulta comissões:', e); return { _sum: { amount: null } }; }),
                // Despesas Fixas (OpEx)
                prisma.financialTransaction.aggregate({
                    where: { storeId, type: 'OUT', status: 'PAID', paidDate: { gte: startDate, lte: endDate } },
                    _sum: { amount: true }
                }).catch((e: any) => { logger.error('Erro consulta despesas:', e); return { _sum: { amount: null } }; })
            ]);

            salesAgg = results[0];
            osAgg = results[1];
            activeUsersData = results[2];
            commissionsAgg = results[3];
            ledgerExpensesAgg = results[4];
        } catch (e) {
            logger.error('Erro crítico no bloco Promise.all principal:', e);
            // Continua com valores padrão
        }

        const revenueRealized = Number(salesAgg._sum?.netAmount || 0) + Number(osAgg._sum?.paidAmount || 0);
        const cogsRealized = Number(salesAgg._sum?.costAmount || 0) + Number(osAgg._sum?.partsCost || 0);
        const grossMargin = revenueRealized - cogsRealized;

        // Processar dados carregados com segurança
        const fixedSalaryTotal = activeUsersData.reduce((acc: number, user) => acc + (user?.baseSalary || 0), 0);
        const commissionsTotal = Number(commissionsAgg._sum?.amount || 0);
        const fixedExpensesTotal = Number(ledgerExpensesAgg._sum?.amount || 0);

        // 4. PAINEL B: VISÃO EXECUTIVA DE METAS - com error handling robusto
        let activeGoals: any[] = [];
        try {
            activeGoals = await prisma.goal.findMany({
                where: { storeId, type: 'STORE_REVENUE', isActive: true, startDate: { lte: endDate }, endDate: { gte: startDate } },
                orderBy: { createdAt: 'desc' },
                take: 10
            }).catch((e: any) => {
                logger.error('Erro consulta metas:', e);
                return [];
            });
        } catch (e) {
            logger.error('Erro ao buscar metas:', e);
        }

        const globalGoal = activeGoals?.[0];
        let goalsImpact = { hasGlobalGoal: false, globalGoal: null as any };
        let projectedBonusCost = 0;

        if (globalGoal) {
            try {
                // Reaproveita engine preditivo de metas
                const perf = await GoalService.calculateProgress(storeId, globalGoal.id).catch((e: any) => {
                    logger.error('Erro ao calcular progresso da meta:', e);
                    return { percentage: 0, achieved: 0 };
                });
                const isAttaining = perf?.percentage >= 100;
                
                const rewardTotal = Number(globalGoal.rewardAmount || 0);
                projectedBonusCost = isAttaining ? rewardTotal : 0;
                
                const effectiveBonus = isClosed && isAttaining ? rewardTotal : (isClosed ? 0 : projectedBonusCost);

                goalsImpact = {
                    hasGlobalGoal: true,
                    globalGoal: {
                        target: Number(globalGoal.target),
                        current: perf?.achieved || 0,
                        progressPercent: (perf?.percentage > 100 ? 100 : (perf?.percentage || 0)),
                        bonusCost: effectiveBonus,
                        status: isClosed ? (isAttaining ? 'ACHIEVED' : 'FAILED') : (isAttaining ? 'PROJECTED_ACHIEVEMENT' : 'PROJECTED_FAILURE')
                    }
                };
            } catch (e) {
                logger.error('Erro no processamento de metas:', e);
                goalsImpact = { hasGlobalGoal: false, globalGoal: null };
            }
        }

        const laborAndBonusTotal = fixedSalaryTotal + commissionsTotal + (goalsImpact.globalGoal?.bonusCost || 0);
        const netOperationalProfit = grossMargin - laborAndBonusTotal - fixedExpensesTotal;

        // 5. Construção do Contrato Unificado com dados seguros
        return {
            period: {
                month,
                year,
                startDate: startDate.toISOString(),
                endDate: endDate.toISOString()
            },
            isClosed,
            dre: {
                revenue: { value: revenueRealized, type: isClosed ? 'closed' : 'realized' },
                cogs: { value: cogsRealized, type: isClosed ? 'closed' : 'realized' },
                grossMargin: { value: grossMargin, type: isClosed ? 'closed' : 'realized' },
                laborAndBonus: {
                    fixedSalary: { value: fixedSalaryTotal, type: isClosed ? 'closed' : 'projected' },
                    commissions: { value: commissionsTotal, type: isClosed ? 'closed' : 'partial' },
                    bonuses: { value: goalsImpact.globalGoal?.bonusCost || 0, type: isClosed ? 'closed' : 'projected' },
                    total: laborAndBonusTotal
                },
                fixedExpenses: { value: fixedExpensesTotal, type: isClosed ? 'closed' : 'partial' },
                netOperationalProfit: { value: netOperationalProfit, type: isClosed ? 'closed' : 'projected' }
            },
            goalsImpact,
            warnings: [
                !isClosed ? "Valores de folha e bônus estão PROJETADOS para o mês cheio, visando margem conservadora." : null
            ].filter(Boolean)
        };
    }
}
