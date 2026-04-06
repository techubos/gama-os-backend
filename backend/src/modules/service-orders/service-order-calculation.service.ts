import {
    CalculateServiceOrderInput,
    CalculatePaymentInput,
} from './service-order.schemas.js';
import { logger } from '../../config/logger.js';

export class ServiceOrderCalculationService {
    /**
     * Gera próximo número de OS para a loja delegando para o SequenceService.
     */
    static async getNextNumber(tx: any, storeId: string): Promise<number> {
        const { SequenceService } = await import('../../services/sequence.service.js');
        return await SequenceService.getNextNumber(tx, storeId, 'OS');
    }

    /**
     * Calcula detalhes de um pagamento (Zero cálculos no front!)
     */
    static async calculatePayment(storeId: string, input: CalculatePaymentInput) {
        // storeId disponível para logging/futura validação de tarifas por loja
        logger.debug(`[calculatePayment] storeId=${storeId} method=${input.method} amount=${input.amount}`);
        const rates: Record<string, number> = {
            CASH: 0,
            PIX: 0.0099,
            DEBIT_CARD: 0.0149,
            CREDIT_CARD: 0.0289,
            INSTALLMENT: 0.0499,
            OTHER: 0,
        };

        const rate = rates[input.method] || 0;
        const fees = Math.round(input.amount * rate);

        let finalAmount = input.amount;
        let netAmount = input.amount - fees;
        let repasse = 0;

        if (input.isRepasse) {
            finalAmount = input.amount + fees;
            netAmount = input.amount;
            repasse = fees;
        }

        return {
            grossAmount: input.amount,
            fees,
            netAmount,
            repasse,
            finalAmount
        };
    }

    /**
     * Calcula totais da OS (Zero cálculos no front!)
     */
    static async calculate(storeId: string, userId: string, input: CalculateServiceOrderInput) {
        let grossAmount = 0;
        let totalCost = 0;
        const processedItems = [];

        // 1. Processar itens de serviço
        if (input.serviceItems && input.serviceItems.length > 0) {
            for (const item of input.serviceItems) {
                const itemTotal = item.price * (item.quantity || 1);
                const itemCost = (item.costPrice || 0) * (item.quantity || 1);

                grossAmount += itemTotal;
                totalCost += itemCost;

                processedItems.push({
                    ...item,
                    subtotal: itemTotal,
                    total: itemTotal
                });
            }
        }

        const fixedGross = (input.laborCost || 0) + (input.partsCost || 0) + (input.additionalCost || 0);
        grossAmount += fixedGross;
        totalCost += (input.partsCost || 0);

        const totalAmount = Math.max(0, grossAmount - input.discount);

        const profit = totalAmount - totalCost;
        const margin = totalAmount > 0 ? (profit / totalAmount) * 100 : 0;
        const markup = totalCost > 0 ? (profit / totalCost) * 100 : 0;

        return {
            items: processedItems,
            grossAmount,
            discount: input.discount,
            totalAmount,
            totalCost,
            profit,
            margin: Math.round(margin),
            markup: Math.round(markup)
        };
    }
}
