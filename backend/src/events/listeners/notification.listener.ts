import { EventBus, SystemEvents } from '../event-bus.js';
import { systemQueue } from '../../queue/queue.js';

// Notificação de Venda
EventBus.on(SystemEvents.SALE_CREATED, async (data) => {
    try {
        await systemQueue.add(`notification:${SystemEvents.SALE_CREATED}`, data);
    } catch (error) {
        console.error('[NotificationListener] Erro ao enfileirar SALE_CREATED:', error);
    }
});

// Notificação de OS
EventBus.on(SystemEvents.SERVICE_ORDER_CREATED, async (data) => {
    try {
        await systemQueue.add(`notification:${SystemEvents.SERVICE_ORDER_CREATED}`, data);
    } catch (error) {
        console.error('[NotificationListener] Erro ao enfileirar SERVICE_ORDER_CREATED:', error);
    }
});

EventBus.on(SystemEvents.SERVICE_ORDER_DELIVERED, async (data) => {
    try {
        await systemQueue.add(`notification:${SystemEvents.SERVICE_ORDER_DELIVERED}`, data);
    } catch (error) {
        console.error('[NotificationListener] Erro ao enfileirar SERVICE_ORDER_DELIVERED:', error);
    }
});
