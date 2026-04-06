import { PdvItemV2, PdvPaymentV2, PdvCalculationResultV2 } from '../pdv.types';
import { MonetaryUtil } from '../../../utils/monetary';

/**
 * Motor Financeiro V2 - Foco em pureza de cálculo e ausência de efeitos colaterais.
 */
export class FinancialEngineV2 {
    static calculate(input: {
        items: PdvItemV2[],
        payments: PdvPaymentV2[],
        globalDiscountPct: number,
        tradeInValue: number,
        productCosts: Record<string, number>,
        productsMap?: Record<string, { salePrice: number; costPrice: number }>
    }): PdvCalculationResultV2 {
        let subtotal = 0;
        let totalCost = 0;
        let totalQty = 0;

        const itemsDetailed = input.items.map(item => {
            // CRITICAL: Validate unitPrice against server-side salePrice to prevent price manipulation
            if (!item.productId.startsWith('custom-') && input.productsMap) {
                const dbProduct = input.productsMap[item.productId];
                if (!dbProduct) throw new Error(`Product ${item.productId} not found`);
                if (item.unitPrice !== dbProduct.salePrice) {
                    throw new Error(`Price manipulation detected for product ${item.productId}`);
                }
            }

            const itemSubtotal = item.unitPrice * item.quantity;
            const itemDiscount = MonetaryUtil.roundCents(itemSubtotal * (item.discount / 100));
            const itemTotal = itemSubtotal - itemDiscount;
            const cost = input.productCosts[item.productId] || 0;

            subtotal += itemSubtotal;
            totalCost += (cost * item.quantity);
            totalQty += item.quantity;

            return {
                ...item,
                subtotal: itemSubtotal,
                total: itemTotal
            };
        });

        const totalOfItems = itemsDetailed.reduce((acc, item) => acc + item.total, 0);
        const discountValue = MonetaryUtil.roundCents(totalOfItems * (input.globalDiscountPct / 100));
        const totalAfterDiscount = totalOfItems - discountValue - input.tradeInValue;
        const total = Math.max(0, totalAfterDiscount);

        // ✅ BUG-03: Cálculo de taxas por método de pagamento
        let totalFees = 0;
        let paymentsTotal = 0;

        const processedPayments = input.payments.map(p => {
            paymentsTotal += p.amount;
            
            // Simulação simplificada de taxas se passFee for false (descontado do lojista)
            // Se passFee for true, o amount já deveria vir acrescido do front ou ser ajustado aqui.
            // Por padrão o V2 assume que o front envia o amount BRUTO.
            let feeAmount = 0;
            if (p.method === 'DEBIT_CARD') feeAmount = MonetaryUtil.roundCents(p.amount * 0.019); // 1.9% default
            if (p.method === 'CREDIT_CARD') feeAmount = MonetaryUtil.roundCents(p.amount * 0.035); // 3.5% default
            
            totalFees += feeAmount;
            return { ...p, feeAmount };
        });

        const change = paymentsTotal > total ? paymentsTotal - total : 0;
        const totalNet = total - totalFees;

        const profit = totalNet - totalCost;
        const margin = totalNet > 0 ? (profit / totalNet) * 100 : 0;

        return {
            subtotal,
            discountValue,
            total,
            totalQty,
            paymentsTotal,
            totalFees,
            change,
            profit,
            margin,
            itemsDetailed
        };
    }
}
