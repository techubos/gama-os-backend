import { prisma } from '../../../config/database.js';

export class MetricsEngine {
    /**
     * DASHBOARD STATS - Agregações nativas Prisma
     */
    static async getDashboardStats(storeId: string, startDate: Date, endDate: Date) {
        // 1. Agregação por Status (Contagem)
        const statusGroups = await prisma.quote.groupBy({
            by: ['status'],
            where: {
                storeId,
                createdAt: { gte: startDate, lte: endDate }
            },
            _count: { _all: true }
        });

        // 2. Agregação de Valores via Scenarios (isRecommended: true)
        const scenarioAggregations = await prisma.quoteScenario.aggregate({
            where: {
                // storeId não existe no QuoteScenario
                isRecommended: true,
                quote: {
                    storeId,
                    createdAt: { gte: startDate, lte: endDate }
                }
            },
            _sum: {
                netAmount: true,
                grossAmount: true
            },
            _avg: {
                netAmount: true
            }
        });

        // 3. Agregação específica para aprovados/convertidos
        const approvedAggregations = await prisma.quoteScenario.aggregate({
            where: {
                // storeId não existe no QuoteScenario
                isRecommended: true,
                quote: {
                    storeId,
                    createdAt: { gte: startDate, lte: endDate },
                    status: { in: ['APPROVED', 'CONVERTED'] }
                }
            },
            _sum: {
                netAmount: true
            }
        });

        // 4. Mapear resultados para o formato esperado
        const totals = {
            quotes: statusGroups.reduce((acc: number, g: typeof statusGroups[number]) => acc + g._count._all, 0),
            approved: statusGroups.find((g: typeof statusGroups[number]) => ['APPROVED', 'CONVERTED'].includes(g.status))?._count._all || 0,
            lost: statusGroups.find((g: typeof statusGroups[number]) => ['REJECTED', 'EXPIRED'].includes(g.status))?._count._all || 0,
            pending: statusGroups.filter((g: typeof statusGroups[number]) => ['DRAFT', 'SENT'].includes(g.status)).reduce((acc: number, g: typeof statusGroups[number]) => acc + g._count._all, 0)
        };

        return {
            period: { start: startDate, end: endDate },
            totals,
            values: {
                totalQuoted: scenarioAggregations._sum.netAmount || 0,
                totalApproved: approvedAggregations._sum.netAmount || 0,
                avgTicket: Math.round(scenarioAggregations._avg.netAmount || 0)
            },
            rates: {
                conversion: totals.quotes > 0 ? Math.round((totals.approved / totals.quotes) * 1000) / 10 : 0
            }
        };
    }

    /**
     * PIPELINE DATA (Kanban) - Otimizado
     */
    static async getPipelineData(storeId: string) {
        const quotes = await prisma.quote.findMany({
            where: {
                storeId,
                status: { in: ['DRAFT', 'SENT', 'APPROVED', 'REJECTED'] }
            },
            include: {
                client: { select: { name: true } },
                scenarios: { where: { isRecommended: true }, take: 1 }
            },
            orderBy: { updatedAt: 'desc' },
            take: 500, // SECURITY: hard limit to prevent unbounded query DoS
        });

        const columns = {
            DRAFT: { id: 'DRAFT', title: 'Rascunho', quotes: [] as any[] },
            SENT: { id: 'SENT', title: 'Enviado', quotes: [] as any[] },
            APPROVED: { id: 'APPROVED', title: 'Aprovado', quotes: [] as any[] },
            REJECTED: { id: 'REJECTED', title: 'Recusado/Perdido', quotes: [] as any[] }
        };

        quotes.forEach((q: typeof quotes[number]) => {
            const status = q.status as keyof typeof columns;
            if (columns[status]) {
                columns[status].quotes.push({
                    id: q.id,
                    number: q.number,
                    clientName: q.client?.name || 'Cliente avulso',
                    device: q.deviceModel || 'Não informado',
                    value: q.scenarios[0]?.netAmount || 0,
                    updatedAt: q.updatedAt
                });
            }
        });

        return Object.values(columns);
    }
}
