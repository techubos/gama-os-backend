import { Request, Response, NextFunction } from 'express';
import { WarrantyService } from './services/warranty.service.js';
import { AuthenticatedRequest } from '../../types/index.js';
import { MetricsEngine } from './engines/metrics.engine.js';

export class WarrantyController {
    static async list(req: Request, res: Response, next: NextFunction) {
        try {
            const authReq = req as AuthenticatedRequest;
            const page = parseInt(req.query.page as string) || 1;
            const limit = parseInt(req.query.limit as string) || 10;

            const result = await WarrantyService.list(authReq.storeId!, page, limit, req.query);
            res.json({ success: true, data: result });
        } catch (error) { next(error); }
    }

    static async getMetrics(req: Request, res: Response, next: NextFunction) {
        try {
            const authReq = req as AuthenticatedRequest;
            const metrics = await MetricsEngine.getDashboardMetrics(authReq.storeId!);
            res.json({ success: true, data: metrics });
        } catch (error) { next(error); }
    }

    static async getById(req: Request, res: Response, next: NextFunction) {
        try {
            const authReq = req as AuthenticatedRequest;
            const result = await WarrantyService.getById(authReq.storeId!, req.params.id as string);
            res.json({ success: true, data: result });
        } catch (error) { next(error); }
    }

    // ✅ PÚBLICO: Lista garantias por token do cliente (portal)
    static async getByToken(req: Request, res: Response, next: NextFunction) {
        try {
            const token = req.params.token as string;
            if (!token) {
                res.status(400).json({ success: false, error: 'Token requerido' });
                return;
            }

            const result = await WarrantyService.getByPortalToken(token);
            res.json({ success: true, data: result });
        } catch (error) { next(error); }
    }

    static async create(req: Request, res: Response, next: NextFunction) {
        try {
            const authReq = req as AuthenticatedRequest;
            const result = await WarrantyService.create(authReq.storeId!, req.body);
            res.status(201).json({ success: true, data: result });
        } catch (error) { next(error); }
    }

    static async claim(req: Request, res: Response, next: NextFunction) {
        try {
            const authReq = req as AuthenticatedRequest;
            const result = await WarrantyService.claim(authReq.storeId!, req.params.id as string, req.body);
            res.json({ success: true, data: result });
        } catch (error) { next(error); }
    }

    static async updateStatus(req: Request, res: Response, next: NextFunction) {
        try {
            const authReq = req as AuthenticatedRequest;
            const { status, notes } = req.body;
            const result = await WarrantyService.updateStatus(authReq.storeId!, req.params.id as string, status, notes);
            res.json({ success: true, data: result });
        } catch (error) { next(error); }
    }
}
