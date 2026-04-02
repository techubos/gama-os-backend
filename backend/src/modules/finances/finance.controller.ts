import { Request, Response, NextFunction } from 'express';
import { FinanceService } from './finance.service.js';
import { AuthenticatedRequest } from '../../types/index.js';
import {
    createBankAccountSchema,
    createCostCenterSchema,
    createTransactionCategorySchema,
    createFinancialTransactionSchema,
    updateFinancialTransactionSchema,
    payCommissionsSchema,
    cancelCommissionsSchema,
} from './finance.schemas.js';


export class FinanceController {
    // ==========================================
    // BANK ACCOUNTS
    // ==========================================
    static async listBankAccounts(req: Request, res: Response, next: NextFunction) {
        try {
            const authReq = req as AuthenticatedRequest;
            const data = await FinanceService.listBankAccounts(authReq.storeId!);
            res.json({ success: true, data });
        } catch (error) { next(error); }
    }

    static async createBankAccount(req: Request, res: Response, next: NextFunction) {
        try {
            const authReq = req as AuthenticatedRequest;
            const input = createBankAccountSchema.parse(req.body);
            const data = await FinanceService.createBankAccount(authReq.storeId!, input);
            res.status(201).json({ success: true, data });
        } catch (error) { next(error); }
    }

    // ==========================================
    // COST CENTERS
    // ==========================================
    static async listCostCenters(req: Request, res: Response, next: NextFunction) {
        try {
            const authReq = req as AuthenticatedRequest;
            const data = await FinanceService.listCostCenters(authReq.storeId!);
            res.json({ success: true, data });
        } catch (error) { next(error); }
    }

    static async createCostCenter(req: Request, res: Response, next: NextFunction) {
        try {
            const authReq = req as AuthenticatedRequest;
            const input = createCostCenterSchema.parse(req.body);
            const data = await FinanceService.createCostCenter(authReq.storeId!, input);
            res.status(201).json({ success: true, data });
        } catch (error) { next(error); }
    }

    static async getCostCenterSummary(req: Request, res: Response, next: NextFunction) {
        try {
            const authReq = req as AuthenticatedRequest;
            const filters = {
                startDate: req.query.startDate as string | undefined,
                endDate: req.query.endDate as string | undefined,
            };
            const data = await FinanceService.getCostCenterSummary(authReq.storeId!, filters);
            res.json({ success: true, data });
        } catch (error) { next(error); }
    }

    // ==========================================
    // CATEGORIES
    // ==========================================
    static async listCategories(req: Request, res: Response, next: NextFunction) {
        try {
            const authReq = req as AuthenticatedRequest;
            const type = req.query.type as string | undefined;
            const data = await FinanceService.listCategories(authReq.storeId!, type);
            res.json({ success: true, data });
        } catch (error) { next(error); }
    }

    static async createCategory(req: Request, res: Response, next: NextFunction) {
        try {
            const authReq = req as AuthenticatedRequest;
            const input = createTransactionCategorySchema.parse(req.body);
            const data = await FinanceService.createCategory(authReq.storeId!, input);
            res.status(201).json({ success: true, data });
        } catch (error) { next(error); }
    }

    // ==========================================
    // TRANSACTIONS
    // ==========================================
    static async listTransactions(req: Request, res: Response, next: NextFunction) {
        try {
            const authReq = req as AuthenticatedRequest;
            const filters = {
                status: req.query.status as string,
                type: req.query.type as string,
                accountId: req.query.accountId as string,
                startDate: req.query.startDate as string,
                endDate: req.query.endDate as string,
                search: req.query.search as string,
                // Paginação
                page: req.query.page as string,
                limit: req.query.limit as string,
            };
            const data = await FinanceService.listTransactions(authReq.storeId!, filters);
            res.json({ success: true, data });
        } catch (error) { next(error); }
    }

    static async getTransactionById(req: Request, res: Response, next: NextFunction) {
        try {
            const authReq = req as AuthenticatedRequest;
            const data = await FinanceService.getTransactionById(authReq.storeId!, req.params.id as string);
            res.json({ success: true, data });
        } catch (error) { next(error); }
    }

    static async createTransaction(req: Request, res: Response, next: NextFunction) {
        try {
            const authReq = req as AuthenticatedRequest;
            const input = createFinancialTransactionSchema.parse(req.body);
            const data = await FinanceService.createTransaction(authReq.storeId!, input, authReq.user?.sub);
            res.status(201).json({ success: true, data });
        } catch (error) { next(error); }
    }

    static async updateTransaction(req: Request, res: Response, next: NextFunction) {
        try {
            const authReq = req as AuthenticatedRequest;
            const input = updateFinancialTransactionSchema.parse(req.body);
            const data = await FinanceService.updateTransaction(authReq.storeId!, req.params.id as string, input, authReq.user?.sub);
            res.json({ success: true, data });
        } catch (error) { next(error); }
    }

    static async deleteTransaction(req: Request, res: Response, next: NextFunction) {
        try {
            const authReq = req as AuthenticatedRequest;
            await FinanceService.deleteTransaction(authReq.storeId!, req.params.id as string, authReq.user?.sub);
            res.json({ success: true });
        } catch (error) { next(error); }
    }

    // ==========================================
    // REPORTS
    // ==========================================
    static async getDashboard(req: Request, res: Response, next: NextFunction) {
        try {
            const authReq = req as AuthenticatedRequest;
            const month = (req.query.month as string) || new Date().toISOString().slice(0, 7);
            const data = await FinanceService.getDashboardMetrics(authReq.storeId!, month);
            res.json({ success: true, data });
        } catch (error) { next(error); }
    }

    static async getDre(req: Request, res: Response, next: NextFunction) {
        try {
            const authReq = req as AuthenticatedRequest;
            const month = (req.query.month as string) || new Date().toISOString().slice(0, 7);
            const data = await FinanceService.getDreReport(authReq.storeId!, month);
            res.json({ success: true, data });
        } catch (error) { next(error); }
    }

    // ==========================================
    // RECONCILIATION
    // ==========================================
    static async getReconciliation(req: Request, res: Response, next: NextFunction) {
        try {
            const authReq = req as AuthenticatedRequest;
            const month = (req.query.month as string) || new Date().toISOString().slice(0, 7);
            const data = await FinanceService.getReconciliation(authReq.storeId!, month);
            res.json({ success: true, data });
        } catch (error) { next(error); }
    }

    // ==========================================
    // COMMISSIONS
    // ==========================================
    static async getCommissions(req: Request, res: Response, next: NextFunction) {
        try {
            const authReq = req as AuthenticatedRequest;
            const month = (req.query.month as string) || new Date().toISOString().slice(0, 7);
            const data = await FinanceService.getCommissions(authReq.storeId!, month);
            res.json({ success: true, data });
        } catch (error) { next(error); }
    }

    static async payCommissions(req: Request, res: Response, next: NextFunction) {
        try {
            const authReq = req as AuthenticatedRequest;
            if (!authReq.user?.sub) return res.status(401).json({ success: false, message: 'Unauthorized' });
            const input = payCommissionsSchema.parse(req.body);
            const data = await FinanceService.payCommissions(authReq.storeId!, authReq.user.sub, input);
            res.json({ success: true, data });
        } catch (error) { next(error); }
    }

    static async cancelCommissions(req: Request, res: Response, next: NextFunction) {
        try {
            const authReq = req as AuthenticatedRequest;
            if (!authReq.user?.sub) return res.status(401).json({ success: false, message: 'Unauthorized' });
            const input = cancelCommissionsSchema.parse(req.body);
            const data = await FinanceService.cancelCommissions(authReq.storeId!, authReq.user.sub, input);
            res.json({ success: true, data });
        } catch (error) { next(error); }
    }

    // ==========================================
    // ADJUSTMENTS
    // ==========================================
    static async createAdjustment(req: Request, res: Response, next: NextFunction) {
        try {
            const authReq = req as AuthenticatedRequest;
            if (!authReq.user?.sub) return res.status(401).json({ success: false, message: 'Unauthorized' });
            const { description, amount, type, reason, accountId } = req.body;
            if (!description || !amount || !type || !reason) {
                return res.status(400).json({ success: false, message: 'description, amount, type e reason são obrigatórios' });
            }
            const data = await FinanceService.createAdjustment(authReq.storeId!, authReq.user.sub, {
                description, amount: Number(amount), type, reason, accountId
            });
            res.status(201).json({ success: true, data });
        } catch (error) { next(error); }
    }

    // ==========================================
    // ACCOUNTING LOCK (MONTH CLOSING)
    // ==========================================
    static async closeMonth(req: Request, res: Response, next: NextFunction) {
        try {
            const authReq = req as AuthenticatedRequest;
            const { month, year } = req.body;
            if (!month || !year) {
                return res.status(400).json({ success: false, message: 'month e year são obrigatórios' });
            }
            const data = await FinanceService.closeMonth(
                authReq.storeId!,
                Number(month),
                Number(year),
                authReq.user?.sub!
            );
            res.json({ success: true, data });
        } catch (error) { next(error); }
    }

    static async openMonth(req: Request, res: Response, next: NextFunction) {
        try {
            const authReq = req as AuthenticatedRequest;
            const { month, year, reason } = req.body;
            if (!month || !year) {
                return res.status(400).json({ success: false, message: 'month e year são obrigatórios' });
            }
            if (!reason || reason.trim().length < 15) {
                return res.status(400).json({ success: false, message: 'Justificativa de reabertura detalhada é obrigatória (mín. 15 caracteres).' });
            }
            const data = await FinanceService.openMonth(
                authReq.storeId!,
                Number(month),
                Number(year),
                authReq.user?.sub!,
                reason
            );
            res.json({ success: true, data });
        } catch (error) { next(error); }
    }

    static async listFinancialPeriods(req: Request, res: Response, next: NextFunction) {
        try {
            const authReq = req as AuthenticatedRequest;
            const data = await FinanceService.listFinancialPeriods(authReq.storeId!);
            res.json({ success: true, data });
        } catch (error) { next(error); }
    }

    // ==========================================
    // COMMISSION ADJUSTMENTS (PENDÊNCIAS)
    // ==========================================
    static async getCommissionAdjustments(req: Request, res: Response, next: NextFunction) {
        try {
            const authReq = req as AuthenticatedRequest;
            const status = req.query.status as string | undefined;
            const userId = req.query.userId as string | undefined;
            const data = await FinanceService.getCommissionAdjustments(authReq.storeId!, { status, userId });
            res.json({ success: true, data });
        } catch (error) { next(error); }
    }

    static async resolveCommissionAdjustment(req: Request, res: Response, next: NextFunction) {
        try {
            const authReq = req as AuthenticatedRequest;
            if (!authReq.user?.sub) return res.status(401).json({ success: false, message: 'Unauthorized' });
            const { adjustmentId, action, note } = req.body;
            if (!adjustmentId || !action) {
                return res.status(400).json({ success: false, message: 'adjustmentId e action são obrigatórios' });
            }
            if (!['ADJUST', 'DISMISS'].includes(action)) {
                return res.status(400).json({ success: false, message: 'action deve ser ADJUST ou DISMISS' });
            }
            const data = await FinanceService.resolveCommissionAdjustment(
                authReq.storeId!,
                authReq.user.sub,
                adjustmentId,
                { action, note }
            );
            res.json({ success: true, data });
        } catch (error) { next(error); }
    }
}
