import { PdvItemV2, PdvPaymentV2, PdvCalculationResultV2, FinancialEngineV2Input } from '../pdv.types';
import { MonetaryUtil } from '../../../utils/monetary';

/**
 * Motor Financeiro V2 - Foco em pureza de cálculo e ausência de efeitos colaterais.
 */
export class FinancialEngineV2 {
    static calculate(input: FinancialEngineV2Input): PdvCalculationResultV2 {
        let subtotal = 0;
        let totalCost = 0;
        let totalQty = 0;

        // CRITICAL: Validate tradeInValue cannot be negative (would increase total)
        if (typeof input.tradeInValue !== 'number' || input.tradeInValue < 0) {
            throw new Error(`tradeInValue inválido: ${input.tradeInValue}. Deve ser >= 0.`);
        }

        const itemsDetailed = input.items.map(item => {
            // CRITICAL: Validate unitPrice against server-side salePrice to prevent price manipulation
            if (item.productId.startsWith('custom-')) {
                // ✅ CORRIGIDO: custom items ainda precisam ter preço non-negative e razoável
                if (typeof item.unitPrice !== 'number' || item.unitPrice < 0) {
                    throw new Error(`Preço inválido para item custom "${item.name}": ${item.unitPrice}. Deve ser >= 0.`);
                }
                // ✅ CORRIGIDO: custom items sem DB price validation — aceita price válido
            } else if (input.productsMap) {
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

        // ✅ CORRIGIDO: Cálculo de taxas — usa preComputedFees do CardMachineService se disponível
        // Se não, rejeita (V2 não mais aceita rates hardcoded — isso é responsabilidade de PdvServiceV2)
        let totalFees = 0;
        let paymentsTotal = 0;

        const processedPayments = input.payments.map((p, idx) => {
            paymentsTotal += p.amount;

            // Fees pré-computados pelo PdvServiceV2 usando CardMachineService real
            if (input.preComputedFees && input.preComputedFees[idx] !== undefined) {
                const { feeAmount, netAmount } = input.preComputedFees[idx];
                totalFees += feeAmount;
                return { ...p, feeAmount, netAmount };
            }

            // ⚠️ FALLBACK: Apenas para preview/teste onde não há machineId
            // NUNCA usado em produção — PdvServiceV2 sempre passa preComputedFees
            if (!p.machineId) {
                return { ...p, feeAmount: 0, netAmount: p.amount };
            }

            // Sem preComputedFees e com machineId: não podemos calcular — rejeitar
            throw new Error(`Machine fee not pre-computed for payment ${idx} (machineId: ${p.machineId}). Use PdvServiceV2 which looks up CardMachine fees.`);
        });

        const change = paymentsTotal > total ? paymentsTotal - total : 0;
        // ✅ CORRIGIDO: totalNet = total - fees (amount que a loja recebe líquido)
        // profit = totalNet - totalCost (mesmo cálculo do V1/FinancialEngine)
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
