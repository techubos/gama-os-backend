import { BusinessHealthReport } from '../types/reports.types.js';
import { SalesEngine } from './sales.engine.js';
import { FinancesEngine } from './finances.engine.js';
import { OSEngine } from './os.engine.js';
import { InventoryEngine } from './inventory.engine.js';

export class HealthEngine {
    /**
     * Consolida métricas de saúde do negócio.
     */
    static async getBusinessHealth(storeId: string): Promise<BusinessHealthReport> {
        // Últimos 30 dias para base de comparação
        const now = new Date();
        const start30 = new Date(new Date().setDate(now.getDate() - 30)).toISOString();

        const [sales, finances, os, inventory] = await Promise.all([
            SalesEngine.getSalesOverview(storeId, start30),
            FinancesEngine.getFinancesOverview(storeId, start30),
            OSEngine.getOSStats(storeId, start30),
            InventoryEngine.getInventoryOverview(storeId)
        ]);

        // Cálculo de Score (Lógica simplificada conforme regra de negócio)
        const scores = {
            finance: Math.min(100, Math.max(0, (finances.netBalance / (finances.totalIn || 1)) * 100)),
            ops: os.completionRate,
            commercial: Math.min(100, Math.max(0, (sales.growth + 50))),
            inventory: Math.min(100, Math.max(0, inventory.estimatedMargin)),
            quality: os.completionRate // Fallback para eficiência OS como indicador de qualidade
        };

        const globalScore = Math.round(Object.values(scores).reduce((a, b) => a + b, 0) / 5);

        return {
            global: {
                score: globalScore,
                prevScore: globalScore,
                status: globalScore > 80 ? 'EXCELENTE' : (globalScore > 50 ? 'BOM' : 'ATENÇÃO'),
                description: `Sua empresa opera com ${globalScore}% de eficiência global nos últimos 30 dias.`,
                latency: 0,
                errors: 0
            },
            dimensions: {
                finance: { score: scores.finance, margin: inventory.estimatedMargin, revenue: finances.totalIn, growth: finances.growth, readyValue: finances.netBalance },
                ops: { score: scores.ops, delayRate: 100 - os.completionRate, avgResolutionDays: os.averageTurnaroundDays, totalActive: os.total, delayedCount: os.pending },
                commercial: { score: scores.commercial, conversionRate: os.completionRate / 100, ticketMedio: sales.ticketMedio, growth: sales.growth },
                inventory: { score: scores.inventory, stagnantValue: 0, stockoutCount: inventory.outOfStockCount },
                quality: { score: scores.quality, qualityRate: scores.quality, activeWarranties: 0 }
            },
            alerts: [], // Alerts Section já consome getInsights ou getAlerts separadamente
            projections: {
                expectedRevenue: sales.totalRevenue * (1 + (sales.growth / 100 || 0.1)),
                expectedGrowth: sales.growth
            }
        };
    }
}
