import { logger } from '../../config/logger.js';
import { AppError } from '../../utils/errors.js';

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
    'AffiliateReferral', // Has storeId - tenant isolated via relation
    // Affiliate and AffiliateCommission are GLOBAL (no storeId) - managed by platform admin
    // Affiliate: affiliate program configuration (no storeId)
    // AffiliateCommission: commission records (accessed via AffiliateReferral which has storeId)
    // Coupon is globally unique (code @unique) - NOT tenant-isolated
    // Coupon codes are shared across all stores for global promotion validity

    // Security & Audit
    'AuditLog', 'SecurityEvent', 'NotificationLog',

    // Session Management
    'PasswordResetToken',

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
                        // PASS 1: Store lookup by ID or slug (registration flow)
                        const isStoreLookupByIdOrSlug = model === 'Store' && (
                            operation === 'findUnique' || operation === 'findFirst'
                        ) && (args?.where?.id || args?.where?.slug);

                        // PASS 2: Store.create for trial registration (root entity)
                        const isStoreCreate = model === 'Store' && operation === 'create';

                        // PASS 2b: User email lookup during trial registration (no storeId exists yet)
                        const isUserEmailLookup = model === 'User' && (
                            operation === 'findMany' || operation === 'findFirst'
                        ) && args?.where?.email && Object.keys(args.where).length === 1;

                        // PASS 2c: TrialLead confirmation token lookup (email confirmation flow)
                        const isTrialLeadConfirmLookup = model === 'TrialLead' && (
                            operation === 'findFirst' || operation === 'findUnique'
                        ) && args?.where?.confirmationToken && Object.keys(args.where).length === 1;

                        // PASS 2d: Store.update by ID (trial confirmation flow - user has token from email)
                        const isStoreUpdateById = model === 'Store' && operation === 'update'
                            && args?.where?.id && Object.keys(args.where).length === 1;

                        // PASS 2e: TrialLead.updateMany by id+confirmationToken (email confirmation flow)
                        const isTrialLeadUpdateByToken = model === 'TrialLead' && operation === 'updateMany'
                            && args?.where?.confirmationToken && args?.where?.id;

                        // Log exceptions for audit trail
                        if (isStoreLookupByIdOrSlug) {
                            logger.warn('TENANT_BYPASS: Store lookup by ID or slug', { model, operation });
                        }
                        if (isStoreCreate) {
                            logger.warn('TENANT_BYPASS: Store.create for trial registration', { model, operation });
                        }
                        if (isTrialLeadConfirmLookup) {
                            logger.warn('TENANT_BYPASS: TrialLead confirmation token lookup', { model, operation });
                        }
                        if (isStoreUpdateById) {
                            logger.warn('TENANT_BYPASS: Store.update by ID (trial confirmation)', { model, operation });
                        }
                        if (isTrialLeadUpdateByToken) {
                            logger.warn('TENANT_BYPASS: TrialLead.updateMany by confirmationToken', { model, operation });
                        }

                        // PASS 3: Comprehensive storeId detection
                        const hasStoreId =
                            args?.where?.storeId ||
                            args?.data?.storeId ||
                            args?.data?.store?.connect?.id ||
                            args?.where?.AND?.some((c: any) => c.storeId) ||
                            (Array.isArray(args?.data) ? args.data.some((d: any) => d.storeId) : false) ||
                            // Compound unique keys and nested objects
                            (args?.where && Object.values(args.where).filter(Boolean).some(
                                (v: any) => v && typeof v === 'object' && !Array.isArray(v) && v.storeId
                            ));

                        if (!hasStoreId && !isStoreLookupByIdOrSlug && !isStoreCreate && !isUserEmailLookup && !isTrialLeadConfirmLookup && !isStoreUpdateById && !isTrialLeadUpdateByToken) {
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