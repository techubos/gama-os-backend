import { prisma } from '../../../config/database.js';
import { parseDateRange } from '../utils/date-range.js';
import { SalesOverview } from '../types/reports.types.js';

export class SalesEngine {
    /**
     * Calcula visão geral de vendas com agrupamento diário via DB-Side (DATE_TRUNC).
     */
    static async getSalesOverview(storeId: string, startDate?: string, endDate?: string): Promise<SalesOverview> {
        const { start, end } = parseDateRange(startDate, endDate);

        // 1. Agregações principais (centavos -> reais via query se possível, mas mantemos o padrão centavos/100)
        const summary = await prisma.sale.aggregate({
            where: {
                storeId,
                status: 'COMPLETED',
                createdAt: { gte: start, lte: end }
            },
            _sum: {
                netAmount: true,
                grossAmount: true,
                costAmount: true
            },
            _count: { id: true }
        });

        const totalRevenue = Number(summary._sum.netAmount || 0) / 100;
        const totalSales = summary._count.id;
        const ticketMedio = totalSales > 0 ? totalRevenue / totalSales : 0;

        // 2. Gráfico diário (DATE_TRUNC para Postgres)
        const dailyData: any[] = await prisma.$queryRaw`
            SELECT 
                DATE_TRUNC('day', "createdAt") as date,
                SUM("netAmount")::float as revenue
            FROM "Sale"
            WHERE "storeId" = ${storeId}
              AND "status" = 'COMPLETED'
              AND "createdAt" >= ${start}
              AND "createdAt" <= ${end}
            GROUP BY 1
            ORDER BY 1 ASC
        `;

        // 3. Projeção de impostos (exemplo simples: 6%)
        const taxProjection = totalRevenue * 0.06;

        // 4. Cálculo de Crescimento (Comparando com período anterior equivalente)
        const periodDiff = end.getTime() - start.getTime();
        const prevStart = new Date(start.getTime() - periodDiff);
        const prevEnd = new Date(end.getTime() - periodDiff);

        const prevSummary = await prisma.sale.aggregate({
            where: {
                storeId,
                status: 'COMPLETED',
                createdAt: { gte: prevStart, lte: prevEnd }
            },
            _sum: { netAmount: true }
        });

        const prevRevenue = Number(prevSummary._sum.netAmount || 0) / 100;
        const growth = prevRevenue > 0 ? ((totalRevenue - prevRevenue) / prevRevenue) * 100 : 0;

        return {
            totalRevenue,
            ticketMedio,
            totalSales,
            chartData: dailyData.map(d => ({
                date: d.date.toISOString().split('T')[0],
                revenue: d.revenue / 100
            })),
            growth,
            taxProjection,
            dailyAverage: totalSales > 0 ? totalRevenue / dailyData.length : 0
        };
    }
}
