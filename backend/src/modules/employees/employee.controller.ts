import { Request, Response, NextFunction } from 'express';
import { ZodError } from 'zod';
import { EmployeeService } from './employee.service.js';
import { GoalService } from '../goals/goal.service.js';
import { EmployeePdfService } from './employee-pdf.service.js';
import { createEmployeeSchema, updateEmployeeSchema } from './employee.schemas.js';
import { AppError } from '../../utils/errors.js';
import { logger } from '../../config/logger.js';
import { AuthenticatedRequest } from '../../types/index.js';

export class EmployeeController {
    static async list(req: Request, res: Response, next: NextFunction) {
        try {
            const authReq = req as AuthenticatedRequest;
            const page = Math.max(1, parseInt(req.query.page as string) || 1);
            const limit = Math.min(100, Math.max(1, parseInt(req.query.limit as string) || 50));
            const options = { page, limit };
            const data = await EmployeeService.list(authReq.storeId!, options);
            res.json({ success: true, data });
        } catch (error) {
            next(error);
        }
    }

    static async getById(req: Request, res: Response, next: NextFunction) {
        try {
            const authReq = req as AuthenticatedRequest;
            const data = await EmployeeService.getById(authReq.storeId!, req.params.id as string);
            res.json({ success: true, data });
        } catch (error) {
            next(error);
        }
    }

    static async create(req: Request, res: Response, next: NextFunction) {
        try {
            const authReq = req as AuthenticatedRequest;
            if (!authReq.user?.sub) return res.status(401).json({ success: false, error: { code: 'UNAUTHORIZED', message: 'Unauthorized' } });
            const input = createEmployeeSchema.parse(req.body);
            const data = await EmployeeService.create(authReq.storeId!, input, authReq.user.sub);
            res.status(201).json({ success: true, data });
        } catch (error) {
            next(error);
        }
    }

    static async update(req: Request, res: Response, next: NextFunction) {
        try {
            const authReq = req as AuthenticatedRequest;
            if (!authReq.user?.sub) return res.status(401).json({ success: false, error: { code: 'UNAUTHORIZED', message: 'Unauthorized' } });
            const input = updateEmployeeSchema.parse(req.body);
            const data = await EmployeeService.update(authReq.storeId!, req.params.id as string, input, authReq.user.sub);
            res.json({ success: true, data });
        } catch (error) {
            next(error);
        }
    }

    static async getPerformance(req: Request, res: Response, next: NextFunction) {
        try {
            const authReq = req as AuthenticatedRequest;
            const month = (req.query.month as string) || new Date().toISOString().slice(0, 7);

            const [year, mon] = month.split('-').map(Number);
            const startOfMonth = new Date(Date.UTC(year, mon - 1, 1, 0, 0, 0, 0));
            const endOfMonth = new Date(Date.UTC(year, mon, 0, 23, 59, 59, 999));

            const data = await GoalService.getRawPerformanceData(authReq.storeId, {
                userId: req.params.id as string,
                startDate: startOfMonth,
                endDate: endOfMonth
            });

            const revenueSales = (data as unknown as { revenueSales?: number }).revenueSales || 0;

            res.json({
                success: true,
                data: {
                    osCount: data.osCount,
                    salesCount: data.salesCount,
                    totalOsRevenue: data.revenue - revenueSales,
                    totalRevenueSales: revenueSales,
                    totalRevenueAssembled: data.revenue,
                    margin: data.profit
                }
            });
        } catch (error) {
            next(error);
        }
    }

    static async getCommissions(req: Request, res: Response, next: NextFunction) {
        try {
            const authReq = req as AuthenticatedRequest;
            const month = (req.query.month as string) || new Date().toISOString().slice(0, 7);
            const data = await EmployeeService.getCommissions(authReq.storeId!, req.params.id as string, month);
            res.json({ success: true, data });
        } catch (error) {
            next(error);
        }
    }

    static async getCommissionRules(req: Request, res: Response, next: NextFunction) {
        try {
            const authReq = req as AuthenticatedRequest;
            const userId = req.query.userId as string;
            const data = await EmployeeService.getCommissionRules(authReq.storeId!, userId);
            res.json({ success: true, data });
        } catch (error) {
            next(error);
        }
    }

    static async updateCommissionRule(req: Request, res: Response, next: NextFunction) {
        try {
            const authReq = req as AuthenticatedRequest;
            if (!authReq.user?.sub) return res.status(401).json({ success: false, error: { code: 'UNAUTHORIZED', message: 'Unauthorized' } });
            const data = await EmployeeService.updateCommissionRule(authReq.storeId!, req.params.id as string, req.body, authReq.user.sub);
            res.json({ success: true, data });
        } catch (error) {
            next(error);
        }
    }

    static async createCommissionRule(req: Request, res: Response, next: NextFunction) {
        try {
            const authReq = req as AuthenticatedRequest;
            if (!authReq.user?.sub) return res.status(401).json({ success: false, error: { code: 'UNAUTHORIZED', message: 'Unauthorized' } });
            const data = await EmployeeService.createCommissionRule(authReq.storeId!, req.body, authReq.user.sub);
            res.status(201).json({ success: true, data });
        } catch (error) {
            next(error);
        }
    }

    static async getLogs(req: Request, res: Response, next: NextFunction) {
        try {
            const authReq = req as AuthenticatedRequest;
            const page = Math.max(1, parseInt(req.query.page as string) || 1);
            const limit = Math.min(100, Math.max(1, parseInt(req.query.limit as string) || 50));
            const options = {
                page,
                limit,
                action: req.query.action as string | undefined,
                startDate: req.query.startDate as string | undefined,
                endDate: req.query.endDate as string | undefined,
            };
            const data = await EmployeeService.getLogs(authReq.storeId!, options);
            res.json({ success: true, ...data });
        } catch (error) {
            next(error);
        }
    }

    static async getClosingData(req: Request, res: Response, next: NextFunction) {
        try {
            const authReq = req as AuthenticatedRequest;
            const month = req.query.month as string;
            if (!month || !/^\d{4}-\d{2}$/.test(month)) {
                return res.status(400).json({ success: false, error: 'Mês inválido. Formato: YYYY-MM' });
            }
            const data = await EmployeeService.getClosingData(authReq.storeId!, month);
            res.json({ success: true, data });
        } catch (error) {
            next(error);
        }
    }

    static async getRanking(req: Request, res: Response, next: NextFunction) {
        try {
            const authReq = req as AuthenticatedRequest;
            const month = (req.query.month as string) || new Date().toISOString().slice(0, 7);
            const { GoalService } = await import('../goals/goal.service.js');
            const data = await GoalService.getRanking(authReq.storeId!, month);
            res.json({ success: true, data });
        } catch (error) {
            next(error);
        }
    }

    static async getStorePerformance(req: Request, res: Response, next: NextFunction) {
        try {
            const authReq = req as AuthenticatedRequest;
            const month = (req.query.month as string) || new Date().toISOString().slice(0, 7);
            const { GoalService } = await import('../goals/goal.service.js');
            const data = await GoalService.getStorePerformance(authReq.storeId!, month);
            res.json({ success: true, data });
        } catch (error) {
            next(error);
        }
    }

    static async getPerformanceAlerts(req: Request, res: Response, next: NextFunction) {
        try {
            const authReq = req as AuthenticatedRequest;
            const data = await EmployeeService.getPerformanceAlerts(authReq.storeId!);
            res.json({ success: true, data });
        } catch (error) {
            next(error);
        }
    }

    static async downloadClosingPdf(req: Request, res: Response, next: NextFunction) {
        try {
            const authReq = req as AuthenticatedRequest;
            const userId = req.params.userId as string;
            const { month } = req.query;

            if (!month) {
                return res.status(400).json({ success: false, error: 'Mês é obrigatório (YYYY-MM)' });
            }

            const pdfBuffer = await EmployeePdfService.generateClosingPDF(
                authReq.storeId!,
                userId,
                month as string
            );

            const filename = `fechamento_${userId}_${month}.pdf`;
            res.setHeader('Content-Type', 'application/pdf');
            res.setHeader('Content-Disposition', `attachment; filename=${filename}`);
            res.send(pdfBuffer);
        } catch (error) {
            next(error);
        }
    }
}
