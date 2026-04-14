import { prisma } from '../../../config/database.js';
import { logger } from '../../../config/logger.js';

export class ProductLoader {
    /**
     * Carrega produtos em lote e retorna um Map para acesso O(1)
     * Resolve o problema de N+1 queries
     */
    static async loadAsMap(storeId: string, productIds: string[]) {
        if (productIds.length === 0) return new Map();

        const uniqueIds = [...new Set(productIds.filter(id => !!id))];

        if (uniqueIds.length > 1000) {
            logger.warn(`[ProductLoader] ProductIds(${uniqueIds.length}) exceeds 1000 limit, truncating`, { storeId });
        }

        const products = await (prisma as any).product.findMany({
            where: {
                id: { in: uniqueIds },
                storeId
            },
            take: 1000
        });

        if (products.length < uniqueIds.length) {
            logger.warn(`[ProductLoader] Loaded ${products.length}/${uniqueIds.length} products - possible data inconsistency`, { storeId });
        }

        return new Map(products.map((p: any) => [p.id, p]));
    }
}
