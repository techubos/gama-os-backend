import { prisma } from '../../../config/database.js';

export class ProductLoader {
    /**
     * Carrega produtos em lote e retorna um Map para acesso O(1)
     * Resolve o problema de N+1 queries
     */
    static async loadAsMap(storeId: string, productIds: string[]) {
        if (productIds.length === 0) return new Map();

        const uniqueIds = [...new Set(productIds.filter(id => !!id))];

        const products = await (prisma as any).product.findMany({
            where: {
                id: { in: uniqueIds },
                storeId
            },
            take: 1000
        });

        return new Map(products.map((p: any) => [p.id, p]));
    }
}
