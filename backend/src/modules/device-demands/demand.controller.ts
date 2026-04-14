import { Request, Response, NextFunction } from 'express';
import { AuthenticatedRequest } from '../../types/index.js';
import { createDemandSchema, listDemandsSchema, updateDemandSchema } from './demand.schemas.js';
import { DeviceDemandService } from './demand.service.js';

export class DeviceDemandController {
    static async create(req: Request, res: Response, next: NextFunction) {
        try {
            const authReq = req as AuthenticatedRequest;
            if (!authReq.user?.sub) return res.status(401).json({ success: false, error: { code: 'UNAUTHORIZED', message: 'Unauthorized' } });
            const input = createDemandSchema.parse(req.body);
            const demand = await DeviceDemandService.create(authReq.storeId!, authReq.user.sub, input);
            res.status(201).json({ success: true, data: demand });
        } catch (error) {
            next(error);
        }
    }

    static async update(req: Request, res: Response, next: NextFunction) {
        try {
            const authReq = req as AuthenticatedRequest;
            const input = updateDemandSchema.parse(req.body);
            const demand = await DeviceDemandService.update(authReq.storeId!, req.params.id as string, input);
            res.json({ success: true, data: demand });
        } catch (error) {
            next(error);
        }
    }

    static async list(req: Request, res: Response, next: NextFunction) {
        try {
            const authReq = req as AuthenticatedRequest;
            const input = listDemandsSchema.parse(req.query);
            const result = await DeviceDemandService.list(authReq.storeId!, input);
            res.json({ success: true, data: result });
        } catch (error) {
            next(error);
        }
    }
}
