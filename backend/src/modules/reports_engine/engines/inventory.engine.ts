import { prisma } from '../../../config/database.js';
import { InventoryOverview } from '../types/reports.types.js';

export class InventoryEngine {
    /**
     * Calcula métricas de inventário.
     */
    static async getInventoryOverview(storeId: string): Promise<InventoryOverview> {
        // 1. Valor total do estoque (Custo vs Venda)
        // Usamos queryRaw para somas decimais precisas se necessário, ou aggregate simples.
        const stats = await prisma.$queryRaw`
            SELECT
                SUM(CAST("costPrice" AS NUMERIC(15,2)) * "stock") as "totalCost",
                SUM(CAST("salePrice" AS NUMERIC(15,2)) * "stock") as "expectedRevenue"
            FROM "Product"
            WHERE "storeId" = ${storeId}
              AND "stock" > 0
        ` as any[];

        const mainStats = stats[0] || { totalCost: 0, expectedRevenue: 0 };

        // 2. Contagens de alertas e totais
        const [lowStockCount, outOfStockCount, totalProducts] = await Promise.all([
            prisma.product.count({
                where: {
                    storeId,
                    stock: { gt: 0, lte: 5 } // Exemplo: estoque baixo <= 5
                }
            }),
            prisma.product.count({
                where: { storeId, stock: { lte: 0 } }
            }),
            prisma.product.count({
                where: { storeId }
            })
        ]);

        const totalCost = Number(mainStats.totalCost || 0) / 100;
        const expectedRevenue = Number(mainStats.expectedRevenue || 0) / 100;
        const profitBasis = expectedRevenue - totalCost;

        return {
            totalCost,
            expectedRevenue,
            lowStockCount,
            outOfStockCount,
            totalProducts,
            estimatedMargin: expectedRevenue > 0 ? (profitBasis / expectedRevenue) * 100 : 0
        };
    }
}
