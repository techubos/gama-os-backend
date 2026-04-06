import { EventBus, SystemEvents } from '../event-bus.js';
import { systemQueue } from '../../queue/queue.js';
import { cacheService } from '../../services/cache.service.js';
import { logger } from '../../config/logger.js';

// PERFORMANCE FIX: Fire-and-forget pattern - handlers are truly async and never block
// The queue.add() is already non-blocking but we ensure errors don't propagate upstream

// Reage à Venda Criada
EventBus.on(SystemEvents.SALE_CREATED, (data) => {
    // Fire-and-forget: don't await, just queue and move on
    systemQueue.add(`metric:${SystemEvents.SALE_CREATED}`, data).catch((error) => {
        logger.error('[MetricListener] Erro ao enfileirar SALE_CREATED:', error);
    });
    // Non-blocking cache invalidation - fire separately
    cacheService.invalidateCache(`v1:dashboard-summary:${data.storeId}:*`).catch((error) => {
        logger.error('[MetricListener] Erro ao invalidar cache SALE_CREATED:', error);
    });
});

// Reage à Venda Cancelada
EventBus.on(SystemEvents.SALE_CANCELLED, (data) => {
    systemQueue.add(`metric:${SystemEvents.SALE_CANCELLED}`, data).catch((error) => {
        logger.error('[MetricListener] Erro ao enfileirar SALE_CANCELLED:', error);
    });
    cacheService.invalidateCache(`v1:dashboard-summary:${data.storeId}:*`).catch((error) => {
        logger.error('[MetricListener] Erro ao invalidar cache SALE_CANCELLED:', error);
    });
});

// Reage à Criação de Ordem de Serviço
EventBus.on(SystemEvents.SERVICE_ORDER_CREATED, (data) => {
    systemQueue.add(`metric:${SystemEvents.SERVICE_ORDER_CREATED}`, data).catch((error) => {
        logger.error('[MetricListener] Erro ao enfileirar SERVICE_ORDER_CREATED:', error);
    });
    cacheService.invalidateCache(`v1:dashboard-summary:${data.storeId}:*`).catch((error) => {
        logger.error('[MetricListener] Erro ao invalidar cache SERVICE_ORDER_CREATED:', error);
    });
});

// Reage à Finalização/Entrega de Ordem de Serviço
EventBus.on(SystemEvents.SERVICE_ORDER_DELIVERED, (data) => {
    systemQueue.add(`metric:${SystemEvents.SERVICE_ORDER_DELIVERED}`, data).catch((error) => {
        logger.error('[MetricListener] Erro ao enfileirar SERVICE_ORDER_DELIVERED:', error);
    });
    cacheService.invalidateCache(`v1:dashboard-summary:${data.storeId}:*`).catch((error) => {
        logger.error('[MetricListener] Erro ao invalidar cache SERVICE_ORDER_DELIVERED:', error);
    });
});

// Reage à criação de Transação Financeira Manual
EventBus.on(SystemEvents.FINANCIAL_TRANSACTION_CREATED, (data) => {
    systemQueue.add(`metric:${SystemEvents.FINANCIAL_TRANSACTION_CREATED}`, data).catch((error) => {
        logger.error('[MetricListener] Erro ao enfileirar FINANCIAL_TRANSACTION_CREATED:', error);
    });
    cacheService.invalidateCache(`v1:dashboard-summary:${data.storeId}:*`).catch((error) => {
        logger.error('[MetricListener] Erro ao invalidar cache FINANCIAL_TRANSACTION_CREATED:', error);
    });
});
