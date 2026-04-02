/**
 * GAMA OS - Central Formula Registry
 * 
 * This file serves as the definitive source of truth for all critical business
 * calculations across the system. It is meant to be referenced by developers
 * and engines (like FinancialEngine, QuoteEngine) to ensure 100% consistency.
 */

export const FORMULA_REGISTRY = {
    FINANCIAL: {
        PROFIT: {
            description: "Calculates the total profit from a sale or service order.",
            formula: "(Total Revenue + Additions) - (Total Cost of Parts + Discounts)",
            variables: ["revenue", "additions", "cost", "discounts"]
        },
        MARGIN_PERCENTAGE: {
            description: "Calculates the profit margin as a percentage of total revenue.",
            formula: "((Profit) / (Total Revenue + Additions)) * 100",
            variables: ["profit", "revenue", "additions"]
        },
        COMMISSION: {
            description: "Calculates the employee commission based on sale/service total and defined rate.",
            formula: "(Sale Amount - Discounts) * (Commission Rate / 100)",
            variables: ["saleAmount", "discounts", "commissionRate"]
        }
    },
    SERVICE_LEVEL_AGREEMENTS: {
        SLA_COMPLIANCE: {
            description: "Determines SLA status based on resolution time vs allowed time.",
            formula: "(Actual Resolution Time in hours / Allowed SLA Time in hours) * 100",
            notes: "< 100% is compliant. > 100% is breach."
        }
    },
    WARRANTY: {
        VALIDITY: {
            description: "Determines if a warranty claim falls within the active period.",
            formula: "Current Date <= (Sale Date + Warranty Days Configuration)",
            variables: ["currentDate", "saleDate", "warrantyDays"]
        }
    },
    PDV: {
        NET_TOTAL: {
            description: "Final amount to be paid by the customer.",
            formula: "(Sum of Items) + (Shipping + Additions) - (Discounts)",
            variables: ["itemsTotal", "shipping", "additions", "discounts"]
        }
    }
} as const;
