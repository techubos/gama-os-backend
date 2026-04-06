import { Request, Response } from 'express';
import { ZodError } from 'zod';
import { EmployeeService } from './employee.service.js';
import { GoalService } from '../goals/goal.service.js';
import { EmployeePdfService } from './employee-pdf.service.js';
import { createEmployeeSchema, updateEmployeeSchema } from './employee.schemas.js';
import { AppError } from '../../utils/errors.js';
import { logger } from '../../config/logger.js';
import { AuthenticatedRequest } from '../../types/index.js';

export class EmployeeController {
    static async list(req: Request, res: Response) {
        try {
            const authReq = req as AuthenticatedRequest;
            const options = {
                page: parseInt(req.query.page as string) || 1,
                limit: parseInt(req.query.limit as string) || 50,
            };
            const data = await EmployeeService.list(authReq.storeId!, options);
            res.json({ success: true, data });
        } catch (error) {
            if (error instanceof AppError) {
                res.status(error.statusCode).json({ success: false, error: error.message });
            } else {
                res.status(500).json({ success: false, error: 'Erro interno ao listar funcionários' });
            }
        }
    }

    static async getById(req: Request, res: Response) {
        try {
            const authReq = req as AuthenticatedRequest;
            const data = await EmployeeService.getById(authReq.storeId!, req.params.id as string);
            res.json({ success: true, data });
        } catch (error) {
            if (error instanceof AppError) {
                res.status(error.statusCode).json({ success: false, error: error.message });
            } else {
                res.status(500).json({ success: false, error: 'Erro interno ao buscar funcionário' });
            }
        }
    }

    static async create(req: Request, res: Response) {
        try {
            const authReq = req as AuthenticatedRequest;
            const input = createEmployeeSchema.parse(req.body);
            const data = await EmployeeService.create(authReq.storeId!, input, authReq.user!.sub);
            res.status(201).json({ success: true, data });
        } catch (error) {
            if (error instanceof Error && error.name === 'ZodError') {
                return res.status(400).json({ success: false, error: (error as ZodError).errors });
            }
            if (error instanceof AppError) {
                res.status(error.statusCode).json({ success: false, error: error.message });
            } else {
                res.status(500).json({ success: false, error: 'Erro interno ao criar funcionário' });
            }
        }
    }

    static async update(req: Request, res: Response) {
        try {
            const authReq = req as AuthenticatedRequest;
            const input = updateEmployeeSchema.parse(req.body);
            const data = await EmployeeService.update(authReq.storeId!, req.params.id as string, input, authReq.user!.sub);
            res.json({ success: true, data });
        } catch (error) {
            if (error instanceof Error && error.name === 'ZodError') {
                return res.status(400).json({ success: false, error: (error as ZodError).errors });
            }
            if (error instanceof AppError) {
                res.status(error.statusCode).json({ success: false, error: error.message });
            } else {
                res.status(500).json({ success: false, error: 'Erro interno ao atualizar funcionário' });
            }
        }
    }

    static async getPerformance(req: Request, res: Response) {
        try {
            const authReq = req as AuthenticatedRequest;
            const month = (req.query.month as string) || new Date().toISOString().slice(0, 7);
            
            // Hardening Fase 1: Redirecionar para GoalService para usar fonte única de verdade
            // Adaptando o retorno para manter compatibilidade com o frontend
            const startOfMonth = new Date(month + '-01T00:00:00Z');
            const endOfMonth = new Date(startOfMonth.getFullYear(), startOfMonth.getMonth() + 1, 0, 23, 59, 59, 999);
            
            const data = await GoalService.getRawPerformanceData(authReq.storeId, {
                userId: req.params.id as string,
                startDate: startOfMonth,
                endDate: endOfMonth
            });

            // TODO: revenueSales property no longer exists in RawPerformanceData.
            // The current implementation combines OS and sales revenue into data.revenue.
            // Frontend needs to be updated to use data.revenue directly or this service
            // needs to be enhanced to separate OS vs sales revenue.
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
            if (error instanceof AppError) {
                res.status(error.statusCode).json({ success: false, error: error.message });
            } else {
                res.status(500).json({ success: false, error: 'Erro interno ao buscar performance' });
            }
        }
    }

    static async getCommissions(req: Request, res: Response) {
        try {
            const authReq = req as AuthenticatedRequest;
            const month = (req.query.month as string) || new Date().toISOString().slice(0, 7);
            const data = await EmployeeService.getCommissions(authReq.storeId!, req.params.id as string, month);
            res.json({ success: true, data });
        } catch (error) {
            if (error instanceof AppError) {
                res.status(error.statusCode).json({ success: false, error: error.message });
            } else {
                res.status(500).json({ success: false, error: 'Erro interno ao buscar comissões' });
            }
        }
    }
    static async getCommissionRules(req: Request, res: Response) {
        try {
            const authReq = req as AuthenticatedRequest;
            const userId = req.query.userId as string;
            const data = await EmployeeService.getCommissionRules(authReq.storeId!, userId);
            res.json({ success: true, data });
        } catch (error) {
            if (error instanceof AppError) {
                res.status(error.statusCode).json({ success: false, error: error.message });
            } else {
                res.status(500).json({ success: false, error: 'Erro interno ao buscar regras de comissão' });
            }
        }
    }

    static async updateCommissionRule(req: Request, res: Response) {
        try {
            const authReq = req as AuthenticatedRequest;
            const data = await EmployeeService.updateCommissionRule(authReq.storeId!, req.params.id as string, req.body, authReq.user!.sub);
            res.json({ success: true, data });
        } catch (error) {
            if (error instanceof AppError) {
                res.status(error.statusCode).json({ success: false, error: error.message });
            } else {
                res.status(500).json({ success: false, error: 'Erro interno ao atualizar regra de comissão' });
            }
        }
    }

    static async createCommissionRule(req: Request, res: Response) {
        try {
            const authReq = req as AuthenticatedRequest;
            const data = await EmployeeService.createCommissionRule(authReq.storeId!, req.body, authReq.user!.sub);
            res.status(201).json({ success: true, data });
        } catch (error) {
            if (error instanceof AppError) {
                res.status(error.statusCode).json({ success: false, error: error.message });
            } else {
                res.status(500).json({ success: false, error: 'Erro interno ao criar regra de comissão' });
            }
        }
    }
    static async getLogs(req: Request, res: Response) {
        try {
            const authReq = req as AuthenticatedRequest;
            const data = await EmployeeService.getLogs(authReq.storeId!);
            res.json({ success: true, data });
        } catch (error) {
            res.status(500).json({ success: false, error: 'Erro interno ao buscar logs' });
        }
    }

    static async getClosingData(req: Request, res: Response) {
        try {
            const authReq = req as AuthenticatedRequest;
            const { month } = req.query;
            const data = await EmployeeService.getClosingData(authReq.storeId!, month as string);
            res.json({ success: true, data });
        } catch (error) {
            res.status(500).json({ success: false, error: 'Erro interno ao buscar fechamento' });
        }
    }

    static async getRanking(req: Request, res: Response) {
        try {
            const authReq = req as AuthenticatedRequest;
            const month = (req.query.month as string) || new Date().toISOString().slice(0, 7);
            const { GoalService } = await import('../goals/goal.service.js');
            const data = await GoalService.getRanking(authReq.storeId!, month);
            res.json({ success: true, data });
        } catch (error) {
            logger.error('[EmployeeController.getRanking] Erro:', error);
            if (error instanceof AppError) {
                res.status(error.statusCode).json({ success: false, error: error.message });
            } else {
                res.status(500).json({ success: false, error: 'Erro interno ao buscar ranking' });
            }
        }
    }

    static async getStorePerformance(req: Request, res: Response) {
        try {
            const authReq = req as AuthenticatedRequest;
            const month = (req.query.month as string) || new Date().toISOString().slice(0, 7);
            const { GoalService } = await import('../goals/goal.service.js');
            const data = await GoalService.getStorePerformance(authReq.storeId!, month);
            res.json({ success: true, data });
        } catch (error) {
            logger.error('[EmployeeController.getStorePerformance] Erro:', error);
            res.status(500).json({ success: false, error: 'Erro interno ao buscar performance da loja' });
        }
    }

    static async getPerformanceAlerts(req: Request, res: Response) {
        try {
            const authReq = req as AuthenticatedRequest;
            const data = await EmployeeService.getPerformanceAlerts(authReq.storeId!);
            res.json({ success: true, data });
        } catch (error) {
            res.status(500).json({ success: false, error: 'Erro interno ao buscar alertas de performance' });
        }
    }



    static async downloadClosingPdf(req: Request, res: Response) {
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
            if (error instanceof AppError) {
                res.status(error.statusCode).json({ success: false, error: error.message });
            } else {
                logger.error('PDF Error:', error);
                res.status(500).json({ success: false, error: 'Erro ao gerar PDF de fechamento' });
            }
        }
    }
}

