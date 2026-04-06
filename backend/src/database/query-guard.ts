import { logger } from '../config/logger.js';
import { AppError } from '../utils/errors.js';
import { slowQueriesTotal } from '../monitoring/metrics.js';
import { metricsService } from '../system/metrics.service.js';
import { SLOW_QUERY_THRESHOLD_GUARD_MS } from '../constants.js';

// Lista de modelos que DEVEM ter isolamento por storeId
const MULTI_TENANT_MODELS = [
    'User',
    'Client',
    'Product',
    'ServiceOrder',
    'Sale',
    'FinancialTransaction',
    'BankAccount',
    'TransactionCategory',
    'CostCenter',
    'StoreDailyMetric',
    'DashboardSnapshot',
    'AuditLog',
    'StockMovement',
    'Task',
    'Quote',
    'ReportAlert',
    'ScheduledReport',
    'CardMachine',
    'CashRegister',
    'CashMovement',
    'CommissionRule',
    'Commission',
    'Goal',
    'Warranty',
    'SavedReport',
    'PrintConfig',
    'QuoteScenario',
    'QuoteItem',
    'WarrantyClaim'
];

/**
 * Lógica do Query Guard para Prisma Extensions
 */
export const queryGuardExtension = {
    query: {
        $allModels: {
            async $allOperations({ model, operation, args, query }: any) {
                // 1. Validar Multi-tenancy obrigatório
                if (MULTI_TENANT_MODELS.includes(model)) {
                    // Ações que exigem filtro de storeId
                    const needsStoreId = ['findMany', 'findFirst', 'findFirstOrThrow', 'findUnique', 'findUniqueOrThrow', 'count', 'aggregate', 'updateMany', 'deleteMany', 'groupBy'];

                    if (needsStoreId.includes(operation)) {
                        const hasStoreId = args?.where?.storeId || args?.where?.AND?.some((c: any) => c.storeId);
                        const isUserLoginQuery = model === 'User' && (operation === 'findFirst' || operation === 'findUnique') && !!args?.where?.email;

                        // findUnique pode usar storeId_id (índice composto), mas geralmente temos storeId no where
                        if (!hasStoreId && operation !== 'findUnique' && operation !== 'findUniqueOrThrow' && !isUserLoginQuery) {
                            metricsService.recordTenantViolation();
                            logger.error(`>>> QUERY GUARD VIOLATION: Model [${model}] Operation [${operation}] CALLED WITHOUT STOREID.`, {
                                model,
                                operation,
                                args: JSON.stringify(args)
                            });
                            throw new AppError(`Acesso negado: Filtro de storeId obrigatório para o modelo ${model}.`, 403, 'QUERY_GUARD_TENANT_VIOLATION');
                        }
                    }
                }

                // 3. Monitoramento de queries lentas
                const start = Date.now();
                const result = await query(args);
                const duration = Date.now() - start;

                if (duration > SLOW_QUERY_THRESHOLD_GUARD_MS) {
                    // Incrementar métrica Prometheus
                    slowQueriesTotal.inc({ model, action: operation });
                    metricsService.recordSlowQuery(model, operation, duration);

                    logger.warn('>>> QUERY GUARD: Slow Query detectada', {
                        model,
                        operation,
                        duration: `${duration}ms`,
                        storeId: args?.where?.storeId
                    });
                }

                return result;
            },
        },
    },
};
