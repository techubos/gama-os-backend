import { Request, Response } from 'express';
import { GoalService } from './goal.service.js';
import { createGoalSchema, updateGoalSchema, simulateGoalSchema } from './goal.schemas.js';
import { AppError } from '../../utils/errors.js';

export class GoalController {
    static async list(req: Request, res: Response) {
        try {
            const authReq = req as any;
            const userId = req.query.userId as string | undefined;
            const data = await GoalService.list(authReq.storeId!, userId);
            res.json({ success: true, data });
        } catch (error) {
            if (error instanceof AppError) {
                res.status(error.statusCode).json({ success: false, error: error.message });
            } else {
                res.status(500).json({ success: false, error: 'Erro interno ao listar metas' });
            }
        }
    }

    static async getDashboard(req: Request, res: Response) {
        try {
            const authReq = req as any;
            const data = await GoalService.getDashboard(authReq.storeId!);
            res.json({ success: true, data });
        } catch (error) {
            console.error('[GoalController.getDashboard] Erro:', error);
            res.status(500).json({ success: false, error: 'Erro interno ao buscar dashboard de metas' });
        }
    }

    static async getById(req: Request, res: Response) {
        try {
            const authReq = req as any;
            const data = await GoalService.getById(authReq.storeId!, req.params.id as string);
            res.json({ success: true, data });
        } catch (error) {
            if (error instanceof AppError) {
                res.status(error.statusCode).json({ success: false, error: error.message });
            } else {
                res.status(500).json({ success: false, error: 'Erro interno ao buscar meta' });
            }
        }
    }

    static async create(req: Request, res: Response) {
        try {
            const authReq = req as any;
            const input = createGoalSchema.parse(req.body);
            const data = await GoalService.create(authReq.storeId!, input, authReq.user!.sub);
            res.status(201).json({ success: true, data });
        } catch (error) {
            if (error instanceof Error && error.name === 'ZodError') {
                return res.status(400).json({ success: false, error: (error as any).errors });
            }
            if (error instanceof AppError) {
                res.status(error.statusCode).json({ success: false, error: error.message });
            } else {
                res.status(500).json({ success: false, error: 'Erro interno ao criar meta' });
            }
        }
    }

    static async update(req: Request, res: Response) {
        try {
            const authReq = req as any;
            const input = updateGoalSchema.parse(req.body);
            const data = await GoalService.update(authReq.storeId!, req.params.id as string, input, authReq.user!.sub);
            res.json({ success: true, data });
        } catch (error) {
            if (error instanceof Error && error.name === 'ZodError') {
                return res.status(400).json({ success: false, error: (error as any).errors });
            }
            if (error instanceof AppError) {
                res.status(error.statusCode).json({ success: false, error: error.message });
            } else {
                res.status(500).json({ success: false, error: 'Erro interno ao atualizar meta' });
            }
        }
    }

    static async getProgress(req: Request, res: Response) {
        try {
            const authReq = req as any;
            const data = await GoalService.calculateProgress(authReq.storeId!, req.params.id as string);
            res.json({ success: true, data });
        } catch (error) {
            if (error instanceof AppError) {
                res.status(error.statusCode).json({ success: false, error: error.message });
            } else {
                res.status(500).json({ success: false, error: 'Erro interno ao calcular progresso de meta' });
            }
        }
    }

    static async simulate(req: Request, res: Response) {
        try {
            const input = simulateGoalSchema.parse(req.body);
            const data = await GoalService.simulate(input);
            res.json({ success: true, data });
        } catch (error) {
            if (error instanceof Error && error.name === 'ZodError') {
                return res.status(400).json({ success: false, error: (error as any).errors });
            }
            res.status(500).json({ success: false, error: 'Erro interno na simulação de meta' });
        }
    }

    static async listWithProgress(req: Request, res: Response) {
        try {
            const authReq = req as any;
            const userId = req.query.userId as string | undefined;
            const data = await GoalService.listWithProgress(authReq.storeId!, userId);
            res.json({ success: true, data });
        } catch (error) {
            res.status(500).json({ success: false, error: 'Erro interno ao listar progresso das metas' });
        }
    }
}
