import { EventBus, SystemEvents } from '../event-bus.js';
import { systemQueue } from '../../queue/queue.js';
import { cacheService } from '../../services/cache.service.js';

// Reage à Venda Criada
EventBus.on(SystemEvents.SALE_CREATED, async (data) => {
    try {
        await systemQueue.add(`metric:${SystemEvents.SALE_CREATED}`, data);
        await cacheService.invalidateCache(`v1:dashboard-summary:${data.storeId}:*`);
    } catch (error) {
        console.error('[MetricListener] Erro ao enfileirar SALE_CREATED:', error);
    }
});

// Reage à Venda Cancelada
EventBus.on(SystemEvents.SALE_CANCELLED, async (data) => {
    try {
        await systemQueue.add(`metric:${SystemEvents.SALE_CANCELLED}`, data);
        await cacheService.invalidateCache(`v1:dashboard-summary:${data.storeId}:*`);
    } catch (error) {
        console.error('[MetricListener] Erro ao enfileirar SALE_CANCELLED:', error);
    }
});

// Reage à Criação de Ordem de Serviço
EventBus.on(SystemEvents.SERVICE_ORDER_CREATED, async (data) => {
    try {
        await systemQueue.add(`metric:${SystemEvents.SERVICE_ORDER_CREATED}`, data);
        await cacheService.invalidateCache(`v1:dashboard-summary:${data.storeId}:*`);
    } catch (error) {
        console.error('[MetricListener] Erro ao enfileirar SERVICE_ORDER_CREATED:', error);
    }
});

// Reage à Finalização/Entrega de Ordem de Serviço
EventBus.on(SystemEvents.SERVICE_ORDER_DELIVERED, async (data) => {
    try {
        await systemQueue.add(`metric:${SystemEvents.SERVICE_ORDER_DELIVERED}`, data);
        await cacheService.invalidateCache(`v1:dashboard-summary:${data.storeId}:*`);
    } catch (error) {
        console.error('[MetricListener] Erro ao enfileirar SERVICE_ORDER_DELIVERED:', error);
    }
});

// Reage à criação de Transação Financeira Manual
EventBus.on(SystemEvents.FINANCIAL_TRANSACTION_CREATED, async (data) => {
    try {
        await systemQueue.add(`metric:${SystemEvents.FINANCIAL_TRANSACTION_CREATED}`, data);
        await cacheService.invalidateCache(`v1:dashboard-summary:${data.storeId}:*`);
    } catch (error) {
        console.error('[MetricListener] Erro ao enfileirar FINANCIAL_TRANSACTION_CREATED:', error);
    }
});
