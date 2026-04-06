import { logger } from '../../config/logger.js';
import { AppError } from '../../utils/errors.js';
import { validate as uuidValidate, version as uuidVersion } from 'uuid';

/**
 * Validates that a string is a UUID v4 (cryptographically random).
 * Portal tokens MUST be cryptographically random UUIDs to prevent guessing.
 */
function isValidUUIDv4(token: string): boolean {
    return uuidValidate(token) && uuidVersion(token) === 4;
}

const PROTECTED_MODELS = [
    'PrintConfig', 'User', 'Client', 'OSSequence', 'SaleSequence',
    'ServiceOrder', 'AuditLog', 'Sale', 'CashRegister', 'CashMovement',
    'Product', 'StockMovement', 'CardMachine', 'BankAccount', 'CostCenter',
    'TransactionCategory', 'FinancialTransaction', 'CommissionRule', 'Commission',
    'Goal', 'Warranty', 'WarrantyClaim', 'Quote', 'Task', 'QuoteSequence',
    'TaskSequence', 'SavedReport', 'ReportAlert', 'ScheduledReport',
    'StoreDailyMetric', 'DashboardSnapshot', 'MonthlySnapshot',
    'Suggestion', 'SuggestionVote', 'SuggestionComment', 'Store',
    // Hardening: Adicionando sub-modelos e modelos auxiliares identificados no schema
    'OSPhoto', 'Payment', 'ServiceItem', 'StatusHistory', 'FinancialPeriod',
    'QuoteScenario', 'QuoteItem', 'RefreshToken'
];

export const tenantGuard = {
    query: {
        $allModels: {
            async $allOperations({ model, operation, args, query }: any) {
                if (PROTECTED_MODELS.includes(model)) {
                    const needsStoreId = [
                        'findMany', 'findFirst', 'findFirstOrThrow', 'findUnique', 'findUniqueOrThrow',
                        'count', 'aggregate', 'groupBy', 'updateMany', 'deleteMany', 'update', 'delete',
                        'create', 'createMany', 'upsert'
                    ];

                    if (needsStoreId.includes(operation)) {
                        // Verifica storeId em múltiplos patterns:
                        // 1. where.storeId (direto)
                        // 2. data.storeId (create/update)
                        // 3. where.AND[].storeId (AND array)
                        // 4. data[].storeId (createMany)
                        // 5. Compound unique keys: where.storeId_xxx.storeId (Prisma compound unique syntax)
                        // 6. Exceção para portalToken (rotas públicas de portal do cliente)
                        // MID-1 SECURITY: Portal tokens MUST be cryptographically random UUIDs
                        // Lookup is only allowed if portalToken is a valid UUID v4 format
                        const portalToken = args?.where?.portalToken;
                        const isPortalTokenLookup = model === 'Client' && (
                            operation === 'findFirst' || operation === 'findUnique'
                        ) && portalToken && isValidUUIDv4(portalToken);

                        // Exceção para Store: Store é a entidade raiz (não tem storeId pai)
                        // Permite lookup por ID primário ou slug (para validação única durante registro)
                        const isStoreLookupByIdOrSlug = model === 'Store' && (
                            operation === 'findUnique' || operation === 'findFirst'
                        ) && (args?.where?.id || args?.where?.slug);

                        // Exceção para Store.create: Trial registration cria Store sem storeId
                        // pois é a primeira entidade (raiz) sendo criada
                        const isStoreCreate = model === 'Store' && operation === 'create';

                        if (isPortalTokenLookup) {
                            logger.warn('TENANT_BYPASS: PortalToken lookup on Client', {
                                model, operation
                            });
                        }
                        if (isStoreLookupByIdOrSlug) {
                            logger.warn('TENANT_BYPASS: Store lookup by ID or slug', {
                                model, operation
                            });
                        }
                        if (isStoreCreate) {
                            logger.warn('TENANT_BYPASS: Store.create for trial registration', {
                                model, operation
                            });
                        }

                        const hasStoreId =
                            args?.where?.storeId ||
                            args?.data?.storeId ||
                            args?.data?.store?.connect?.id || // ✅ Suporte para relação no create/update
                            args?.where?.AND?.some((c: any) => c.storeId) ||
                            (Array.isArray(args?.data) ? args.data.some((d: any) => d.storeId) : false) ||
                            // Compound unique keys: percorre todos os valores do where
                            // procurando objetos que contenham storeId internamente
                            (args?.where && Object.values(args.where).some(
                                (v: any) => v && typeof v === 'object' && !Array.isArray(v) && v.storeId
                            ));

                        if (!hasStoreId && !isPortalTokenLookup && !isStoreLookupByIdOrSlug && !isStoreCreate) {
                            logger.error(`TENANT_GUARD: Missing storeId in ${model}.${operation}`, {
                                operation,
                                model,
                                // Não logar sensitive data se existir, mas logar as chaves
                                argKeys: args ? Object.keys(args) : 'none'
                            });
                            throw new AppError(`TENANT_GUARD: Missing storeId in ${model}.${operation}`, 403, 'TENANT_GUARD_VIOLATION');
                        }
                    }
                }
                return query(args);
            },
        },
    },
};
