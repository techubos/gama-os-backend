import { PrismaClient } from '@prisma/client';
import { prisma } from '../config/database.js';

export class DashboardSnapshotService {
    /**
     * Sincroniza o snapshot do dashboard para uma loja e data específica
     * baseado nos dados da StoreDailyMetric.
     */
    static async syncSnapshot(tx: PrismaClient, storeId: string, date: Date) {
        // Garantir que a data esteja no início do dia UTC
        const snapshotDate = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));

        // Buscar a métrica diária
        const metric = await tx.storeDailyMetric.findUnique({
            where: {
                storeId_date: {
                    storeId,
                    date: snapshotDate
                }
            }
        });

        if (!metric) return;

        // Cálculos para o snapshot
        const revenue = metric.salesRevenue;
        const profit = metric.salesProfit;
        const salesCount = metric.salesCount;

        // Profit Margin (%) - Arredondado para 2 casas decimais para consistência com o banco (Decimal 5,2)
        const profitMargin = revenue > 0 ? Math.round((profit / revenue) * 10000) / 100 : 0;

        // Ticket Médio (Centavos)
        const ticketAverage = salesCount > 0 ? Math.round(revenue / salesCount) : 0;

        // Upsert no DashboardSnapshot
        await tx.dashboardSnapshot.upsert({
            where: {
                storeId_date: {
                    storeId,
                    date: snapshotDate
                }
            },
            update: {
                revenue,
                profit,
                profitMargin,
                salesCount,
                ticketAverage,
                osOpened: metric.osOpened,
                osClosed: metric.osClosed,
                transactionsIn: metric.transactionsIn,
                transactionsOut: metric.transactionsOut,
                updatedAt: new Date()
            },
            create: {
                storeId,
                date: snapshotDate,
                revenue,
                profit,
                profitMargin,
                salesCount,
                ticketAverage,
                osOpened: metric.osOpened,
                osClosed: metric.osClosed,
                transactionsIn: metric.transactionsIn,
                transactionsOut: metric.transactionsOut
            }
        });
    }
}
