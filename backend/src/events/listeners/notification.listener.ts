import { EventBus, SystemEvents } from '../event-bus.js';
import { systemQueue } from '../../queue/queue.js';
import { logger } from '../../config/logger.js';

// PERFORMANCE FIX: Fire-and-forget pattern - handlers never block event emission

// Notificação de Venda
EventBus.on(SystemEvents.SALE_CREATED, (data) => {
    systemQueue.add(`notification:${SystemEvents.SALE_CREATED}`, data).catch((error) => {
        logger.error('[NotificationListener] Erro ao enfileirar SALE_CREATED:', error);
    });
});

// Notificação de OS
EventBus.on(SystemEvents.SERVICE_ORDER_CREATED, (data) => {
    systemQueue.add(`notification:${SystemEvents.SERVICE_ORDER_CREATED}`, data).catch((error) => {
        logger.error('[NotificationListener] Erro ao enfileirar SERVICE_ORDER_CREATED:', error);
    });
});

EventBus.on(SystemEvents.SERVICE_ORDER_DELIVERED, (data) => {
    systemQueue.add(`notification:${SystemEvents.SERVICE_ORDER_DELIVERED}`, data).catch((error) => {
        logger.error('[NotificationListener] Erro ao enfileirar SERVICE_ORDER_DELIVERED:', error);
    });
});
