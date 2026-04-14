import { prisma } from '../../config/database.js';
import { OSEngine } from '../reports_engine/engines/os.engine.js';
import { FinancesEngine } from '../reports_engine/engines/finances.engine.js';
import { SalesEngine } from '../reports_engine/engines/sales.engine.js';
import { InventoryEngine } from '../reports_engine/engines/inventory.engine.js';

/**
 * TV Mode Engine - Dados otimizados para display em TV/Painel
 *
 * Características:
 * - Dados agregados e de fácil leitura
 * - Atualização em tempo real (cache curto)
 * - Layout otimizado para telas grandes
 * - Múltiplas métricas visíveis simultaneamente
 */
export class TvModeEngine {

    /**
     * Retorna dados consolidados para TV Mode
     * Incluye: Vendas, Financeiro, OS, Estoque
     */
    static async getTvModeData(storeId: string) {
        // 100% UTC — evita drift de timezone em produção
        const now = new Date();
        const startOfDay = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 0, 0, 0, 0));
        const startOfMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1, 0, 0, 0, 0));

        const [
            todaySales,
            monthSales,
            finances,
            osStats,
            inventory,
            recentOS,
        ] = await Promise.all([
            SalesEngine.getSalesOverview(storeId, startOfDay.toISOString(), now.toISOString()),
            SalesEngine.getSalesOverview(storeId, startOfMonth.toISOString(), now.toISOString()),
            FinancesEngine.getFinancesOverview(storeId, startOfMonth.toISOString(), now.toISOString()),
            OSEngine.getOSStats(storeId, startOfMonth.toISOString(), now.toISOString()),
            InventoryEngine.getInventoryOverview(storeId),
            this.getRecentServiceOrders(storeId, 5),
        ]);

        // Engines retornam valores em reais — multiplicar de volta para centavos para o frontend
        // O frontend usa formatCurrency(val/100), então enviamos centavos
        const toCents = (v: number) => Math.round(v * 100);

        return {
            timestamp: now.toISOString(),
            storeId,
            sales: {
                today: {
                    revenue: toCents(todaySales.totalRevenue),
                    ticketMedio: toCents(todaySales.ticketMedio),
                    count: todaySales.totalSales,
                },
                month: {
                    revenue: toCents(monthSales.totalRevenue),
                    ticketMedio: toCents(monthSales.ticketMedio),
                    count: monthSales.totalSales,
                    growth: monthSales.growth,
                },
            },
            finances: {
                month: {
                    totalIn: toCents(finances.totalIn),
                    totalOut: toCents(finances.totalOut),
                    netBalance: toCents(finances.netBalance),
                    growth: finances.growth,
                },
            },
            serviceOrders: {
                month: {
                    total: osStats.total,
                    completed: osStats.completedCount,
                    pending: osStats.pending,
                    completionRate: osStats.completionRate,
                    avgTurnaroundDays: osStats.averageTurnaroundDays,
                },
            },
            inventory: {
                totalCost: inventory.totalCost,
                expectedRevenue: inventory.expectedRevenue,
                lowStockCount: inventory.lowStockCount,
                outOfStockCount: inventory.outOfStockCount,
                totalProducts: inventory.totalProducts,
            },
            recentServiceOrders: recentOS,
        };
    }

    /**
     * Retorna métricas simplificadas para display em tela cheia
     */
    static async getTvModeMetrics(storeId: string) {
        const now = new Date();
        const startOfMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1, 0, 0, 0, 0));

        const [
            monthlySales,
            finances,
            osStats,
        ] = await Promise.all([
            SalesEngine.getSalesOverview(storeId, startOfMonth.toISOString(), now.toISOString()),
            FinancesEngine.getFinancesOverview(storeId, startOfMonth.toISOString(), now.toISOString()),
            OSEngine.getOSStats(storeId, startOfMonth.toISOString(), now.toISOString()),
        ]);

        const toCents = (v: number) => Math.round(v * 100);

        return {
            timestamp: now.toISOString(),
            revenue: toCents(monthlySales.totalRevenue),
            ticketMedio: toCents(monthlySales.ticketMedio),
            totalSales: monthlySales.totalSales,
            totalIn: toCents(finances.totalIn),
            totalOut: toCents(finances.totalOut),
            netBalance: toCents(finances.netBalance),
            osTotal: osStats.total,
            osCompleted: osStats.completedCount,
            osPending: osStats.pending,
            osCompletionRate: osStats.completionRate,
        };
    }

    /**
     * Retorna OS mais recentes para display
     */
    private static async getRecentServiceOrders(storeId: string, limit: number) {
        const os = await prisma.serviceOrder.findMany({
            where: { storeId },
            orderBy: { createdAt: 'desc' },
            take: limit,
            select: {
                id: true,
                osNumber: true,
                status: true,
                totalAmount: true,
                createdAt: true,
                client: {
                    select: { name: true },
                },
                technician: {
                    select: { name: true },
                },
            },
        });

        return os.map((o: typeof os[number]) => ({
            id: o.id,
            osNumber: o.osNumber,
            status: o.status,
            totalAmount: Math.round(Number(o.totalAmount)),
            createdAt: o.createdAt,
            clientName: o.client?.name || 'Cliente',
            technicianName: o.technician?.name || 'Técnico',
        }));
    }
}
