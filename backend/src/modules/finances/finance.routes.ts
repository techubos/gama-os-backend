import { Router } from 'express';
import { authenticate } from '../../middleware/auth.js';
import { injectTenant } from '../../middleware/tenant.js';
import { requirePermission } from '../../middleware/permissions.js';
import { requireFeature } from '../../middleware/plan-guard.middleware.js';
import { microCache } from '../../middleware/cache.middleware.js';
import { FinanceController } from './finance.controller.js';

const router = Router();

router.use(authenticate);
router.use(injectTenant);
router.use(requireFeature('FINANCEIRO_CONTAS_BANCARIAS')); // base: ESCALA+

// Bank Accounts
router.get('/bank-accounts', requirePermission('financial:read'), FinanceController.listBankAccounts);
router.post('/bank-accounts', requirePermission('financial:write'), FinanceController.createBankAccount);

// Cost Centers
router.get('/cost-centers', requirePermission('financial:read'), FinanceController.listCostCenters);
router.get('/cost-centers/summary', requirePermission('financial:read'), FinanceController.getCostCenterSummary);
router.post('/cost-centers', requirePermission('financial:write'), FinanceController.createCostCenter);

// Categories
router.get('/categories', requirePermission('financial:read'), FinanceController.listCategories);
router.post('/categories', requirePermission('financial:write'), FinanceController.createCategory);

// Transactions
router.get('/transactions', requirePermission('financial:read'), FinanceController.listTransactions);
router.post('/transactions', requirePermission('financial:write'), FinanceController.createTransaction);
router.get('/transactions/:id', requirePermission('financial:read'), FinanceController.getTransactionById);
router.put('/transactions/:id', requirePermission('financial:write'), FinanceController.updateTransaction);
router.delete('/transactions/:id', requirePermission('financial:write'), FinanceController.deleteTransaction);

// Dashboard & DRE
router.get('/dashboard', requirePermission('financial:read'), microCache(5), FinanceController.getDashboard);
router.get('/dre', requireFeature('FINANCEIRO_DRE'), requirePermission('financial:read'), microCache(5), FinanceController.getDre);

// Reconciliation, Commissions & Adjustments
router.get('/reconciliation', requireFeature('FINANCEIRO_CONCILIACAO'), requirePermission('financial:read'), FinanceController.getReconciliation);
router.get('/commissions', requirePermission('financial:read'), FinanceController.getCommissions);
router.post('/commissions/pay', requirePermission('financial:admin'), FinanceController.payCommissions);
router.post('/commissions/cancel', requirePermission('financial:admin'), FinanceController.cancelCommissions);
router.post('/adjustments', requirePermission('financial:admin'), FinanceController.createAdjustment);

// Commission Adjustments (Pendências de Ajuste)
router.get('/commissions/adjustments', requirePermission('financial:read'), FinanceController.getCommissionAdjustments);
router.post('/commissions/adjustments/resolve', requirePermission('financial:admin'), FinanceController.resolveCommissionAdjustment);


// Accounting Lock (Periods)
router.get('/periods', requirePermission('financial:read'), FinanceController.listFinancialPeriods);
router.post('/close-month', requirePermission('financial:admin'), FinanceController.closeMonth);
router.post('/open-month', requirePermission('financial:admin'), FinanceController.openMonth);

export { router as financeRoutes };
