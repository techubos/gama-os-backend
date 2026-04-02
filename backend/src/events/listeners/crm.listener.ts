import { EventBus, SystemEvents } from '../event-bus.js';
import { logger } from '../../config/logger.js';
import { prisma } from '../../config/database.js';

/**
 * Listener para eventos relacionados ao CRM e Timeline do Cliente
 */

// 1. Integrar Vendas do PDV na Timeline do Cliente
EventBus.on(SystemEvents.SALE_CREATED, async (data: any) => {
    const { storeId, saleId } = data;

    try {
        // Buscar a venda para pegar o clientId e detalhes
        const sale = await prisma.sale.findUnique({
            where: { id: saleId, storeId },
            select: { 
                clientId: true, 
                number: true, 
                netAmount: true,
                type: true,
                sellerId: true
            }
        });

        // REGRA: Apenas registrar se houver cliente e for venda PDV/MIXED (não converter duplicado de Quote)
        if (sale && sale.clientId && (sale.type === 'PDV' || sale.type === 'MIXED')) {
            // Título amigável para a timeline
            const amountFormatted = (Number(sale.netAmount) / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
            
            await prisma.clientInteraction.create({
                data: {
                    storeId,
                    clientId: sale.clientId,
                    userId: sale.sellerId,
                    type: 'SALE_PDV',
                    content: `Venda Direta #${sale.number} concluída no valor de ${amountFormatted}`,
                }
            });
            
            logger.info('[CRMListener] Interação de venda PDV registrada diretamente no Prisma', { clientId: sale.clientId, saleId });
        }
    } catch (error) {
        logger.error('[CRMListener] Erro ao processar SALE_CREATED para CRM:', error);
    }
});
