import { prisma } from '../../config/database.js';
import { FinancialEngineV2 } from './engine/financial.engine.js';
import { PdvCalculationResultV2 } from './pdv.types.js';
import { AppError } from '../../utils/errors.js';

export class PdvServiceV2 {
    static async calculate(storeId: string, input: any): Promise<PdvCalculationResultV2> {
        // Buscar custos E preços dos produtos para calcular margem real E validar preços no backend
        const productIds = input.items
            .filter((i: any) => !i.productId.startsWith('custom-'))
            .map((i: any) => i.productId);

        const products = await prisma.product.findMany({
            where: { id: { in: productIds }, storeId },
            select: { id: true, costPrice: true, salePrice: true },
            take: 100
        });

        const productCosts: Record<string, number> = {};
        const productsMap: Record<string, { salePrice: number; costPrice: number }> = {};
        products.forEach((p: any) => {
            productCosts[p.id] = p.costPrice;
            productsMap[p.id] = { salePrice: p.salePrice, costPrice: p.costPrice };
        });

        // Executar motor de cálculo
        return FinancialEngineV2.calculate({
            items: input.items,
            payments: input.payments,
            globalDiscountPct: input.discount,
            tradeInValue: input.tradeIn?.value || 0,
            productCosts,
            productsMap
        });
    }
}
