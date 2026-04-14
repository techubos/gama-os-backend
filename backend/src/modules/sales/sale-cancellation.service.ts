import { prisma } from '../../config/database.js';
import { AppError, NotFoundError } from '../../utils/errors.js';
import { Prisma } from '@prisma/client';
import { CommissionEngine } from '../../services/commission-engine.js';
import { LifecycleEngine } from '../warranty_engine/engines/lifecycle.engine.js';
import { EventBus, SystemEvents } from '../../events/event-bus.js';

export class SaleCancellationService {
    /**
     * Cancels a sale and reverts all related financial/stock state.
     * SECURITY: Entire operation in transaction to prevent TOCTOU race.
     */
    static async cancel(storeId: string, saleId: string, operatorId: string) {
        return await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
            // SECURITY: Read inside transaction to prevent TOCTOU race
            const sale = await tx.sale.findFirst({
                where: { id: saleId, storeId },
            });

            if (!sale) throw new NotFoundError('Sale');
            if (sale.status === 'CANCELLED') throw new AppError('Sale is already cancelled');

            // 1. Atualizar status da venda
            const updatedSale = await tx.sale.update({
                where: { id: saleId, storeId },
                data: { status: 'CANCELLED' }
            });

            // 2. Movimentação de reversão de estoque
            const items = sale.items as any[];
            for (const item of items) {
                const product = await tx.product.findFirst({
                    where: { id: item.productId, storeId }
                });

                if (product) {
                    // ✅ CRITICAL: Restaurar stock AQUI na transação, não no worker.
                    // O worker só faz safety net — esta é a fonte primária de verdade.
                    if (!product.isOnDemand) {
                        await tx.product.update({
                            where: { id: item.productId, storeId },
                            data: { stock: { increment: item.quantity } }
                        });
                    }

                    await tx.stockMovement.create({
                        data: {
                            storeId,
                            productId: item.productId,
                            type: 'ENTRY',
                            quantity: item.quantity,
                            costPrice: product.costPrice,
                            referenceId: sale.id,
                            reason: `Estorno de Venda #${sale.number}`,
                            operatorId
                        }
                    });
                }
            }

            // 3. Estornar as comissões pendentes vinculadas a esta venda
            await CommissionEngine.cancel(tx as any, storeId, { saleId });

            // 4. Cancelar transações financeiras vinculadas a esta venda
            // CRÍTICO: Sem isso, a receita continua inflada no dashboard mesmo após cancelamento
            await tx.financialTransaction.updateMany({
                where: { saleId, storeId },
                data: { status: 'CANCELLED' },
            });

            // 5. Anotar movimentações de caixa vinculadas como canceladas (status real)
            await tx.cashMovement.updateMany({
                where: { referenceId: saleId, storeId },
                data: { status: 'CANCELLED', reason: `[ESTORNADA] Venda #${sale.number}` },
            });

            // ✅ REVERSÃO DE GARANTIA: Anular garantias vinculadas
            await LifecycleEngine.voidBySale(storeId, saleId);

            // 6. Stock JÁ restaurado no passo 2 (stockMovement ENTRY criado e product.stock incrementado).
            // Mantém EventBus para audit/metrics (que NÃO alteram stock).
            // O worker de stock IGNORA este evento porque o cancelamento JÁ fez o trabalho.
            EventBus.emit(SystemEvents.SALE_CANCELLED, {
                storeId,
                saleId,
                netAmount: Number(sale.netAmount),
                costAmount: Number(sale.costAmount),
                items: sale.items,
                userId: operatorId
            });

            return updatedSale;
        });
    }
}
