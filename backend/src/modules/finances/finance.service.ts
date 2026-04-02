// finance.service.ts - FACADE
// This file is now a facade that re-exports from the new modular services.
// All business logic has been moved to focused service files.

// Re-export all services for backward compatibility
export { FinanceAccountsService } from './finance-accounts.service.js';
export { FinanceTransactionService } from './finance-transaction.service.js';
export { FinanceReportService } from './finance-report.service.js';
export { FinanceCommissionService } from './finance-commission.service.js';
export { PeriodService } from './period.service.js';
export { SnapshotService } from './snapshot.service.js';

// Alias FinanceService to FinanceTransactionService for backward compatibility
// Controllers and other files import { FinanceService } from './finance.service.js'
import { FinanceTransactionService } from './finance-transaction.service.js';
import { FinanceAccountsService } from './finance-accounts.service.js';
import { FinanceReportService } from './finance-report.service.js';
import { FinanceCommissionService } from './finance-commission.service.js';
import { PeriodService } from './period.service.js';

export const FinanceService = {
    // Aliases to new services
    listBankAccounts: FinanceAccountsService.listBankAccounts,
    createBankAccount: FinanceAccountsService.createBankAccount,
    listCostCenters: FinanceAccountsService.listCostCenters,
    createCostCenter: FinanceAccountsService.createCostCenter,
    listCategories: FinanceAccountsService.listCategories,
    createCategory: FinanceAccountsService.createCategory,

    listTransactions: FinanceTransactionService.listTransactions,
    getTransactionById: FinanceTransactionService.getTransactionById,
    createTransaction: FinanceTransactionService.createTransaction,
    updateTransaction: FinanceTransactionService.updateTransaction,
    deleteTransaction: FinanceTransactionService.deleteTransaction,
    createAdjustment: FinanceTransactionService.createAdjustment,

    validatePeriodOpen: PeriodService.validatePeriodOpen,
    isPeriodClosed: PeriodService.isPeriodClosed,
    closeMonth: PeriodService.closeMonth,
    openMonth: PeriodService.openMonth,
    listFinancialPeriods: PeriodService.listFinancialPeriods,
    getCostCenterSummary: PeriodService.getCostCenterSummary,

    getDashboardMetrics: FinanceReportService.getDashboardMetrics,
    getDreReport: FinanceReportService.getDreReport,
    getReconciliation: FinanceReportService.getReconciliation,
    getRawConsolidatedData: FinanceReportService.getRawConsolidatedData,

    getCommissions: FinanceCommissionService.getCommissions,
    payCommissions: FinanceCommissionService.payCommissions,
    cancelCommissions: FinanceCommissionService.cancelCommissions,
    getCommissionAdjustments: FinanceCommissionService.getCommissionAdjustments,
    resolveCommissionAdjustment: FinanceCommissionService.resolveCommissionAdjustment,
};
