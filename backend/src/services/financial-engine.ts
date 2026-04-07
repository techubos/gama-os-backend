import { Decimal } from '@prisma/client/runtime/library';
import { MonetaryUtil } from '../utils/monetary';

export interface FinancialMetrics {
    profit: number;
    margin: number;
    markup: number;
}

/**
 * Motor Financeiro Central — O Único Dono da Verdade para Cálculos.
 * NUNCA realize cálculos financeiros no frontend.
 */
export class FinancialEngine {
    /**
     * Calcula métricas básicas de um item (Lucro, Margem, Markup).
     * 
     * Profit = Sale - Cost
     * Margin = (Profit / Sale) * 100
     * Markup = (Profit / Cost) * 100
     */
    static calculateProductMetrics(salePrice: number | Decimal, costPrice: number | Decimal): FinancialMetrics {
        // Garantindo que convertemos o input (Decimal do Prisma ou Number) em inteiro limpo (sempre processado em centavos)
        // CRÍTICO: Não usar Math.max(0,...) - valores negativos são VÁLIDOS (produtos vendidos亏本, promoções)
        // Math.max(0,...) corrompia dados financeiros convertendo prejuízos em 0
        const sale = MonetaryUtil.floorCents(typeof salePrice === 'number' ? salePrice : Number(salePrice));
        const cost = MonetaryUtil.floorCents(typeof costPrice === 'number' ? costPrice : Number(costPrice));

        if (isNaN(sale) || isNaN(cost)) {
            return { profit: 0, margin: 0, markup: 0 };
        }

        const profit = sale - cost;

        // Margem e markup nativamente expressas em porcentagem inteira/escalada, 
        // mas aqui vamos garantir que se retornem valores decimais SEGUROS se necessários (ex: 25.5 -> 2550 para centavos ou preservar decimal sem toFixed string)
        // Como o BD usa Decimal/Float para essas métricas percentuais, arredondamentos puros de 2 casas:
        const margin = sale > 0 ? MonetaryUtil.roundCents((profit / sale) * 10000) / 100 : 0;
        const markup = cost > 0 ? MonetaryUtil.roundCents((profit / cost) * 10000) / 100 : 0;

        return {
            profit: MonetaryUtil.roundCents(profit),
            margin: isFinite(margin) ? margin : 0,
            markup: isFinite(markup) ? markup : 0
        };
    }

    /**
     * Calcula o valor de um desconto baseado em porcentagem.
     * Sempre retorna em centavos (inteiro).
     */
    static calculateDiscount(amount: number, percentage: number): number {
        if (percentage <= 0) return 0;
        if (percentage >= 100) return amount;
        return MonetaryUtil.roundCents(amount * (percentage / 100));
    }

    /**
     * Calcula o valor das parcelas.
     * Garante que a soma das parcelas seja igual ao total (ajuste na última parcela se necessário).
     */
    static calculateInstallments(total: number, count: number): number[] {
        if (count <= 1) return [total];

        const installmentValue = MonetaryUtil.floorCents(total / count);
        const installments = Array(count).fill(installmentValue);

        // Ajuste de centavos na última parcela
        const diff = total - (installmentValue * count);
        if (diff !== 0) {
            installments[count - 1] += diff;
        }

        return installments;
    }

    /**
     * Calcula taxa de cartão.
     * Se passFee for true, o valor bruto (gross) é aumentado para que o líquido (net) seja o valor original.
     * Se passFee for false, o valor bruto é o valor original e a taxa é descontada.
     */
    static calculateCardFee(params: {
        amount: number;
        feePercentage: number;
        fixedFee: number;
        passFee: boolean;
    }) {
        const amount = Math.max(0, Number(params.amount) || 0);
        const feePercentage = Math.max(0, Math.min(100, Number(params.feePercentage) || 0));
        const fixedFee = Math.max(0, Number(params.fixedFee) || 0);
        const { passFee } = params;

        if (passFee) {
            // gross = (net + fixed) / (1 - %/100)
            const divisor = (1 - feePercentage / 100);

            // Guarda contra divisão por zero (taxa de 100%)
            if (divisor <= 0) {
                return {
                    grossAmount: amount + fixedFee,
                    feeAmount: 0,
                    netAmount: amount
                };
            }

            const grossAmount = MonetaryUtil.ceilCents((amount + fixedFee) / divisor);
            const feeAmount = grossAmount - amount;

            return {
                grossAmount: isNaN(grossAmount) ? amount : grossAmount,
                feeAmount: isNaN(feeAmount) ? 0 : feeAmount,
                netAmount: amount
            };
        } else {
            // fee = (gross * %) + fixed
            const feeAmount = MonetaryUtil.roundCents((amount * feePercentage) / 100) + fixedFee;
            const netAmount = amount - feeAmount;

            return {
                grossAmount: amount,
                feeAmount: isNaN(feeAmount) ? 0 : feeAmount,
                netAmount: isNaN(netAmount) ? amount : netAmount
            };
        }
    }
}
