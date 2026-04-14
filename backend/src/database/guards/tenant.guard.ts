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

/**
 * Complete list of tenant-protected models.
 * Any model with storeId field MUST be protected to prevent cross-tenant data access.
 * AUDIT 10x PASS 3: Complete enumeration of all 65+ models with storeId.
 */
const PROTECTED_MODELS = [
    // Core business entities (always protected)
    'PrintConfig', 'User', 'Client', 'ClientInteraction',
    'OSSequence', 'SaleSequence', 'TaskSequence', 'QuoteSequence',

    // Service & Operations
    'ServiceOrder', 'StatusHistory', 'OSPhoto', 'ServiceItem', 'Payment',

    // Financial
    'Sale', 'CashRegister', 'CashMovement', 'Product', 'StockMovement',
    'CardMachine', 'BankAccount', 'CostCenter', 'TransactionCategory',
    'FinancialTransaction', 'FinancialPeriod', 'CommissionRule', 'Commission',
    'CommissionAdjustment',

    // Inventory & Devices
    'DeviceUnit', 'DevicePurchase', 'DeviceTradeIn', 'DeviceDemand',

    // Sales & Quotes
    'Quote', 'QuoteScenario', 'QuoteItem', 'Warranty', 'WarrantyClaim',

    // People & Goals
    'Goal', 'Team', 'TeamMember',

    // Reports
    'SavedReport', 'ReportAlert', 'ScheduledReport',
    'StoreDailyMetric', 'DashboardSnapshot', 'MonthlySnapshot',

    // Community & Marketing
    'Suggestion', 'SuggestionVote', 'SuggestionComment',

    // Growth & Billing
    'TrialLead', 'Subscription', 'AsaasPayment',
    'Coupon', 'Affiliate', 'AffiliateReferral', 'AffiliateCommission',

    // Security & Audit
    'AuditLog', 'SecurityEvent', 'NotificationLog', 'TrialMessageConfig',

    // Session Management
    'RefreshToken', 'PasswordResetToken',

    // Store (root entity — special handling in guard)
    'Store',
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
                        // PASS 1: Portal token lookup — UUID v4 validation required
                        const portalToken = args?.where?.portalToken;
                        const isPortalTokenLookup = model === 'Client' && (
                            operation === 'findFirst' || operation === 'findUnique'
                        ) && portalToken && isValidUUIDv4(portalToken);

                        // PASS 2: Store lookup by ID or slug (registration flow)
                        const isStoreLookupByIdOrSlug = model === 'Store' && (
                            operation === 'findUnique' || operation === 'findFirst'
                        ) && (args?.where?.id || args?.where?.slug);

                        // PASS 3: Store.create for trial registration (root entity)
                        const isStoreCreate = model === 'Store' && operation === 'create';

                        // Log exceptions for audit trail
                        if (isPortalTokenLookup) {
                            logger.warn('TENANT_BYPASS: PortalToken lookup on Client', { model, operation });
                        }
                        if (isStoreLookupByIdOrSlug) {
                            logger.warn('TENANT_BYPASS: Store lookup by ID or slug', { model, operation });
                        }
                        if (isStoreCreate) {
                            logger.warn('TENANT_BYPASS: Store.create for trial registration', { model, operation });
                        }

                        // PASS 4: Comprehensive storeId detection
                        const hasStoreId =
                            args?.where?.storeId ||
                            args?.data?.storeId ||
                            args?.data?.store?.connect?.id ||
                            args?.where?.AND?.some((c: any) => c.storeId) ||
                            (Array.isArray(args?.data) ? args.data.some((d: any) => d.storeId) : false) ||
                            // Compound unique keys and nested objects
                            (args?.where && Object.values(args.where).some(
                                (v: any) => v && typeof v === 'object' && !Array.isArray(v) && v.storeId
                            ));

                        if (!hasStoreId && !isPortalTokenLookup && !isStoreLookupByIdOrSlug && !isStoreCreate) {
                            logger.error(`TENANT_GUARD: Missing storeId in ${model}.${operation}`, {
                                operation,
                                model,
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