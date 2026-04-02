/**
 * CRM Constants and Utilities
 */

// Valid loss reasons for quotes and service orders
export const LOSS_REASONS = [
    'OTHER',
    'PRICE_TOO_HIGH',
    'COMPETITOR_BETTER',
    'NO_BUDGET',
    'TIMING_NOT_RIGHT',
    'FEATURES_INSUFFICIENT',
    'SUPPORT_INSUFFICIENT',
    'QUALITY_ISSUES',
    'DELIVERY_TIME',
    'PAYMENT_TERMS',
] as const;

export type LossReason = typeof LOSS_REASONS[number];

/**
 * Validates if a string is a valid loss reason
 */
export function isValidLossReason(reason: string): reason is LossReason {
    return LOSS_REASONS.includes(reason as LossReason);
}
