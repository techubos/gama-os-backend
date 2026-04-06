import { EventBus, SystemEvents } from '../event-bus.js';
import { systemQueue } from '../../queue/queue.js';
import { logger } from '../../config/logger.js';

// PERFORMANCE FIX: Fire-and-forget pattern - handlers never block event emission

// Auditoria para Venda Criada
EventBus.on(SystemEvents.SALE_CREATED, (data) => {
    systemQueue.add(`audit:${SystemEvents.SALE_CREATED}`, data).catch((error) => {
        logger.error('[AuditListener] Erro ao enfileirar SALE_CREATED:', error);
    });
});

// Auditoria para OS Criada
EventBus.on(SystemEvents.SERVICE_ORDER_CREATED, (data) => {
    systemQueue.add(`audit:${SystemEvents.SERVICE_ORDER_CREATED}`, data).catch((error) => {
        logger.error('[AuditListener] Erro ao enfileirar SERVICE_ORDER_CREATED:', error);
    });
});

EventBus.on(SystemEvents.SALE_CANCELLED, (data) => {
    systemQueue.add(`audit:${SystemEvents.SALE_CANCELLED}`, data).catch((error) => {
        logger.error('[AuditListener] Erro ao enfileirar SALE_CANCELLED:', error);
    });
});
