import { prisma } from '../../config/database.js';
import { FinancialEngineV2 } from './engine/financial.engine.js';
import { PdvCalculationResultV2 } from './pdv.types.js';
import { AppError } from '../../utils/errors.js';

export class PdvServiceV2 {
    static async calculate(storeId: string, input: any): Promise<PdvCalculationResultV2> {
        // Buscar custos dos produtos para calcular margem real no backend
        const productIds = input.items
            .filter((i: any) => !i.productId.startsWith('custom-'))
            .map((i: any) => i.productId);

        const products = await prisma.product.findMany({
            where: { id: { in: productIds }, storeId },
            select: { id: true, costPrice: true },
            take: 100
        });

        const productCosts: Record<string, number> = {};
        products.forEach((p: any) => {
            productCosts[p.id] = p.costPrice;
        });

        // Executar motor de cálculo
        return FinancialEngineV2.calculate({
            items: input.items,
            payments: input.payments,
            globalDiscountPct: input.discount,
            tradeInValue: input.tradeIn?.value || 0,
            productCosts
        });
    }
}
