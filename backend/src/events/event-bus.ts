import { EventEmitter } from 'events';

class AppEventBus extends EventEmitter { }

export const EventBus = new AppEventBus();

// Definindo os eventos principais do sistema como constantes para evitar typos
export const SystemEvents = {
    SALE_CREATED: 'SALE_CREATED',
    SALE_CANCELLED: 'SALE_CANCELLED',
    SERVICE_ORDER_CREATED: 'SERVICE_ORDER_CREATED',
    SERVICE_ORDER_DELIVERED: 'SERVICE_ORDER_DELIVERED',
    FINANCIAL_TRANSACTION_CREATED: 'FINANCIAL_TRANSACTION_CREATED',
} as const;
