import { prisma } from '../../../config/database.js';
import { TransactionType } from '@prisma/client';
import { parseDateRange } from '../utils/date-range.js';
import { FinancesOverview } from '../types/reports.types.js';

export class FinancesEngine {
    /**
     * Calcula visão geral financeira (Fluxo de Caixa).
     */
    static async getFinancesOverview(storeId: string, startDate?: string, endDate?: string): Promise<FinancesOverview> {
        const { start, end } = parseDateRange(startDate, endDate);

        // Agregações em uma única query ou Promise.all de agregações filtradas
        const [inflow, outflow] = await Promise.all([
            prisma.financialTransaction.aggregate({
                where: {
                    storeId,
                    type: TransactionType.IN,
                    status: 'PAID',
                    paidDate: { gte: start, lte: end }
                },
                _sum: { amount: true }
            }),
            prisma.financialTransaction.aggregate({
                where: {
                    storeId,
                    type: TransactionType.OUT,
                    status: 'PAID',
                    paidDate: { gte: start, lte: end }
                },
                _sum: { amount: true }
            })
        ]);

        const totalIn = Number(inflow._sum.amount || 0) / 100;
        const totalOut = Number(outflow._sum.amount || 0) / 100;
        const netBalance = totalIn - totalOut;

        // Comparação de crescimento (opcional para o dashboard consolidado)
        const periodDiff = end.getTime() - start.getTime();
        const prevStart = new Date(start.getTime() - periodDiff);
        const prevEnd = new Date(end.getTime() - periodDiff);

        const prevInflow = await prisma.financialTransaction.aggregate({
            where: {
                storeId,
                type: TransactionType.IN,
                status: 'PAID',
                paidDate: { gte: prevStart, lte: prevEnd }
            },
            _sum: { amount: true }
        });

        const prevIn = Number(prevInflow._sum.amount || 0) / 100;
        const growth = prevIn > 0 ? ((totalIn - prevIn) / prevIn) * 100 : 0;

        return {
            totalIn,
            totalOut,
            netBalance,
            growth
        };
    }
}
