import { EventBus, SystemEvents } from '../event-bus.js';
import { systemQueue } from '../../queue/queue.js';

// Auditoria para Venda Criada
EventBus.on(SystemEvents.SALE_CREATED, async (data) => {
    try {
        await systemQueue.add(`audit:${SystemEvents.SALE_CREATED}`, data);
    } catch (error) {
        console.error('[AuditListener] Erro ao enfileirar SALE_CREATED:', error);
    }
});

// Auditoria para OS Criada
EventBus.on(SystemEvents.SERVICE_ORDER_CREATED, async (data) => {
    try {
        await systemQueue.add(`audit:${SystemEvents.SERVICE_ORDER_CREATED}`, data);
    } catch (error) {
        console.error('[AuditListener] Erro ao enfileirar SERVICE_ORDER_CREATED:', error);
    }
});

EventBus.on(SystemEvents.SALE_CANCELLED, async (data) => {
    try {
        await systemQueue.add(`audit:${SystemEvents.SALE_CANCELLED}`, data);
    } catch (error) {
        console.error('[AuditListener] Erro ao enfileirar SALE_CANCELLED:', error);
    }
});
