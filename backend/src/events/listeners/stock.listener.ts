import { EventBus, SystemEvents } from '../event-bus.js';
import { systemQueue } from '../../queue/queue.js';

// Baixa de estoque após venda confirmada
EventBus.on(SystemEvents.SALE_CREATED, async (data) => {
    try {
        await systemQueue.add(`stock:${SystemEvents.SALE_CREATED}`, data);
    } catch (error) {
        console.error('[StockListener] Erro ao enfileirar SALE_CREATED:', error);
    }
});

// Estorno de estoque após venda cancelada
EventBus.on(SystemEvents.SALE_CANCELLED, async (data) => {
    try {
        await systemQueue.add(`stock:${SystemEvents.SALE_CANCELLED}`, data);
    } catch (error) {
        console.error('[StockListener] Erro ao enfileirar SALE_CANCELLED:', error);
    }
});
