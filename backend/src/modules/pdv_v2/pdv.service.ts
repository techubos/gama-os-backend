import { prisma } from '../../config/database.js';
import { FinancialEngineV2 } from './engine/financial.engine.js';
import { FinancialEngine } from '../../services/financial-engine.js';
import { PdvCalculationResultV2, FinancialEngineV2Input } from './pdv.types.js';
import { AppError } from '../../utils/errors.js';
import { PdvCalculateInput } from './pdv.schemas.js';

export class PdvServiceV2 {
    static async calculate(storeId: string, input: PdvCalculateInput): Promise<PdvCalculationResultV2> {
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

        // ✅ CORRIGIDO: Buscar fees específicos de cada CardMachine do DB
        // (V1 usa CardMachineService.getById — V2 agora também usa)
        const preComputedFees: Record<number, { feeAmount: number; netAmount: number }> = {};

        for (let i = 0; i < input.payments.length; i++) {
            const payment = input.payments[i];
            if (['CREDIT_CARD', 'DEBIT_CARD'].includes(payment.method) && payment.machineId) {
                const machine = await prisma.cardMachine.findFirst({
                    where: { id: payment.machineId, storeId }
                });

                if (!machine) {
                    throw new AppError(`Máquina de cartão ${payment.machineId} não encontrada.`, 400);
                }

                let feePercentage = 0;
                const fixedFee = Number(machine.fixedFee) || 0;

                if (payment.method === 'DEBIT_CARD') {
                    feePercentage = Number(machine.debitFee) || 0;
                } else {
                    // CREDIT_CARD: buscar taxa por parcela
                    const installmentFees = (machine.installmentFees as Record<string, number>) || {};
                    feePercentage = installmentFees[payment.installments?.toString()]
                        || Number(machine.credit1xFee)
                        || 0;
                }

                if (machine.hasAutoAdvance) {
                    feePercentage += Number(machine.advanceFee) || 0;
                }

                // ✅ Usa FinancialEngine.calculateCardFee (mesma lógica do V1)
                const calc = FinancialEngine.calculateCardFee({
                    amount: payment.amount,
                    feePercentage,
                    fixedFee,
                    passFee: payment.passFee || false
                });

                preComputedFees[i] = {
                    feeAmount: calc.feeAmount,
                    netAmount: calc.netAmount
                };
            }
        }

        // Executar motor de cálculo com fees pré-computados
        return FinancialEngineV2.calculate({
            items: input.items,
            payments: input.payments,
            globalDiscountPct: input.discount,
            tradeInValue: input.tradeIn?.value || 0,
            productCosts,
            productsMap,
            preComputedFees
        });
    }
}
