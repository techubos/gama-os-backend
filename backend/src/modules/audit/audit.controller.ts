import { Request, Response } from 'express';
import { AuditService } from '../../services/audit-service.js';
import { z } from 'zod';
import { AuthenticatedRequest } from '../../types/index.js';

export class AuditController {
    static async list(req: Request, res: Response) {
        const storeId = (req as AuthenticatedRequest).storeId!;
        const schema = z.object({
            page: z.string().optional(),
            limit: z.string().optional(),
            userId: z.string().optional(),
            module: z.string().optional(),
            action: z.string().optional(),
            riskLevel: z.string().optional(),
            startDate: z.string().optional(),
            endDate: z.string().optional(),
        });

        const filters = schema.parse(req.query);
        const result = await AuditService.list(storeId, filters);

        res.json(result);
    }

    static async getCritical(req: Request, res: Response) {
        const storeId = (req as AuthenticatedRequest).storeId!;
        const schema = z.object({
            limit: z.string().optional()
        });

        const { limit } = schema.parse(req.query);
        const logs = await AuditService.getCritical(storeId, limit ? Number(limit) : undefined);

        res.json(logs);
    }

    static async getByUser(req: Request, res: Response) {
        const storeId = (req as AuthenticatedRequest).storeId!;
        const userId = req.params.id as string;

        const schema = z.object({
            page: z.string().optional(),
            limit: z.string().optional()
        });

        const filters = schema.parse(req.query);
        const result = await AuditService.getByUser(storeId, userId, filters);

        res.json(result);
    }

    static async getDashboardStats(req: Request, res: Response) {
        const storeId = (req as AuthenticatedRequest).storeId!;
        const stats = await AuditService.getDashboardStats(storeId);
        res.json(stats);
    }
}
