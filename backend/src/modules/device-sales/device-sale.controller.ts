import { Request, Response, NextFunction } from 'express';
import { AuthenticatedRequest } from '../../types/index.js';
import { createDeviceSaleSchema } from './device-sale.schemas.js';
import { DeviceSaleService } from './device-sale.service.js';

export class DeviceSaleController {
    static async create(req: Request, res: Response, next: NextFunction) {
        try {
            const authReq = req as AuthenticatedRequest;
            if (!authReq.user?.sub) return res.status(401).json({ success: false, error: { code: 'UNAUTHORIZED', message: 'Unauthorized' } });
            const input = createDeviceSaleSchema.parse(req.body);
            const result = await DeviceSaleService.create(authReq.storeId!, authReq.user.sub, input);
            res.status(201).json({ success: true, data: result });
        } catch (error) {
            next(error);
        }
    }
}
