import { EventBus, SystemEvents } from '../event-bus.js';
import { systemQueue } from '../../queue/queue.js';
import { logger } from '../../config/logger.js';

// PERFORMANCE FIX: Fire-and-forget pattern - handlers never block event emission

// Baixa de estoque após venda confirmada
EventBus.on(SystemEvents.SALE_CREATED, (data) => {
    systemQueue.add(`stock:${SystemEvents.SALE_CREATED}`, data).catch((error) => {
        logger.error('[StockListener] Erro ao enfileirar SALE_CREATED:', error);
    });
});

// Estorno de estoque após venda cancelada
EventBus.on(SystemEvents.SALE_CANCELLED, (data) => {
    systemQueue.add(`stock:${SystemEvents.SALE_CANCELLED}`, data).catch((error) => {
        logger.error('[StockListener] Erro ao enfileirar SALE_CANCELLED:', error);
    });
});
